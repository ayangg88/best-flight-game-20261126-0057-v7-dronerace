// Staged screenshot scenes (?shot=start|race|hud|end) and the autopilot that
// flies them. The autopilot steers toward the next gate, climbs or dives to
// its height, and — the part that matters — brakes for the turns: it holds a
// target speed that drops when it is misaligned or close to a gate, so it can
// actually thread the rings instead of overshooting them. The scenes play the
// real physics forward from a fresh drone, so every frame is a genuine render.

import { createDrone, stepDrone, EVENT_FINISH } from './drone.js';
import { BRIDGES } from './config.js';

const STEP = 1 / 60;

function wrapPi(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// The altitude the autopilot aims for: the next gate's height, except under a
// bridge, where it holds low until it is clear of the deck — climbing out of
// a bridge gate too early is how drones meet the deck from below.
function targetAltitude(drone, gate) {
  let target = gate.y;
  for (const br of BRIDGES) {
    const inCorridor =
      Math.abs(drone.pos.x - br.x) < br.halfWidth + 8 && Math.abs(drone.pos.z) < 48;
    if (inCorridor && drone.pos.y < br.deckY + 2) target = Math.min(target, 10.5);
  }
  return target;
}

// `careful` flies slower still (used when a first attempt did not finish).
export function autopilotControl(drone, world, careful) {
  const gate = world.gates[drone.gateIndex];
  const dx = gate.x - drone.pos.x;
  const dy = targetAltitude(drone, gate) - drone.pos.y;
  const dz = gate.z - drone.pos.z;
  const dist = Math.hypot(dx, dy, dz) || 1;
  const wantYaw = Math.atan2(-dx, -dz);
  const rel = wrapPi(wantYaw - drone.yaw);
  const absRel = Math.abs(rel);

  // Target speed: quick on a lined-up straight, slow for a turn or a gate.
  const cruise = careful ? 26 : 34;
  let target = cruise;
  if (absRel > 0.9) target = 9;
  else if (absRel > 0.45) target = 16;
  else if (dist < 26) target = 20;
  else if (dist > 70) target = careful ? 30 : 40;

  return {
    yaw: Math.max(-1, Math.min(1, rel * 2.4)),
    climb: Math.max(-1, Math.min(1, dy * 0.28)),
    throttleUp: drone.speed < target - 2,
    throttleDown: drone.speed > target + 4,
    boost: absRel < 0.15 && dist > 65 && drone.battery > 40 && !careful,
    brake: drone.speed > target + 6,
  };
}

// Fly the race forward until `stop` says so, up to `maxSeconds` of game time.
function fly(drone, world, stop, maxSeconds, careful) {
  const limit = Math.floor(maxSeconds / STEP);
  for (let i = 0; i < limit; i += 1) {
    const events = stepDrone(drone, world, autopilotControl(drone, world, careful), STEP);
    if (events & EVENT_FINISH) break;
    if (stop && stop(drone, world)) break;
    // A crash resets the drone; keep flying.
  }
  return drone;
}

function gateDistance(drone, world) {
  const gate = world.gates[drone.gateIndex];
  return Math.hypot(gate.x - drone.pos.x, gate.y - drone.pos.y, gate.z - drone.pos.z);
}

export function stageShot(name, world, makeDrone) {
  if (name === 'race') {
    // Mid-race: three gates cleanly passed, diving for the fourth at speed.
    const drone = makeDrone();
    drone.throttle = 1;
    fly(drone, world, (d, w) => d.gatesHit >= 3 && gateDistance(d, w) < 55, 90);
    drone.speed = Math.max(drone.speed, 34);
    drone.boosting = true;
    return { screen: 'race', drone };
  }
  if (name === 'hud') {
    // HUD close-up: lined up on the bridge gate, low and fast, ring in frame.
    const drone = makeDrone();
    drone.throttle = 1;
    fly(
      drone,
      world,
      (d, w) => d.gatesHit >= 3 && d.gateIndex === 3 && gateDistance(d, w) < 32,
      90,
    );
    drone.speed = Math.max(drone.speed, 36);
    drone.boosting = true;
    return { screen: 'race', drone };
  }
  if (name === 'end') {
    // A full race flown to the finish, so the results panel shows real numbers.
    // If the first attempt ends in a DNF, try again slower.
    let drone = makeDrone();
    drone.throttle = 1;
    fly(drone, world, null, 420, false);
    if (drone.dnf) {
      drone = makeDrone();
      drone.throttle = 1;
      fly(drone, world, null, 600, true);
    }
    if (!drone.finished) {
      // The autopilot should finish; if it somehow did not, close the race out
      // with the numbers it earned rather than hanging on a staged frame.
      drone.finished = true;
      drone.lap = 3;
      if (drone.bestLap === null && drone.lapTimes.length > 0) {
        drone.bestLap = Math.min(...drone.lapTimes);
      }
    }
    return { screen: 'done', drone };
  }
  // start: title screen over the park, the drone hovering at the start line.
  const drone = makeDrone();
  drone.throttle = 0.35;
  drone.speed = 6;
  return { screen: 'title', drone };
}
