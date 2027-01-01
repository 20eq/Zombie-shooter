import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { rand, horizDist } from './utils.js';

// Floating pickups: medkits (heal), ammunition, and new weapons.
export class Pickup {
  constructor(scene, x, z, kind) {
    this.scene = scene;
    this.x = x;
    this.z = z;
    this.kind = kind; // 'medkit' | 'ammo' | 'shotgun' | 'rifle'
    this.radius = CONFIG.pickup.radius;
    this.life = CONFIG.pickup.life;
    this.dead = false;
    this.bob = rand(0, Math.PI * 2);
    this._build();
  }

  _build() {
    const g = new THREE.Group();
    g.position.set(this.x, 1.1, this.z);

    const colors = { medkit: 0xf2f2f2, ammo: 0xfca311, shotgun: 0xb3121c, rifle: 0x2a4d8f };
    const color = colors[this.kind] ?? 0xffffff;

    const core = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.62, 0.62),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, roughness: 0.4 }),
    );
    core.rotation.set(0.4, 0.6, 0.2);
    g.add(core);
    this.core = core;

    if (this.kind === 'medkit') {
      const crossMat = new THREE.MeshBasicMaterial({ color: 0xc1121f });
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.62), crossMat);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.16), crossMat);
      a.position.y = 0.34; b.position.y = 0.34;
      g.add(a, b);
    }

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 12, 10),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    g.add(halo);
    this.halo = halo;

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
    // Blink out near expiry
    this.group.visible = !(this.life < 4 && Math.floor(this.life * 6) % 2 === 0);
  }

  checkPickup(player) {
    return horizDist(this.x, this.z, player.pos.x, player.pos.z) < this.radius + CONFIG.player.radius;
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.dispose) o.material.dispose();
    });
  }
}
