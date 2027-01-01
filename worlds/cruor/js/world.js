import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';

// The 3D world: a blood-drowned flat ringed by standing stones under a
// crimson sky. Everything is procedural geometry — no models or textures.
export class World {
  constructor(scene) {
    this.scene = scene;
    this.arenaRadius = CONFIG.world.arenaRadius;
    this.pulse = 0;
    this._buildLights();
    this._buildSky();
    this._buildGround();
    this._buildStones();
    this._buildMonoliths();
    this._buildTrees();
    this._buildBones();
    this._buildRing();
  }

  _buildLights() {
    this.scene.background = new THREE.Color(0x0a0303);
    this.scene.fog = new THREE.FogExp2(0x120404, CONFIG.world.fogDensity);

    this.ambient = new THREE.AmbientLight(0x3a1212, 0.85);
    this.scene.add(this.ambient);

    this.hemi = new THREE.HemisphereLight(0x5a1414, 0x1a0505, 0.55);
    this.scene.add(this.hemi);

    this.moon = new THREE.DirectionalLight(0xff5252, 1.1);
    this.moon.position.set(-30, 48, 22);
    this.scene.add(this.moon);

    // Blood-red glow coming off the flat itself
    this.glow = new THREE.PointLight(0xc1121f, 2.2, 90, 2);
    this.glow.position.set(0, 3.5, 0);
    this.scene.add(this.glow);
  }

  _buildSky() {
    // Crimson dome + moon disc
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(210, 32, 20),
      new THREE.MeshBasicMaterial({ color: 0x2a0808, side: THREE.BackSide, fog: false }),
    );
    this.scene.add(dome);

    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(7, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0xff6b6b, fog: false }),
    );
    moon.position.set(-70, 62, 48);
    this.scene.add(moon);

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(11, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0xc1121f, transparent: true, opacity: 0.16, fog: false }),
    );
    halo.position.copy(moon.position);
    this.scene.add(halo);
  }

  _buildGround() {
    const geo = new THREE.CircleGeometry(150, 96);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2b0a0a,
      roughness: 0.72,
      metalness: 0.25,
      emissive: 0x1c0404,
      emissiveIntensity: 0.6,
    });
    const flat = new THREE.Mesh(geo, mat);
    flat.position.y = 0;
    flat.receiveShadow = false;
    this.scene.add(flat);
    this.ground = flat;

    // Additive sheen sheet: hides the horizon seam and reads as wet blood
    const sheenGeo = new THREE.CircleGeometry(150, 96);
    sheenGeo.rotateX(-Math.PI / 2);
    const sheen = new THREE.Mesh(sheenGeo, new THREE.MeshBasicMaterial({
      color: 0x8f1119,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    sheen.position.y = 0.01;
    this.scene.add(sheen);
  }

  _stoneMaterial(color = 0x2d1515, emissive = 0x3d0808) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0.05, emissive, emissiveIntensity: 0.5 });
  }

  _buildStones() {
    // Standing stones ring, irregular, leaning, outside the playable circle
    const count = 26;
    const mat = this._stoneMaterial();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.1;
      const r = this.arenaRadius + 7 + Math.random() * 16;
      const h = 5 + Math.random() * 9;
      const w = 1.2 + Math.random() * 1.8;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.7), mat);
      mesh.position.set(Math.cos(a) * r, h / 2 - 0.6, Math.sin(a) * r);
      mesh.rotation.set((Math.random() - 0.5) * 0.18, Math.random() * Math.PI, (Math.random() - 0.5) * 0.14);
      this.scene.add(mesh);
    }
  }

  _buildMonoliths() {
    // Tall blood-obelisks around the arena rim, self-lit so they read in fog
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1a0808, roughness: 0.5, metalness: 0.5,
      emissive: 0xc1121f, emissiveIntensity: 0.85,
    });
    const count = 12;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.26;
      const r = this.arenaRadius + 3;
      const h = 13 + (i % 3) * 3.5;
      const geo = new THREE.ConeGeometry(1.5, h, 4);
      const ob = new THREE.Mesh(geo, mat);
      ob.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      ob.rotation.y = Math.PI / 4;
      this.scene.add(ob);
    }
  }

  _buildTrees() {
    // Dead trees scattered outside the flat
    const mat = this._stoneMaterial(0x1a0c0c, 0x000000);
    mat.emissiveIntensity = 0;
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = this.arenaRadius + 12 + Math.random() * 42;
      const trunkH = 5 + Math.random() * 7;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.62, trunkH, 6), mat);
      const g = new THREE.Group();
      g.position.set(Math.cos(a) * r, trunkH / 2, Math.sin(a) * r);
      g.add(trunk);
      trunk.rotation.z = (Math.random() - 0.5) * 0.22;

      for (let b = 0; b < 3; b++) {
        const len = 2.2 + Math.random() * 2.6;
        const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.24, len, 5), mat);
        branch.position.set(
          (Math.random() - 0.5) * 1.6,
          trunkH * 0.35 + Math.random() * 1.6,
          (Math.random() - 0.5) * 1.6,
        );
        branch.rotation.set(Math.random() * 1.2 - 0.6, Math.random() * Math.PI, Math.random() * 1.2 - 0.6);
        g.add(branch);
      }
      this.scene.add(g);
    }
  }

  _buildBones() {
    // Bone rubble inside the arena: pale cylinders, no collision
    const mat = new THREE.MeshStandardMaterial({ color: 0xcfc3b0, roughness: 0.95, emissive: 0x2a1515, emissiveIntensity: 0.3 });
    for (let i = 0; i < 55; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (this.arenaRadius - 2);
      const len = 0.4 + Math.random() * 1.3;
      const bone = new THREE.Mesh(new THREE.CapsuleGeometry(0.09 + Math.random() * 0.07, len, 3, 6), mat);
      bone.position.set(Math.cos(a) * r, 0.16, Math.sin(a) * r);
      bone.rotation.set(Math.PI / 2 + (Math.random() - 0.5) * 0.5, Math.random() * Math.PI, Math.random() * Math.PI);
      this.scene.add(bone);
    }
  }

  _buildRing() {
    // Glowing blood-line that marks the arena edge
    const geo = new THREE.TorusGeometry(this.arenaRadius, 0.22, 8, 140);
    geo.rotateX(Math.PI / 2);
    this.ring = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: 0xc1121f, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.ring.position.y = 0.5;
    this.scene.add(this.ring);
  }

  update(dt, elapsed) {
    // Slow breathing light so the world never feels static
    this.pulse += dt;
    const breathe = 0.5 + Math.sin(this.pulse * 0.7) * 0.5;
    this.glow.intensity = 1.4 + breathe * 1.4;
    this.ring.material.opacity = 0.4 + breathe * 0.25;
  }
}
