// Runtime harness: boots the real js/main.js against a tiny hand-rolled DOM
// stub (no jsdom, no dependencies) so the game loop, firing, reload, weapon
// switching, restart and touch activation are actually exercised in tests.

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../worlds/bloodshooter/js/config.js';

// ---------------------------------------------------------------------------
// Minimal DOM stub
// ---------------------------------------------------------------------------
class ClassList {
  constructor() { this.set = new Set(); }
  add(...c) { c.forEach(x => this.set.add(x)); }
  remove(...c) { c.forEach(x => this.set.delete(x)); }
  contains(c) { return this.set.has(c); }
  toggle(c, force) {
    const on = force === undefined ? !this.set.has(c) : !!force;
    if (on) this.set.add(c); else this.set.delete(c);
    return on;
  }
}

class FakeElement {
  constructor(id = '') {
    this.id = id;
    this.classList = new ClassList();
    this.style = {};
    this.textContent = '';
    this.listeners = new Map();
    this.offsetWidth = 0;
    this.knob = null;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const arr = this.listeners.get(type);
    if (arr) this.listeners.set(type, arr.filter(f => f !== fn));
  }
  dispatch(type, event = {}) {
    for (const fn of this.listeners.get(type) ?? []) fn({ preventDefault() {}, ...event });
  }
  querySelector() { return this.knob ?? new FakeElement('knob'); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720 }; }
  getContext() { return ctxStub; }
  focus() {}
}

const noop = () => {};
const gradientStub = { addColorStop: noop };
const ctxStub = new Proxy({}, {
  get(_t, prop) {
    if (prop === 'canvas') return { width: 1280, height: 720 };
    if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => gradientStub;
    if (prop === 'measureText') return () => ({ width: 10 });
    return noop;
  },
  set() { return true; },
});

const elements = new Map();
const ids = [
  'game', 'hud', 'start-screen', 'pause-screen', 'gameover-screen', 'wave-banner',
  'damage-vignette', 'hud-wave', 'hud-score', 'hud-kills', 'hud-left',
  'health-fill', 'health-text', 'weapon-name', 'ammo-mag', 'ammo-reserve',
  'reload-fill', 'reload-text', 'final-wave', 'final-score', 'final-kills',
  'final-acc', 'final-time', 'start-btn', 'restart-btn', 'restart-btn-2',
  'resume-btn', 'touch-controls', 'stick-move', 'stick-aim', 'fire-btn',
];
for (const id of ids) elements.set(id, new FakeElement(id));

const windowListeners = new Map();
const fakeWindow = {
  innerWidth: 1280,
  innerHeight: 720,
  devicePixelRatio: 1,
  location: { search: '?debug=1' },
  addEventListener(type, fn) {
    if (!windowListeners.has(type)) windowListeners.set(type, []);
    windowListeners.get(type).push(fn);
  },
  removeEventListener(type, fn) {
    const arr = windowListeners.get(type);
    if (arr) windowListeners.set(type, arr.filter(f => f !== fn));
  },
  dispatch(type, event = {}) {
    for (const fn of windowListeners.get(type) ?? []) fn({ preventDefault() {}, ...event });
  },
  matchMedia: () => ({ matches: false }),
  requestAnimationFrame: (cb) => { rafQueue.push(cb); return rafQueue.length; },
};
fakeWindow.window = fakeWindow;

let rafQueue = [];
let clock = 0;

const fakeDocument = {
  getElementById: (id) => elements.get(id) ?? null,
  querySelector: (sel) => (sel.startsWith('#') ? elements.get(sel.slice(1)) : null),
  addEventListener: fakeWindow.addEventListener.bind(fakeWindow),
  body: new FakeElement('body'),
  documentElement: new FakeElement('html'),
};

globalThis.window = fakeWindow;
globalThis.document = fakeDocument;
// Node 21+ defines a read-only `navigator`, so override it defensively.
Object.defineProperty(globalThis, 'navigator', {
  value: { maxTouchPoints: 0 },
  configurable: true,
  writable: true,
});
globalThis.requestAnimationFrame = fakeWindow.requestAnimationFrame;
globalThis.cancelAnimationFrame = noop;
globalThis.performance = { now: () => clock };
globalThis.AudioContext = undefined;

// ---------------------------------------------------------------------------
// Harness helpers
// ---------------------------------------------------------------------------
let game;   // window.__game from main.js
let canvas;

function runFrames(n) {
  for (let i = 0; i < n; i++) {
    clock += 16.7;
    const cbs = rafQueue;
    rafQueue = [];
    for (const cb of cbs) cb(clock);
  }
}

function press(x = 900, y = 300) {
  canvas.dispatch('mousemove', { clientX: x, clientY: y });
  canvas.dispatch('mousedown', { button: 0 });
  fakeWindow.dispatch('mouseup', { button: 0 });
}

function click(el) {
  el.dispatch('click', {});
}

before(async () => {
  await import('../worlds/bloodshooter/js/main.js');
  canvas = elements.get('game');
  game = fakeWindow.__game;
  assert.ok(game, 'debug hook exposed when ?debug=1');
});

test('starts on the menu and begins play when START is clicked', () => {
  assert.equal(game.snapshot().state, 'menu');
  click(elements.get('start-btn'));
  assert.equal(game.snapshot().state, 'playing');
  assert.equal(elements.get('hud').classList.contains('hidden'), false, 'HUD visible once playing');
});

test('first wave starts at wave 1 and spawns zombies over time', () => {
  runFrames(80); // past the 0.8s pre-wave delay
  assert.equal(game.snapshot().wave, 1, 'first wave is wave 1, not 2');
  runFrames(300);
  assert.ok(game.snapshot().zombies.length > 0, 'wave 1 actually spawned zombies');
});

test('a click fires exactly one pistol round and consumes ammo', () => {
  const before = game.snapshot();
  press();
  runFrames(1);
  const after = game.snapshot();
  assert.equal(after.mag, before.mag - 1, 'one round spent per click');
  assert.equal(after.shotsFired, before.shotsFired + 1, 'one bullet emitted');
});

test('shotgun emits a full pellet spread from one click', () => {
  game.giveWeapon('shotgun');
  assert.equal(game.snapshot().weapon, 'shotgun');
  const before = game.snapshot();
  press();
  runFrames(1);
  const after = game.snapshot();
  assert.equal(after.mag, before.mag - 1);
  assert.equal(
    after.shotsFired,
    before.shotsFired + CONFIG.weapons.shotgun.pellets,
    'shotgun fires CONFIG.weapons.shotgun.pellets bullets per shot',
  );
});

test('reloading refills the magazine from reserve', () => {
  game.selectWeapon('pistol');
  press();
  runFrames(1);
  fakeWindow.dispatch('keydown', { key: 'r' });
  runFrames(90); // ~1.5s > pistol reload time
  const s = game.snapshot();
  assert.equal(s.mag, CONFIG.weapons.pistol.magazine, 'magazine topped up');
  assert.ok(s.reserve < CONFIG.weapons.pistol.reserve, 'reserve spent');
});

test('holstered weapon cooldowns still tick down, so switching back fires', () => {
  game.giveWeapon('shotgun');
  game.selectWeapon('shotgun');
  game.setMag('shotgun', 6);
  press();
  runFrames(1); // shotgun leaves an 0.85s cooldown

  game.selectWeapon('pistol');
  runFrames(120); // ~2s spent holding the pistol

  game.selectWeapon('shotgun');
  const before = game.snapshot();
  press();
  runFrames(1);
  const after = game.snapshot();
  assert.equal(after.mag, before.mag - 1, 'click after switching back is not swallowed');
  assert.equal(after.shotsFired, before.shotsFired + CONFIG.weapons.shotgun.pellets);
});

test('killing zombies scores, drops blood decals and counts kills', () => {
  game.restart();
  runFrames(5);
  const s0 = game.snapshot();
  game.spawnAt(s0.player.x + 120, s0.player.y, 'walker');

  let guard = 0;
  while (guard++ < 400) {
    const s = game.snapshot();
    const target = s.zombies.find(z => !z.dead);
    if (!target) break;
    press(target.x - s.camX, target.y - s.camY);
    runFrames(1);
    if (game.snapshot().mag === 0) {
      fakeWindow.dispatch('keydown', { key: 'r' });
      runFrames(80);
    }
  }

  const after = game.snapshot();
  assert.ok(after.kills >= 1, 'zombie died from gunfire');
  assert.ok(after.score > 0, 'kills award score');
  assert.ok(after.shotsHit >= 1, 'bullets register hits');
  assert.ok(after.decals >= 1, 'blood decals were painted');
});

test('a lethal hit ends the run and reports game over', () => {
  game.restart();
  runFrames(5);
  const s = game.snapshot();
  game.spawnAt(s.player.x + 5, s.player.y, 'brute');
  game.spawnAt(s.player.x + 6, s.player.y, 'brute');
  game.hurtPlayer(999);
  runFrames(2);
  const over = game.snapshot();
  assert.equal(over.state, 'over', 'state flips to game over');
  assert.equal(over.player.alive, false);
  assert.equal(elements.get('gameover-screen').classList.contains('hidden'), false);
});

test('restart clears pending fire presses and resets the run', () => {
  press(); // pressed while paused/over: must not leak into the new run
  game.restart();
  const before = game.snapshot();
  assert.equal(before.wave, 0, 'wave counter reset until the first wave starts');
  assert.equal(before.score, 0);
  runFrames(1);
  const after = game.snapshot();
  assert.equal(after.mag, before.mag, 'no ghost shot fired on restart');
  assert.equal(after.shotsFired, before.shotsFired);
});

test('pausing freezes the simulation and resuming continues it', () => {
  game.restart();
  runFrames(5);
  fakeWindow.dispatch('keydown', { key: 'p' });
  assert.equal(game.snapshot().state, 'paused');
  const t0 = game.snapshot().time;
  runFrames(60);
  assert.equal(game.snapshot().time, t0, 'time does not advance while paused');
  fakeWindow.dispatch('keydown', { key: 'p' });
  runFrames(60);
  assert.ok(game.snapshot().time > t0, 'time advances again after resume');
});

test('touch input reveals the touch controls without any prior touch event', () => {
  game.restart();
  assert.equal(elements.get('touch-controls').classList.contains('hidden'), true);
  fakeWindow.dispatch('touchstart', { changedTouches: [{ identifier: 1, clientX: 10, clientY: 10 }] });
  assert.equal(elements.get('touch-controls').classList.contains('hidden'), false,
    'touch controls appear as soon as a touch is seen');
});
