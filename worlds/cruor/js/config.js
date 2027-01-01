// CRUOR — tuning. Every balance number for the 3D world lives here.
export const CONFIG = {
  world: {
    arenaRadius: 62,      // playable circle on the blood-flat
    fogDensity: 0.016,
  },
  player: {
    radius: 0.9,
    speed: 7.4,
    sprintMultiplier: 1.45,
    dashSpeed: 24,
    dashTime: 0.16,
    dashCooldown: 1.4,
    maxHealth: 100,
    eyeHeight: 1.65,
    bounds: 60,
  },
  weapons: {
    pistol: {
      name: 'SANGUINE PISTOL',
      latin: 'SANGUIS',
      damage: 34,
      fireRate: 0.22,
      bulletSpeed: 46,
      magazine: 12,
      reserve: 72,
      reloadTime: 1.1,
      spread: 0.012,
      pellets: 1,
      auto: false,
      kick: 0.02,
    },
    shotgun: {
      name: 'CRIMSON SCATTER',
      latin: 'CRUENTUS',
      damage: 15,
      fireRate: 0.85,
      bulletSpeed: 40,
      magazine: 6,
      reserve: 30,
      reloadTime: 1.9,
      spread: 0.09,
      pellets: 7,
      auto: false,
      kick: 0.07,
    },
    rifle: {
      name: 'HEMOGLOBIN AR',
      latin: 'HAEMA',
      damage: 24,
      fireRate: 0.1,
      bulletSpeed: 62,
      magazine: 30,
      reserve: 120,
      reloadTime: 1.5,
      spread: 0.022,
      pellets: 1,
      auto: true,
      kick: 0.03,
    },
  },
  zombie: {
    attackCooldown: 0.8,
    hpGrowthPerWave: 5,
    headshotMultiplier: 2,
    hitFlashTime: 0.09,
    deathTime: 0.6,
    bounds: 60,
  },
  zombieTypes: {
    walker: { hp: 60, speed: 2.6, radius: 0.9, height: 1.9, damage: 9, score: 100, color: 0x4a6b3a },
    runner: { hp: 34, speed: 5.4, radius: 0.75, height: 1.65, damage: 7, score: 150, color: 0x6b8e23 },
    brute:  { hp: 280, speed: 1.9, radius: 1.45, height: 2.7, damage: 22, score: 400, color: 0x35502a },
  },
  wave: {
    baseCount: 5,
    countGrowth: 3,
    spawnInterval: 1.1,
    minSpawnInterval: 0.3,
    runnerChance: 0.2,
    bruteChance: 0.07,
    bruteChanceGrowth: 0.016,
    betweenWaveDelay: 3.0,
  },
  bullet: {
    life: 2.4,
    radius: 0.18,
  },
  pickup: {
    life: 26,
    radius: 1.6,
  },
  fx: {
    maxDecals: 190,      // blood pools with additive blending
    decalLife: 30,       // seconds before a pool fades
    maxParticles: 700,   // blood droplets in flight
    maxTracers: 60,
    shakeDecay: 26,
  },
  camera: {
    fov: 78,
    near: 0.05,
    far: 320,
    pitch: 0.92,        // radians below the horizon
  },
};
