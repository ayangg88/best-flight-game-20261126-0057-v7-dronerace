# ROTOR RUSH — FPV Drone Gate Race

![bounty](https://make.fun/badge/best-flight-game-20261126-0057.svg)
![reward](https://make.fun/badge/best-flight-game-20261126-0057/ayangg88/best-flight-game-20261126-0057-v7-dronerace/reward.svg)

An entry for [best-flight-game-20261126-0057](https://make.fun/bounty/best-flight-game-20261126-0057) — "Make the best flight game".

Referral code: `ye9vf8mj`

## The game

You **are** the drone. ROTOR RUSH is a first-person-view quadcopter gate race
at dusk over a city riverside park: the camera is the drone's own, so you
tilt to accelerate, bank into the turns, watch the props blur at the corners
of the frame, and thread glowing rings over the river, under two bridges,
past the trees and the lit skyline.

- **3 laps, 36 gates.** Each gate pays +100 points, up to +150 for a dead-centre
  pass. A missed gate costs +4s; clipping a gate frame, a tree, a building or
  the river costs a crash — reset to the last gate, +5s, +12% damage.
- **Battery is a decision.** Boost (Shift) is fast and drains the battery;
  clean gates top it up a little and glowing boost pads refill 30% and throw
  you forward. Run it dry and your top speed is capped.
- **Damage is a decision too.** At 100% damage the drone is down and the race
  is over. Clean gates repair a little.
- **Full FPV HUD:** speed, altitude and a moving heading compass, lap and gate
  counters, race clock, split times, battery and damage bars, and a live
  mini course map with the next gate lit. Best lap and best score are saved
  between visits.
- **Synthesised sound, no audio files:** prop hum that follows the throttle,
  wind that rises with speed, gate chimes, boost whooshes and crash thuds.
- **Attract mode:** the title screen flies the course by itself.

## How to fly

| Input | Does |
|---|---|
| Mouse (move) / ← → | steer, bank the quad |
| Mouse ↑ ↓ / ↑ ↓ | climb, dive |
| W / S | throttle up, down |
| Shift | boost (drains battery) |
| Space | airbrake |
| P | pause · R restart · M mute |

## Play it

Serve `game/` with any static server and open `index.html` in desktop
Chrome — the game makes no network request at all:

```sh
node serve.ts
# open http://localhost:8080
```

`?seed=N` fixes the world (trees, buildings, clouds). `?shot=start|race|hud|end`
stages a screenshot scene of the real game running.

## How it is built

Plain static files, no build step, no library: a hand-rolled pinhole 3D
projection on one canvas, procedural dusk art (skyline, river, park, bridges,
gates), and a small fixed-step flight model split into files by job —
`config.js` (tuning and the course), `course.js` (world and collisions),
`drone.js` (physics, gates, laps, scoring), `render.js` (projection, world,
FPV feel, HUD, screens), `input.js`, `audio.js`, `shots.js`, `main.js`.

## License

MIT — see [LICENSE](LICENSE).
