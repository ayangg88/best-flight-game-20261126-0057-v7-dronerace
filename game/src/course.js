// The riverside park at dusk: gates with normals along the racing line, trees
// and lamps in the park, the skyline across the river, two bridges, buoys on the
// water and boost pads. Decorative placement is seeded; the gates never move.

import { BRIDGES, CITY, GATES, PADS, PARK, RIVER } from './config.js';

function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function norm(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}
function dist2d(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}
// Distance from a point to a segment, on the ground plane.
function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  return dist2d(px, pz, ax + t * dx, az + t * dz);
}

export function buildWorld(random) {
  // Gates face along the racing line: normal from the previous gate to the next.
  const gates = GATES.map((g, i) => {
    const prev = GATES[(i - 1 + GATES.length) % GATES.length];
    const next = GATES[(i + 1) % GATES.length];
    return { ...g, normal: norm(sub(next, prev)), passed: false, missed: false };
  });

  // Trees: park clusters, kept clear of the racing line (gate centres and the
  // segments between them) and the pads, so the drone never has to thread one.
  const trees = [];
  let guard = 0;
  while (trees.length < 90 && guard < 900) {
    guard += 1;
    const x = random.range(PARK.xMin + 10, PARK.xMax - 10);
    const z = random.range(PARK.zMin + 8, PARK.zMax - 10);
    let clear = true;
    for (const g of GATES) {
      if (dist2d(x, z, g.x, g.z) < 16) {
        clear = false;
        break;
      }
    }
    if (clear) {
      for (let i = 0; i < GATES.length; i += 1) {
        const a = GATES[i];
        const b = GATES[(i + 1) % GATES.length];
        if (distToSegment(x, z, a.x, a.z, b.x, b.z) < 13) {
          clear = false;
          break;
        }
      }
    }
    for (const p of PADS) {
      if (dist2d(x, z, p.x, p.z) < 10) clear = false;
    }
    if (!clear) continue;
    trees.push({
      x,
      z,
      h: random.range(6, 11),
      crown: random.range(2.2, 4.2),
      lean: random.range(-0.12, 0.12),
    });
  }

  // Lamps along the riverside promenade and the park paths.
  const lamps = [];
  for (let x = -240; x <= 240; x += 24) {
    lamps.push({ x, z: 48, h: 5 });
    if (x % 48 === 0) lamps.push({ x, z: 120, h: 5 });
  }

  // Skyline: rows of towers across the river, with lit windows.
  const buildings = [];
  for (let x = -250; x <= 250; x += 26) {
    const jitter = random.range(-7, 7);
    const h = random.range(18, 58);
    buildings.push({
      x: x + jitter,
      z: random.range(CITY.zMin + 6, CITY.zMax - 6),
      w: random.range(14, 22),
      d: random.range(14, 20),
      h,
      floors: Math.max(4, Math.floor(h / 3.4)),
      cols: 5,
      litSeed: random.next(),
    });
    if (random.next() < 0.4) {
      buildings.push({
        x: x + jitter + 12,
        z: random.range(CITY.zMin + 6, CITY.zMax - 6),
        w: random.range(10, 15),
        d: random.range(10, 15),
        h: random.range(10, 22),
        floors: 4,
        cols: 4,
        litSeed: random.next(),
      });
    }
  }
  // Two landmark towers flanking the course.
  buildings.push({ x: -210, z: -120, w: 26, d: 26, h: 74, floors: 20, cols: 6, litSeed: 0.31 });
  buildings.push({ x: 235, z: -118, w: 24, d: 24, h: 66, floors: 18, cols: 6, litSeed: 0.77 });

  // Buoys bobbing on the river, marking the channel.
  const buoys = [];
  for (let x = -240; x <= 240; x += 40) {
    buoys.push({ x: x + random.range(-6, 6), z: random.range(-18, 18), phase: random.range(0, 6.28) });
  }

  // Clouds drift slowly across the dusk sky.
  const clouds = [];
  for (let i = 0; i < 14; i += 1) {
    clouds.push({
      angle: random.range(0, Math.PI * 2),
      height: random.range(0.12, 0.5),
      size: random.range(60, 190),
      speed: random.range(0.002, 0.008),
      shade: random.pick(['#7a4a72', '#8a5570', '#5d3a68']),
    });
  }

  return {
    gates,
    trees,
    lamps,
    buildings,
    buoys,
    clouds,
    pads: PADS.map((p) => ({ ...p, cooldown: 0 })),
    bridges: BRIDGES.map((b) => ({ ...b })),
  };
}

export function inRiver(x, z) {
  return x > RIVER.xMin && x < RIVER.xMax && z > RIVER.zMin && z < RIVER.zMax;
}

// What the drone hits at this position, or null when the air is clear.
// Trees are cylinders, buildings are boxes, bridge decks and pillars are boxes.
export function hitObstacle(world, x, y, z) {
  if (y < 1.6) return inRiver(x, z) ? 'river' : 'ground';
  for (const t of world.trees) {
    if (y < t.h + 1 && dist2d(x, z, t.x, t.z) < 1.6) return 'tree';
  }
  for (const b of world.buildings) {
    if (
      y < b.h &&
      Math.abs(x - b.x) < b.w / 2 + 0.6 &&
      Math.abs(z - b.z) < b.d / 2 + 0.6
    ) {
      return 'building';
    }
  }
  for (const br of world.bridges) {
    if (Math.abs(x - br.x) < br.halfWidth + 0.5 && z > -45 && z < 45) {
      if (y > br.deckY - 0.6 && y < br.deckY + 1.6) return 'bridge';
      for (const pz of [-br.pillarZ, br.pillarZ]) {
        if (dist2d(x, z, br.x - 4, pz) < 1.4 || dist2d(x, z, br.x + 4, pz) < 1.4) return 'pillar';
      }
    }
  }
  return null;
}

// Signed distance from a point to a gate's plane, and the radial distance
// from the gate centre measured inside that plane.
export function gateMetrics(gate, p) {
  const dx = p.x - gate.x;
  const dy = p.y - gate.y;
  const dz = p.z - gate.z;
  const along = dx * gate.normal.x + dy * gate.normal.y + dz * gate.normal.z;
  const radial = Math.sqrt(
    Math.max(0, dx * dx + dy * dy + dz * dz - along * along),
  );
  return { along, radial };
}
