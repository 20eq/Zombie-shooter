import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { clamp } from './utils.js';
import { hasLineOfSight, moveWithCollision, steerAround } from './town.js';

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
    const g = new THREE.Group();
    this.bodyMat = new THREE.MeshStandardMaterial({ color: c.color, roughness: 0.9, emissive: 0x150707, emissiveIntensity: 0.4 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xb98a63, roughness: 0.85 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.72, 4, 8), this.bodyMat);
    torso.position.y = 0.98;
    torso.castShadow = true;
    g.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), skin);
    head.position.y = 1.62;
    head.castShadow = true;
    g.add(head);

    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.75), new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5, metalness: 0.6 }));
    gun.position.set(0.3, 1.1, 0.42);
    g.add(gun);

    // A red band around the head so bandits read at range.
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.045, 5, 12), new THREE.MeshBasicMaterial({ color: 0xc1121f }));
    band.rotation.x = Math.PI / 2;
    band.position.y = 1.66;
    g.add(band);

    this.group = g;
    g.position.set(this.x, 0, this.z);
    this.scene.add(g);
  }

  update(dt, player) {
    if (this.dead) {
      this.deathTime += dt;
      const t = clamp(this.deathTime / CONFIG.zombie.deathTime, 0, 1);
      this.group.rotation.x = t * (Math.PI / 2) * 0.9;
      this.group.position.y = -t * this.height * 0.4;
      this.group.scale.setScalar(Math.max(0.05, 1 - t * 0.35));
      return null;
    }

    this.flash = Math.max(0, this.flash - dt);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.walkCycle += dt * 7;

    const dx = player.pos.x - this.x, dz = player.pos.z - this.z;
    const d = Math.hypot(dx, dz) || 1;
    this.facing = Math.atan2(dx, dz);
    this.group.rotation.y = this.facing;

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
    this.group.position.set(this.x, Math.abs(Math.sin(this.walkCycle)) * 0.05, this.z);
    this.bodyMat.emissive.setHex(this.flash > 0 ? 0xffffff : 0x150707);
    this.bodyMat.emissiveIntensity = this.flash > 0 ? 1.1 : 0.4;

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
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material?.dispose) o.material.dispose();
    });
  }

  get headPosition() { return { x: this.x, y: 1.6, z: this.z }; }
}
