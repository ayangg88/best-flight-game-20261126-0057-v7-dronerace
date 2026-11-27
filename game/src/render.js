// Everything the eye sees: a pinhole 3D projection of the riverside park at dusk,
// the glowing gates, the FPV camera feel (prop blur, speed lines, roll), the
// HUD (SPD / ALT / HDG / lap / gates / battery / damage / minimap) and the
// title, countdown, pause and results screens. All drawn on one canvas.

import { BRIDGES, GATES_PER_LAP, PAL, TOTAL_LAPS } from './config.js';
import { formatTime, headingDeg } from './drone.js';

const TAU = Math.PI * 2;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}
function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
// Deterministic pseudo-random from a single integer, for speed lines.
function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0;
  let H = 0;

  function resize() {
    W = canvas.width = canvas.clientWidth || window.innerWidth;
    H = canvas.height = canvas.clientHeight || window.innerHeight;
  }
  window.addEventListener('resize', resize);
  resize();

  // --- camera -----------------------------------------------------------------
  // Yaw 0 faces north (-z); pitch > 0 looks up; roll banks the view.
  function makeCamera(drone, now) {
    const speed01 = clamp(drone.speed / 63, 0, 1);
    const fov = (76 + speed01 * 14) * (Math.PI / 180);
    const bob = drone.speed > 4 ? Math.sin(now * 31) * 0.0016 * speed01 : 0;
    return {
      x: drone.pos.x,
      y: drone.pos.y,
      z: drone.pos.z,
      yaw: drone.yaw,
      pitch: drone.pitch - drone.throttle * 0.05 + bob,
      roll: drone.roll,
      f: (H / 2) / Math.tan(fov / 2),
    };
  }

  function project(cam, p) {
    const dx = p.x - cam.x;
    const dy = p.y - cam.y;
    const dz = p.z - cam.z;
    const sy = Math.sin(cam.yaw);
    const cy = Math.cos(cam.yaw);
    const x1 = dx * cy - dz * sy;
    const z1 = -dx * sy - dz * cy;
    const y1 = dy;
    const sp = Math.sin(cam.pitch);
    const cp = Math.cos(cam.pitch);
    const y2 = y1 * cp - z1 * sp;
    const z2 = y1 * sp + z1 * cp;
    const sr = Math.sin(cam.roll);
    const cr = Math.cos(cam.roll);
    const x2 = x1 * cr - y2 * sr;
    const y3 = x1 * sr + y2 * cr;
    if (z2 < 0.6) return null;
    return {
      x: W / 2 + (cam.f * x2) / z2,
      y: H / 2 - (cam.f * y3) / z2,
      d: z2,
    };
  }

  // --- sky ----------------------------------------------------------------------
  function drawSky(cam, world, now) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, PAL.skyTop);
    g.addColorStop(0.45, PAL.skyMid);
    g.addColorStop(0.72, PAL.skyLow);
    g.addColorStop(0.85, PAL.horizon);
    g.addColorStop(1, '#1a1026');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Sun: low in the west, drawn where the camera looks at it.
    const sunDir = { x: -0.86, y: 0.1, z: 0.5 };
    const sunAt = {
      x: cam.x + sunDir.x * 700,
      y: cam.y + sunDir.y * 700,
      z: cam.z + sunDir.z * 700,
    };
    const s = project(cam, sunAt);
    if (s) {
      const rg = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, 150);
      rg.addColorStop(0, 'rgba(255, 220, 160, 0.95)');
      rg.addColorStop(0.18, PAL.sunGlow);
      rg.addColorStop(1, 'rgba(255, 140, 60, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(s.x - 150, s.y - 150, 300, 300);
      ctx.fillStyle = PAL.sun;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 26, 0, TAU);
      ctx.fill();
    }

    // Clouds: screen-space parallax, drifting slowly with time.
    ctx.save();
    for (const c of world.clouds) {
      const rel = wrapAngle(c.angle + now * c.speed - cam.yaw);
      if (Math.abs(rel) > 1.5) continue;
      const cx = W / 2 + (rel / 1.5) * (W * 0.62);
      const cy = H * (0.16 + c.height * 0.3);
      ctx.fillStyle = c.shade;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.ellipse(cx, cy, c.size, c.size * 0.22, 0, 0, TAU);
      ctx.ellipse(cx + c.size * 0.5, cy + 6, c.size * 0.6, c.size * 0.16, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Far skyline silhouette, parallaxed by heading.
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#1a1230';
    const off = wrapAngle(cam.yaw) * 260;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.62);
    for (let x = -40; x <= W + 40; x += 14) {
      const h = 14 + hash(Math.floor((x + off) / 14)) * 46;
      ctx.lineTo(x, H * 0.62 - h);
      ctx.lineTo(x + 14, H * 0.62 - h);
    }
    ctx.lineTo(W, H * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // --- ground, river, paths -------------------------------------------------------
  function quad(cam, pts, fill) {
    const ps = pts.map((p) => project(cam, p));
    if (ps.some((p) => p === null)) return;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(ps[0].x, ps[0].y);
    for (let i = 1; i < ps.length; i += 1) ctx.lineTo(ps[i].x, ps[i].y);
    ctx.closePath();
    ctx.fill();
  }

  // Ground, river, paths and stripes are drawn in small cells: one big quad
  // is skipped whole whenever any corner sits behind the camera, which would
  // leave sky showing through the floor whenever the drone turns around.
  function gridQuad(cam, x0, x1, z0, z1, y, fill, xStep, zStep) {
    for (let x = x0; x < x1; x += xStep) {
      for (let z = z0; z < z1; z += zStep) {
        quad(cam, [
          { x, y, z },
          { x: Math.min(x + xStep, x1), y, z },
          { x: Math.min(x + xStep, x1), y, z: Math.min(z + zStep, z1) },
          { x, y, z: Math.min(z + zStep, z1) },
        ], fill);
      }
    }
  }

  function drawGround(cam, world, now) {
    // Lawn, big and flat, with mowing stripes for a sense of speed.
    gridQuad(cam, -300, 300, -240, 240, 0, PAL.lawn, 60, 30);
    for (let x = -280; x < 280; x += 40) {
      gridQuad(cam, x, x + 20, 40, 240, 0.05, PAL.lawnDark, 20, 30);
    }
    // Riverside promenade and a park path.
    gridQuad(cam, -280, 280, 40, 52, 0.08, PAL.path, 60, 12);
    gridQuad(cam, -6, 6, 52, 230, 0.08, PAL.path, 12, 30);

    // The river, with a sun-glint streak and moving shimmer.
    gridQuad(cam, -280, 280, -40, 40, 0.15, PAL.river, 60, 20);
    for (let i = 0; i < 9; i += 1) {
      const x = -240 + i * 55 + Math.sin(now * 0.7 + i) * 8;
      const w = 6 + (i % 3) * 5;
      gridQuad(cam, x - w, x + w, -38, 38, 0.2, 'rgba(255, 154, 77, 0.16)', 12, 19);
    }
  }

  // --- world objects, painter-sorted ----------------------------------------------
  function drawWorld(cam, world, drone, now, showLabels) {
    const items = [];
    const push = (depth, fn) => {
      if (depth > 1.5 && depth < 700) items.push({ depth, fn });
    };

    // Gates: glowing rings in their own planes, next gate brightest.
    world.gates.forEach((gate, i) => {
      const depth = Math.hypot(gate.x - cam.x, gate.y - cam.y, gate.z - cam.z);
      push(depth, () => drawGate(cam, gate, i, drone, now, showLabels));
    });
    // Boost pads.
    world.pads.forEach((pad) => {
      const depth = Math.hypot(pad.x - cam.x, pad.y - cam.y, pad.z - cam.z);
      push(depth, () => drawPad(cam, pad, now));
    });
    // Trees.
    for (const t of world.trees) {
      const depth = Math.hypot(t.x - cam.x, 0 - cam.y, t.z - cam.z);
      if (depth > 320) continue;
      push(depth, () => drawTree(cam, t));
    }
    // Lamps.
    for (const l of world.lamps) {
      const depth = Math.hypot(l.x - cam.x, 0 - cam.y, l.z - cam.z);
      if (depth > 260) continue;
      push(depth, () => drawLamp(cam, l, now));
    }
    // Buoys.
    for (const b of world.buoys) {
      const depth = Math.hypot(b.x - cam.x, 0 - cam.y, b.z - cam.z);
      if (depth > 300) continue;
      push(depth, () => drawBuoy(cam, b, now));
    }
    // Buildings.
    for (const b of world.buildings) {
      const depth = Math.hypot(b.x - cam.x, b.h / 2 - cam.y, b.z - cam.z);
      if (depth > 600) continue;
      push(depth, () => drawBuilding(cam, b));
    }
    // Bridges.
    for (const br of world.bridges) {
      const depth = Math.hypot(br.x - cam.x, 13 - cam.y, 0 - cam.z);
      push(depth, () => drawBridge(cam, br));
    }

    items.sort((a, b) => b.depth - a.depth);
    for (const it of items) it.fn();
  }

  function drawGate(cam, gate, index, drone, now, showLabel) {
    const n = gate.normal;
    let u = { x: -n.z, y: 0, z: n.x };
    const ul = Math.hypot(u.x, u.y, u.z) || 1;
    u = { x: u.x / ul, y: 0, z: u.z / ul };
    const v = {
      x: n.y * u.z - n.z * u.y,
      y: n.z * u.x - n.x * u.z,
      z: n.x * u.y - n.y * u.x,
    };
    const isNext = drone && index === drone.gateIndex && !drone.finished;
    const pulse = 0.75 + 0.25 * Math.sin(now * 4);
    const pts = [];
    for (let i = 0; i <= 26; i += 1) {
      const t = (i / 26) * TAU;
      const p = {
        x: gate.x + (Math.cos(t) * u.x + Math.sin(t) * v.x) * gate.r,
        y: gate.y + (Math.cos(t) * u.y + Math.sin(t) * v.y) * gate.r,
        z: gate.z + (Math.cos(t) * u.z + Math.sin(t) * v.z) * gate.r,
      };
      const s = project(cam, p);
      if (!s) return;
      pts.push(s);
    }
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.shadowBlur = isNext ? 26 : 12;
    ctx.shadowColor = isNext ? PAL.gateNext : PAL.gate;
    ctx.strokeStyle = isNext ? PAL.gateNext : PAL.gate;
    ctx.globalAlpha = isNext ? pulse : 0.85;
    ctx.lineWidth = isNext ? 5 : 3.5;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.stroke();
    // Inner guide ring.
    ctx.globalAlpha = isNext ? 0.5 : 0.25;
    ctx.lineWidth = 1.5;
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Next-gate beacon: distance label above the ring (not on the title screen,
    // where it would sit under the game's name, and not while a message banner
    // is showing, where the two texts would collide).
    if (isNext && showLabel && !(drone && drone.messageTimer > 0)) {
      const top = project(cam, { x: gate.x, y: gate.y + gate.r + 3.5, z: gate.z });
      const dist = Math.hypot(gate.x - cam.x, gate.y - cam.y, gate.z - cam.z);
      if (top) {
        ctx.save();
        ctx.font = 'bold 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = PAL.gateNext;
        ctx.shadowColor = PAL.gateNext;
        ctx.shadowBlur = 10;
        ctx.fillText(`GATE ${index + 1} · ${Math.round(dist)}m`, top.x, top.y);
        ctx.restore();
      }
    }
  }

  function drawPad(cam, pad, now) {
    const pts = [];
    for (let i = 0; i <= 20; i += 1) {
      const t = (i / 20) * TAU;
      const s = project(cam, {
        x: pad.x + Math.cos(t) * pad.r,
        y: pad.y,
        z: pad.z + Math.sin(t) * pad.r,
      });
      if (!s) return;
      pts.push(s);
    }
    ctx.save();
    ctx.globalAlpha = 0.55 + 0.3 * Math.sin(now * 5);
    ctx.fillStyle = PAL.pad;
    ctx.shadowColor = PAL.pad;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawTree(cam, t) {
    const base = project(cam, { x: t.x, y: 0, z: t.z });
    const top = project(cam, { x: t.x + t.lean * t.h, y: t.h, z: t.z });
    if (!base || !top) return;
    const r = Math.max(2, (t.crown * cam.f) / Math.max(1, base.d));
    ctx.save();
    ctx.strokeStyle = PAL.trunk;
    ctx.lineWidth = Math.max(2.5, (0.7 * cam.f) / Math.max(1, base.d));
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    ctx.fillStyle = PAL.tree;
    ctx.beginPath();
    ctx.arc(top.x, top.y - r * 0.25, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = PAL.treeLight;
    ctx.beginPath();
    ctx.arc(top.x - r * 0.3, top.y - r * 0.55, r * 0.62, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawLamp(cam, l, now) {
    const base = project(cam, { x: l.x, y: 0, z: l.z });
    const top = project(cam, { x: l.x, y: l.h, z: l.z });
    if (!base || !top) return;
    ctx.save();
    ctx.strokeStyle = '#3a3348';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    ctx.fillStyle = '#ffe9b0';
    ctx.shadowColor = '#ffca6a';
    ctx.shadowBlur = 12 + 4 * Math.sin(now * 2 + l.x);
    ctx.beginPath();
    ctx.arc(top.x, top.y, 3.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawBuoy(cam, b, now) {
    const bob = Math.sin(now * 1.4 + b.phase) * 0.25;
    const base = project(cam, { x: b.x, y: 0.3 + bob, z: b.z });
    const top = project(cam, { x: b.x, y: 1.6 + bob, z: b.z });
    if (!base || !top) return;
    ctx.save();
    ctx.fillStyle = '#ff7a3c';
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(base.x - 4, base.y);
    ctx.lineTo(base.x + 4, base.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawBuilding(cam, b) {
    const hw = b.w / 2;
    const hd = b.d / 2;
    const corners = [
      { x: b.x - hw, y: 0, z: b.z - hd },
      { x: b.x + hw, y: 0, z: b.z - hd },
      { x: b.x + hw, y: 0, z: b.z + hd },
      { x: b.x - hw, y: 0, z: b.z + hd },
      { x: b.x - hw, y: b.h, z: b.z - hd },
      { x: b.x + hw, y: b.h, z: b.z - hd },
      { x: b.x + hw, y: b.h, z: b.z + hd },
      { x: b.x - hw, y: b.h, z: b.z + hd },
    ];
    // Faces: [bottom-left, bottom-right, top-right, top-left] by corner index.
    const faces = [
      [0, 1, 5, 4], // north
      [1, 2, 6, 5], // east
      [2, 3, 7, 6], // south
      [3, 0, 4, 7], // west
    ];
    const normals = [
      { x: 0, z: -1 },
      { x: 1, z: 0 },
      { x: 0, z: 1 },
      { x: -1, z: 0 },
    ];
    for (let f = 0; f < 4; f += 1) {
      const face = faces[f];
      const cx = (corners[face[0]].x + corners[face[2]].x) / 2;
      const cz = (corners[face[0]].z + corners[face[2]].z) / 2;
      const toCamX = cam.x - cx;
      const toCamZ = cam.z - cz;
      if (normals[f].x * toCamX + normals[f].z * toCamZ <= 0) continue;
      const pts = face.map((i) => project(cam, corners[i]));
      if (pts.some((p) => p === null)) continue;
      const lit = (hash(b.litSeed * 97 + f * 13) > 0.35);
      ctx.fillStyle = lit ? PAL.building : PAL.building;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 4; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();
      // Roof edge highlight.
      ctx.strokeStyle = 'rgba(255, 150, 80, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pts[3].x, pts[3].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.stroke();
      // Lit windows, bilinear across the face.
      const wPx = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const hPx = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y);
      if (wPx > 46 && hPx > 46) {
        for (let row = 0; row < b.floors; row += 1) {
          for (let col = 0; col < b.cols; col += 1) {
            const on = hash(b.litSeed * 1000 + row * 31 + col * 7 + f) > 0.45;
            if (!on) continue;
            const u = (col + 0.5) / b.cols;
            const v = (row + 0.5) / b.floors;
            const px = lerp(lerp(pts[0].x, pts[1].x, u), lerp(pts[3].x, pts[2].x, u), v);
            const py = lerp(lerp(pts[0].y, pts[1].y, u), lerp(pts[3].y, pts[2].y, u), v);
            ctx.fillStyle = PAL.windowLit;
            ctx.globalAlpha = 0.85;
            ctx.fillRect(px - 1.5, py - 2, 3, 4);
            ctx.globalAlpha = 1;
          }
        }
      }
    }
  }

  function drawBridge(cam, br) {
    // Deck top + fascia, then the arch over the river.
    quad(cam, [
      { x: br.x - br.halfWidth, y: br.deckY + 1, z: -45 },
      { x: br.x + br.halfWidth, y: br.deckY + 1, z: -45 },
      { x: br.x + br.halfWidth, y: br.deckY + 1, z: 45 },
      { x: br.x - br.halfWidth, y: br.deckY + 1, z: 45 },
    ], '#4a3f5e');
    quad(cam, [
      { x: br.x - br.halfWidth, y: br.deckY - 0.6, z: -45 },
      { x: br.x + br.halfWidth, y: br.deckY - 0.6, z: -45 },
      { x: br.x + br.halfWidth, y: br.deckY + 1, z: -45 },
      { x: br.x - br.halfWidth, y: br.deckY + 1, z: -45 },
    ], '#3a3049');
    // Arch ribs over the deck.
    ctx.save();
    ctx.strokeStyle = '#6a5478';
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 14; i += 1) {
        const t = i / 14;
        const z = -45 + t * 90;
        const y = br.deckY + 1 + Math.sin(t * Math.PI) * 11;
        const s = project(cam, { x: br.x + side * (br.halfWidth - 0.5), y, z });
        if (!s) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(s.x, s.y);
          started = true;
        } else ctx.lineTo(s.x, s.y);
      }
      ctx.stroke();
    }
    ctx.restore();
    // Pillars.
    for (const pz of [-br.pillarZ, br.pillarZ]) {
      quad(cam, [
        { x: br.x - 5, y: 0, z: pz - 1.5 },
        { x: br.x + 5, y: 0, z: pz - 1.5 },
        { x: br.x + 5, y: br.deckY, z: pz - 1.5 },
        { x: br.x - 5, y: br.deckY, z: pz - 1.5 },
      ], '#3a3049');
    }
  }

  // --- FPV camera feel ----------------------------------------------------------
  function drawSpeedLines(cam, drone, now) {
    const speed01 = clamp((drone.speed - 26) / 37, 0, 1);
    if (speed01 <= 0) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1.5;
    const n = Math.floor(6 + speed01 * 14);
    for (let i = 0; i < n; i += 1) {
      const a = hash(i * 3 + Math.floor(now * 24)) * TAU;
      const r0 = Math.min(W, H) * (0.34 + hash(i * 7 + 1) * 0.1);
      const len = 20 + speed01 * 90 * hash(i * 11 + 2);
      const x0 = W / 2 + Math.cos(a) * r0;
      const y0 = H / 2 + Math.sin(a) * r0;
      const x1 = W / 2 + Math.cos(a) * (r0 + len);
      const y1 = H / 2 + Math.sin(a) * (r0 + len);
      ctx.globalAlpha = 0.12 + speed01 * 0.3;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPropBlur(drone, now) {
    const a = 0.1 + clamp(drone.throttle, 0, 1) * 0.28;
    const spin = now * (30 + drone.throttle * 60);
    ctx.save();
    ctx.strokeStyle = 'rgba(20, 16, 28, 0.85)';
    ctx.lineWidth = 10;
    ctx.globalAlpha = a;
    // Front arms, bottom corners: the quad you are flying.
    const arm = (cx, cy, dir) => {
      ctx.beginPath();
      ctx.moveTo(W / 2 + dir * 60, H - 8);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(spin);
      ctx.fillStyle = 'rgba(220, 230, 255, 0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 52, 7, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 52, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(20, 16, 28, 0.9)';
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, TAU);
      ctx.fill();
    };
    arm(66, H - 64, -1);
    arm(W - 66, H - 64, 1);
    ctx.restore();
  }

  function drawFpvOverlay(drone) {
    ctx.save();
    ctx.strokeStyle = 'rgba(216, 255, 233, 0.75)';
    ctx.lineWidth = 2;
    const c = 26;
    const m = 18;
    // Corner brackets.
    const corner = (x, y, sx, sy) => {
      ctx.beginPath();
      ctx.moveTo(x + sx * c, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + sy * c);
      ctx.stroke();
    };
    corner(m, m, 1, 1);
    corner(W - m, m, -1, 1);
    corner(m, H - m, 1, -1);
    corner(W - m, H - m, -1, -1);
    // Crosshair.
    ctx.beginPath();
    ctx.moveTo(W / 2 - 12, H / 2);
    ctx.lineTo(W / 2 + 12, H / 2);
    ctx.moveTo(W / 2, H / 2 - 12);
    ctx.lineTo(W / 2, H / 2 + 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 4, 0, TAU);
    ctx.stroke();
    // REC dot + battery icon top-left corner of the frame.
    ctx.fillStyle = '#ff4d5e';
    ctx.beginPath();
    ctx.arc(W - m - 60, m + 8, 5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // --- HUD ----------------------------------------------------------------------
  function text(str, x, y, size, color, align, weight) {
    ctx.save();
    ctx.font = `${weight || 'bold'} ${size}px system-ui, sans-serif`;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = color || PAL.hud;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 4;
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  function bar(x, y, w, h, frac, color, bg) {
    ctx.save();
    ctx.fillStyle = bg || 'rgba(0,0,0,0.45)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
    ctx.strokeStyle = 'rgba(216,255,233,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.restore();
  }

  function drawHud(drone, now) {
    const kmh = Math.round(drone.speed * 3.6);
    const hdg = headingDeg(drone.yaw);

    // Top-left: speed.
    text(String(kmh), 24, 18, 46, PAL.hud);
    text('KM/H', 24, 66, 13, PAL.hudDim);
    bar(24, 88, 150, 8, drone.throttle, PAL.hudGold);
    text('THR', 24, 100, 11, PAL.hudDim);

    // Top-right: altitude + heading compass.
    const alt = Math.max(0, Math.round(drone.pos.y));
    text(`${alt} m`, W - 24, 18, 34, PAL.hud, 'right');
    text('ALT', W - 24, 54, 13, PAL.hudDim, 'right');
    // Compass strip.
    const dirs = [
      [0, 'N'],
      [45, 'NE'],
      [90, 'E'],
      [135, 'SE'],
      [180, 'S'],
      [225, 'SW'],
      [270, 'W'],
      [315, 'NW'],
    ];
    ctx.save();
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const stripY = 78;
    const stripW = 220;
    const stripX = W - 24 - stripW;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(stripX, stripY, stripW, 22);
    for (const [deg, label] of dirs) {
      let rel = deg - hdg;
      while (rel > 180) rel -= 360;
      while (rel < -180) rel += 360;
      if (Math.abs(rel) > 80) continue;
      const x = stripX + stripW / 2 + (rel / 80) * (stripW / 2);
      ctx.fillStyle = Math.abs(rel) < 6 ? PAL.hudGold : PAL.hudDim;
      ctx.fillText(label, x, stripY + 4);
    }
    ctx.fillStyle = PAL.hudGold;
    ctx.fillRect(stripX + stripW / 2 - 1, stripY - 3, 2, 8);
    text(`${String(Math.round(hdg)).padStart(3, '0')}°`, W - 24, 106, 15, PAL.hud, 'right');
    ctx.restore();

    // Top-centre: race clock, lap, gates, score.
    const lapLabel = drone.finished ? 'DONE' : `LAP ${Math.min(drone.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
    text(formatTime(drone.time * 1000), W / 2, 14, 34, PAL.hud, 'center');
    text(`${lapLabel}   ·   GATE ${drone.gateIndex + 1}/${GATES_PER_LAP}   ·   ${drone.gatesHit + drone.gatesMissed}/36`, W / 2, 52, 15, PAL.hudDim, 'center');
    text(`SCORE ${drone.score}`, W / 2, 74, 15, PAL.hudGold, 'center');

    // Bottom-left: battery + damage.
    const bx = 24;
    const by = H - 86;
    text('BATTERY', bx, by, 12, PAL.hudDim);
    const lowBat = drone.battery < 20 && Math.floor(now * 3) % 2 === 0;
    bar(bx, by + 18, 170, 12, drone.battery / 100, lowBat ? PAL.hudWarn : drone.battery < 45 ? PAL.hudGold : PAL.gateNext);
    text(`${Math.round(drone.battery)}%${drone.boosting ? ' · BOOST' : ''}`, bx + 178, by + 16, 13, lowBat ? PAL.hudWarn : PAL.hud);
    text('DAMAGE', bx, by + 38, 12, PAL.hudDim);
    bar(bx, by + 56, 170, 12, drone.damage / 100, PAL.hudWarn);
    text(`${Math.min(100, Math.round(drone.damage))}%`, bx + 178, by + 54, 13, PAL.hud);

    // Best lap, bottom-left above the bars.
    if (drone.bestLap !== null) {
      text(`BEST LAP ${formatTime(drone.bestLap * 1000)}`, bx, by - 24, 13, PAL.hudGold);
    }

    drawMinimap(drone);

    // Message banner.
    if (drone.messageTimer > 0 && drone.message) {
      ctx.save();
      ctx.globalAlpha = clamp(drone.messageTimer, 0, 1);
      text(drone.message, W / 2, H * 0.24, 24, PAL.hudGold, 'center');
      ctx.restore();
    }

    // Under a bridge deck: warn the pilot to stay low until clear.
    for (const br of BRIDGES) {
      const under =
        Math.abs(drone.pos.x - br.x) < br.halfWidth + 8 &&
        Math.abs(drone.pos.z) < 48 &&
        drone.pos.y < br.deckY + 2;
      if (under) {
        text('UNDER BRIDGE — STAY LOW', W / 2, H * 0.3, 18, PAL.hudWarn, 'center');
        break;
      }
    }

    // Next-gate arrow when the gate is off-screen.
    if (!drone.finished) {
      const gate = drone.world ? drone.world.gates[drone.gateIndex] : null;
      if (gate) {
        const bearing = Math.atan2(-(gate.x - drone.pos.x), -(gate.z - drone.pos.z));
        const rel = wrapAngle(bearing - drone.yaw);
        if (Math.abs(rel) > 0.5) {
          const ax = W / 2 + Math.sin(rel) * 150;
          const ay = H / 2 - 40;
          ctx.save();
          ctx.translate(clamp(ax, 60, W - 60), clamp(ay, 120, H - 160));
          ctx.rotate(rel > 0 ? 0.5 : -0.5);
          ctx.fillStyle = PAL.gateNext;
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.moveTo(0, -14);
          ctx.lineTo(12, 8);
          ctx.lineTo(-12, 8);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Crash flash.
    if (drone.flash > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 40, 60, ${drone.flash * 0.4})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  function drawMinimap(drone) {
    const mw = 168;
    const mh = 122;
    const mx = W - mw - 20;
    const my = H - mh - 20;
    const toMap = (x, z) => ({
      x: mx + ((x + 280) / 560) * mw,
      y: my + ((z + 240) / 480) * mh,
    });
    ctx.save();
    ctx.fillStyle = 'rgba(8, 8, 20, 0.72)';
    ctx.fillRect(mx - 6, my - 6, mw + 12, mh + 12);
    ctx.strokeStyle = 'rgba(216,255,233,0.4)';
    ctx.strokeRect(mx - 6.5, my - 6.5, mw + 12, mh + 12);
    // River band.
    const r0 = toMap(-280, -40);
    const r1 = toMap(280, 40);
    ctx.fillStyle = '#2c2a66';
    ctx.fillRect(r0.x, r0.y, r1.x - r0.x, r1.y - r0.y);
    // Park.
    ctx.fillStyle = '#1e4d2a';
    const p0 = toMap(-260, 40);
    const p1 = toMap(260, 230);
    ctx.fillRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
    // Gates.
    if (drone.world) {
      drone.world.gates.forEach((g, i) => {
        const p = toMap(g.x, g.z);
        const isNext = i === drone.gateIndex && !drone.finished;
        ctx.fillStyle = isNext ? PAL.gateNext : 'rgba(55, 242, 200, 0.5)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, isNext ? 4 : 2.5, 0, TAU);
        ctx.fill();
      });
    }
    // Drone arrow, rotated by heading.
    const d = toMap(drone.pos.x, drone.pos.z);
    ctx.translate(d.x, d.y);
    ctx.rotate(Math.PI - drone.yaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // --- vignette ------------------------------------------------------------------
  function drawVignette() {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(6,4,14,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // --- screens ----------------------------------------------------------------------
  function panel(x, y, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 8, 22, 0.82)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(55, 242, 200, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.restore();
  }

  function drawTitle(drone, bestLap, bestScore, now) {
    ctx.save();
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(10, 6, 24, 0.25)');
    g.addColorStop(1, 'rgba(10, 6, 24, 0.78)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    text('ROTOR RUSH', W / 2, H * 0.16, 84, PAL.gateNext, 'center');
    text('FPV DRONE GATE RACE', W / 2, H * 0.16 + 92, 22, PAL.hudGold, 'center');
    text('Riverside Park at dusk · 3 laps · 36 gates · fly under the bridges, mind the trees', W / 2, H * 0.16 + 126, 16, PAL.hud, 'center');

    const pw = 460;
    const px = W / 2 - pw / 2;
    const py = H * 0.42;
    panel(px, py, pw, 218);
    const lines = [
      ['MOUSE / ← →', 'steer · bank the quad'],
      ['MOUSE ↑ ↓ / ↑ ↓', 'climb · dive'],
      ['W / S', 'throttle up · down'],
      ['SHIFT', 'boost (drains battery)'],
      ['SPACE', 'airbrake'],
      ['P pause · R restart · M mute', ''],
    ];
    lines.forEach(([k, v], i) => {
      text(k, px + 24, py + 18 + i * 30, 15, PAL.hud);
      text(v, px + 210, py + 18 + i * 30, 15, PAL.hudDim);
    });
    text('Gates pay +100 (dead centre +150) · boost pads refill the battery', W / 2, py + 232, 14, PAL.hudDim, 'center');
    if (bestLap !== null) {
      text(`BEST LAP ${formatTime(bestLap)}   ·   BEST SCORE ${bestScore}`, W / 2, py + 258, 15, PAL.hudGold, 'center');
    }
    if (Math.floor(now * 1.4) % 2 === 0) {
      text('CLICK OR PRESS SPACE TO FLY', W / 2, H * 0.86, 22, PAL.hud, 'center');
    }
  }

  function drawCountdown(n) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 6, 20, 0.25)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    text(n === 0 ? 'GO!' : String(n), W / 2, H * 0.38, 120, n === 0 ? PAL.gateNext : PAL.hudGold, 'center');
    text('FLY THROUGH THE GREEN RINGS', W / 2, H * 0.38 + 130, 18, PAL.hud, 'center');
  }

  function drawPaused() {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 6, 20, 0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    text('PAUSED', W / 2, H * 0.4, 64, PAL.hud, 'center');
    text('P to resume · R to restart the race', W / 2, H * 0.4 + 80, 17, PAL.hudDim, 'center');
  }

  function drawResults(drone, bestLap, bestScore, isNewBest) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 6, 20, 0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    const title = drone.dnf ? 'DRONE DOWN' : 'RACE COMPLETE';
    text(title, W / 2, H * 0.12, 56, drone.dnf ? PAL.hudWarn : PAL.gateNext, 'center');
    const pw = 520;
    const px = W / 2 - pw / 2;
    const py = H * 0.28;
    panel(px, py, pw, 300);
    const rows = [
      ['TOTAL TIME', formatTime(drone.time * 1000)],
      ['BEST LAP', drone.bestLap === null ? '—' : formatTime(drone.bestLap * 1000)],
      ['LAP TIMES', drone.lapTimes.map((t) => formatTime(t * 1000)).join('  ·  ') || '—'],
      ['GATES', `${drone.gatesHit} hit · ${drone.gatesMissed} missed`],
      ['BOOST PADS', String(drone.padsHit)],
      ['CRASHES', String(drone.crashes)],
      ['SCORE', String(drone.score)],
    ];
    rows.forEach(([k, v], i) => {
      text(k, px + 26, py + 22 + i * 38, 16, PAL.hudDim);
      text(v, px + pw - 26, py + 22 + i * 38, 16, PAL.hud, 'right');
    });
    if (isNewBest) {
      text('NEW BEST LAP!', W / 2, py + 316, 20, PAL.hudGold, 'center');
    } else if (bestLap !== null) {
      text(`ALL-TIME BEST LAP ${formatTime(bestLap)} · BEST SCORE ${bestScore}`, W / 2, py + 316, 15, PAL.hudDim, 'center');
    }
    text('PRESS R TO FLY AGAIN', W / 2, H * 0.88, 20, PAL.hud, 'center');
  }

  // --- main draw ---------------------------------------------------------------------
  function draw(view) {
    resize();
    const { drone, world, now } = view;
    drone.world = world;
    const cam = makeCamera(drone, now);
    drawSky(cam, world, now);
    drawGround(cam, world, now);
    drawWorld(cam, world, drone, now, view.screen === 'race' || view.screen === 'countdown');
    drawSpeedLines(cam, drone, now);
    drawVignette();
    drawPropBlur(drone, now);
    drawFpvOverlay(drone);

    if (view.screen === 'title') {
      drawTitle(drone, view.bestLap, view.bestScore, now);
    } else if (view.screen === 'countdown') {
      drawHud(drone, now);
      drawCountdown(view.countdown);
    } else if (view.screen === 'race') {
      drawHud(drone, now);
    } else if (view.screen === 'paused') {
      drawHud(drone, now);
      drawPaused();
    } else if (view.screen === 'done') {
      drawHud(drone, now);
      drawResults(drone, view.bestLap, view.bestScore, view.isNewBest);
    }
  }

  return { draw, resize };
}
