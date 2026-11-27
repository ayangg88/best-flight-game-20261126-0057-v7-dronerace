// ROTOR RUSH — boot and the one loop. Fixed 1/60 s steps, five screens
// (title, countdown, race, paused, done), and an attract-mode autopilot
// flying the course behind the title. ?seed=N fixes the world; ?shot= stages
// a screenshot scene instead of running the loop and sets window.__shotReady.

import { BEST_LAP_KEY, BEST_SCORE_KEY } from './config.js';
import { createRandom } from './random.js';
import { buildWorld } from './course.js';
import {
  createDrone,
  stepDrone,
  EVENT_CRASH,
  EVENT_FINISH,
  EVENT_GATE,
  EVENT_LAP,
  EVENT_MISS,
  EVENT_PAD,
} from './drone.js';
import { createRenderer } from './render.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { autopilotControl, stageShot } from './shots.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = buildWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readNumber(key) {
  try {
    const v = Number.parseInt(window.localStorage.getItem(key) ?? '', 10);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}
function saveNumber(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Private windows: bests last this visit only.
  }
}

function runShot(name) {
  const staged = stageShot(name, world, () => createDrone(world));
  const drone = staged.drone;
  const isNewBest = staged.screen === 'done' && drone.bestLap !== null;
  let painted = 0;
  function paint() {
    renderer.draw({
      screen: staged.screen,
      drone,
      world,
      now: 12.5,
      countdown: 3,
      bestLap: drone.bestLap === null ? 42150 : Math.round(drone.bestLap * 1000),
      bestScore: 2840,
      isNewBest,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let drone = createDrone(world);
  let screen = 'title';
  let bestLap = readNumber(BEST_LAP_KEY);
  let bestScore = readNumber(BEST_SCORE_KEY) ?? 0;
  let isNewBest = false;
  let countdown = 3;
  let countdownTimer = 0;
  let last = performance.now();
  let accumulator = 0;
  let attract = createDrone(world);
  attract.throttle = 0.8;

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    drone = createDrone(world);
    isNewBest = false;
    countdown = 3;
    countdownTimer = 0;
    screen = 'countdown';
    audio.unlock();
    audio.count(false);
    announce('Race starting. Fly through the green rings.');
  }

  function finishRace() {
    screen = 'done';
    audio.finish();
    if (drone.bestLap !== null && (bestLap === null || drone.bestLap < bestLap)) {
      bestLap = drone.bestLap;
      isNewBest = true;
      saveNumber(BEST_LAP_KEY, Math.round(drone.bestLap * 1000));
    }
    if (drone.score > bestScore) {
      bestScore = drone.score;
      saveNumber(BEST_SCORE_KEY, drone.score);
    }
    announce(
      drone.dnf
        ? `Drone down. Score ${drone.score}.`
        : `Race complete in ${Math.round(drone.time)} seconds. Score ${drone.score}.`,
    );
  }

  function handleEvents(events) {
    if (events & EVENT_GATE) audio.gate();
    if (events & EVENT_MISS) audio.miss();
    if (events & EVENT_CRASH) audio.crash();
    if (events & EVENT_PAD) audio.pad();
    if (events & EVENT_LAP && !(events & EVENT_FINISH)) {
      audio.lap();
      drone.message = `LAP ${drone.lap - 1} DONE · ${drone.lapTimes[drone.lapTimes.length - 1].toFixed(1)}s`;
      drone.messageTimer = 2.4;
    }
    if (events & EVENT_FINISH) finishRace();
  }

  function readControl() {
    const s = input.steer();
    return {
      yaw: s.yaw,
      climb: s.climb,
      throttleUp: input.throttleUp,
      throttleDown: input.throttleDown,
      boost: input.boost,
      brake: input.brake,
    };
  }

  function step() {
    if (screen === 'title') {
      // Attract mode: the autopilot flies the course behind the title.
      const events = stepDrone(attract, world, autopilotControl(attract, world, false), STEP);
      if (events & EVENT_FINISH) {
        attract = createDrone(world);
        attract.throttle = 0.8;
      }
      return;
    }
    if (screen === 'countdown') {
      countdownTimer += STEP;
      const n = 3 - Math.floor(countdownTimer);
      if (n !== countdown) {
        countdown = n;
        if (n > 0) audio.count(false);
        else audio.count(true);
      }
      if (countdownTimer >= 3) {
        screen = 'race';
        announce('Go! Fly through the green rings.');
      }
      return;
    }
    if (screen !== 'race') return;
    const events = stepDrone(drone, world, readControl(), STEP);
    handleEvents(events);
    audio.update(
      Math.min(1, drone.speed / 63),
      drone.throttle,
      drone.boosting,
    );
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && screen !== 'title') {
      audio.unlock();
      startRace();
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === 'race') {
        screen = 'paused';
        audio.idle();
        announce('Paused.');
      } else if (screen === 'paused') {
        screen = 'race';
        announce('Racing.');
      }
      return;
    }
    if (actions & ACTION_CONFIRM) {
      if (screen === 'title') startRace();
      else if (screen === 'done') startRace();
      else if (screen === 'paused') screen = 'race';
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP) {
      step();
      accumulator -= STEP;
      if (screen === 'done') {
        accumulator = 0;
        break;
      }
    }
    const viewDrone = screen === 'title' ? attract : drone;
    renderer.draw({
      screen,
      drone: viewDrone,
      world,
      now: now / 1000,
      countdown,
      bestLap,
      bestScore,
      isNewBest,
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'race') {
      screen = 'paused';
      audio.idle();
      announce('Paused.');
    }
  });

  announce('Rotor Rush. FPV drone gate race. Click or press Space to fly.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
