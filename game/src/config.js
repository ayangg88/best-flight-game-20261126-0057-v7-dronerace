// ROTOR RUSH — FPV Drone Gate Race. Tuning, palette and the riverside course.
// Every number here is hand-picked for this game: a dusk FPV quadcopter race over
// a city riverside park. One lap is 12 gates; a race is 3 laps.

export const GAME_NAME = 'ROTOR RUSH';
export const GAME_SUB = 'FPV Drone Gate Race — Riverside Park at Dusk';
export const TOTAL_LAPS = 3;
export const GATES_PER_LAP = 12;

// --- flight model (metres, seconds) -----------------------------------------
export const PHYS = {
  maxSpeed: 42, // m/s at full throttle, no boost
  boostSpeed: 63, // m/s while boosting
  accel: 15, // m/s^2 towards target speed
  brakeAccel: 34, // m/s^2 when the airbrake is held
  climbSpeed: 10, // m/s vertical at full climb input
  yawBase: 1.15, // rad/s turn at low speed
  yawSpeed: 0.016, // extra rad/s per m/s of speed
  rollBank: 0.38, // radians of visual bank at full steer
  groundClearance: 1.6, // below this altitude you hit the ground or the river
  boostDrain: 9, // battery % per second while boosting
  idleDrain: 0.35, // battery % per second of flight
  gateBattery: 6, // battery % back for a clean gate
  padBattery: 30, // battery % back for a boost pad
  crashDamage: 12, // damage % per crash
  crashTime: 5, // seconds added per crash
  missTime: 4, // seconds added per missed gate
  gateScore: 100, // points per gate
  centreBonus: 50, // extra points for a dead-centre gate
};

// --- the course: 12 gates, one lap -----------------------------------------
// x east, z south, y up. The river runs east-west across z in [-40, 40];
// the park is south of it (z > 40), the skyline north (z < -60).
// Gate normals point along the racing line (prev gate -> next gate).
export const GATES = [
  { x: 0, y: 14, z: 150, r: 6 },
  { x: -32, y: 16, z: 92, r: 6 },
  { x: -56, y: 17, z: 32, r: 6 },
  { x: -40, y: 10, z: -18, r: 6 }, // under bridge A (deck at y 13)
  { x: 8, y: 22, z: -68, r: 6 },
  { x: 78, y: 30, z: -108, r: 6 },
  { x: 148, y: 24, z: -88, r: 6 },
  { x: 180, y: 10, z: -28, r: 6 }, // under bridge B (deck at y 13)
  { x: 162, y: 14, z: 42, r: 6 },
  { x: 112, y: 12, z: 118, r: 6 },
  { x: 52, y: 14, z: 168, r: 6 },
  { x: 2, y: 14, z: 186, r: 6 }, // start / finish straight
];

// Boost pads: low rings that refill the battery and grant free boost.
export const PADS = [
  { x: -54, y: 6, z: 62, r: 4 },
  { x: 118, y: 6, z: -12, r: 4 },
];

// Bridges crossing the river, decks at y 12.5..14.5. Fly under them.
export const BRIDGES = [
  { x: -40, halfWidth: 6, deckY: 13, pillarZ: 28 },
  { x: 180, halfWidth: 6, deckY: 13, pillarZ: 28 },
];

export const RIVER = { zMin: -40, zMax: 40, xMin: -280, xMax: 280 };
export const PARK = { zMin: 40, zMax: 230, xMin: -260, xMax: 260 };
export const CITY = { zMin: -230, zMax: -130 };

// --- dusk palette ------------------------------------------------------------
export const PAL = {
  skyTop: '#1c1440',
  skyMid: '#5b2760',
  skyLow: '#c94b4b',
  horizon: '#ff8a3d',
  sun: '#ffd9a0',
  sunGlow: 'rgba(255, 150, 60, 0.55)',
  lawn: '#1e4d2a',
  lawnDark: '#173d21',
  path: '#6b5a44',
  river: '#241f4e',
  riverLight: '#ff9a4d',
  building: '#241b33',
  buildingTop: '#33264a',
  windowLit: '#ffd27a',
  windowDark: '#3a2f52',
  tree: '#14301c',
  treeLight: '#1f4d2c',
  trunk: '#2c1f16',
  gate: '#37f2c8',
  gateNext: '#4dffd2',
  gatePassed: '#2b8f78',
  gateMissed: '#ff4d5e',
  pad: '#ffb02e',
  hud: '#d8ffe9',
  hudDim: '#8fd6b0',
  hudWarn: '#ff5d6c',
  hudGold: '#ffd27a',
};

export const BEST_LAP_KEY = 'rotor-rush-best-lap-ms';
export const BEST_SCORE_KEY = 'rotor-rush-best-score';
