import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { generateTown } from './town.js';
import { buildVoxels, voxelGeometries } from './voxel.js';

// Turns the town into a voxel world: one byte-per-cell field is rasterised,
// face-culled into a handful of chunk meshes sharing a single material, and lit
// by one shadow-casting moon plus a tiny pooled set of point lights.

export class World3D {
  constructor(scene, cfg = CONFIG) {
    this.scene = scene;
    this.cfg = cfg;
    this.town = generateTown(cfg);
    this.pulse = 0;
    this.lights = [];
    this.stats = null;
    this._sky();
    this._ground();
    this._voxels();
    this._windows();
    this._fires();
    this._moon();
  }

  _sky() {
    const s = this.scene;
    s.background = new THREE.Color(0x0a0303);
    s.fog = new THREE.FogExp2(0x150606, 0.019);
    s.add(new THREE.AmbientLight(0x4a2020, 0.55));
    s.add(new THREE.HemisphereLight(0x6a1c1c, 0x120404, 0.5));
    // Low-detail sky dome and blood moon: two cheap meshes.
    s.add(new THREE.Mesh(
      new THREE.SphereGeometry(240, 16, 10),
      new THREE.MeshBasicMaterial({ color: 0x240707, side: THREE.BackSide, fog: false }),
    ));
    const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff6b6b, fog: false }));
    moon.position.set(-80, 70, 55);
    s.add(moon);
  }

  _moon() {
    // The only shadow caster. Its frustum follows the player, so a small
    // shadow map covers the whole visible area at a decent resolution.
    const m = new THREE.DirectionalLight(0xff6b6b, 1.25);
    m.position.set(-40, 60, 28);
    m.castShadow = true;
    m.shadow.mapSize.set(this.cfg.camera.shadowSize, this.cfg.camera.shadowSize);
    const s = this.cfg.camera.shadowSpan;
    Object.assign(m.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 180 });
    m.shadow.bias = -0.0009;
    m.shadow.normalBias = 0.04;
    this.scene.add(m, m.target);
    this.moon = m;
  }

  _ground() {
    // A single plane under the voxel field; the field itself supplies roads,
    // rubble and walls, so there is no per-street geometry any more.
    const geo = new THREE.PlaneGeometry(this.town.bounds * 2 + 60, this.town.bounds * 2 + 60);
    geo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x120c0b, roughness: 1 }));
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  _voxels() {
    const w = buildVoxels(this.town, { size: this.cfg.voxel.size, levels: this.cfg.voxel.levels });
    const { chunks, stats } = voxelGeometries(w, this.cfg.voxel.chunk);
    // One material for the whole town: vertex colours carry material, per-voxel
    // tint and ambient occlusion, so every chunk can share it.
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.voxelMaterial = mat;
    this.chunks = [];
    for (const c of chunks) {
      const mesh = new THREE.Mesh(c.geometry, mat);
      mesh.position.set(c.cx, 0, c.cz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.quads = c.quads;
      this.scene.add(mesh);
      this.chunks.push(mesh);
    }
    this.voxelField = w;
    this.stats = { ...stats, meshCount: chunks.length };
    this.buildingCount = chunks.length;
  }

  _windows() {
    // Emissive voxel blocks on facades: reads as a town with survivors inside
    // and costs a few quads instead of real lights.
    const geos = [];
    for (const b of this.town.buildings) {
      if (b.kind === 'ruin' || !b.windows.length) continue;
      for (const [sx, sz] of b.windows) {
        const g = new THREE.BoxGeometry(0.9, 1.2, 0.9);
        g.translate(
          b.x + sx * (b.w / 2 + 0.05),
          Math.max(1.2, Math.min(b.h * 0.6, this.cfg.voxel.size * (this.cfg.voxel.levels - 2))),
          b.z + sz * (b.d / 2 + 0.05),
        );
        geos.push(g);
      }
    }
    if (!geos.length) return;
    // One shared material for every lit window.
    const mat = new THREE.MeshBasicMaterial({ color: 0xffa64d });
    this.windowMaterial = mat;
    for (const g of geos) this.scene.add(new THREE.Mesh(g, mat));
  }

  _fires() {
    // Campfires: the only animated props, and only the nearest few get a light.
    for (const c of this.town.camps) {
      const fire = new THREE.Mesh(
        new THREE.ConeGeometry(0.55, 1.3, 6),
        new THREE.MeshBasicMaterial({ color: 0xff7b00 }),
      );
      fire.position.set(c.x, 0.7, c.z);
      this.scene.add(fire);
      if (c.lit) this._registerLight(c.x, 2.2, c.z, 0xff7b00, 16, true);
      // Lit lamps get a light too; the posts themselves are voxels now.
      for (const l of this.town.lamps) {
        if (l.lit) this._registerLight(l.x, 3.4, l.z, 0xffb703, 22);
      }
    }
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
        const pl = new THREE.PointLight(e.l.color, e.l.intensity, 28, 2);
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
