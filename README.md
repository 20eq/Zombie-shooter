# CRUOR — The Blood Town

A first-person 3D zombie survival game set in a quarantined town. Vanilla JavaScript + three.js, no build step.

**CRUOR** is Latin for *gore* — the blood that has been shed.

## Play

```bash
npm start        # python3 -m http.server 8080 --bind 0.0.0.0
# http://localhost:8080
```

Bound to `0.0.0.0` so the app also loads through a preview proxy or from another device.

three.js r188 is vendored under `vendor/three/` (MIT, licence included), so there is no install and no network at runtime.

## The town

A 4×4 block quarantine zone generated from a fixed seed, so it is the same town every run:

- ~60 buildings merged into a handful of draw calls — houses, shops, a church, a factory, collapsed ruins
- streets, abandoned cars, road barricades, survivor camps with tents and campfires
- street lamps, a few of them still lit
- **survivor camps**: clear the dead out of one and it counts as held, and its supply crate is yours

## Controls

| Input | Action |
|---|---|
| `W A S D` / arrows | Move |
| Mouse | Look (click to capture the pointer) |
| Left click | Fire |
| `R` | Reload |
| `Shift` | Sprint |
| `Space` | Dash |
| `1` `2` `3` | **SANGUIS** pistol · **CRUENTUS** scattergun · **HAEMA** rifle |
| `P` / `Esc` | Pause |

Touch: drag to look, use the on-screen layout for movement.

## What's in it

**Disease, dead and desperate**
- Three zombie types — walkers, runners, brutes — that path around buildings instead of through them
- **Bandits**, who keep their distance, need line of sight, and shoot back
- Escalating waves, headshots at 2× damage, medkits, ammo and weapon drops

**Occlusion, lighting, shadows**
- Buildings are real collision geometry: they block movement, sight lines *and* bullets, so cover matters for both sides
- One shadow-casting moon directional light with a frustum that follows the player
- Exponential fog for depth, plus a sky dome and blood moon
- A **pooled point-light budget** — street lamps and campfires are candidate sources, and only the nearest few are real lights, so the count never grows with the town
- Emissive windows so the town reads as lit from inside
- Ambient + hemisphere fill, wet additive sheen on the ground
- Blood droplets that arc and settle, and additive blood pools that stain the streets and fade

## Layout

```
index.html            Screen markup + HUD
css/style.css         HUD, menus, crosshair
js/config.js          Every balance number in one place
js/main.js            Renderer, loop, waves, combat, HUD
js/town.js            Town generation + collision, line of sight, steering
js/world3d.js         Builds geometry, lights, shadows, fog from the town
js/player.js          Movement, look, dash, viewmodel, recoil
js/zombie.js          Zombie build, AI, damage, death
js/bandit.js          Bandit AI: range keeping, line of sight, return fire
js/bullet.js          Tracers, swept collision, cover, headshots
js/gore.js            Blood droplets + ground pools
js/pickups.js         Medkits, ammo, weapons, camp crates
js/input.js           Pointer lock, keyboard, touch look
js/audio.js           WebAudio sound effects (no audio files)
js/utils.js           Math, collision, occlusion, geometry merge
tests/world3d.test.mjs  Headless tests (node:test)
vendor/three/         three.js r188 (MIT)
```

## Testing

```bash
npm test
```

15 tests, all headless — no renderer needed, because the town is generated as plain data and collision/occlusion are pure functions:

- town determinism, bounds, and a clear spawn point
- every building tested for slide-along collision at four step sizes, from valid start positions
- buildings occlude line of sight (randomised) and block bullets
- zombies steer around walls and never end up inside a building
- bandits do not shoot without line of sight, and do shoot when it is clear
- headshots, gore caps and cleanup, player movement/dash/damage/pickups
- the world's shadow casters, fog, and pooled light count staying capped as the player moves
- two static guards: every DOM id the game touches exists, and every `THREE.*` API resolves

## Debug hooks

Add `?debug=1` for `window.__cruor`: `snapshot()`, `spawnAt(x, z, type)`, `spawnBanditAt(x, z)`, `restart()`, `selectWeapon`, `giveWeapon`, `setMag`, `hurtPlayer`, `lookAt(x, y, z)`. Nothing happens without the flag.
