import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { clamp, horizDist } from './utils.js';
import { hasLineOfSight, moveWithCollision, steerAround } from './town.js';

let nextId = 1;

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
    const g = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: 0x93a86e, roughness: 0.9 });
    this.bodyMat = new THREE.MeshStandardMaterial({ color: base.color, roughness: 0.95, emissive: 0x220505, emissiveIntensity: 0.35 });
    const h = this.height;

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(this.radius * 0.62, h * 0.42, 4, 8), this.bodyMat);
    torso.position.y = h * 0.46;
    torso.castShadow = true;
    g.add(torso);

    this.head = new THREE.Mesh(new THREE.SphereGeometry(this.radius * 0.44, 10, 8), skin);
    this.head.position.y = h * 0.83;
    this.head.castShadow = true;
    g.add(this.head);

    this.armL = new THREE.Mesh(new THREE.CapsuleGeometry(this.radius * 0.16, h * 0.42, 3, 6), skin);
    this.armR = this.armL.clone();
    this.armL.position.set(-this.radius * 0.62, h * 0.55, this.radius * 0.8);
    this.armR.position.set(this.radius * 0.62, h * 0.55, this.radius * 0.8);
    this.armL.rotation.x = Math.PI / 2.4;
    this.armR.rotation.x = Math.PI / 2.4;
    g.add(this.armL, this.armR);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(this.radius * 0.1, 6, 5), eyeMat);
      eye.position.set(sx * this.radius * 0.18, h * 0.85, this.radius * 0.42);
      g.add(eye);
    }
    this.group = g;
    g.position.set(this.x, 0, this.z);
    this.scene.add(g);
  }

  update(dt, player) {
    if (this.dead) {
      this.deathTime += dt;
      const t = clamp(this.deathTime / CONFIG.zombie.deathTime, 0, 1);
      this.group.rotation.x = t * (Math.PI / 2) * 0.9;
      this.group.position.y = -t * this.height * 0.42;
      this.group.scale.setScalar(Math.max(0.05, 1 - t * 0.35));
      return 0;
    }

    this.flash = Math.max(0, this.flash - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.walkCycle += dt * (this.type === 'runner' ? 12 : 6.5);

    const dx = player.pos.x - this.x, dz = player.pos.z - this.z;
    const d = Math.hypot(dx, dz) || 1;
    this.facing = Math.atan2(dx, dz);
    this.group.rotation.y = this.facing;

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

    const swing = Math.sin(this.walkCycle);
    this.armL.rotation.x = Math.PI / 2.4 + swing * 0.28;
    this.armR.rotation.x = Math.PI / 2.4 - swing * 0.28;
    this.group.position.set(this.x, Math.abs(swing) * 0.055, this.z);
    this.head.rotation.z = swing * 0.09;

    this.bodyMat.emissive.setHex(this.flash > 0 ? 0xffffff : 0x220505);
    this.bodyMat.emissiveIntensity = this.flash > 0 ? 1.1 : 0.35;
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
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material?.dispose) o.material.dispose();
    });
  }

  get headPosition() { return { x: this.x, y: this.height * 0.85, z: this.z }; }
  get distance() { return horizDist(this.x, this.z, 0, 0); }
}
