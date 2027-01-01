import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { rand, clamp, horizDist } from './utils.js';

let nextId = 1;

// A shambling zombie built from primitives: torso, head, two reaching arms.
export class Zombie {
  constructor(scene, x, z, type = 'walker', wave = 1) {
    const base = CONFIG.zombieTypes[type];
    this.id = nextId++;
    this.scene = scene;
    this.type = type;
    this.x = x;
    this.z = z;
    this.radius = base.radius;
    this.height = base.height;
    this.maxHp = base.hp + (wave - 1) * CONFIG.zombie.hpGrowthPerWave;
    this.hp = this.maxHp;
    this.speed = base.speed * rand(0.86, 1.14);
    this.damage = base.damage;
    this.score = base.score;
    this.dead = false;
    this.deathTime = 0;
    this.flash = 0;
    this.attackCooldown = 0;
    this.walkCycle = rand(0, Math.PI * 2);
    this.lastHitHead = false;
    this.bodyColor = base.color;
    this.baseColor = new THREE.Color(base.color);
    this.facing = 0;
    this._build();
  }

  _build() {
    const g = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: 0x93a86e, roughness: 0.9 });
    this.bodyMat = new THREE.MeshStandardMaterial({ color: this.baseColor, roughness: 0.95, emissive: 0x220505, emissiveIntensity: 0.35 });
    const h = this.height;

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(this.radius * 0.62, h * 0.42, 4, 8), this.bodyMat);
    torso.position.y = h * 0.46;
    g.add(torso);

    this.head = new THREE.Mesh(new THREE.SphereGeometry(this.radius * 0.44, 10, 8), skin);
    this.head.position.y = h * 0.83;
    g.add(this.head);

    // Reaching arms
    this.armL = new THREE.Mesh(new THREE.CapsuleGeometry(this.radius * 0.16, h * 0.42, 3, 6), skin);
    this.armR = this.armL.clone();
    this.armL.position.set(-this.radius * 0.62, h * 0.55, this.radius * 0.8);
    this.armR.position.set(this.radius * 0.62, h * 0.55, this.radius * 0.8);
    this.armL.rotation.x = Math.PI / 2.4;
    this.armR.rotation.x = Math.PI / 2.4;
    g.add(this.armL, this.armR);

    // Eye glints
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
      const s = 1 - t * 0.35;
      this.group.scale.setScalar(Math.max(0.05, s));
      return 0;
    }

    this.flash = Math.max(0, this.flash - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.walkCycle += dt * (this.type === 'runner' ? 12 : 6.5);

    const dx = player.pos.x - this.x;
    const dz = player.pos.z - this.z;
    const d = Math.hypot(dx, dz) || 1;
    this.facing = Math.atan2(dx, dz);
    this.group.rotation.y = this.facing;

    const stopDist = this.radius + CONFIG.player.radius + 0.35;
    if (d > stopDist) {
      this.x += (dx / d) * this.speed * dt;
      this.z += (dz / d) * this.speed * dt;
    } else if (this.attackCooldown <= 0) {
      this.attackCooldown = CONFIG.zombie.attackCooldown;
      player.takeDamage(this.damage);
      return this.damage;
    }

    // Shambling limb swing
    const swing = Math.sin(this.walkCycle);
    this.armL.rotation.x = Math.PI / 2.4 + swing * 0.28;
    this.armR.rotation.x = Math.PI / 2.4 - swing * 0.28;
    this.group.position.set(this.x, Math.abs(swing) * 0.055, this.z);
    this.head.rotation.z = swing * 0.09;

    if (this.flash > 0) {
      this.bodyMat.emissive.setHex(0xffffff);
      this.bodyMat.emissiveIntensity = 1.1;
    } else {
      this.bodyMat.emissive.setHex(0x220505);
      this.bodyMat.emissiveIntensity = 0.35;
    }
    return 0;
  }

  takeDamage(amount, isHeadshot) {
    if (this.dead) return 0;
    const dmg = isHeadshot ? amount * CONFIG.zombie.headshotMultiplier : amount;
    this.hp -= dmg;
    this.flash = CONFIG.zombie.hitFlashTime;
    if (this.hp <= 0) {
      this.dead = true;
      this.deathTime = 0;
    }
    return dmg;
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.dispose) o.material.dispose();
    });
  }

  get headPosition() {
    return { x: this.x, y: this.height * 0.85, z: this.z };
  }
}
