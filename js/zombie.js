import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { clamp, horizDist } from './utils.js';
import { hasLineOfSight, moveWithCollision, steerAround } from './town.js';
import { voxelFigureGeometry } from './voxel.js';

let nextId = 1;

// One figure geometry for every zombie in the game, and one material per
// zombie type: a horde costs almost nothing because nothing is built per body.
const FIGURE_GEO = voxelFigureGeometry(0.34);
const TYPE_MATS = new Map();
function typeMaterial(type, color) {
  if (!TYPE_MATS.has(type)) {
    TYPE_MATS.set(type, new THREE.MeshLambertMaterial({
      color, vertexColors: true, emissive: 0x220505, emissiveIntensity: 0.5,
    }));
  }
  return TYPE_MATS.get(type);
}

// A zombie: primitives, shambling arms, wall-aware movement, toppling death.
export class Zombie {
  constructor(scene, town, x, z, type = 'walker', wave = 1) {
    const base = CONFIG.zombieTypes[type];
    this.id = nextId++;
    this.scene = scene;
    this.town = town;
    this.type = type;
    this.x = x; this.z = z;
    this.radius = base.radius;
    this.height = base.height;
    this.maxHp = base.hp + (wave - 1) * CONFIG.zombie.hpGrowthPerWave;
    this.hp = this.maxHp;
    this.speed = base.speed * (0.86 + Math.random() * 0.28);
    this.damage = base.damage;
    this.score = base.score;
    this.dead = false;
    this.deathTime = 0;
    this.flash = 0;
    this.attackCooldown = 0;
    this.walkCycle = Math.random() * Math.PI * 2;
    this.facing = 0;
    this._build(base);
  }

  _build(base) {
    // A voxel figure: shared geometry, shared per-type material, no per-body
    // allocations. Scale from the figure's natural 1-unit height to this type.
    const mesh = new THREE.Mesh(FIGURE_GEO, typeMaterial(this.type, base.color));
    mesh.scale.setScalar(this.height / 1.02);
    mesh.castShadow = true;
    mesh.position.set(this.x, 0, this.z);
    this.mesh = mesh;
    this.group = mesh;
    this.scene.add(mesh);
  }

  update(dt, player) {
    if (this.dead) {
      this.deathTime += dt;
      const t = clamp(this.deathTime / CONFIG.zombie.deathTime, 0, 1);
      this.mesh.rotation.x = t * (Math.PI / 2) * 0.9;
      this.mesh.position.y = -t * this.height * 0.4;
      this.mesh.scale.setScalar((this.height / 1.02) * Math.max(0.05, 1 - t * 0.35));
      return 0;
    }

    this.flash = Math.max(0, this.flash - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.walkCycle += dt * (this.type === 'runner' ? 12 : 6.5);

    const dx = player.pos.x - this.x, dz = player.pos.z - this.z;
    const d = Math.hypot(dx, dz) || 1;
    this.facing = Math.atan2(dx, dz);
    this.mesh.rotation.y = this.facing;

    const stop = this.radius + CONFIG.player.radius + 0.35;
    if (d > stop) {
      // Walk straight at the player, then slide around whatever is between us.
      const blocked = !hasLineOfSight(this.town, this.x, this.z, player.pos.x, player.pos.z);
      const dir = blocked ? steerAround(this.town, this.x, this.z, player.pos.x, player.pos.z) : { x: dx / d, z: dz / d };
      const next = moveWithCollision(this.town, this.x, this.z, dir.x * this.speed * dt, dir.z * this.speed * dt, this.radius);
      this.x = next.x; this.z = next.z;
    } else if (this.attackCooldown <= 0) {
      this.attackCooldown = CONFIG.zombie.attackCooldown;
      player.takeDamage(this.damage);
      return this.damage;
    }

    // Body bob and a slight lean are the whole animation: no parts to move.
    const swing = Math.sin(this.walkCycle);
    this.mesh.position.set(this.x, Math.abs(swing) * 0.06, this.z);
    this.mesh.rotation.z = swing * 0.07;
    return 0;
  }

  takeDamage(amount, isHeadshot) {
    if (this.dead) return 0;
    const dmg = isHeadshot ? amount * CONFIG.zombie.headshot : amount;
    this.hp -= dmg;
    this.flash = CONFIG.zombie.hitFlash;
    if (this.hp <= 0) { this.dead = true; this.deathTime = 0; }
    return dmg;
  }

  dispose() {
    // Geometry and material are shared, so only the instance leaves the scene.
    this.scene.remove(this.mesh);
  }

  get headPosition() { return { x: this.x, y: this.height * 0.85, z: this.z }; }
  get distance() { return horizDist(this.x, this.z, 0, 0); }
}
