import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { segmentHitsCylinder } from './utils.js';

// Tracer rounds: pooled cylinders that fly straight and are swept against
// zombies so a fast round cannot skip through a thin one between frames.
export class Bullet {
  constructor(scene, origin, dir, speed, damage, weapon) {
    this.scene = scene;
    this.damage = damage;
    this.weapon = weapon;
    this.life = CONFIG.bullet.life;
    this.dead = false;
    this.radius = CONFIG.bullet.radius;

    this.pos = origin.clone();
    this.dir = dir.clone().normalize();
    this.prevX = this.pos.x;
    this.prevZ = this.pos.z;
    this.vx = this.dir.x * speed;
    this.vy = this.dir.y * speed;
    this.vz = this.dir.z * speed;

    // Visual tracer — geometry/material are shared, built once on first use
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
    this.prevX = this.pos.x;
    this.prevZ = this.pos.z;
    this.pos.x += this.vx * dt;
    this.pos.y += this.vy * dt;
    this.pos.z += this.vz * dt;
    this.mesh.position.copy(this.pos);
    if (this.pos.y < 0.02) this.dead = true; // hit the flat
  }

  /**
   * Swept test against a zombie cylinder, with a head check that survives the
   * body hitbox swallowing the head (the head sits inside the body column).
   * Returns 'headshot' | 'hit' | null.
   */
  checkHit(zombie) {
    if (zombie.dead) return null;
    const flatDir = Math.hypot(this.vx, this.vz) || 1;
    const ux = this.vx / flatDir;
    const uz = this.vz / flatDir;

    // Only treat the shot as landing when the bullet's height overlaps the
    // zombie's column — otherwise bullets pass over a fallen body.
    if (this.pos.y > zombie.height + 0.4) return null;

    const t = segmentHitsCylinder(
      this.prevX, this.prevZ, this.pos.x, this.pos.z,
      zombie.x, zombie.z, zombie.radius + this.radius,
    );
    if (t === null) return null;

    // Closest approach to the head along the ray, so a body hit that entered
    // the column first does not erase a headshot.
    const head = zombie.headPosition;
    const tx = head.x - this.pos.x;
    const tz = head.z - this.pos.z;
    const along = tx * ux + tz * uz;
    const perp = along <= 0 ? Math.hypot(tx, tz) : Math.abs(tx * uz - tz * ux);
    if (perp < zombie.radius * 0.5 && this.pos.y > zombie.height * 0.62) return 'headshot';

    return 'hit';
  }

  dispose() {
    this.scene.remove(this.mesh);
  }
}
