// CRUOR — The Blood Town. Every balance number lives here.
export const CONFIG = {
  town: { blocks: 4, blockSize: 24, road: 8, seed: 1337, lampLights: 4, campfireLights: 3 },
  player: { radius: 0.8, speed: 7.2, sprint: 1.45, dashSpeed: 24, dashTime: 0.16, dashCooldown: 1.3, maxHealth: 100, eyeHeight: 1.68 },
  weapons: {
    pistol:  { name: 'SANGUIS',  damage: 34, fireRate: 0.22, bulletSpeed: 46, magazine: 12, reserve: 72, reloadTime: 1.1, spread: 0.012, pellets: 1, auto: false, kick: 0.02 },
    shotgun: { name: 'CRUENTUS', damage: 15, fireRate: 0.85, bulletSpeed: 40, magazine: 6,  reserve: 30, reloadTime: 1.9, spread: 0.09,  pellets: 7, auto: false, kick: 0.07 },
    rifle:   { name: 'HAEMA',    damage: 24, fireRate: 0.1,  bulletSpeed: 62, magazine: 30, reserve: 120, reloadTime: 1.5, spread: 0.022, pellets: 1, auto: true,  kick: 0.03 },
  },
  zombie: { attackCooldown: 0.8, hpGrowthPerWave: 5, headshot: 2, hitFlash: 0.09, deathTime: 0.6, radius: 0.85 },
  zombieTypes: {
    walker: { hp: 60,  speed: 2.6, radius: 0.85, height: 1.9,  damage: 9,  score: 100, color: 0x4a6b3a },
    runner: { hp: 34,  speed: 5.3, radius: 0.72, height: 1.65, damage: 7,  score: 150, color: 0x6b8e23 },
    brute:  { hp: 280, speed: 1.9, radius: 1.4,  height: 2.7,  damage: 22, score: 400, color: 0x35502a },
  },
  bandit: { hp: 70, speed: 3.4, height: 1.85, damage: 12, fireRate: 1.25, range: 34, bulletSpeed: 34, score: 250, aggro: 26, color: 0x5d3b2e },
  wave: { baseCount: 5, countGrowth: 3, spawnInterval: 1.0, minInterval: 0.3, runnerChance: 0.2, bruteChance: 0.07, bruteGrowth: 0.016, banditsPerWave: 2, delay: 3 },
  bullet: { life: 2.4, radius: 0.18 },
  pickup: { life: 26, radius: 1.6 },
  fx: { maxDecals: 170, decalLife: 32, maxParticles: 600, shakeDecay: 26 },
  camera: { fov: 78, near: 0.05, far: 300, shadowSize: 1024, shadowSpan: 48 },
  // Voxel world resolution. size 1 = 1 unit voxels (128x16x128 grid, ~250 KB)
  // which is the sweet spot for a 4 GB machine: sharper town, ~5 MB of buffers.
  voxel: { size: 1, levels: 16, chunk: 16 },
  // Pixel-ratio ceiling and a hard frame budget: keeps the GPU cost of a 4 GB
  // laptop predictable instead of letting resolution scale with the display.
  render: { maxPixelRatio: 1.5, targetFps: 60 },
  quests: { camps: 3 },
};
