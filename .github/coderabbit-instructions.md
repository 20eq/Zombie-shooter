# CodeRabbit notes for reviewers

This is a small vanilla-JS canvas game with no dependencies and no build step.

- Keep gameplay numbers in `js/config.js` instead of hardcoding them.
- `js/main.js` runs `update()` + `draw()` every animation frame — flag anything that
  allocates heavily per frame or grows unboundedly.
- Blood particle and decal collections must stay capped (`CONFIG.blood.maxParticles`,
  `CONFIG.blood.maxDecals`).
- ES modules only (`import` / `export`), no bundler, no CommonJS.
- Unit tests run with `npm test` (node:test + node:assert/strict).
