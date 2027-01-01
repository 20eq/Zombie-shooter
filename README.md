# BLOODSHOOTER — Zombie Outbreak

A bloody top-down zombie survival shooter. Vanilla JavaScript + Canvas, **zero dependencies**, runs straight in the browser.

![MIT](https://img.shields.io/badge/license-MIT-c1121f)

## Play

```bash
npm start          # or: python3 -m http.server 8080
# open http://localhost:8080
```

No build step, no install. Any static file server works.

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
tests/              Node test runner unit tests
```

## Tuning

All gameplay numbers live in `js/config.js`: weapon damage/fire rate/magazine, zombie HP/speed/damage, wave growth curves, and the max blood particle/decal caps.

## Testing

```bash
npm test
```

- `tests/combat.test.mjs` — damage math, headshot detection, swept bullet collision, particle caps, player health, zombie melee cooldown, config sourcing, utils.
- `tests/runtime.test.mjs` — boots the real `js/main.js` against a tiny hand-rolled DOM stub and drives the actual game loop: start, wave 1, firing, shotgun pellet spread, reload, holstered-weapon cooldowns, kill/score/blood, game over, restart, pause and touch-control activation.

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
