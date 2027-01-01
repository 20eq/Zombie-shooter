import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { rand, horizDist } from './utils.js';

// Floating pickups: medkits, ammunition, weapons, and supply crates at camps.
// Geometry and materials are shared across every pickup in the world.
const KINDS = {
  medkit: 0xf2f2f2, ammo: 0xfca311, shotgun: 0xb3121c, rifle: 0x2a4d8f, crate: 0x8a5a2b,
};
const CORE_GEO = new THREE.BoxGeometry(0.62, 0.62, 0.62);
const HALO_GEO = new THREE.SphereGeometry(0.95, 10, 8);
const CROSS_A = new THREE.BoxGeometry(0.16, 0.08, 0.62);
const CROSS_B = new THREE.BoxGeometry(0.62, 0.08, 0.16);
const CROSS_MAT = new THREE.MeshBasicMaterial({ color: 0xc1121f });
const coreMats = new Map();
const haloMats = new Map();

function coreMaterial(kind) {
  if (!coreMats.has(kind)) {
    const c = KINDS[kind] ?? 0xffffff;
    coreMats.set(kind, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.7, roughness: 0.4 }));
  }
  return coreMats.get(kind);
}

function haloMaterial(kind) {
  if (!haloMats.has(kind)) {
    haloMats.set(kind, new THREE.MeshBasicMaterial({
      color: KINDS[kind] ?? 0xffffff, transparent: true, opacity: 0.13,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
  }
  return haloMats.get(kind);
}
export class Pickup {
  constructor(scene, x, z, kind) {
    this.scene = scene;
    this.x = x; this.z = z;
    this.kind = kind;
    this.radius = CONFIG.pickup.radius;
    this.life = CONFIG.pickup.life;
    this.dead = false;
    this.bob = rand(0, 6.28);
    this._build();
  }

  _build() {
    const g = new THREE.Group();
    g.position.set(this.x, 1.1, this.z);

    this.core = new THREE.Mesh(CORE_GEO, coreMaterial(this.kind));
    this.core.rotation.set(0.4, 0.6, 0.2);
    g.add(this.core);

    if (this.kind === 'medkit') {
      const a = new THREE.Mesh(CROSS_A, CROSS_MAT);
      const b = new THREE.Mesh(CROSS_B, CROSS_MAT);
      a.position.y = 0.34; b.position.y = 0.34;
      g.add(a, b);
    }

    this.halo = new THREE.Mesh(HALO_GEO, haloMaterial(this.kind));
    g.add(this.halo);
    this.group = g;
    this.scene.add(g);
  }

  update(dt) {
    this.life -= dt;
    this.bob += dt * 3.2;
    if (this.life <= 0) { this.dead = true; return; }
    this.group.position.y = 1.1 + Math.sin(this.bob) * 0.22;
    this.group.rotation.y += dt * 1.1;
    this.core.rotation.x += dt * 0.8;
    this.halo.scale.setScalar(1 + Math.sin(this.bob * 1.4) * 0.08);
    this.group.visible = !(this.life < 4 && Math.floor(this.life * 6) % 2 === 0);
  }

  checkPickup(player) {
    return horizDist(this.x, this.z, player.pos.x, player.pos.z) < this.radius + CONFIG.player.radius;
  }

  dispose() {
    // Geometry and materials are shared: only this pickup leaves the scene.
    this.scene.remove(this.group);
  }
}
