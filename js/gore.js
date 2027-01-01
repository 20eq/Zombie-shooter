import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { rand, clamp } from './utils.js';

// Blood in flight (droplet particles) + blood pools that stain the flat.
// Pools are additive meshes on the ground so they glow like wet gore.
export class Gore {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.decals = [];
    this._dropletGeo = new THREE.SphereGeometry(0.075, 6, 5);
    this._dropletMat = new THREE.MeshBasicMaterial({ color: 0xc1121f });
    this._dropletMatDark = new THREE.MeshBasicMaterial({ color: 0x780000 });
    this._poolGeo = new THREE.CircleGeometry(1, 14);
    this._poolGeo.rotateX(-Math.PI / 2);
    this._poolMats = [
      new THREE.MeshBasicMaterial({ color: 0x7a0b12, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }),
      new THREE.MeshBasicMaterial({ color: 0xa8121c, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false }),
    ];
  }

  // --- droplets -------------------------------------------------------------
  burst(x, y, z, count = 18, power = 1) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= CONFIG.fx.maxParticles) break;
      const a = Math.random() * Math.PI * 2;
      const up = rand(0.4, 1.5) * power;
      const sp = rand(2.2, 8.5) * power;
      const mesh = new THREE.Mesh(this._dropletGeo, Math.random() < 0.35 ? this._dropletMatDark : this._dropletMat);
      const s = rand(0.5, 1.7);
      mesh.scale.setScalar(s);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(a) * sp,
        vy: up * 4.2,
        vz: Math.sin(a) * sp,
        life: rand(0.35, 0.9),
        maxLife: 0.9,
        s,
      });
    }
  }

  // --- ground pools ---------------------------------------------------------
  pool(x, z, radius = 1.6) {
    const mat = this._poolMats[Math.floor(Math.random() * this._poolMats.length)].clone();
    const mesh = new THREE.Mesh(this._poolGeo, mat);
    mesh.position.set(x, 0.035 + Math.random() * 0.01, z);
    mesh.scale.set(radius * rand(0.8, 1.25), 1, radius * rand(0.8, 1.25));
    mesh.rotation.y = Math.random() * Math.PI;
    this.scene.add(mesh);
    const decal = { mesh, mat, life: CONFIG.fx.decalLife, maxLife: CONFIG.fx.decalLife, baseOpacity: mat.opacity };
    this.decals.push(decal);
    if (this.decals.length > CONFIG.fx.maxDecals) {
      const oldest = this.decals.shift();
      this.scene.remove(oldest.mesh);
      oldest.mat.dispose();
    }
    return decal;
  }

  /** Hit reaction: a spray plus a small pool. */
  hit(x, y, z, big = false) {
    this.burst(x, y, z, big ? 30 : 14, big ? 1.5 : 1);
    if (Math.random() < (big ? 1 : 0.55)) this.pool(x, z, big ? rand(1.2, 2.4) : rand(0.5, 1.1));
  }

  /** Death: big spray, wide pool. */
  kill(x, y, z) {
    this.burst(x, y, z, 46, 1.8);
    this.pool(x, z, rand(1.8, 3.4));
    this.pool(x + rand(-1, 1), z + rand(-1, 1), rand(1.0, 2.0));
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 22 * dt; // gravity
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.06) {
        p.mesh.position.y = 0.06;
        p.vy = Math.abs(p.vy) * 0.22;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      const t = clamp(p.life / p.maxLife, 0, 1);
      p.mesh.scale.setScalar(p.s * (0.5 + t * 0.5));
    }

    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        d.mat.dispose();
        this.decals.splice(i, 1);
        continue;
      }
      const t = clamp(d.life / d.maxLife, 0, 1);
      d.mat.opacity = d.baseOpacity * Math.min(1, t * 1.6);
    }
  }

  clear() {
    for (const p of this.particles) this.scene.remove(p.mesh);
    for (const d of this.decals) { this.scene.remove(d.mesh); d.mat.dispose(); }
    this.particles.length = 0;
    this.decals.length = 0;
  }

  get counts() { return { particles: this.particles.length, pools: this.decals.length }; }
}
