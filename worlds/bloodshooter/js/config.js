// Game tuning — all balance numbers live here.
export const CONFIG = {
  player: {
    radius: 16,
    speed: 220,
    sprintMultiplier: 1.45,
    dashSpeed: 620,
    dashDuration: 0.16,
    dashCooldown: 1.1,
    maxHealth: 100,
  },
  weapons: {
    pistol: {
      name: 'PISTOL',
      damage: 34,
      fireRate: 0.16, // seconds between shots
      bulletSpeed: 720,
      magazine: 12,
      reserve: 72,
      reloadTime: 1.1,
      spread: 0.035,
      pellets: 1,
      auto: false,
      kick: 2,
    },
    shotgun: {
      name: 'SHOTGUN',
      damage: 16,
      fireRate: 0.85,
      bulletSpeed: 680,
      magazine: 6,
      reserve: 30,
      reloadTime: 1.9,
      spread: 0.22,
      pellets: 7,
      auto: false,
      kick: 9,
    },
    rifle: {
      name: 'RIFLE',
      damage: 22,
      fireRate: 0.09,
      bulletSpeed: 900,
      magazine: 30,
      reserve: 120,
      reloadTime: 1.5,
      spread: 0.05,
      pellets: 1,
      auto: true,
      kick: 3,
    },
  },
  zombie: {
    attackCooldown: 0.7,
    hpGrowthPerWave: 4,
    headshotMultiplier: 2,
    hitFlashTime: 0.08,
    deathFadeTime: 0.5,
  },
  bullet: {
    life: 1.4,
  },
  pickup: {
    life: 20,
  },
  zombieTypes: {
    walker: { hp: 60, speed: 62, radius: 15, damage: 10, score: 100, color: '#5a7d3a', skin: '#8fae6b' },
    runner: { hp: 35, speed: 135, radius: 13, damage: 8, score: 150, color: '#6b8e23', skin: '#a8c686' },
    brute: { hp: 260, speed: 42, radius: 26, damage: 22, score: 400, color: '#3d5a2e', skin: '#7a9a5b' },
  },
  wave: {
    baseCount: 6,
    countGrowth: 4,
    spawnInterval: 0.9,
    minSpawnInterval: 0.25,
    runnerChance: 0.18,
    bruteChance: 0.08,
    bruteChanceGrowth: 0.015,
  },
  blood: {
    maxParticles: 600,
    maxDecals: 220,
    decalLife: 26, // seconds before fading
  },
  world: {
    // world is larger than screen; camera follows player
    width: 2400,
    height: 2400,
  },
};
