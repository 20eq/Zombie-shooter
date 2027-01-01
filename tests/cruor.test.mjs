// CRUOR (3D world) — core tests that run headlessly in Node.
// three.js core works without a WebGL context (Scene / Mesh / Vector math),
// so the geometry, collision, gore caps and player maths are all testable.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import * as THREE from '../worlds/cruor/vendor/three/three.module.js';
import { CONFIG } from '../worlds/cruor/js/config.js';
import { segmentHitsCylinder, horizDist, clampToArena, rayPointDistance } from '../worlds/cruor/js/utils.js';
import { Gore } from '../worlds/cruor/js/gore.js';
import { Zombie } from '../worlds/cruor/js/zombie.js';
import { Bullet } from '../worlds/cruor/js/bullet.js';
import { Pickup } from '../worlds/cruor/js/pickups.js';
import { Player } from '../worlds/cruor/js/player.js';

const makeScene = () => new THREE.Scene();
const makeCamera = () => new THREE.PerspectiveCamera(CONFIG.camera.fov, 16 / 9, CONFIG.camera.near, CONFIG.camera.far);

test('swept cylinder collision catches thin targets between frames', () => {
  assert.notEqual(segmentHitsCylinder(0, 0, 0, -10, 0, -5, 0.9), null, 'crosses the cylinder');
  assert.equal(segmentHitsCylinder(0, 0, 0, -10, 30, -5, 0.9), null, 'misses it');
  // A very thin cylinder mid-segment: an endpoint-only test would miss this.
  assert.notEqual(segmentHitsCylinder(0, 0, 0, -10, 0, -5, 0.02), null, 'swept, not endpoint-only');
});

test('a bullet flying at a zombie registers a hit', () => {
  const scene = makeScene();
  const z = new Zombie(scene, 0, -6, 'walker', 1);
  const b = new Bullet(scene, new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(0, 0, -1), 46, 30, 'pistol');
  let hit = null;
  for (let i = 0; i < 40 && !hit; i++) { b.update(0.016); hit = b.checkHit(z); }
  assert.ok(hit, 'expected a hit from a head-on round');
});

test('a round at head height scores a headshot', () => {
  const scene = makeScene();
  const z = new Zombie(scene, 0, -6, 'walker', 1);
  const b = new Bullet(scene, new THREE.Vector3(0, z.headPosition.y, 0), new THREE.Vector3(0, 0, -1), 46, 30, 'pistol');
  let hit = null;
  for (let i = 0; i < 40 && !hit; i++) { b.update(0.016); hit = b.checkHit(z); }
  assert.equal(hit, 'headshot');
});

test('bullets passing above a zombie do not hit it', () => {
  const scene = makeScene();
  const z = new Zombie(scene, 0, -6, 'walker', 1);
  const high = new THREE.Vector3(0, z.height + 6, 0);
  const b = new Bullet(scene, high, new THREE.Vector3(0, 0, -1), 46, 30, 'pistol');
  let hit = null;
  for (let i = 0; i < 40 && !hit; i++) { b.update(0.016); hit = b.checkHit(z); }
  assert.equal(hit, null, 'no hit when flying over the head');
});

test('zombies take body damage and double on headshots', () => {
  const scene = makeScene();
  const z = new Zombie(scene, 0, 0, 'walker', 1);
  const hp0 = z.hp;
  z.takeDamage(20, false);
  assert.equal(z.hp, hp0 - 20);
  z.takeDamage(20, true);
  assert.equal(z.hp, hp0 - 60, 'headshots double damage');
  z.takeDamage(9999, false);
  assert.equal(z.dead, true);
  assert.equal(z.takeDamage(10, false), 0, 'a dead zombie absorbs nothing more');
});

test('zombies walk toward the player and hit them in reach', () => {
  const scene = makeScene();
  const cam = makeCamera();
  const player = new Player(scene, cam);
  player.reset();
  const z = new Zombie(scene, 0, -8, 'walker', 1);
  const startDist = horizDist(z.x, z.z, player.pos.x, player.pos.z);
  for (let i = 0; i < 60; i++) z.update(0.016, player);
  const endDist = horizDist(z.x, z.z, player.pos.x, player.pos.z);
  assert.ok(endDist < startDist, 'zombie closed the distance');

  const inReach = new Zombie(scene, player.pos.x, player.pos.z - 1, 'walker', 1);
  inReach.attackCooldown = 0;
  assert.ok(inReach.update(0.016, player) > 0, 'attacks in melee range');
  assert.ok(player.health < player.maxHealth, 'player took damage');
  assert.equal(inReach.update(0.016, player), 0, 'respects attack cooldown');
});

test('blood pools and droplets stay within their caps and expire', () => {
  const scene = makeScene();
  const gore = new Gore(scene);
  for (let i = 0; i < 120; i++) gore.kill(0, 1, 0);
  assert.ok(gore.decals.length <= CONFIG.fx.maxDecals, `pools capped at ${CONFIG.fx.maxDecals}`);
  assert.ok(gore.particles.length <= CONFIG.fx.maxParticles, `droplets capped at ${CONFIG.fx.maxParticles}`);
  assert.ok(gore.decals.length > 0 && gore.particles.length > 0, 'gore was actually created');
  gore.update(1000);
  assert.equal(gore.decals.length, 0, 'pools eventually fade');
  assert.equal(gore.particles.length, 0, 'droplets eventually land and vanish');
});

test('gore spray is removed from the scene when cleared', () => {
  const scene = makeScene();
  const gore = new Gore(scene);
  gore.kill(0, 1, 0);
  const before = scene.children.length;
  assert.ok(before > 0);
  gore.clear();
  assert.equal(gore.decals.length, 0);
  assert.equal(gore.particles.length, 0);
  assert.ok(scene.children.length < before, 'scene children cleaned up');
});

test('player move, dash, heal and death', () => {
  const scene = makeScene();
  const cam = makeCamera();
  const p = new Player(scene, cam);
  p.reset();
  assert.equal(p.alive, true);
  assert.equal(p.pos.y, CONFIG.player.eyeHeight);

  const startZ = p.pos.z;
  p.update(0.1, { forward: 1, strafe: 0, sprint: false }, { dx: 0, dy: 0 });
  assert.ok(p.pos.z < startZ, 'walks forward along -z at yaw 0');

  const dashed = p.tryDash(0, -1);
  assert.equal(dashed, true, 'dash starts');
  assert.equal(p.tryDash(0, -1), false, 'dash cannot be spammed while on cooldown');

  p.takeDamage(40);
  assert.equal(p.health, p.maxHealth - 40);
  p.heal(15);
  assert.equal(p.health, p.maxHealth - 25);
  p.takeDamage(9999);
  assert.equal(p.health, 0);
  assert.equal(p.alive, false);
});

test('player is clamped inside the arena', () => {
  const scene = makeScene();
  const cam = makeCamera();
  const p = new Player(scene, cam);
  p.reset();
  p.pos.x = 9999;
  p.update(0.016, { forward: 0, strafe: 0, sprint: false }, { dx: 0, dy: 0 });
  assert.ok(Math.hypot(p.pos.x, p.pos.z) <= CONFIG.player.bounds + 1);

  const c = clampToArena(500, 0, 60);
  assert.ok(Math.abs(c.x - 60) < 1e-9);
  assert.equal(horizDist(0, 0, 3, 4), 5);
});

test('aim direction follows yaw and pitch and spreads when told to', () => {
  const scene = makeScene();
  const cam = makeCamera();
  const p = new Player(scene, cam);
  p.reset();
  p.yaw = 0; p.pitch = 0;
  const straight = p.aimDirection(0);
  assert.ok(Math.abs(straight.x) < 1e-9 && Math.abs(straight.z + 1) < 1e-9, 'points down -z at yaw 0');

  p.yaw = Math.PI / 2; // face -x
  const left = p.aimDirection(0);
  assert.ok(Math.abs(left.x + 1) < 1e-6, 'turns with yaw');

  p.yaw = 0; p.pitch = 0;
  let differed = false;
  const base = p.aimDirection(0);
  for (let i = 0; i < 20 && !differed; i++) {
    const shot = p.aimDirection(CONFIG.weapons.shotgun.spread);
    if (Math.abs(shot.x - base.x) > 1e-4) differed = true;
  }
  assert.ok(differed, 'spread produces variation');
});

test('pickups are detected and expire', () => {
  const scene = makeScene();
  const cam = makeCamera();
  const p = new Player(scene, cam);
  p.reset();
  const pk = new Pickup(scene, 0, 0, 'medkit');
  assert.equal(pk.checkPickup(p), true, 'pickup within reach is collected');
  const far = new Pickup(scene, 40, 40, 'ammo');
  assert.equal(far.checkPickup(p), false, 'far pickup is not collected');
  pk.update(CONFIG.pickup.life + 1);
  assert.equal(pk.dead, true, 'pickups expire');
});

test('ray distance helper measures perpendicular approach', () => {
  // ray along -z from origin; point 2 units to the side, 5 units ahead
  const d = rayPointDistance(0, 0, 0, -1, 2, -5);
  assert.ok(Math.abs(d - 2) < 1e-9);
  // point behind the ray uses straight distance
  const behind = rayPointDistance(0, 0, 0, -1, 0, 4);
  assert.ok(Math.abs(behind - 4) < 1e-9);
});

test('every DOM id the 3D game touches exists in its HTML', async () => {
  const fs = await import('node:fs');
  const html = fs.readFileSync(new URL('../worlds/cruor/index.html', import.meta.url), 'utf8');
  const main = fs.readFileSync(new URL('../worlds/cruor/js/main.js', import.meta.url), 'utf8');
  const ids = [...new Set([...main.matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]))];
  assert.ok(ids.length > 20, 'sanity: found the id lookups');
  const missing = ids.filter(id => !html.includes(`id="${id}"`));
  assert.deepEqual(missing, [], 'no missing element ids');
});

test('every three.js API the 3D modules reference actually exists', async () => {
  const fs = await import('node:fs');
  const dir = new URL('../worlds/cruor/js/', import.meta.url);
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.js'));
  const used = new Set();
  for (const f of files) {
    const src = fs.readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/THREE\.([A-Za-z0-9_]+)/g)) used.add(m[1]);
  }
  assert.ok(used.size > 10, 'sanity: found THREE.* references');
  const unknown = [...used].filter(a => !(a in THREE));
  assert.deepEqual(unknown, [], 'no unknown THREE APIs');
});
