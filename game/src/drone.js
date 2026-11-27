// The drone itself: FPV quadcopter physics (tilt to accelerate, bank to turn),
// gate passes and misses, crashes and resets, laps, battery and damage, score.
// Pure logic — no drawing here — so the screenshot autopilot can drive it too.

import {
  GATES_PER_LAP,
  PHYS,
  TOTAL_LAPS,
} from './config.js';
import { gateMetrics, hitObstacle } from './course.js';

export const EVENT_NONE = 0;
export const EVENT_GATE = 1;
export const EVENT_MISS = 2;
export const EVENT_CRASH = 4;
export const EVENT_LAP = 8;
export const EVENT_FINISH = 16;
export const EVENT_PAD = 32;
export const EVENT_DNF = 64;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createDrone(world) {
  const start = world.gates[0];
  return {
    pos: { x: start.x, y: start.y, z: start.z + 26 },
    yaw: 0, // 0 = facing north (-z), the racing direction at the start
    pitch: 0,
    roll: 0,
    speed: 0,
    vy: 0,
    throttle: 0,
    boosting: false,
    battery: 100,
    damage: 0,
    lap: 1,
    gateIndex: 0,
    gatesHit: 0,
    gatesMissed: 0,
    padsHit: 0,
    crashes: 0,
    score: 0,
    time: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    finished: false,
    dnf: false,
    resetTimer: 0,
    lastGatePos: { ...start },
    lastGateYaw: 0,
    message: '',
    messageTimer: 0,
    flash: 0,
    padCooldowns: world.pads.map(() => 0),
  };
}

function resetToLastGate(drone, world) {
  const g = world.gates[drone.gateIndex];
  const back = g.normal;
  drone.pos.x = drone.lastGatePos.x - back.x * 12;
  drone.pos.y = drone.lastGatePos.y;
  drone.pos.z = drone.lastGatePos.z - back.z * 12;
  drone.yaw = Math.atan2(-back.x, -back.z);
  drone.pitch = 0;
  drone.roll = 0;
  drone.speed = 6;
  drone.vy = 0;
  drone.resetTimer = 1.1;
}

function advanceGate(drone, world) {
  drone.gateIndex += 1;
  if (drone.gateIndex >= GATES_PER_LAP) {
    drone.gateIndex = 0;
    const lapTime = drone.time - drone.lapStart;
    drone.lapTimes.push(lapTime);
    if (drone.bestLap === null || lapTime < drone.bestLap) drone.bestLap = lapTime;
    drone.lap += 1;
    drone.lapStart = drone.time;
    if (drone.lap > TOTAL_LAPS) {
      drone.finished = true;
      return EVENT_LAP | EVENT_FINISH;
    }
    return EVENT_LAP;
  }
  return EVENT_NONE;
}

function crash(drone, world, what) {
  drone.crashes += 1;
  drone.damage = Math.min(100, drone.damage + PHYS.crashDamage);
  drone.time += PHYS.crashTime;
  drone.battery = Math.max(0, drone.battery - 8);
  drone.flash = 1;
  drone.message = `CRASH — ${what.toUpperCase()} · +${PHYS.crashTime}s`;
  drone.messageTimer = 2.2;
  if (drone.damage >= 100) {
    drone.dnf = true;
    drone.finished = true;
    return EVENT_CRASH | EVENT_DNF;
  }
  resetToLastGate(drone, world);
  return EVENT_CRASH;
}

// One fixed step. `ctl` is { yaw, climb, throttleUp, throttleDown, boost, brake }.
// Returns an event bitmask. The caller plays sounds and banners from it.
export function stepDrone(drone, world, ctl, dt) {
  let events = EVENT_NONE;
  if (drone.finished) return events;

  if (drone.resetTimer > 0) {
    drone.resetTimer -= dt;
    drone.flash = Math.max(0, drone.flash - dt * 1.4);
    drone.messageTimer = Math.max(0, drone.messageTimer - dt);
    return events;
  }
  drone.flash = Math.max(0, drone.flash - dt * 1.4);
  drone.messageTimer = Math.max(0, drone.messageTimer - dt);
  drone.time += dt;

  // --- steering -------------------------------------------------------------
  const yawRate = (PHYS.yawBase + PHYS.yawSpeed * drone.speed) * ctl.yaw;
  drone.yaw += yawRate * dt;
  const targetRoll = -ctl.yaw * PHYS.rollBank - yawRate * 0.06;
  drone.roll = lerp(drone.roll, targetRoll, Math.min(1, dt * 7));
  const targetPitch = ctl.climb * 0.16;
  drone.pitch = lerp(drone.pitch, targetPitch, Math.min(1, dt * 5));

  // --- throttle ---------------------------------------------------------------
  if (ctl.throttleUp) drone.throttle = Math.min(1, drone.throttle + dt * 1.6);
  else if (ctl.throttleDown) drone.throttle = Math.max(0, drone.throttle - dt * 2.2);
  else drone.throttle = Math.max(0.12, drone.throttle - dt * 0.25);
  drone.boosting = ctl.boost && drone.battery > 0 && drone.throttle > 0.5;
  if (drone.boosting) drone.battery = Math.max(0, drone.battery - PHYS.boostDrain * dt);
  else drone.battery = Math.max(0, drone.battery - PHYS.idleDrain * dt);

  let targetSpeed = drone.throttle * (drone.boosting ? PHYS.boostSpeed : PHYS.maxSpeed);
  if (drone.battery <= 0) targetSpeed = Math.min(targetSpeed, PHYS.maxSpeed * 0.55);
  const accel = ctl.brake ? PHYS.brakeAccel : PHYS.accel;
  if (drone.speed < targetSpeed) drone.speed = Math.min(targetSpeed, drone.speed + accel * dt);
  else drone.speed = Math.max(targetSpeed, drone.speed - accel * 1.4 * dt);

  // --- vertical ----------------------------------------------------------------
  const targetVy = ctl.climb * PHYS.climbSpeed;
  drone.vy = lerp(drone.vy, targetVy, Math.min(1, dt * 4));

  // --- integrate ---------------------------------------------------------------
  const sin = Math.sin(drone.yaw);
  const cos = Math.cos(drone.yaw);
  const prev = { ...drone.pos };
  drone.pos.x += -sin * drone.speed * dt;
  drone.pos.z += -cos * drone.speed * dt;
  drone.pos.y += drone.vy * dt;
  if (drone.pos.y > 90) {
    drone.pos.y = 90;
    drone.vy = Math.min(0, drone.vy);
  }

  // --- boost pads ---------------------------------------------------------------
  world.pads.forEach((pad, i) => {
    if (drone.padCooldowns[i] > 0) drone.padCooldowns[i] -= dt;
    const dx = drone.pos.x - pad.x;
    const dy = drone.pos.y - pad.y;
    const dz = drone.pos.z - pad.z;
    if (drone.padCooldowns[i] <= 0 && dx * dx + dy * dy + dz * dz < pad.r * pad.r * 1.4) {
      drone.padCooldowns[i] = 8;
      drone.padsHit += 1;
      drone.battery = Math.min(100, drone.battery + PHYS.padBattery);
      drone.throttle = 1;
      drone.speed = Math.min(PHYS.boostSpeed, drone.speed + 14);
      drone.score += 25;
      drone.message = 'BOOST PAD · +30% battery';
      drone.messageTimer = 1.6;
      events |= EVENT_PAD;
    }
  });

  // --- target gate ---------------------------------------------------------------
  // The gate's normal points along the racing line (previous gate -> next
  // gate), so the drone is on the approach side while `along` is negative and
  // crosses to positive as it flies through the ring's plane.
  const gate = world.gates[drone.gateIndex];
  const before = gateMetrics(gate, prev);
  const after = gateMetrics(gate, drone.pos);
  if (before.along < 0 && after.along >= 0) {
    if (after.radial <= gate.r * 0.95) {
      const centre = 1 - after.radial / gate.r;
      const bonus = Math.round(PHYS.centreBonus * centre);
      drone.score += PHYS.gateScore + bonus;
      drone.gatesHit += 1;
      drone.battery = Math.min(100, drone.battery + PHYS.gateBattery);
      drone.damage = Math.max(0, drone.damage - 4);
      drone.lastGatePos = { x: gate.x, y: gate.y, z: gate.z };
      drone.lastGateYaw = Math.atan2(-gate.normal.x, -gate.normal.z);
      drone.message = bonus > 35 ? `GATE · DEAD CENTRE +${PHYS.gateScore + bonus}` : `GATE +${PHYS.gateScore + bonus}`;
      drone.messageTimer = 1.4;
      events |= EVENT_GATE | advanceGate(drone, world);
    } else if (after.radial <= gate.r + 1.6) {
      events |= crash(drone, world, 'gate frame');
    } else {
      drone.gatesMissed += 1;
      drone.time += PHYS.missTime;
      drone.message = `MISSED GATE · +${PHYS.missTime}s`;
      drone.messageTimer = 2;
      events |= EVENT_MISS | advanceGate(drone, world);
    }
  }

  // --- obstacles ---------------------------------------------------------------
  if (!drone.finished) {
    const hit = hitObstacle(world, drone.pos.x, drone.pos.y, drone.pos.z);
    if (hit) events |= crash(drone, world, hit);
  }

  return events;
}

export function formatTime(ms) {
  if (ms === null || ms === undefined) return '--:--.---';
  const total = Math.max(0, ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const frac = Math.floor(total % 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(frac).padStart(3, '0')}`;
}

export function headingDeg(yaw) {
  // 0 = north (-z). Returns compass degrees, 0..359.
  const deg = ((-yaw * 180) / Math.PI) % 360;
  return (deg + 360) % 360;
}
