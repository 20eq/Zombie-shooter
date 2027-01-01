// CRUOR — The Blood Town. Headless tests: the town layout, collision,
// occlusion, combat maths and gore all run in Node without a renderer.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from '../js/config.js';
import { generateTown, moveWithCollision, hasLineOfSight, steerAround, campAt } from '../js/town.js';
import { mergeBoxes, resolveBoxes, segmentHitsBox, segmentHitsCircle } from '../js/utils.js';
import { World3D } from '../js/world3d.js';
import { buildVoxels, voxelGeometries, voxelFigureGeometry, VOXEL_MATERIALS } from '../js/voxel.js';
import { Gore } from '../js/gore.js';
import { Zombie } from '../js/zombie.js';
import { Bandit } from '../js/bandit.js';
import { Bullet } from '../js/bullet.js';
import { Pickup } from '../js/pickups.js';
import { Player } from '../js/player.js';

const town = generateTown(CONFIG);
const scene = () => new THREE.Scene();
const camera = () => new THREE.PerspectiveCamera(CONFIG.camera.fov, 16 / 9, CONFIG.camera.near, CONFIG.camera.far);

test('town is deterministic and fully inside its bounds', () => {
  const again = generateTown(CONFIG);
  assert.deepEqual(again.boxes, town.boxes);
  assert.ok(town.buildings.length > 40, 'a whole town of buildings');
  assert.ok(town.camps.length >= 3, 'survivor camps exist');
  assert.ok(town.lamps.length > 8, 'street lamps exist');
  const outside = town.boxes.filter((b) => Math.abs(b.x) > town.bounds || Math.abs(b.z) > town.bounds);
  assert.deepEqual(outside, [], 'nothing is generated outside the town');
  const atSpawn = town.boxes.filter((b) => Math.abs(b.x) < 2.5 && Math.abs(b.z) < 2.5);
  assert.deepEqual(atSpawn, [], 'the player spawns in the open');
});

test('buildings are merged to cut draw calls', () => {
  const merged = mergeBoxes([
    { x: 0, z: 0, w: 2, d: 2 }, { x: 2, z: 0, w: 2, d: 2 },
    { x: 4, z: 0, w: 2, d: 2 }, { x: 0, z: 12, w: 2, d: 2 },
  ]);
  assert.equal(merged.length, 2, 'three in a row collapse into one');
  assert.ok(town.merged.length < town.boxes.length, 'the town itself merges');
});

test('the player slides along every building and never sinks into one', () => {
  const r = CONFIG.player.radius;
  // Distance from a point to an axis-aligned box; must stay >= the radius.
  const clearance = (bx, bz, w, d, x, z) => {
    const dx = Math.max(Math.abs(x - bx) - w / 2, 0);
    const dz = Math.max(Math.abs(z - bz) - d / 2, 0);
    return Math.hypot(dx, dz);
  };
  const clear = (x, z) => Math.min(...town.boxes.map((b) => clearance(b.x, b.z, b.w, b.d, x, z)));
  let checked = 0;
  for (const b of town.boxes) {
    // Only start from a spot that is actually free — the player can never be
    // inside geometry to begin with.
    let start = null;
    for (const off of [0.5, 1.5, 3, 5]) {
      const sx = b.x, sz = b.z + b.d / 2 + r + off;
      if (clear(sx, sz) >= r - 1e-6) { start = { x: sx, z: sz }; break; }
    }
    if (!start) continue;
    checked++;
    for (const push of [1, 3, 8, 40]) {
      const p = moveWithCollision(town, start.x, start.z, 0, -push, r);
      const gap = clear(p.x, p.z);
      assert.ok(gap >= r - 1e-6, `sank ${(r - gap).toFixed(3)} into geometry near ${b.x},${b.z} (step ${push})`);
      assert.ok(p.z >= b.z - b.d / 2 - r - 0.001, `tunnelled through the collider at ${b.x},${b.z} (step ${push})`);
    }
  }
  assert.ok(checked > 40, `expected plenty of buildings to test, checked ${checked}`);
});

test('the player stays inside the town boundary', () => {
  const p = moveWithCollision(town, 0, 0, 9999, 9999, 1);
  assert.ok(Math.abs(p.x) <= town.bounds && Math.abs(p.z) <= town.bounds);
});

test('buildings occlude line of sight', () => {
  let blocked = 0;
  for (let i = 0; i < 200; i++) {
    const ax = Math.random() * 120 - 60, az = Math.random() * 120 - 60;
    const bx = Math.random() * 120 - 60, bz = Math.random() * 120 - 60;
    if (!hasLineOfSight(town, ax, az, bx, bz)) blocked++;
  }
  assert.ok(blocked > 60, `expected plenty of blocked sight lines, got ${blocked}/200`);
  assert.equal(hasLineOfSight(town, 0, 0, 0, 0), true, 'a point can always see itself');
  const wall = town.boxes[0];
  assert.equal(hasLineOfSight(town, wall.x - wall.w, wall.z, wall.x + wall.w, wall.z), false, 'a wall blocks straight through');
});

test('segment/box and segment/circle helpers behave', () => {
  assert.equal(segmentHitsBox(0, 0, 10, 0, 4, -1, 6, 1), true);
  assert.equal(segmentHitsBox(0, 0, 10, 0, 4, 5, 6, 7), false);
  assert.notEqual(segmentHitsCircle(0, 0, 0, -10, 0, -5, 1), null);
  assert.equal(segmentHitsCircle(0, 0, 0, -10, 40, -5, 1), null);
  const pushed = resolveBoxes(5, 0, 1, [{ x: 5, z: 0, w: 4, d: 4 }]);
  assert.ok(Math.abs(pushed.x - 5) > 1, 'inside a box, the circle is ejected');
});

test('zombies steer around walls instead of walking through them', () => {
  const dir = steerAround(town, 0, 0, 40, 40);
  assert.ok(Math.hypot(dir.x, dir.z) > 0.1, 'always produces a heading');
  const s = scene();
  const cam = camera();
  const player = new Player(s, cam, town);
  player.reset();
  const z = new Zombie(s, town, 0, -6, 'walker', 1);
  for (let i = 0; i < 200; i++) z.update(0.016, player);
  const insideBuilding = town.boxes.some((b) => Math.abs(z.x - b.x) < b.w / 2 && Math.abs(z.z - b.z) < b.d / 2);
  assert.equal(insideBuilding, false, 'a chasing zombie never ends up inside a building');
});

test('zombies damage the player in reach and respect the cooldown', () => {
  const s = scene();
  const player = new Player(s, camera(), town);
  player.reset();
  const z = new Zombie(s, town, player.pos.x, player.pos.z - 1, 'walker', 1);
  z.attackCooldown = 0;
  assert.ok(z.update(0.016, player) > 0);
  assert.ok(player.health < player.maxHealth);
  assert.equal(z.update(0.016, player), 0);
});

test('bandits need line of sight and shoot back', () => {
  const s = scene();
  const player = new Player(s, camera(), town);
  player.reset();
  const wall = town.boxes.find((b) => b.h > 3);
  const hidden = new Bandit(s, town, wall.x, wall.z + wall.d / 2 + 0.6);
  const camDir = Math.PI;
  player.yaw = camDir;
  // Hide the player directly behind the wall.
  player.pos.x = wall.x; player.pos.z = wall.z - wall.d / 2 - 0.6;
  hidden.fireCooldown = 0;
  let shots = 0;
  for (let i = 0; i < 30; i++) if (hidden.update(0.05, player)) shots++;
  assert.equal(shots, 0, 'no line of sight, no shots');

  // Standing in the open, the bandit opens fire.
  const open = new Bandit(s, town, 0, 14);
  player.pos.x = 0; player.pos.z = 0;
  assert.equal(hasLineOfSight(town, 0, 14, 0, 0), true, 'sanity: this line is clear');
  open.fireCooldown = 0;
  let fired = null;
  for (let i = 0; i < 10 && !fired; i++) fired = open.update(0.05, player);
  assert.ok(fired, 'bandit fires with a clear shot');
  assert.ok(fired.damage > 0);
});

test('bullets are stopped by cover and cannot tunnel through thin targets', () => {
  const s = scene();
  const wall = town.boxes.find((b) => b.h > 3);
  const b = new Bullet(s, town, new THREE.Vector3(wall.x - wall.w, 1.2, wall.z), new THREE.Vector3(1, 0, 0), 50, 30, 'pistol');
  for (let i = 0; i < 10 && !b.dead; i++) b.update(0.016);
  assert.equal(b.dead, true, 'the round dies on the wall');

  const z = new Zombie(s, town, 0, -6, 'runner', 1);
  const tracer = new Bullet(s, town, new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(0, 0, -1), 60, 30, 'pistol');
  let hit = null;
  for (let i = 0; i < 60 && !hit; i++) { tracer.update(0.016); hit = tracer.checkHit(z); }
  assert.ok(hit, 'fast round still registers on a thin runner');

  const high = new Bullet(s, town, new THREE.Vector3(0, 12, 0), new THREE.Vector3(0, 0, -1), 50, 30, 'pistol');
  let over = null;
  for (let i = 0; i < 10 && !over; i++) { high.update(0.016); over = high.checkHit(z); }
  assert.equal(over, null, 'rounds above the head miss');
});

test('headshots double damage on zombies and bandits', () => {
  const s = scene();
  const z = new Zombie(s, town, 0, 0, 'walker', 1);
  const hp = z.hp;
  z.takeDamage(20, false);
  assert.equal(z.hp, hp - 20);
  z.takeDamage(20, true);
  assert.equal(z.hp, hp - 20 - 40);
  z.takeDamage(9999, false);
  assert.equal(z.dead, true);

  const b = new Bandit(s, town, 0, 0);
  const bhp = b.hp;
  b.takeDamage(20, true);
  assert.equal(b.hp, bhp - 40);
});

test('the town is a voxel field that is rasterised deterministically', () => {
  const w = buildVoxels(town, CONFIG.voxel);
  assert.equal(w.nx, 128, 'a 128-wide cell grid at 1 unit voxels');
  assert.equal(w.data.byteLength, w.nx * w.ny * w.nz, 'one byte per cell');
  const again = buildVoxels(town, CONFIG.voxel);
  assert.deepEqual(Array.from(w.data), Array.from(again.data), 'same seed, same town');

  // Material ids actually used: buildings, roads, ground, props, perimeter.
  const used = new Set();
  for (const v of w.data) if (v) used.add(v);
  for (const id of used) assert.ok(VOXEL_MATERIALS[id], `material ${id} is defined`);
  assert.ok(used.size >= 8, `the town has varied surfaces, found ${used.size} materials`);
  assert.ok(used.has(12) && used.has(13), 'roads and bare ground are separate surfaces');
  assert.ok(used.has(14), 'the town edge is a real wall, not an invisible boundary');

  // Something tall actually exists: a flat slab would have no vertical faces.
  let maxY = 0;
  for (let y = w.ny - 1; y >= 0 && !maxY; y--) {
    for (let i = 0; i < w.nx * w.nz; i++) if (w.data[y * w.nx * w.nz + i]) { maxY = y; break; }
  }
  assert.ok(maxY >= 4, `buildings rise above the street, highest level ${maxY}`);
});

test('voxel meshing culls hidden faces and stays inside a 4 GB budget', () => {
  const w = buildVoxels(town, CONFIG.voxel);
  const { chunks, stats } = voxelGeometries(w, CONFIG.voxel.chunk);

  // A solid block costs 2 faces per side, not 6 per voxel: the whole town must
  // stay far below the naive count of every voxel face drawn.
  const solidCells = w.data.reduce((n, v) => n + (v ? 1 : 0), 0);
  const naiveFaces = solidCells * 6;
  assert.ok(stats.quads < naiveFaces * 0.5, `face culling works: ${stats.quads} quads vs ${naiveFaces} naive`);

  // The real memory ceiling for a 4 GB machine.
  assert.ok(stats.bytes <= 1024 * 1024, `voxel field is ${(stats.bytes / 1024).toFixed(0)} KB`);
  assert.ok(stats.gpuBytes <= 12 * 1024 * 1024, `buffers are ${(stats.gpuBytes / 1048576).toFixed(1)} MB`);
  assert.ok(stats.quads < 60000, `${stats.quads} quads is a low triangle budget`);
  assert.ok(chunks.length <= 80, `${chunks.length} draw-call chunks`);

  const geo = chunks[0].geometry;
  assert.equal(geo.attributes.position.count, chunks[0].quads * 6, 'two triangles per quad');
  assert.ok(geo.attributes.normal && geo.attributes.color, 'normals and baked AO colours present');
  assert.ok(geo.boundingSphere, 'chunks can be frustum culled');
});

test('every voxel face is wound to face outwards', () => {
  // A quad wound the wrong way is culled by the GPU, which would make the
  // whole town invisible. Check the geometric normal against the stored one.
  const w = buildVoxels(town, CONFIG.voxel);
  const { chunks } = voxelGeometries(w, CONFIG.voxel.chunk);
  let checked = 0;
  for (const c of chunks) {
    const p = c.geometry.attributes.position.array, n = c.geometry.attributes.normal.array;
    for (let q = 0; q < p.length / 18; q++) {
      const o = q * 18;
      const ax = p[o + 3] - p[o], ay = p[o + 4] - p[o + 1], az = p[o + 5] - p[o + 2];
      const bx = p[o + 6] - p[o], by = p[o + 7] - p[o + 1], bz = p[o + 8] - p[o + 2];
      const dot = (ay * bz - az * by) * n[o] + (az * bx - ax * bz) * n[o + 1] + (ax * by - ay * bx) * n[o + 2];
      assert.ok(dot > 0, `quad ${q} in a chunk is wound inside out`);
      checked++;
    }
  }
  assert.ok(checked > 10000, `checked ${checked} quads`);

  const fig = voxelFigureGeometry(0.34);
  const p = fig.attributes.position.array, n = fig.attributes.normal.array;
  for (let q = 0; q < p.length / 18; q++) {
    const o = q * 18;
    const ax = p[o + 3] - p[o], ay = p[o + 4] - p[o + 1], az = p[o + 5] - p[o + 2];
    const bx = p[o + 6] - p[o], by = p[o + 7] - p[o + 1], bz = p[o + 8] - p[o + 2];
    const dot = (ay * bz - az * by) * n[o] + (az * bx - ax * bz) * n[o + 1] + (ax * by - ay * bx) * n[o + 2];
    assert.ok(dot > 0, `figure quad ${q} is wound inside out`);
  }
});

test('voxel surfaces carry baked ambient occlusion', () => {
  const w = buildVoxels(town, CONFIG.voxel);
  const { chunks } = voxelGeometries(w, CONFIG.voxel.chunk);
  // Vertex colours are linear, so the absolute values are dark; what matters is
  // the spread between open faces and buried corners.
  let min = Infinity, max = 0;
  const seen = new Set();
  for (const c of chunks) {
    const col = c.geometry.attributes.color.array;
    for (let i = 0; i < col.length; i++) { if (col[i] < min) min = col[i]; if (col[i] > max) max = col[i]; seen.add(Math.round(col[i] * 5000)); }
  }
  assert.ok(min > 0 && max > min, 'colours vary across the town');
  assert.ok(max / Math.max(min, 1e-6) > 2, `corners are darker than open faces (${(max / min).toFixed(1)}x spread)`);
  assert.ok(seen.size > 60, `${seen.size} distinct shade levels — AO is baked, not a flat tint`);
});

test('figures are voxel bodies sharing one geometry', () => {
  const fig = voxelFigureGeometry(0.34);
  const quads = fig.attributes.position.count / 6;
  assert.ok(quads > 20 && quads < 80, `${quads} quads per body — a voxel person, not a blob`);
  // 36 quads of shared geometry, not per-body buffers.
  const s = scene();
  const zs = Array.from({ length: 60 }, (_, i) => new Zombie(s, town, i % 5, (i % 7) * 2, 'walker', 1));
  const geos = new Set();
  s.traverse((o) => { if (o.geometry) geos.add(o.geometry); });
  assert.equal(geos.size, 1, 'sixty zombies share a single geometry buffer');
  for (const z of zs) z.dispose();
  assert.equal(s.children.length, 0, 'disposing removes the instance only');
});

test('the world builds with shadows, fog and a pooled light budget', () => {
  const s = scene();
  const w = new World3D(s, CONFIG);
  assert.equal(s.fog instanceof THREE.FogExp2, true, 'fog for depth occlusion');
  assert.ok(w.moon.castShadow, 'the moon light casts shadows');
  assert.ok(w.chunks.length > 1 && w.chunks.length <= 80, 'the town is a few cullable chunks');
  const meshes = s.children.filter((c) => c.isMesh);
  const casters = meshes.filter((c) => c.castShadow);
  assert.equal(casters.length, w.chunks.length, 'every voxel chunk casts shadows');
  for (const c of w.chunks) assert.ok(c.receiveShadow, 'and receives them, so corners go dark');
  const receivers = meshes.filter((c) => c.receiveShadow).length;
  assert.ok(receivers >= w.chunks.length, 'ground and chunks receive shadows');

  // The whole town shares one material, so materials do not scale with size.
  const mats = new Set();
  s.traverse((o) => { if (o.material) mats.add(o.material); });
  assert.ok(mats.size <= 12, `${mats.size} unique materials in the entire scene`);

  w.update(0.016, new THREE.Vector3(0, 1.7, 0));
  const budget = CONFIG.town.lampLights + CONFIG.town.campfireLights;
  const lights = () => s.children.filter((c) => c.isPointLight).length;
  assert.equal(lights(), budget, 'point lights are capped at the budget');

  w.update(0.016, new THREE.Vector3(50, 1.7, 50));
  assert.equal(lights(), budget, 'pool stays capped after the player moves');
  const live = s.children.filter((c) => c.isPointLight);
  const nearest = Math.min(...live.map((l) => Math.hypot(l.position.x - 50, l.position.z - 50)));
  assert.ok(nearest < 40, 'lights follow the player');
});

test('gore stays capped and cleans up', () => {
  const s = scene();
  const gore = new Gore(s);
  for (let i = 0; i < 150; i++) gore.kill(0, 1, 0);
  assert.ok(gore.decals.length <= CONFIG.fx.maxDecals);
  assert.ok(gore.particles.length <= CONFIG.fx.maxParticles);
  gore.update(1000);
  assert.equal(gore.decals.length, 0);
  assert.equal(gore.particles.length, 0);
});

test('player movement, dash, damage and pickups', () => {
  const s = scene();
  const cam = camera();
  const p = new Player(s, cam, town);
  p.reset();
  const z0 = p.pos.z;
  p.update(0.1, { forward: 1, strafe: 0, sprint: false }, { dx: 0, dy: 0 });
  assert.ok(p.pos.z < z0, 'walks forward');
  assert.equal(p.tryDash(0, -1), true);
  assert.equal(p.tryDash(0, -1), false, 'dash has a cooldown');
  p.takeDamage(40); p.heal(15);
  assert.equal(p.health, p.maxHealth - 25);
  p.takeDamage(9999);
  assert.equal(p.alive, false);

  const pk = new Pickup(s, 0, 0, 'medkit');
  const p2 = new Player(s, camera(), town);
  p2.reset();
  assert.equal(pk.checkPickup(p2), true);
  assert.equal(new Pickup(s, 40, 40, 'ammo').checkPickup(p2), false);
  assert.equal(campAt(town, 0, 0), null, 'spawn is not inside a camp');
  assert.ok(campAt(town, town.camps[0].x, town.camps[0].z), 'a camp is detected at its centre');
});

test('every DOM id the game touches exists, and every THREE API resolves', async () => {
  const fs = await import('node:fs');
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const main = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  const missing = [...new Set([...main.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]))].filter((id) => !html.includes(`id="${id}"`));
  assert.deepEqual(missing, [], 'no missing element ids');

  const dir = new URL('../js/', import.meta.url);
  const used = new Set();
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    for (const m of fs.readFileSync(new URL(f, dir), 'utf8').matchAll(/THREE\.([A-Za-z0-9_]+)/g)) used.add(m[1]);
  }
  assert.deepEqual([...used].filter((a) => !(a in THREE)), [], 'no unknown THREE APIs');
});
