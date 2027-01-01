import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { clamp } from './utils.js';
import { hasLineOfSight, moveWithCollision, steerAround } from './town.js';
import { voxelFigureGeometry } from './voxel.js';

// Shared voxel figure and material: identical to the zombies' geometry, so the
// whole horde and every bandit share one buffer.
const FIGURE_GEO = voxelFigureGeometry(0.36);
let banditMaterial = null;

// A human bandit: the town's other predator. Keeps range, needs line of sight
// to shoot, and repositions when a wall gets in the way.
export class Bandit {
  constructor(scene, town, x, z) {
    const c = CONFIG.bandit;
    this.scene = scene;
    this.town = town;
    this.x = x; this.z = z;
    this.radius = 0.7;
    this.height = c.height;
    this.maxHp = c.hp;
    this.hp = c.hp;
    this.speed = c.speed;
    this.damage = c.damage;
    this.score = c.score;
    this.dead = false;
    this.deathTime = 0;
    this.flash = 0;
    this.fireCooldown = 0.6 + Math.random();
    this.walkCycle = Math.random() * 6;
    this.facing = 0;
    this.aimError = 0;
    this._build(c);
  }

  _build(c) {
    // Voxel figure with a red torso so bandits read at range, sharing one
    // geometry and one material with each other.
    if (!banditMaterial) {
      banditMaterial = new THREE.MeshLambertMaterial({
        color: 0xc1121f, vertexColors: true, emissive: 0x150707, emissiveIntensity: 0.5,
      });
    }
    const mesh = new THREE.Mesh(FIGURE_GEO, banditMaterial);
    mesh.scale.setScalar(this.height / 1.08);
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
      this.mesh.scale.setScalar((this.height / 1.08) * Math.max(0.05, 1 - t * 0.35));
      return null;
    }

    this.flash = Math.max(0, this.flash - dt);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.walkCycle += dt * 7;

    const dx = player.pos.x - this.x, dz = player.pos.z - this.z;
    const d = Math.hypot(dx, dz) || 1;
    this.facing = Math.atan2(dx, dz);
    this.mesh.rotation.y = this.facing;

    const sees = d < CONFIG.bandit.aggro && hasLineOfSight(this.town, this.x, this.z, player.pos.x, player.pos.z);

    // Keep mid range: back off when close, advance when far, strafe otherwise.
    let mx = 0, mz = 0;
    if (sees) {
      if (d < 12) { mx = -dx / d; mz = -dz / d; }
      else if (d > 24) { mx = dx / d; mz = dz / d; }
      else { mx = -dz / d * 0.8; mz = dx / d * 0.8; }
    } else if (d < 60) {
      const s = steerAround(this.town, this.x, this.z, player.pos.x, player.pos.z);
      mx = s.x; mz = s.z;
    }
    if (mx || mz) {
      const next = moveWithCollision(this.town, this.x, this.z, mx * this.speed * dt, mz * this.speed * dt, this.radius);
      this.x = next.x; this.z = next.z;
    }
    this.mesh.position.set(this.x, Math.abs(Math.sin(this.walkCycle)) * 0.05, this.z);

    if (sees && this.fireCooldown <= 0) {
      this.fireCooldown = CONFIG.bandit.fireRate;
      const origin = new THREE.Vector3(this.x, 1.25, this.z);
      const target = new THREE.Vector3(player.pos.x, player.pos.y - 0.25, player.pos.z);
      const dir = target.sub(origin).normalize();
      // Deliberate inaccuracy so a bandit is a threat, not an executioner.
      dir.x += (Math.random() - 0.5) * 0.09;
      dir.y += (Math.random() - 0.5) * 0.05;
      dir.z += (Math.random() - 0.5) * 0.09;
      return { origin, dir: dir.normalize(), damage: this.damage, speed: CONFIG.bandit.bulletSpeed };
    }
    return null;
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
    // Shared geometry and material: only this instance leaves the scene.
    this.scene.remove(this.mesh);
  }

  get headPosition() { return { x: this.x, y: 1.6, z: this.z }; }
}
