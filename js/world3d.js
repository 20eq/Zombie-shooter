import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { mergeBoxes, rand } from './utils.js';
import { generateTown } from './town.js';

// Turns the generated town into geometry: merged buildings (few draw calls),
// instanced street furniture, emissive windows, a shadow-casting moon, fog and
// a small pool of point lights that follow the player.
export class World3D {
  constructor(scene, cfg = CONFIG) {
    this.scene = scene;
    this.cfg = cfg;
    this.town = generateTown(cfg);
    this.pulse = 0;
    this.lights = [];
    this._sky(); this._ground(); this._buildings(); this._windows();
    this._lamps(); this._camps(); this._props(); this._moon();
  }

  _sky() {
    const s = this.scene;
    s.background = new THREE.Color(0x0a0303);
    s.fog = new THREE.FogExp2(0x150606, 0.021);
    s.add(new THREE.AmbientLight(0x4a2020, 0.5));
    s.add(new THREE.HemisphereLight(0x6a1c1c, 0x120404, 0.45));
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(240, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x240707, side: THREE.BackSide, fog: false }),
    );
    s.add(dome);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 20, 14), new THREE.MeshBasicMaterial({ color: 0xff6b6b, fog: false }));
    moon.position.set(-80, 70, 55);
    s.add(moon);
  }

  _moon() {
    // One directional light that casts the town's shadows.
    const m = new THREE.DirectionalLight(0xff6b6b, 1.25);
    m.position.set(-40, 60, 28);
    m.castShadow = true;
    m.shadow.mapSize.set(this.cfg.camera.shadowSize, this.cfg.camera.shadowSize);
    const s = this.cfg.camera.shadowSpan;
    Object.assign(m.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 220 });
    m.shadow.bias = -0.0009;
    m.shadow.normalBias = 0.03;
    this.scene.add(m);
    this.scene.add(m.target);
    this.moon = m;
  }

  _ground() {
    const geo = new THREE.PlaneGeometry(this.town.bounds * 2 + 80, this.town.bounds * 2 + 80);
    geo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x1d1412, roughness: 0.95 }));
    ground.receiveShadow = true;
    this.scene.add(ground);
    // Wet blood sheen over the whole floor
    const sheen = new THREE.Mesh(geo.clone(), new THREE.MeshBasicMaterial({
      color: 0x7e1119, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sheen.position.y = 0.02;
    this.scene.add(sheen);
    // Roads
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x14100f, roughness: 0.7, metalness: 0.15 });
    for (const r of this.town.streets) {
      const g = new THREE.PlaneGeometry(r.w, r.d);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, roadMat);
      m.position.set(r.x, 0.011, r.z);
      m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  _buildings() {
    // Bucket by height so neighbours merge, then merge geometry per bucket.
    const buckets = new Map();
    for (const b of this.town.boxes) {
      if (b.h <= 1.5) continue; // barricades and cars are drawn separately
      const key = Math.round(b.h / 3) * 3;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push({ x: b.x, z: b.z, w: b.w, d: b.d, h: b.h });
    }
    this.buildingCount = 0;
    for (const [hKey, list] of buckets) {
      const merged = mergeBoxes(list.map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d })));
      const geos = [];
      for (const m of merged) {
        const g = new THREE.BoxGeometry(m.w, hKey, m.d);
        g.translate(m.x, hKey / 2, m.z);
        geos.push(g);
        this.buildingCount++;
      }
      const mesh = new THREE.Mesh(joinGeometries(geos), new THREE.MeshStandardMaterial({ color: 0x342d29, roughness: 0.92 }));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      geos.forEach((g) => g.dispose());
    }
    // Ruined roofline scatter
    const mat = new THREE.MeshStandardMaterial({ color: 0x241f1c, roughness: 1 });
    for (let i = 0; i < 70; i++) {
      const b = this.town.buildings[Math.floor(Math.random() * this.town.buildings.length)];
      const r = new THREE.Mesh(new THREE.BoxGeometry(rand(0.4, 1.1), rand(0.3, 0.8), rand(0.4, 1.1)), mat);
      r.position.set(b.x + rand(-2, 2), 0.3, b.z + rand(-2, 2));
      r.rotation.y = rand(0, 3);
      r.castShadow = true;
      this.scene.add(r);
    }
  }

  _windows() {
    // Emissive quads on some facades: cheap light sources that read as a town
    // with survivors still inside.
    const geos = [];
    for (const b of this.town.buildings) {
      if (b.kind === 'ruin') continue;
      for (const [sx, sz] of b.windows) {
        const g = new THREE.PlaneGeometry(1.1, 1.4);
        if (sx) { g.rotateY(Math.PI / 2); g.translate(b.x + sx * (b.w / 2 + 0.02), b.h * 0.55, b.z); }
        else { g.translate(b.x, b.h * 0.55, b.z + sz * (b.d / 2 + 0.02)); }
        geos.push(g);
      }
    }
    if (!geos.length) return;
    const mesh = new THREE.Mesh(joinGeometries(geos), new THREE.MeshBasicMaterial({ color: 0xffa64d }));
    this.scene.add(mesh);
    geos.forEach((g) => g.dispose());
  }

  _lamps() {
    const spots = this.town.lamps;
    const pole = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.09, 0.13, 5.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.6, metalness: 0.6 }),
      spots.length,
    );
    const head = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.3, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffb703 }),
      spots.length,
    );
    pole.castShadow = true;
    const m = new THREE.Matrix4();
    spots.forEach((s, i) => {
      m.makeTranslation(s.x, 2.6, s.z); pole.setMatrixAt(i, m);
      m.makeTranslation(s.x, 5.2, s.z); head.setMatrixAt(i, m);
      if (s.lit) this._registerLight(s.x, 5, s.z, 0xffb703, 26);
      if (s.lit) this.town.boxes.push({ x: s.x, z: s.z, w: 0.4, d: 0.4, h: 5 });
    });
    this.scene.add(pole, head);
  }

  _camps() {
    for (const c of this.town.camps) {
      // Fire ring
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.9, 0.16, 6, 14),
        new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.9 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(c.x, 0.16, c.z);
      this.scene.add(ring);
      const fire = new THREE.Mesh(
        new THREE.ConeGeometry(0.55, 1.3, 7),
        new THREE.MeshBasicMaterial({ color: 0xff7b00 }),
      );
      fire.position.set(c.x, 0.75, c.z);
      this.scene.add(fire);
      if (c.lit) this._registerLight(c.x, 2.4, c.z, 0xff7b00, 18, true);
      this.fire = fire;
      // Tents
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.6;
        const tent = new THREE.Mesh(
          new THREE.ConeGeometry(1.8, 2.3, 4),
          new THREE.MeshStandardMaterial({ color: 0x4a3b2a, roughness: 0.95 }),
        );
        tent.position.set(c.x + Math.cos(a) * 3.4, 1.15, c.z + Math.sin(a) * 3.4);
        tent.rotation.y = a;
        tent.castShadow = true;
        tent.receiveShadow = true;
        this.scene.add(tent);
        this.town.boxes.push({ x: tent.position.x, z: tent.position.z, w: 2.2, d: 2.2, h: 2.3 });
      }
    }
  }

  _props() {
    // Barricades
    const bMat = new THREE.MeshStandardMaterial({ color: 0x4a3423, roughness: 0.95 });
    for (const b of this.town.barricades) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, 1.4, b.d), bMat);
      mesh.position.set(b.x, 0.7, b.z);
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    // Abandoned cars
    const carMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2f, roughness: 0.5, metalness: 0.55 });
    for (const c of this.town.parked) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2, 0.9, 4.2), carMat);
      body.position.y = 0.75; body.castShadow = true; body.receiveShadow = true;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.7, 2), carMat);
      cabin.position.set(0, 1.5, -0.2); cabin.castShadow = true;
      g.add(body, cabin);
      g.position.set(c.x, 0, c.z);
      g.rotation.y = c.rot;
      this.scene.add(g);
    }
    // Debris / bodies on the street
    const dMat = new THREE.MeshStandardMaterial({ color: 0x1a1614, roughness: 1 });
    const debris = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.16, 0.9), dMat, 160);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (let i = 0; i < 160; i++) {
      p.set(rand(-this.town.bounds, this.town.bounds), 0.08, rand(-this.town.bounds, this.town.bounds));
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand(0, Math.PI));
      m.compose(p, q, s);
      debris.setMatrixAt(i, m);
    }
    debris.castShadow = true;
    this.scene.add(debris);
  }

  /** Register a candidate light source; only the nearest few become real lights. */
  _registerLight(x, y, z, color, intensity, flicker = false) {
    this.lights.push({ x, y, z, color, intensity, flicker, light: null });
  }

  /** Move the pooled point lights to the sources nearest the player. */
  update(dt, playerPos) {
    this.pulse += dt;
    const live = this.cfg.town.lampLights + this.cfg.town.campfireLights;
    const near = this.lights
      .map((l) => ({ l, d: Math.hypot(l.x - playerPos.x, l.z - playerPos.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, live);

    for (const e of near) {
      if (!e.l.light) {
        const pl = new THREE.PointLight(e.l.color, e.l.intensity, 30, 2);
        pl.position.set(e.l.x, e.l.y, e.l.z);
        this.scene.add(pl);
        e.l.light = pl;
      }
    }
    for (const l of this.lights) {
      if (l.light && !near.some((e) => e.l === l)) {
        this.scene.remove(l.light);
        l.light.dispose();
        l.light = null;
      }
    }
    for (const e of near) {
      if (!e.l.flicker || !e.l.light) continue;
      e.l.light.intensity = e.l.intensity * (0.75 + Math.sin(this.pulse * 9 + e.l.x) * 0.18 + Math.random() * 0.07);
    }
    // Keep the shadow frustum centred on the player.
    this.moon.position.set(playerPos.x - 40, 60, playerPos.z + 28);
    this.moon.target.position.set(playerPos.x, 0, playerPos.z);
    this.moon.target.updateMatrixWorld();
  }
}

/** Concatenate non-indexed copies of geometries into one buffer geometry. */
export function joinGeometries(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const total = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) norm.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return out;
}
