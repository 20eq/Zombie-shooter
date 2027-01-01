import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { clamp, rand, formatTime, pickWeighted, horizDist } from './utils.js';
import { generateTown, campAt } from './town.js';
import { World3D } from './world3d.js';
import { Gore } from './gore.js';
import { Player } from './player.js';
import { Zombie } from './zombie.js';
import { Bandit } from './bandit.js';
import { Bullet } from './bullet.js';
import { Pickup } from './pickups.js';
import { Input } from './input.js';
import { SoundFX } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const input = new Input(canvas);
const sfx = new SoundFX();

const STATE = { LOADING: 'loading', MENU: 'menu', PLAYING: 'playing', PAUSED: 'paused', OVER: 'over' };
let state = STATE.LOADING;
let booted = false;
let renderer, scene, camera, world, gore, player, town;

let zombies = [], bandits = [], bullets = [], pickups = [];
let wave = 0, score = 0, kills = 0, banditKills = 0;
let shotsFired = 0, shotsHit = 0, playTime = 0;
let spawnQueue = 0, banditQueue = 0, spawnTimer = 0, waveActive = false, betweenWave = 0;
let shake = 0, elapsed = 0, bannerTimeout = null;
let currentWeapon = 'pistol';
let weaponState = {};
let ownedWeapons = new Set(['pistol']);
let campsCleared = new Set();

function resetWeapons() {
  weaponState = {};
  for (const [k, w] of Object.entries(CONFIG.weapons)) {
    weaponState[k] = { mag: w.magazine, reserve: w.reserve, reloadTimer: 0, fireCooldown: 0 };
  }
}
resetWeapons();

// --- Boot ------------------------------------------------------------
function boot() {
  // Budget first: cap the backing resolution and keep the cheapest shadow
  // filter, so the frame cost stays predictable on low-memory machines.
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.render.maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.setClearColor(0x0a0303, 1);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, window.innerWidth / window.innerHeight, CONFIG.camera.near, CONFIG.camera.far);
  scene.add(camera);

  world = new World3D(scene, CONFIG);
  town = world.town;
  gore = new Gore(scene);
  player = new Player(scene, camera, town);
  player.reset();

  window.addEventListener('resize', onResize);
  onResize();
  $('loading').classList.add('hidden');
  booted = true;
  state = STATE.MENU;
  showScreen('menu');
}

function onResize() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.render.maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}

// --- Run control ----------------------------------------------------
function clearBanner() { if (bannerTimeout !== null) { clearTimeout(bannerTimeout); bannerTimeout = null; } }

function showBanner(text) {
  const b = $('wave-banner');
  clearBanner();
  b.textContent = text;
  b.classList.remove('hidden');
  b.style.animation = 'none';
  void b.offsetWidth;
  b.style.animation = '';
  bannerTimeout = setTimeout(() => { b.classList.add('hidden'); bannerTimeout = null; }, 2300);
}

function clearEntities() {
  for (const z of zombies) z.dispose();
  for (const b of bandits) b.dispose();
  for (const b of bullets) b.dispose();
  for (const p of pickups) p.dispose();
  zombies = []; bandits = []; bullets = []; pickups = [];
}

function resetGame() {
  clearBanner();
  input.releaseAll();
  clearEntities();
  gore.clear();
  player.reset();
  player.setWeapon('pistol');
  wave = 0; score = 0; kills = 0; banditKills = 0;
  shotsFired = 0; shotsHit = 0; playTime = 0;
  currentWeapon = 'pistol';
  ownedWeapons = new Set(['pistol']);
  resetWeapons();
  waveActive = false; betweenWave = 1.0; spawnQueue = 0; banditQueue = 0; spawnTimer = 0;
  shake = 0;
  campsCleared = new Set();
  // Seed each camp with a supply crate so the camps are worth visiting.
  for (const c of town.camps) pickups.push(new Pickup(scene, c.x + 2.2, c.z + 2.2, 'crate'));
}

function startGame() {
  sfx.init(); sfx.resume();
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
  $('final-kills').textContent = kills + banditKills;
  $('final-acc').textContent = (shotsFired ? Math.round((shotsHit / shotsFired) * 100) : 0) + '%';
  $('final-time').textContent = formatTime(playTime);
  showScreen('over');
  if (document.pointerLockElement) document.exitPointerLock();
}

function showScreen(name) {
  $('start-screen').classList.toggle('hidden', name !== 'menu');
  $('pause-screen').classList.toggle('hidden', name !== 'paused');
  $('gameover-screen').classList.toggle('hidden', name !== 'over');
  $('hud').classList.toggle('hidden', name === 'menu');
}

// --- Waves, spawns, pickups ------------------------------------------
function startWave(n) {
  wave = n;
  spawnQueue = CONFIG.wave.baseCount + (n - 1) * CONFIG.wave.countGrowth;
  banditQueue = CONFIG.wave.banditsPerWave + Math.floor(n / 2);
  spawnTimer = 0;
  waveActive = true;
  sfx.waveStart();
  showBanner(`WAVE ${n}`);
}

/** Find a spawn point on a street away from the player. */
function spawnPoint(minDist = 26) {
  for (let i = 0; i < 30; i++) {
    const s = town.streets[Math.floor(Math.random() * town.streets.length)];
    const x = s.vertical ? s.x + rand(-3, 3) : rand(-town.bounds + 4, town.bounds - 4);
    const z = s.vertical ? rand(-town.bounds + 4, town.bounds - 4) : s.z + rand(-3, 3);
    if (horizDist(x, z, player.pos.x, player.pos.z) < minDist) continue;
    if (town.boxes.some((b) => Math.abs(b.x - x) < b.w / 2 + 1.5 && Math.abs(b.z - z) < b.d / 2 + 1.5)) continue;
    return { x, z };
  }
  return { x: rand(-town.bounds, town.bounds), z: rand(-town.bounds, town.bounds) };
}

function spawnZombie() {
  const { x, z } = spawnPoint();
  const brute = Math.min(0.35, CONFIG.wave.bruteChance + (wave - 1) * CONFIG.wave.bruteGrowth);
  const type = pickWeighted([
    { value: 'walker', weight: 1 - CONFIG.wave.runnerChance - brute },
    { value: 'runner', weight: CONFIG.wave.runnerChance },
    { value: 'brute', weight: brute },
  ]);
  zombies.push(new Zombie(scene, town, x, z, type, wave));
}

function spawnBandit() {
  const { x, z } = spawnPoint(34);
  bandits.push(new Bandit(scene, town, x, z));
}

function dropPickup(x, z, kind) {
  const roll = Math.random();
  if (kind === 'brute') {
    pickups.push(new Pickup(scene, x, z, roll < 0.5 ? 'medkit' : roll < 0.75 ? 'shotgun' : 'rifle'));
    return;
  }
  if (kind === 'bandit') {
    pickups.push(new Pickup(scene, x, z, roll < 0.4 ? 'medkit' : roll < 0.75 ? 'ammo' : roll < 0.9 ? 'rifle' : 'shotgun'));
    return;
  }
  if (roll < 0.07) pickups.push(new Pickup(scene, x, z, 'medkit'));
  else if (roll < 0.16) pickups.push(new Pickup(scene, x, z, 'ammo'));
  else if (roll < 0.2) pickups.push(new Pickup(scene, x, z, 'shotgun'));
  else if (roll < 0.23) pickups.push(new Pickup(scene, x, z, 'rifle'));
}

// --- Weapons ---------------------------------------------------------
function shoot() {
  const w = W(), ws = WS();
  if (ws.fireCooldown > 0 || ws.reloadTimer > 0) return;
  if (ws.mag <= 0) return startReload();

  ws.mag--; ws.fireCooldown = w.fireRate;
  shotsFired += w.pellets;
  const origin = player.muzzlePosition();
  for (let i = 0; i < w.pellets; i++) {
    bullets.push(new Bullet(scene, town, origin, player.aimDirection(w.spread), w.bulletSpeed, w.damage, currentWeapon, 'player'));
  }
  gore.burst(origin.x, origin.y, origin.z, 3, 0.35);
  sfx.shoot(currentWeapon);
  shake = Math.min(shake + w.kick * 40, 1.6);
  player.addRecoil(w.kick);
  if (ws.mag === 0 && ws.reserve > 0) startReload();
}

const W = () => CONFIG.weapons[currentWeapon];
const WS = () => weaponState[currentWeapon];

function startReload() {
  if (WS().reloadTimer > 0 || WS().mag >= W().magazine || WS().reserve <= 0) return;
  WS().reloadTimer = W().reloadTime;
  sfx.reload();
}

function finishReload() {
  const take = Math.min(W().magazine - WS().mag, WS().reserve);
  WS().mag += take; WS().reserve -= take;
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
  } else if (p.kind === 'crate') {
    for (const k of ownedWeapons) weaponState[k].reserve += Math.round(CONFIG.weapons[k].reserve * 0.5);
    player.heal(20);
    if (!ownedWeapons.has('shotgun')) {
      ownedWeapons.add('shotgun');
      weaponState.shotgun.reserve = CONFIG.weapons.shotgun.reserve;
      switchWeapon('shotgun');
    }
    score += 150;
  } else {
    ownedWeapons.add(p.kind);
    weaponState[p.kind].reserve += CONFIG.weapons[p.kind].reserve;
    switchWeapon(p.kind);
  }
  sfx.pickup();
  gore.burst(p.x, 1.4, p.z, 8, 0.4);
  return true;
}

/** Keep bodies from stacking on top of each other. */
function separateCrowd() {
  const crowd = [...zombies.filter((z) => !z.dead), ...bandits.filter((b) => !b.dead)];
  for (let i = 0; i < crowd.length; i++) {
    for (let j = i + 1; j < crowd.length; j++) {
      const a = crowd[i], b = crowd[j];
      const dx = b.x - a.x, dz = b.z - a.z;
      const d = Math.hypot(dx, dz), min = a.radius + b.radius;
      if (d <= 0 || d >= min) continue;
      const push = (min - d) * 0.5;
      a.x -= dx / d * push; a.z -= dz / d * push;
      b.x += dx / d * push; b.z += dz / d * push;
    }
  }
}

function stepWaves(dt) {
  if (!waveActive) {
    betweenWave -= dt;
    if (betweenWave <= 0) startWave(wave + 1);
    return;
  }
  if (spawnQueue > 0 || banditQueue > 0) {
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      if (banditQueue > 0 && Math.random() < 0.4) { spawnBandit(); banditQueue--; }
      else if (spawnQueue > 0) { spawnZombie(); spawnQueue--; }
      spawnTimer = Math.max(CONFIG.wave.minInterval, CONFIG.wave.spawnInterval - wave * 0.04);
    }
    return;
  }
  if (zombies.some((z) => !z.dead) || bandits.some((b) => !b.dead)) return;
  waveActive = false;
  betweenWave = CONFIG.wave.delay;
  score += 250 * wave;
  showBanner('TOWN QUIET… FOR NOW');
}

// --- HUD -------------------------------------------------------------
function updateHUD() {
  $('hud-wave').textContent = wave;
  $('hud-score').textContent = score;
  $('hud-kills').textContent = kills + banditKills;
  $('hud-left').textContent = spawnQueue + banditQueue + zombies.filter((z) => !z.dead).length + bandits.filter((b) => !b.dead).length;
  $('health-fill').style.width = clamp((player.health / player.maxHealth) * 100, 0, 100) + '%';
  $('health-text').textContent = Math.ceil(player.health);

  $('weapon-name').textContent = W().name;
  $('ammo-mag').textContent = WS().mag;
  $('ammo-reserve').textContent = WS().reserve;
  const reloading = WS().reloadTimer > 0;
  $('reload-fill').style.width = reloading ? ((1 - WS().reloadTimer / W().reloadTime) * 100) + '%' : '0%';
  $('reload-text').textContent = reloading ? 'RELOADING…' : (WS().mag === 0 && WS().reserve > 0 ? 'Press R to reload' : '');
  const camp = campAt(town, player.pos.x, player.pos.z);
  $('zone').textContent = camp ? `CAMP ${town.camps.indexOf(camp) + 1} · SAFE-ISH` : 'THE BLOOD TOWN';
  $('damage-vignette').classList.toggle('hit', player.hurtFlash > 0);
}

// --- Update ----------------------------------------------------------
function damageTarget(target, dmg, hit, x, y, z, isZombie) {
  const wasAlive = !target.dead;
  target.takeDamage(dmg, hit === 'headshot');
  gore.hit(x, clamp(y, 0.6, target.height), z, target.type === 'brute');
  sfx.zombieHit();
  if (wasAlive && target.dead) {
    score += target.score + (hit === 'headshot' ? 50 : 0);
    if (isZombie) kills++; else banditKills++;
    sfx.zombieDie();
    gore.kill(target.x, 1.1, target.z);
    dropPickup(target.x, target.z, isZombie ? target.type : 'bandit');
    if (!isZombie) showBanner('BANDIT DOWN');
  }
}

function update(dt) {
  if (state !== STATE.PLAYING) { input.consumeLook(); return; }
  playTime += dt;

  player.update(dt, { forward: input.forward, strafe: input.strafe, sprint: input.sprint }, input.consumeLook());
  if (!player.alive) return gameOver();

  for (const k of Object.keys(weaponState)) weaponState[k].fireCooldown = Math.max(0, weaponState[k].fireCooldown - dt);
  const w = CONFIG.weapons[currentWeapon], ws = weaponState[currentWeapon];
  if (ws.reloadTimer > 0) {
    ws.reloadTimer -= dt;
    if (ws.reloadTimer <= 0) finishReload();
  }
  const pressed = input.consumePress();
  if (w.auto ? input.shooting : pressed) shoot();

  stepWaves(dt);

  // Zombies
  for (const z of zombies) {
    if (z.update(dt, player) > 0) {
      sfx.playerHurt();
      gore.burst(player.pos.x, 1.2, player.pos.z, 10, 0.8);
      shake = Math.min(shake + 0.9, 1.8);
    }
  }
  if (!player.alive) return gameOver();

  // Bandits (they fire back)
  for (let i = bandits.length - 1; i >= 0; i--) {
    const b = bandits[i];
    const shot = b.update(dt, player);
    if (shot) {
      bullets.push(new Bullet(scene, town, shot.origin, shot.dir, shot.speed, shot.damage, 'bandit', 'bandit'));
      sfx.shoot('pistol');
    }
    if (b.dead && b.deathTime > CONFIG.zombie.deathTime) { b.dispose(); bandits.splice(i, 1); }
  }

  separateCrowd();
  for (let i = zombies.length - 1; i >= 0; i--) {
    if (zombies[i].dead && zombies[i].deathTime > CONFIG.zombie.deathTime) { zombies[i].dispose(); zombies.splice(i, 1); }
  }

  // Bullets vs everyone
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.update(dt);
    if (!b.dead) {
      const targets = b.owner === 'player' ? [...zombies, ...bandits] : [player];
      for (const t of targets) {
        const hit = b.checkHit(t);
        if (!hit) continue;
        b.dead = true;
        if (b.owner === 'player') {
          shotsHit++;
          damageTarget(t, b.damage, hit, b.pos.x, b.pos.y, b.pos.z, zombies.includes(t));
        } else {
          player.takeDamage(b.damage);
          sfx.playerHurt();
          gore.burst(player.pos.x, 1.2, player.pos.z, 8, 0.7);
          shake = Math.min(shake + 0.8, 1.6);
        }
        break;
      }
    }
    if (b.dead) { b.dispose(); bullets.splice(i, 1); }
  }
  if (!player.alive) return gameOver();

  // Pickups
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.update(dt);
    if (p.dead || (p.checkPickup(player) && applyPickup(p))) { p.dispose(); pickups.splice(i, 1); }
  }

  // Camp capture: clear the dead inside a camp and it counts as held.
  for (let i = 0; i < town.camps.length; i++) {
    if (campsCleared.has(i)) continue;
    const c = town.camps[i];
    const inside = zombies.filter((z) => !z.dead && Math.hypot(z.x - c.x, z.z - c.z) < 9).length;
    if (inside === 0 && Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < c.radius && wave > 0) {
      campsCleared.add(i);
      score += 300;
      showBanner(`CAMP ${i + 1} HELD`);
    }
  }

  gore.update(dt);
  shake = Math.max(0, shake - dt * CONFIG.fx.shakeDecay);
  updateHUD();
}

function render(dt) {
  elapsed += dt;
  world.update(dt, player.pos);
  if (shake > 0) {
    camera.position.x += rand(-shake, shake) * 0.06;
    camera.position.y += rand(-shake, shake) * 0.06;
  }
  renderer.render(scene, camera);
}

let last = performance.now();
let sinceRender = 0;

function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (booted && state !== STATE.LOADING) {
    update(dt);
    // The simulation runs every frame; drawing is capped at targetFps so a
    // slow machine degrades the picture instead of the game logic.
    sinceRender += dt * 1000;
    if (sinceRender >= 1000 / CONFIG.render.targetFps) { sinceRender = 0; render(dt); }
  }
  requestAnimationFrame(loop);
}

// --- Wiring ----------------------------------------------------------
$('start-btn').addEventListener('click', startGame);
$('restart-btn').addEventListener('click', startGame);
$('restart-btn-2').addEventListener('click', startGame);
$('resume-btn').addEventListener('click', togglePause);
input.onPause = togglePause;
input.onReload = startReload;
input.onDash = () => {
  if (state === STATE.PLAYING && player.tryDash(
    -Math.sin(player.yaw) * input.forward + Math.cos(player.yaw) * input.strafe,
    -Math.cos(player.yaw) * input.forward - Math.sin(player.yaw) * input.strafe,
  )) sfx.dash();
};
input.onWeapon = switchWeapon;

try { boot(); } catch (err) {
  console.error('CRUOR failed to boot:', err);
  const l = $('loading');
  if (l) {
    l.classList.remove('hidden');
    l.innerHTML = '<div class="panel small-panel"><h2>WebGL unavailable</h2><p class="lore">CRUOR needs WebGL. Enable hardware acceleration or use another browser.</p></div>';
  }
}
requestAnimationFrame(loop);

// Debug hooks for smoke tests (?debug=1). No effect during normal play.
if (new URLSearchParams(window.location.search).has('debug')) {
  const G = window.__cruor = {
    snapshot: () => ({
      state, wave, score, kills, banditKills, shotsFired, shotsHit, time: playTime,
      weapon: currentWeapon, mag: weaponState[currentWeapon].mag, reserve: weaponState[currentWeapon].reserve,
      player: { x: player.pos.x, y: player.pos.y, z: player.pos.z, health: player.health, alive: player.alive },
      zombies: zombies.map((z) => ({ x: z.x, z: z.z, hp: z.hp, type: z.type, dead: z.dead })),
      bandits: bandits.map((b) => ({ x: b.x, z: b.z, hp: b.hp, dead: b.dead })),
      pools: gore.counts.pools, particles: gore.counts.particles,
      pickups: pickups.length, shots: bullets.length, camps: town.camps.length, campsCleared: campsCleared.size,
    }),
    spawnAt: (x, z, type = 'walker') => zombies.push(new Zombie(scene, town, x, z, type, wave)),
    spawnBanditAt: (x, z) => bandits.push(new Bandit(scene, town, x, z)),
    restart: () => startGame(),
    selectWeapon: (key) => switchWeapon(key),
    giveWeapon: (key) => {
      if (!CONFIG.weapons[key]) return;
      ownedWeapons.add(key);
      Object.assign(weaponState[key], { mag: CONFIG.weapons[key].magazine, reserve: CONFIG.weapons[key].reserve });
      switchWeapon(key);
    },
    setMag: (key, n) => { if (weaponState[key]) weaponState[key].mag = n; },
    hurtPlayer: (n) => player.takeDamage(n),
    lookAt: (x, y, z) => {
      const dx = x - player.pos.x, dy = y - player.pos.y, dz = z - player.pos.z;
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    },
  };
}
