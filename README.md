# Two zombie worlds, one repo

A top-down 2D shooter and a first-person 3D blood world. Vanilla JavaScript, no build step.

| World | What it is | Where |
|---|---|---|
| **CRUOR** | 3D first-person survival on a blood-drowned plain | [`worlds/cruor/`](worlds/cruor/) |
| **BLOODSHOOTER** | 2D top-down canvas shooter, zero dependencies | [`worlds/bloodshooter/`](worlds/bloodshooter/) |

## Play

```bash
npm start          # or: python3 -m http.server 8080
# world picker:  http://localhost:8080/
# 3D world:      http://localhost:8080/worlds/cruor/
# 2D world:      http://localhost:8080/worlds/bloodshooter/
```

No build step, no install. Any static file server works. The root page is just a
picker — open the world you want directly if you prefer.

---

# CRUOR — The Blood Plain (3D)

**CRUOR** is Latin for *gore, blood that has been shed*. It is an original name for the 3D world, and the whole world is built on that language: a flat of wet crimson under a moon that will not set, ringed by dead stone and blood-obelisks.

### Controls

| Input | Action |
|---|---|
| `W A S D` / arrows | Move |
| Mouse | Look (click the view to capture the pointer) |
| Left click | Fire |
| `R` | Reload |
| `Shift` | Sprint |
| `Space` | Dash |
| `1` `2` `3` | **SANGUIS** pistol / **CRUENTUS** scattergun / **HAEMA** rifle |
| `P` / `Esc` | Pause |

### What's in the 3D world

- **Procedural world** — crimson sky dome, blood moon, a wet additive sheen on the flat, standing stones, glowing blood-obelisks, dead trees, scattered bone rubble and a glowing ring marking the arena.
- **Above-the-shoulder viewmodel** — a weapon held in view with sway, bob and recoil; each gun reshapes it.
- **True 3D shooting** — rounds are tracers with swept cylinder collision so they cannot tunnel through a thin runner between frames, and headshots land on the head, not the body column.
- **Gore in 3D** — blood droplets that arc, bounce and settle, plus additive blood pools that stain the plain and fade over time.
- **Three zombie types** — walkers, fast runners, and brutes built from primitives, shambling with swinging arms and toppling when they die.
- **Waves, pickups, HUD** — same progression as the 2D world: scaling waves, medkits, ammo, weapon drops, dash, pause, game-over stats.
- **Synthesized audio** — all sound generated with WebAudio.

### 3D layout

```
worlds/cruor/
  index.html                 Screen markup + HUD
  css/style.css              Menus, HUD, crosshair, touch controls
  js/config.js               Every 3D balance number
  js/main.js                 Renderer, loop, waves, weapons, HUD
  js/world.js                Procedural scene: sky, ground, stones, trees, ring
  js/gore.js                 Blood droplets + additive ground pools
  js/player.js               Movement, look, dash, viewmodel, recoil
  js/zombie.js               Zombie construction, AI, damage, death
  js/bullet.js               Tracers + swept collision + headshots
  js/pickups.js              Medkits, ammo, weapon drops
  js/input.js                Pointer lock, keyboard, touch look/fire
  js/audio.js                WebAudio sound effects
  js/utils.js                Math + 3D helpers
  vendor/three/              three.js r188 (MIT), vendored so it runs offline
```

Three.js is vendored locally, so the 3D world needs no network at runtime.

---

# BLOODSHOOTER — Zombie Outbreak (2D)

A bloody top-down zombie survival shooter. Vanilla JavaScript + Canvas, **zero dependencies**, runs straight in the browser.

![MIT](https://img.shields.io/badge/license-MIT-c1121f)

## Controls

| Input | Action |
|---|---|
| `W A S D` / arrows | Move |
| Mouse | Aim |
| Left click | Shoot |
| `R` | Reload |
| `Shift` | Sprint |
| `Space` | Dash (short invulnerable-ish burst) |
| `1` `2` `3` | Pistol / Shotgun / Rifle (once picked up) |
| `P` / `Esc` | Pause |

Touch: left stick moves, right stick aims + fires, plus a FIRE button.

## Features

- **Three weapons** — pistol (steady), shotgun (7 pellets, close range), rifle (full-auto).
- **Three zombie types** — walkers, fast runners, tanky brutes that drop medkits/weapons.
- **Headshots** — hit the head and you deal 2× damage and score bonus points.
- **Gore** — blood particle bursts on every hit, and persistent blood decals that stain the street and slowly fade.
- **Endless waves** — each wave spawns more zombies, and the chance of a brute rises every wave (runners keep a flat chance from `CONFIG.wave.runnerChance`).
- **Juice** — screen shake, damage vignette, muzzle flashes, reload bar, hit flash.
- **Pickups** — medkits, ammo, and new weapons dropped by dead zombies.
- **Synthesized audio** — all gunshots, groans, and pickups generated in the browser via WebAudio. No audio files.
- **Stats** — wave, score, kills, accuracy and survival time on the game-over screen.

## Project layout

```
worlds/bloodshooter/
  index.html          Screen markup + HUD
  css/style.css       All styling (menus, HUD, touch sticks)
  js/config.js        Every balance number in one place
  js/main.js          Game loop, waves, input wiring, render, HUD
  js/player.js        Movement, dash, aiming, health
  js/zombie.js        AI chase, attack, damage, rendering
  js/bullet.js        Projectiles + hit / headshot detection
  js/particles.js     Blood particles + persistent blood decals
  js/pickups.js       Medkits, ammo and weapon drops
  js/audio.js         WebAudio synthesized sound effects
  js/input.js         Keyboard, mouse and touch input
  js/utils.js         Small math/format helpers

tests/                Node test runner suites (2D + 3D)
index.html            World picker at the repo root
```

## Tuning

All gameplay numbers live in `js/config.js`: weapon damage/fire rate/magazine, zombie HP/speed/damage, wave growth curves, and the max blood particle/decal caps.

## Testing

```bash
npm test
```

- `tests/bloodshooter.test.mjs` — damage math, headshot detection, swept bullet collision, particle caps, player health, zombie melee cooldown, config sourcing, utils.
- `tests/bloodshooter.runtime.test.mjs` — boots the real `worlds/bloodshooter/js/main.js` against a tiny hand-rolled DOM stub and drives the actual game loop: start, wave 1, firing, shotgun pellet spread, reload, holstered-weapon cooldowns, kill/score/blood, game over, restart, pause and touch-control activation.
- `tests/cruor.test.mjs` — the 3D world, headless: swept cylinder collision, headshot vs body detection, bullets passing overhead, zombie AI and melee cooldown, gore caps and cleanup, player move/dash/heal/death, arena clamping, aim spread, pickups, plus static guards that every DOM id the 3D game touches exists in its HTML and every `THREE.*` API it references exists in the vendored build.

43 tests, all green on Node 20 and 22.

## Debug hook

Append `?debug=1` to the URL to expose `window.__game`:

| Helper | Purpose |
|---|---|
| `snapshot()` | live state: wave, score, kills, weapon, ammo, player, zombies, blood counts |
| `spawnAt(x, y, type)` | drop a zombie of `walker` / `runner` / `brute` at a world position |
| `restart()` | restart the run |
| `selectWeapon(key)` / `giveWeapon(key)` / `setMag(key, n)` | weapon controls for tests |
| `hurtPlayer(amount)` | apply damage |

The runtime test suite uses these hooks; they do nothing during normal play.

## Tech notes

- ES modules with `<script type="module">`, so it must be served over HTTP (not `file://`).
- Canvas is scaled for `devicePixelRatio` and resizes with the window.
- World is 2400×2400 with a camera that follows the player and clamps to bounds.
