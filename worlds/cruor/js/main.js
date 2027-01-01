import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { clamp, rand, randInt, formatTime, pickWeighted, horizDist, clampToArena } from './utils.js';
import { World } from './world.js';
import { Gore } from './gore.js';
import { Player } from './player.js';
import { Zombie } from './zombie.js';
import { Bullet } from './bullet.js';
import { Pickup } from './pickups.js';
import { Input } from './input.js';
import { SoundFX } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');

let renderer, scene, camera;
let world, gore, player;
const input = new Input(canvas);
const sfx = new SoundFX();

const STATE = { LOADING: 'loading', MENU: 'menu', PLAYING: 'playing', PAUSED: 'paused', OVER: 'over' };
let state = STATE.LOADING;
let booted = false;

// Run state
let zombies = [];
let bullets = [];
let pickups = [];
let wave = 0;
let score = 0;
let kills = 0;
let shotsFired = 0;
let shotsHit = 0;
let playTime = 0;
let spawnQueue = 0;
let spawnTimer = 0;
let waveActive = false;
let betweenWaveTimer = 0;
let shake = 0;
let currentWeapon = 'pistol';
let weaponState = {};
let ownedWeapons = new Set(['pistol']);
let bannerTimeout = null;
let elapsed = 0;

function resetWeaponState() {
  weaponState = {};
  for (const [key, w] of Object.entries(CONFIG.weapons)) {
    weaponState[key] = { mag: w.magazine, reserve: w.reserve, reloadTimer: 0, fireCooldown: 0 };
  }
}
resetWeaponState();

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function boot() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x0a0303, 1);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, window.innerWidth / window.innerHeight, CONFIG.camera.near, CONFIG.camera.far);
  scene.add(camera);

  world = new World(scene);
  gore = new Gore(scene);
  player = new Player(scene, camera);
  player.reset();

  window.addEventListener('resize', onResize);
  onResize();

  $('loading').classList.add('hidden');
  booted = true;
  state = STATE.MENU;
  showScreen('menu');
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------------------
// Run control
// ---------------------------------------------------------------------------
function clearBannerTimeout() {
  if (bannerTimeout !== null) { clearTimeout(bannerTimeout); bannerTimeout = null; }
}

function showBanner(text) {
  const b = $('wave-banner');
  clearBannerTimeout();
  b.textContent = text;
  b.classList.remove('hidden');
  b.style.animation = 'none';
  void b.offsetWidth;
  b.style.animation = '';
  bannerTimeout = setTimeout(() => { b.classList.add('hidden'); bannerTimeout = null; }, 2300);
}

function disposeEntities() {
  for (const z of zombies) z.dispose();
  for (const b of bullets) b.dispose();
  for (const p of pickups) p.dispose();
  zombies = []; bullets = []; pickups = [];
}

function resetGame() {
  clearBannerTimeout();
  input.releaseAll();
  disposeEntities();
  gore.clear();
  player.reset();
  player.setWeapon('pistol');
  wave = 0; score = 0; kills = 0;
  shotsFired = 0; shotsHit = 0; playTime = 0;
  currentWeapon = 'pistol';
  ownedWeapons = new Set(['pistol']);
  resetWeaponState();
  waveActive = false;
  betweenWaveTimer = 0.9;
  spawnQueue = 0;
  spawnTimer = 0;
  shake = 0;
}

function startGame() {
  sfx.init();
  sfx.resume();
  resetGame();
  state = STATE.PLAYING;
  showScreen('playing');
  input.requestLock();
}

function togglePause() {
  if (state === STATE.PLAYING) { state = STATE.PAUSED; showScreen('paused'); }
  else if (state === STATE.PAUSED) { state = STATE.PLAYING; showScreen('playing'); input.requestLock(); }
}

function gameOver() {
  state = STATE.OVER;
  sfx.gameOver();
  gore.kill(player.pos.x, 1.2, player.pos.z);
  $('final-wave').textContent = wave;
  $('final-score').textContent = score;
  $('final-kills').textContent = kills;
  $('final-acc').textContent = (shotsFired > 0 ? Math.round((shotsHit / shotsFired) * 100) : 0) + '%';
  $('final-time').textContent = formatTime(playTime);
  showScreen('over');
  if (document.pointerLockElement) document.exitPointerLock();
}

function showScreen(name) {
  $('start-screen').classList.toggle('hidden', name !== 'menu');
  $('pause-screen').classList.toggle('hidden', name !== 'paused');
  $('gameover-screen').classList.toggle('hidden', name !== 'over');
  $('hud').classList.toggle('hidden', name === 'menu');
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  $('fire-btn').classList.toggle('hidden', !(name === 'playing' && touch));
  $('lock-hint').classList.toggle('hidden', name !== 'playing' || input.locked || touch);
}

// ---------------------------------------------------------------------------
// Waves
// ---------------------------------------------------------------------------
function startWave(n) {
  wave = n;
  spawnQueue = CONFIG.wave.baseCount + (n - 1) * CONFIG.wave.countGrowth;
  spawnTimer = 0;
  waveActive = true;
  sfx.waveStart();
  showBanner(`WAVE ${n}`);
}

function spawnZombie() {
  const a = Math.random() * Math.PI * 2;
  const r = CONFIG.world.arenaRadius - 4;
  const x = Math.cos(a) * r;
  const z = Math.sin(a) * r;
  const bruteChance = Math.min(0.35, CONFIG.wave.bruteChance + (wave - 1) * CONFIG.wave.bruteChanceGrowth);
  const type = pickWeighted([
    { value: 'walker', weight: 1 - CONFIG.wave.runnerChance - bruteChance },
    { value: 'runner', weight: CONFIG.wave.runnerChance },
    { value: 'brute', weight: bruteChance },
  ]);
  zombies.push(new Zombie(scene, x, z, type, wave));
}

function dropPickup(x, z, zombieType) {
  const roll = Math.random();
  if (zombieType === 'brute') {
    if (roll < 0.5) pickups.push(new Pickup(scene, x, z, 'medkit'));
    else if (roll < 0.75) pickups.push(new Pickup(scene, x, z, 'shotgun'));
    else pickups.push(new Pickup(scene, x, z, 'rifle'));
    return;
  }
  if (roll < 0.07) pickups.push(new Pickup(scene, x, z, 'medkit'));
  else if (roll < 0.16) pickups.push(new Pickup(scene, x, z, 'ammo'));
  else if (roll < 0.2) pickups.push(new Pickup(scene, x, z, 'shotgun'));
  else if (roll < 0.23) pickups.push(new Pickup(scene, x, z, 'rifle'));
}

// ---------------------------------------------------------------------------
// Weapons
// ---------------------------------------------------------------------------
function shoot() {
  const w = CONFIG.weapons[currentWeapon];
  const ws = weaponState[currentWeapon];
  if (ws.fireCooldown > 0 || ws.reloadTimer > 0) return;
  if (ws.mag <= 0) { startReload(); return; }

  ws.mag--;
  ws.fireCooldown = w.fireRate;
  shotsFired += w.pellets;

  const origin = player.muzzlePosition();
  for (let i = 0; i < w.pellets; i++) {
    const dir = player.aimDirection(w.spread);
    bullets.push(new Bullet(scene, origin, dir, w.bulletSpeed, w.damage, currentWeapon));
  }

  gore.burst(origin.x, origin.y, origin.z, 3, 0.35);
  sfx.shoot(currentWeapon);
  shake = Math.min(shake + w.kick * 40, 1.6);
  player.addRecoil(w.kick);

  if (ws.mag === 0 && ws.reserve > 0) startReload();
}

function startReload() {
  const w = CONFIG.weapons[currentWeapon];
  const ws = weaponState[currentWeapon];
  if (ws.reloadTimer > 0 || ws.mag >= w.magazine || ws.reserve <= 0) return;
  ws.reloadTimer = w.reloadTime;
  sfx.reload();
}

function finishReload() {
  const w = CONFIG.weapons[currentWeapon];
  const ws = weaponState[currentWeapon];
  const take = Math.min(w.magazine - ws.mag, ws.reserve);
  ws.mag += take;
  ws.reserve -= take;
}

function switchWeapon(key) {
  if (!ownedWeapons.has(key) || currentWeapon === key) return;
  currentWeapon = key;
  weaponState[key].reloadTimer = 0;
  player.setWeapon(key);
}

function applyPickup(p) {
  if (p.kind === 'medkit') {
    if (player.health >= player.maxHealth) return false;
    player.heal(35);
  } else if (p.kind === 'ammo') {
    for (const k of ownedWeapons) weaponState[k].reserve += CONFIG.weapons[k].reserve;
  } else {
    ownedWeapons.add(p.kind);
    weaponState[p.kind].reserve += CONFIG.weapons[p.kind].reserve;
    switchWeapon(p.kind);
  }
  sfx.pickup();
  gore.burst(p.x, 1.4, p.z, 8, 0.4);
  return true;
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
function updateHUD() {
  $('hud-wave').textContent = wave;
  $('hud-score').textContent = score;
  $('hud-kills').textContent = kills;
  $('hud-left').textContent = spawnQueue + zombies.filter(z => !z.dead).length;

  $('health-fill').style.width = clamp((player.health / player.maxHealth) * 100, 0, 100) + '%';
  $('health-text').textContent = Math.ceil(player.health);

  const w = CONFIG.weapons[currentWeapon];
  const ws = weaponState[currentWeapon];
  $('weapon-name').textContent = `${w.latin} — ${w.name}`;
  $('ammo-mag').textContent = ws.mag;
  $('ammo-reserve').textContent = ws.reserve;
  if (ws.reloadTimer > 0) {
    $('reload-fill').style.width = ((1 - ws.reloadTimer / w.reloadTime) * 100) + '%';
    $('reload-text').textContent = 'RELOADING…';
  } else {
    $('reload-fill').style.width = '0%';
    $('reload-text').textContent = ws.mag === 0 && ws.reserve > 0 ? 'Press R to reload' : '';
  }
  $('damage-vignette').classList.toggle('hit', player.hurtFlash > 0);
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------
function update(dt) {
  if (state !== STATE.PLAYING) {
    // still drain look input so the view doesn't jump after unpausing
    input.consumeLook();
    return;
  }
  playTime += dt;

  const look = input.consumeLook();
  player.update(dt, { forward: input.forward, strafe: input.strafe, sprint: input.sprint }, look);
  if (!player.alive) { gameOver(); return; }

  for (const key of Object.keys(weaponState)) {
    weaponState[key].fireCooldown = Math.max(0, weaponState[key].fireCooldown - dt);
  }
  const w = CONFIG.weapons[currentWeapon];
  const ws = weaponState[currentWeapon];
  if (ws.reloadTimer > 0) {
    ws.reloadTimer -= dt;
    if (ws.reloadTimer <= 0) finishReload();
  }
  const pressed = input.consumePress();
  if (w.auto ? input.shooting : pressed) shoot();

  // Waves
  if (waveActive) {
    if (spawnQueue > 0) {
      spawnTimer -= dt;
      const interval = Math.max(CONFIG.wave.minSpawnInterval, CONFIG.wave.spawnInterval - wave * 0.04);
      if (spawnTimer <= 0) { spawnZombie(); spawnQueue--; spawnTimer = interval; }
    } else if (zombies.every(z => z.dead)) {
      waveActive = false;
      betweenWaveTimer = CONFIG.wave.betweenWaveDelay;
      score += 250 * wave;
      showBanner('WAVE CLEARED');
    }
  } else {
    betweenWaveTimer -= dt;
    if (betweenWaveTimer <= 0) startWave(wave + 1);
  }

  // Zombies
  for (const z of zombies) {
    const dmg = z.update(dt, player);
    if (dmg > 0) {
      sfx.playerHurt();
      gore.burst(player.pos.x, 1.2, player.pos.z, 10, 0.8);
      shake = Math.min(shake + 0.9, 1.8);
    }
  }
  if (!player.alive) { gameOver(); return; }

  // Keep zombies from stacking inside each other
  for (let i = 0; i < zombies.length; i++) {
    const a = zombies[i];
    if (a.dead) continue;
    for (let j = i + 1; j < zombies.length; j++) {
      const b = zombies[j];
      if (b.dead) continue;
      const dx = b.x - a.x, dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const min = a.radius + b.radius;
      if (d > 0 && d < min) {
        const push = (min - d) * 0.5;
        a.x -= (dx / d) * push; a.z -= (dz / d) * push;
        b.x += (dx / d) * push; b.z += (dz / d) * push;
      }
    }
    const c = clampToArena(a.x, a.z, CONFIG.zombie.bounds);
    a.x = c.x; a.z = c.z;
  }

  // Remove finished corpses
  for (let i = zombies.length - 1; i >= 0; i--) {
    if (zombies[i].dead && zombies[i].deathTime > CONFIG.zombie.deathTime) {
      zombies[i].dispose();
      zombies.splice(i, 1);
    }
  }

  // Bullets
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.update(dt);
    if (!b.dead) {
      for (const z of zombies) {
        const hit = b.checkHit(z);
        if (hit) {
          b.dead = true;
          shotsHit++;
          const wasAlive = !z.dead;
          z.takeDamage(b.damage, hit === 'headshot');
          z.lastHitHead = hit === 'headshot';
          gore.hit(b.pos.x, clamp(b.pos.y, 0.6, z.height), b.pos.z, z.type === 'brute');
          sfx.zombieHit();
          if (wasAlive && z.dead) {
            kills++;
            score += z.score + (hit === 'headshot' ? 50 : 0);
            sfx.zombieDie();
            gore.kill(z.x, 1.1, z.z);
            dropPickup(z.x, z.z, z.type);
          }
          break;
        }
      }
    }
    if (b.dead) { b.dispose(); bullets.splice(i, 1); }
  }

  // Pickups
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.update(dt);
    if (p.dead || (p.checkPickup(player) && applyPickup(p))) {
      p.dispose();
      pickups.splice(i, 1);
    }
  }

  gore.update(dt);
  shake = Math.max(0, shake - dt * CONFIG.fx.shakeDecay);
  updateHUD();
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------
function render(dt) {
  elapsed += dt;
  world.update(dt, elapsed);

  // Apply camera shake as a tiny offset on the camera position
  if (shake > 0) {
    camera.position.x += rand(-shake, shake) * 0.06;
    camera.position.y += rand(-shake, shake) * 0.06;
  }
  renderer.render(scene, camera);
}

let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (booted && state !== STATE.LOADING) {
    update(dt);
    render(dt);
  }
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------
$('start-btn').addEventListener('click', startGame);
$('restart-btn').addEventListener('click', startGame);
$('restart-btn-2').addEventListener('click', startGame);
$('resume-btn').addEventListener('click', togglePause);

input.onLockChange = () => {
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  $('lock-hint').classList.toggle('hidden', state !== STATE.PLAYING || input.locked || touch);
};

input.onPause = togglePause;
input.onReload = startReload;
input.onDash = () => {
  if (state === STATE.PLAYING && player.tryDash(
    -Math.sin(player.yaw) * input.forward + Math.cos(player.yaw) * input.strafe,
    -Math.cos(player.yaw) * input.forward - Math.sin(player.yaw) * input.strafe,
  )) sfx.dash();
};
input.onWeapon = switchWeapon;

try {
  boot();
} catch (err) {
  console.error('CRUOR failed to boot:', err);
  const loading = $('loading');
  if (loading) {
    loading.classList.remove('hidden');
    loading.innerHTML = '<div class="panel small-panel"><h2>WebGL unavailable</h2><p class="lore">CRUOR needs WebGL. Try a different browser or enable hardware acceleration.</p></div>';
  }
  state = STATE.MENU;
}

requestAnimationFrame(loop);

// Debug hooks for automated smoke tests (?debug=1). No effect in normal play.
if (new URLSearchParams(window.location.search).has('debug')) {
  window.__cruor = {
    snapshot: () => ({
      state, wave, score, kills, shotsFired, shotsHit, time: playTime,
      weapon: currentWeapon,
      mag: weaponState[currentWeapon].mag,
      reserve: weaponState[currentWeapon].reserve,
      player: { x: player.pos.x, y: player.pos.y, z: player.pos.z, health: player.health, alive: player.alive, yaw: player.yaw, pitch: player.pitch },
      zombies: zombies.map(z => ({ x: z.x, z: z.z, hp: z.hp, type: z.type, dead: z.dead })),
      pools: gore.counts.pools,
      particles: gore.counts.particles,
      pickups: pickups.length,
      shots: bullets.length,
    }),
    spawnAt: (x, z, type = 'walker') => { zombies.push(new Zombie(scene, x, z, type, wave)); },
    restart: () => startGame(),
    selectWeapon: (key) => switchWeapon(key),
    giveWeapon: (key) => {
      if (!CONFIG.weapons[key]) return;
      ownedWeapons.add(key);
      weaponState[key].mag = CONFIG.weapons[key].magazine;
      weaponState[key].reserve = CONFIG.weapons[key].reserve;
      switchWeapon(key);
    },
    setMag: (key, n) => { if (weaponState[key]) weaponState[key].mag = n; },
    hurtPlayer: (amount) => { player.takeDamage(amount); },
    lookAt: (x, y, z) => {
      const dx = x - player.pos.x, dy = y - player.pos.y, dz = z - player.pos.z;
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    },
  };
}
