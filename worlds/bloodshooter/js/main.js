import { CONFIG } from './config.js';
import { clamp, rand, randInt, dist, formatTime, pickWeighted } from './utils.js';
import { Input } from './input.js';
import { Player } from './player.js';
import { Zombie } from './zombie.js';
import { Bullet } from './bullet.js';
import { Particles } from './particles.js';
import { Pickup } from './pickups.js';
import { SoundFX } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const input = new Input(canvas);
const sfx = new SoundFX();
const particles = new Particles();

let W = 0, H = 0;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// Game state
const STATE = { MENU: 'menu', PLAYING: 'playing', PAUSED: 'paused', OVER: 'over' };
let state = STATE.MENU;

let player = new Player(CONFIG.world.width / 2, CONFIG.world.height / 2);
let zombies = [];
let bullets = [];
let pickups = [];
let camX = 0, camY = 0;
let shake = 0;

let wave = 1;
let score = 0;
let kills = 0;
let shotsFired = 0;
let shotsHit = 0;
let playTime = 0;

let spawnQueue = 0;
let spawnTimer = 0;
let waveActive = false;
let betweenWaveTimer = 0;

let currentWeapon = 'pistol';
let weaponState = {}; // { mag, reserve, reloadTimer, fireCooldown }
let ownedWeapons = new Set(['pistol']);

function resetWeaponState() {
  weaponState = {};
  for (const [key, w] of Object.entries(CONFIG.weapons)) {
    weaponState[key] = { mag: w.magazine, reserve: w.reserve, reloadTimer: 0, fireCooldown: 0 };
  }
}
resetWeaponState();

function resetGame() {
  clearBannerTimeout();
  input.mousePressed = false;
  input.touchFirePressed = false;
  input.touchFireHeld = false;
  player.reset(CONFIG.world.width / 2, CONFIG.world.height / 2);
  zombies = []; bullets = []; pickups = [];
  particles.clear();
  wave = 0; score = 0; kills = 0;
  shotsFired = 0; shotsHit = 0; playTime = 0;
  currentWeapon = 'pistol';
  ownedWeapons = new Set(['pistol']);
  resetWeaponState();
  waveActive = false;
  betweenWaveTimer = 0.8;
  spawnQueue = 0;
  shake = 0;
}

function startWave(n) {
  wave = n;
  const count = CONFIG.wave.baseCount + (n - 1) * CONFIG.wave.countGrowth;
  spawnQueue = count;
  spawnTimer = 0;
  waveActive = true;
  sfx.waveStart();
  showBanner(`WAVE ${n}`);
}

function spawnZombie() {
  const margin = 60;
  const side = randInt(0, 3);
  let x, y;
  if (side === 0) { x = rand(margin, CONFIG.world.width - margin); y = margin; }
  else if (side === 1) { x = rand(margin, CONFIG.world.width - margin); y = CONFIG.world.height - margin; }
  else if (side === 2) { x = margin; y = rand(margin, CONFIG.world.height - margin); }
  else { x = CONFIG.world.width - margin; y = rand(margin, CONFIG.world.height - margin); }

  const bruteChance = Math.min(0.35, CONFIG.wave.bruteChance + (wave - 1) * CONFIG.wave.bruteChanceGrowth);
  const type = pickWeighted([
    { value: 'walker', weight: 1 - CONFIG.wave.runnerChance - bruteChance },
    { value: 'runner', weight: CONFIG.wave.runnerChance },
    { value: 'brute', weight: bruteChance },
  ]);
  zombies.push(new Zombie(x, y, type, wave));
}

function dropPickup(x, y, zombieType) {
  const roll = Math.random();
  if (zombieType === 'brute') {
    if (roll < 0.5) pickups.push(new Pickup(x, y, 'medkit'));
    else if (roll < 0.75) pickups.push(new Pickup(x, y, 'shotgun'));
    else pickups.push(new Pickup(x, y, 'rifle'));
    return;
  }
  if (roll < 0.06) pickups.push(new Pickup(x, y, 'medkit'));
  else if (roll < 0.14) pickups.push(new Pickup(x, y, 'ammo'));
  else if (roll < 0.18) pickups.push(new Pickup(x, y, 'shotgun'));
  else if (roll < 0.21) pickups.push(new Pickup(x, y, 'rifle'));
}

function shoot() {
  const w = CONFIG.weapons[currentWeapon];
  const ws = weaponState[currentWeapon];
  if (ws.fireCooldown > 0 || ws.reloadTimer > 0) return;
  if (ws.mag <= 0) { startReload(); return; }

  ws.mag--;
  ws.fireCooldown = w.fireRate;
  shotsFired += w.pellets;

  const gunX = player.x + Math.cos(player.angle) * 26;
  const gunY = player.y + Math.sin(player.angle) * 26;

  for (let i = 0; i < w.pellets; i++) {
    const a = player.angle + rand(-w.spread, w.spread);
    bullets.push(new Bullet(gunX, gunY, a, w.bulletSpeed, w.damage, currentWeapon));
  }
  particles.muzzle(gunX, gunY, player.angle);
  sfx.shoot(currentWeapon);
  shake = Math.min(shake + w.kick * 0.35, 10);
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
  const need = w.magazine - ws.mag;
  const take = Math.min(need, ws.reserve);
  ws.mag += take;
  ws.reserve -= take;
}

function switchWeapon(key) {
  if (!ownedWeapons.has(key)) return;
  if (currentWeapon === key) return;
  currentWeapon = key;
  weaponState[key].reloadTimer = 0;
}

function applyPickup(p) {
  if (p.kind === 'medkit') {
    if (player.health >= player.maxHealth) return false;
    player.heal(35);
  } else if (p.kind === 'ammo') {
    for (const k of ownedWeapons) weaponState[k].reserve += CONFIG.weapons[k].reserve;
  } else if (p.kind === 'shotgun' || p.kind === 'rifle') {
    ownedWeapons.add(p.kind);
    weaponState[p.kind].reserve += CONFIG.weapons[p.kind].reserve;
    switchWeapon(p.kind);
  }
  sfx.pickup();
  particles.burst(p.x, p.y, 10, '#fca311', 30, 120, 0.2, 0.5, 2, 4);
  return true;
}

// ---------- DOM helpers ----------
const $ = (id) => document.getElementById(id);
const hud = $('hud'), startScreen = $('start-screen'), pauseScreen = $('pause-screen'), overScreen = $('gameover-screen');

let bannerTimeout = null;

function clearBannerTimeout() {
  if (bannerTimeout !== null) {
    clearTimeout(bannerTimeout);
    bannerTimeout = null;
  }
}

function showBanner(text) {
  const b = $('wave-banner');
  clearBannerTimeout();
  b.textContent = text;
  b.classList.remove('hidden');
  // restart animation
  b.style.animation = 'none';
  void b.offsetWidth;
  b.style.animation = '';
  bannerTimeout = setTimeout(() => {
    b.classList.add('hidden');
    bannerTimeout = null;
  }, 2300);
}

function updateHUD() {
  $('hud-wave').textContent = wave;
  $('hud-score').textContent = score;
  $('hud-kills').textContent = kills;
  const left = spawnQueue + zombies.filter(z => !z.dead).length;
  $('hud-left').textContent = left;

  const hpPct = clamp((player.health / player.maxHealth) * 100, 0, 100);
  $('health-fill').style.width = hpPct + '%';
  $('health-text').textContent = Math.ceil(player.health);

  const w = CONFIG.weapons[currentWeapon];
  const ws = weaponState[currentWeapon];
  $('weapon-name').textContent = w.name + (ownedWeapons.size > 1 ? `  [${[...ownedWeapons].map(k => k[0].toUpperCase()).join(' ')}]` : '');
  $('ammo-mag').textContent = ws.mag;
  $('ammo-reserve').textContent = ws.reserve;
  if (ws.reloadTimer > 0) {
    const t = 1 - ws.reloadTimer / w.reloadTime;
    $('reload-fill').style.width = (t * 100) + '%';
    $('reload-text').textContent = 'RELOADING…';
  } else {
    $('reload-fill').style.width = '0%';
    $('reload-text').textContent = ws.mag === 0 && ws.reserve > 0 ? 'Press R to reload' : '';
  }

  const vig = $('damage-vignette');
  vig.classList.toggle('hit', player.hurtFlash > 0);
}

function showScreen(name) {
  startScreen.classList.toggle('hidden', name !== 'menu');
  pauseScreen.classList.toggle('hidden', name !== 'paused');
  overScreen.classList.toggle('hidden', name !== 'over');
  hud.classList.toggle('hidden', name === 'menu');
  $('touch-controls').classList.toggle('hidden', !(name === 'playing' && input.isTouch));
}

function refreshTouchControls() {
  if (state === STATE.MENU || state === STATE.OVER) return;
  $('touch-controls').classList.toggle('hidden', !(state === STATE.PLAYING && input.isTouch));
}

function gameOver() {
  state = STATE.OVER;
  sfx.gameOver();
  particles.bloodBurst(player.x, player.y, true);
  $('final-wave').textContent = wave;
  $('final-score').textContent = score;
  $('final-kills').textContent = kills;
  const acc = shotsFired > 0 ? Math.round((shotsHit / shotsFired) * 100) : 0;
  $('final-acc').textContent = acc + '%';
  $('final-time').textContent = formatTime(playTime);
  showScreen('over');
}

function startGame() {
  sfx.init(); sfx.resume();
  resetGame();
  state = STATE.PLAYING;
  showScreen('playing');
}

function togglePause() {
  if (state === STATE.PLAYING) { state = STATE.PAUSED; showScreen('paused'); }
  else if (state === STATE.PAUSED) { state = STATE.PLAYING; showScreen('playing'); }
}

$('start-btn').addEventListener('click', startGame);
$('restart-btn').addEventListener('click', startGame);
$('restart-btn-2').addEventListener('click', startGame);
$('resume-btn').addEventListener('click', togglePause);

input.onTouchDetected = refreshTouchControls;
input.onPause = togglePause;
input.onReload = startReload;
input.onDash = () => { if (state === STATE.PLAYING && player.tryDash(input.moveVector)) sfx.dash(); };
input.onWeapon = switchWeapon;

// ---------- Update ----------
function update(dt) {
  if (state !== STATE.PLAYING) return;
  playTime += dt;

  // Aim in world coords
  let aimX, aimY;
  if (input.touchAim.active) {
    aimX = player.x + input.touchAim.x * 200;
    aimY = player.y + input.touchAim.y * 200;
  } else {
    aimX = input.mouseX + camX;
    aimY = input.mouseY + camY;
  }

  player.update(dt, input.moveVector, input.sprinting, aimX, aimY);
  if (!player.alive) { gameOver(); return; }

  // Weapons — advance every weapon's fire cooldown so switching back to a
  // recently-fired weapon does not swallow the next click.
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

  // Spawning
  if (waveActive) {
    if (spawnQueue > 0) {
      spawnTimer -= dt;
      const interval = Math.max(CONFIG.wave.minSpawnInterval, CONFIG.wave.spawnInterval - wave * 0.04);
      if (spawnTimer <= 0) {
        spawnZombie();
        spawnQueue--;
        spawnTimer = interval;
      }
    } else if (zombies.every(z => z.dead)) {
      waveActive = false;
      betweenWaveTimer = 2.5;
      score += 250 * wave;
      showBanner('WAVE CLEARED!');
    }
  } else {
    betweenWaveTimer -= dt;
    if (betweenWaveTimer <= 0) startWave(wave + 1);
  }

  // Zombies
  let damageTaken = 0;
  for (const z of zombies) {
    const dmg = z.update(dt, player) || 0;
    if (dmg > 0) {
      damageTaken += dmg;
      sfx.playerHurt();
      particles.bloodBurst(player.x, player.y, false);
      shake = Math.min(shake + 4, 12);
    }
  }
  // A zombie may have killed the player this frame — stop here so a medkit
  // cannot heal a dead player and game over reports the real health.
  if (!player.alive) { gameOver(); return; }

  // Separation (simple pairwise, capped for perf)
  for (let i = 0; i < zombies.length; i++) {
    const a = zombies[i];
    if (a.dead) continue;
    for (let j = i + 1; j < zombies.length; j++) {
      const b = zombies[j];
      if (b.dead) continue;
      const d = dist(a.x, a.y, b.x, b.y);
      const min = a.radius + b.radius;
      if (d > 0 && d < min) {
        const push = (min - d) * 0.5;
        const dx = (b.x - a.x) / d, dy = (b.y - a.y) / d;
        a.x -= dx * push; a.y -= dy * push;
        b.x += dx * push; b.y += dy * push;
      }
    }
  }
  zombies = zombies.filter(z => !(z.dead && z.deathTime > CONFIG.zombie.deathFadeTime));

  // Bullets vs zombies
  for (const b of bullets) {
    b.update(dt);
    if (b.dead) continue;
    for (const z of zombies) {
      if (z.dead) continue;
      const hit = b.checkHit(z);
      if (hit) {
        b.dead = true;
        shotsHit++;
        const wasAlive = !z.dead;
        z.takeDamage(b.damage, hit === 'headshot');
        particles.bloodBurst(b.x, b.y, z.type === 'brute');
        if (hit === 'headshot') particles.burst(b.x, b.y, 8, '#ff6b6b', 60, 200, 0.2, 0.5, 2, 4);
        sfx.zombieHit();
        if (wasAlive && z.dead) {
          kills++;
          score += z.score + (hit === 'headshot' ? 50 : 0);
          sfx.zombieDie();
          particles.bloodBurst(z.x, z.y, true);
          dropPickup(z.x, z.y, z.type);
        }
        break;
      }
    }
  }
  bullets = bullets.filter(b => !b.dead);

  // Pickups
  for (const p of pickups) {
    p.update(dt);
    if (!p.dead && p.checkPickup(player) && applyPickup(p)) p.dead = true;
  }
  pickups = pickups.filter(p => !p.dead);

  particles.update(dt);

  // Camera
  camX = clamp(player.x - W / 2, 0, Math.max(0, CONFIG.world.width - W));
  camY = clamp(player.y - H / 2, 0, Math.max(0, CONFIG.world.height - H));
  if (CONFIG.world.width < W) camX = (CONFIG.world.width - W) / 2;
  if (CONFIG.world.height < H) camY = (CONFIG.world.height - H) / 2;

  shake = Math.max(0, shake - dt * 30);

  updateHUD();
}

// ---------- Render ----------
function drawGround() {
  // Dark asphalt with subtle grid + noise dots (precomputed pattern via seeded rand)
  ctx.fillStyle = '#1c1c1c';
  ctx.fillRect(0, 0, W, H);

  const grid = 120;
  const startX = -((camX % grid) + grid) % grid;
  const startY = -((camY % grid) + grid) % grid;
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = startX; x < W; x += grid) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = startY; y < H; y += grid) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();

  // World border
  const bx = -camX, by = -camY;
  ctx.strokeStyle = 'rgba(193,18,31,0.7)';
  ctx.lineWidth = 4;
  ctx.strokeRect(bx, by, CONFIG.world.width, CONFIG.world.height);

  // Scattered debris (deterministic pseudo-random from world coords)
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  const cell = 180;
  const x0 = Math.floor(camX / cell), x1 = Math.floor((camX + W) / cell);
  const y0 = Math.floor(camY / cell), y1 = Math.floor((camY + H) / cell);
  for (let gx = x0; gx <= x1; gx++) {
    for (let gy = y0; gy <= y1; gy++) {
      const seed = Math.abs(Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453) % 1;
      if (seed > 0.4) continue;
      const px = gx * cell + seed * cell * 3 - camX;
      const py = gy * cell + ((seed * 97) % 1) * cell * 3 - camY;
      ctx.fillRect(px, py, 3, 3);
    }
  }
}

function draw() {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));

  drawGround();
  particles.drawDecals(ctx, camX, camY);

  for (const p of pickups) p.draw(ctx, camX, camY);
  for (const z of zombies) z.draw(ctx, camX, camY);
  if (player.alive) player.draw(ctx, camX, camY);
  for (const b of bullets) b.draw(ctx, camX, camY);
  particles.draw(ctx, camX, camY);

  // Crosshair (desktop only)
  if (!input.isTouch && state === STATE.PLAYING) {
    ctx.strokeStyle = '#c1121f';
    ctx.lineWidth = 2;
    const mx = input.mouseX, my = input.mouseY;
    ctx.beginPath();
    ctx.moveTo(mx - 10, my); ctx.lineTo(mx - 3, my);
    ctx.moveTo(mx + 3, my); ctx.lineTo(mx + 10, my);
    ctx.moveTo(mx, my - 10); ctx.lineTo(mx, my - 3);
    ctx.moveTo(mx, my + 3); ctx.lineTo(mx, my + 10);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillRect(mx - 1, my - 1, 2, 2);
  }

  ctx.restore();

  // Vignette
  const grad = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
}

// ---------- Loop ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

showScreen('menu');

// Debug hook for automated smoke tests (?debug=1). No effect during normal play.
if (new URLSearchParams(window.location.search).has('debug')) {
  window.__game = {
    snapshot: () => ({
      state, wave, score, kills, shotsFired, shotsHit,
      camX, camY,
      time: playTime,
      weapon: currentWeapon,
      mag: weaponState[currentWeapon].mag,
      reserve: weaponState[currentWeapon].reserve,
      player: { x: player.x, y: player.y, health: player.health, alive: player.alive },
      zombies: zombies.map(z => ({ x: z.x, y: z.y, hp: z.hp, type: z.type, dead: z.dead })),
      decals: particles.decals.length,
      particles: particles.items.length,
      pickups: pickups.length,
    }),
    spawnAt: (x, y, type = 'walker') => { zombies.push(new Zombie(x, y, type, wave)); },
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
  };
}
