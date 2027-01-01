import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { segmentHitsCircle, segmentBlocked } from './utils.js';

// A tracer round. Swept against zombie/bandit cylinders in the XZ plane and
// stopped dead by any building box, so cover actually works.
export class Bullet {
  constructor(scene, town, origin, dir, speed, damage, weapon, owner = 'player') {
    this.scene = scene;
    this.town = town;
    this.owner = owner;
    this.damage = damage;
    this.weapon = weapon;
    this.life = CONFIG.bullet.life;
    this.dead = false;
    this.radius = CONFIG.bullet.radius;
    this.pos = origin.clone();
    this.prev = origin.clone();
    this.dir = dir.clone().normalize();
    this.vx = this.dir.x * speed;
    this.vy = this.dir.y * speed;
    this.vz = this.dir.z * speed;

    if (!Bullet.geo) {
      Bullet.geo = new THREE.CylinderGeometry(0.02, 0.02, 1.25, 5);
      Bullet.geo.rotateX(Math.PI / 2);
      Bullet.mat = new THREE.MeshBasicMaterial({ color: 0xffb703 });
    }
    this.mesh = new THREE.Mesh(Bullet.geo, Bullet.mat);
    this.mesh.position.copy(this.pos);
    this.mesh.lookAt(this.pos.clone().add(this.dir));
    scene.add(this.mesh);
  }

  update(dt) {
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }
    this.prev.copy(this.pos);
    this.pos.x += this.vx * dt;
    this.pos.y += this.vy * dt;
    this.pos.z += this.vz * dt;
    this.mesh.position.copy(this.pos);
    if (this.pos.y < 0.02) this.dead = true;

    // Welded shut: buildings and barricades stop rounds.
    if (segmentBlocked(this.prev.x, this.prev.z, this.pos.x, this.pos.z, this.town.boxes)) {
      this.dead = true;
    }
  }

  /** 'headshot' | 'hit' | null against any cylinder-shaped target. */
  checkHit(target) {
    if (target.dead) return null;
    if (this.pos.y > target.height + 0.4) return null;
    const t = segmentHitsCircle(this.prev.x, this.prev.z, this.pos.x, this.pos.z, target.x, target.z, target.radius + this.radius);
    if (t === null) return null;
    const head = target.headPosition;
    const flatDir = Math.hypot(this.vx, this.vz) || 1;
    const ux = this.vx / flatDir, uz = this.vz / flatDir;
    const tx = head.x - this.pos.x, tz = head.z - this.pos.z;
    const along = tx * ux + tz * uz;
    const perp = along <= 0 ? Math.hypot(tx, tz) : Math.abs(tx * uz - tz * ux);
    if (perp < target.radius * 0.55 && this.pos.y > target.height * 0.62) return 'headshot';
    return 'hit';
  }

  dispose() { this.scene.remove(this.mesh); }
}
