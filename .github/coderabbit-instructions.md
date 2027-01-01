# CodeRabbit notes for reviewers

CRUOR is a first-person 3D zombie game: vanilla ES modules + a vendored three.js
r188 (`vendor/three/`), no bundler, no npm dependencies at runtime.

- Keep gameplay numbers in `js/config.js` instead of hardcoding them.
- `js/main.js` runs `update()` + `render()` every animation frame — flag anything
  that allocates heavily per frame or grows unboundedly.
- Gore collections must stay capped (`fx.maxParticles`, `fx.maxDecals`) and
  pooled meshes/materials must be disposed.
- Point lights are pooled: only `town.lampLights + town.campfireLights` may
  exist at once. `world3d.js` owns that budget.
- The world is voxel-based (`js/voxel.js`). The field is one byte per cell and
  only visible faces are emitted; the whole town shares a single material.
  Flag anything that builds geometry or materials per entity or per frame —
  zombies, bandits and pickups all share their buffers on purpose.
- Collision and visibility live in `js/town.js` as pure functions and are shared
  with the tests — do not let gameplay and tests diverge.
- Bandits and zombies must not pass through buildings or shoot through them.
- Tests run with `npm test` (node:test + node:assert/strict) and are headless:
  they import the game modules directly, so anything testable should stay free
  of renderer/DOM dependencies.
