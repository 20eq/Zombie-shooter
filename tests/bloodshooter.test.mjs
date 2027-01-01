import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Zombie } from '../worlds/bloodshooter/js/zombie.js';
import { Bullet } from '../worlds/bloodshooter/js/bullet.js';
import { Particles } from '../worlds/bloodshooter/js/particles.js';
import { Player } from '../worlds/bloodshooter/js/player.js';
import { Pickup } from '../worlds/bloodshooter/js/pickups.js';
import { CONFIG } from '../worlds/bloodshooter/js/config.js';
import { clamp, angleDiff, formatTime, pickWeighted } from '../worlds/bloodshooter/js/utils.js';

test('zombie takes body damage and double on headshots', () => {
  const z = new Zombie(100, 100, 'walker', 1);
  assert.equal(z.hp, CONFIG.zombieTypes.walker.hp);
  assert.equal(z.takeDamage(10, false), 10);
  assert.equal(z.takeDamage(10, true), 20);
  assert.equal(z.hp, z.maxHp - 30);
  assert.equal(z.dead, false);
});

test('zombie dies on lethal damage and ignores further hits', () => {
  const z = new Zombie(0, 0, 'walker', 1);
  z.takeDamage(9999, false);
  assert.equal(z.dead, true);
  assert.equal(z.takeDamage(10, false), 0);
});

test('brutes survive more punishment than walkers', () => {
  const brute = new Zombie(0, 0, 'brute', 1);
  const walker = new Zombie(0, 0, 'walker', 1);
  assert.ok(brute.maxHp > walker.maxHp);
  brute.takeDamage(50, false);
  assert.equal(brute.dead, false);
});

test('bullet hit detection distinguishes headshots from body shots', () => {
  const z = new Zombie(200, 200, 'walker', 1);
  z.angle = 0;
  const headX = z.x + Math.cos(z.angle) * z.radius * 0.25;
  assert.equal(new Bullet(headX, z.y, 0, 700, 10, 'pistol').checkHit(z), 'headshot');
  assert.equal(new Bullet(z.x, z.y + z.radius - 2, 0, 700, 10, 'pistol').checkHit(z), 'hit');
  assert.equal(new Bullet(z.x + 300, z.y, 0, 700, 10, 'pistol').checkHit(z), null);
});

test('bullets travel and expire', () => {
  const b = new Bullet(0, 0, 0, 700, 10, 'pistol');
  b.update(0.5);
  assert.ok(Math.abs(b.x - 350) < 1e-6);
  for (let i = 0; i < 100; i++) b.update(0.05);
  assert.equal(b.dead, true);
});

test('blood bursts spawn particles and decals within caps', () => {
  const p = new Particles();
  p.bloodBurst(50, 50, true);
  assert.ok(p.items.length > 0);
  assert.equal(p.decals.length, 1);
  for (let i = 0; i < 500; i++) p.bloodBurst(50, 50, true);
  assert.ok(p.items.length <= CONFIG.blood.maxParticles);
  assert.ok(p.decals.length <= CONFIG.blood.maxDecals);
  p.update(1000);
  assert.equal(p.items.length, 0);
  assert.equal(p.decals.length, 0);
});

test('player takes damage, heals, and dies at zero', () => {
  const pl = new Player(0, 0);
  pl.takeDamage(30);
  assert.equal(pl.health, 70);
  pl.heal(15);
  assert.equal(pl.health, 85);
  pl.takeDamage(999);
  assert.equal(pl.health, 0);
  assert.equal(pl.alive, false);
});

test('zombies in melee range damage the player on a cooldown', () => {
  const pl = new Player(0, 0);
  const z = new Zombie(10, 0, 'walker', 1);
  z.attackCooldown = 0;
  assert.ok(z.update(0.016, pl) > 0);
  assert.ok(pl.health < pl.maxHealth);
  assert.equal(z.update(0.016, pl), 0, 'respects attack cooldown');
});

test('runners are faster than walkers', () => {
  assert.ok(CONFIG.zombieTypes.runner.speed > CONFIG.zombieTypes.walker.speed);
});

test('pickups expire and expire the blink-out flag correctly', () => {
  const p = new Pickup(0, 0, 'medkit');
  assert.equal(p.dead, false);
  p.update(21);
  assert.equal(p.dead, true);
});

test('shotgun fires multiple pellets while pistol fires one', () => {
  assert.ok(CONFIG.weapons.shotgun.pellets > 1);
  assert.equal(CONFIG.weapons.pistol.pellets, 1);
});

test('utils behave', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-5, 0, 3), 0);
  assert.ok(Math.abs(angleDiff(0, Math.PI * 2)) < 1e-9);
  assert.equal(formatTime(75), '1:15');
  assert.equal(pickWeighted([{ value: 'only', weight: 1 }]), 'only');
});

test('fast bullets cannot tunnel through a runner between frames', () => {
  const runner = new Zombie(122.5, 100, 'runner', 1);
  runner.angle = Math.PI / 2; // head points away from the bullet line
  const b = new Bullet(100, 100 + 12, 0, 900, 10, 'rifle');
  b.update(0.05); // travels 45px — wider than the runner's 32px collision diameter
  assert.equal(b.checkHit(runner), 'hit', 'swept collision catches the pass-through');
});

test('headshots are not swallowed by the surrounding body hitbox', () => {
  const z = new Zombie(200, 200, 'walker', 1);
  z.angle = 0;
  const headX = z.x + z.radius * 0.25;
  const b = new Bullet(headX - 30, z.y, 0, 400, 10, 'pistol');
  let result = null;
  for (let i = 0; i < 20 && !result; i++) {
    b.update(1 / 120); // high refresh rate
    result = b.checkHit(z);
  }
  assert.equal(result, 'headshot');
});

test('a bullet that ends its path short of a zombie still misses', () => {
  const z = new Zombie(400, 400, 'walker', 1);
  const b = new Bullet(0, 0, 0, 100, 10, 'pistol');
  b.update(0.05);
  assert.equal(b.checkHit(z), null);
});

test('muzzle flashes respect the particle cap', () => {
  const p = new Particles();
  for (let i = 0; i < 400; i++) p.bloodBurst(10, 10, true);
  assert.equal(p.items.length, CONFIG.blood.maxParticles, 'filled to the cap');
  p.muzzle(10, 10, 0);
  assert.equal(p.items.length, CONFIG.blood.maxParticles, 'muzzle flash cannot exceed the cap');
});

test('zombie tuning comes from CONFIG', () => {
  const z = new Zombie(0, 0, 'walker', 3);
  assert.equal(z.maxHp, CONFIG.zombieTypes.walker.hp + 2 * CONFIG.zombie.hpGrowthPerWave);
  z.attackCooldown = 0;
  const pl = new Player(100, 100);
  z.x = pl.x; z.y = pl.y;
  z.update(1 / 60, pl);
  assert.equal(z.attackCooldown, CONFIG.zombie.attackCooldown);
});
