import * as THREE from '../vendor/three/three.module.js';
import { makeRng } from './utils.js';

// A voxel town: one byte per cell, then only the faces that are actually
// visible get turned into geometry. Memory and triangle count stay tiny, so
// this runs comfortably on a 4 GB machine with integrated graphics.

export const VOXEL = 2; // world units per cell

// Solid materials. Index 0 is air, so `VOXEL_MATERIALS[id]` is the material.
export const VOXEL_MATERIALS = [
  null,
  { name: 'concrete', color: 0x3c3630, rough: 0.95 }, // 1 houses and shops
  { name: 'brick', color: 0x4a3b31, rough: 0.95 },    // 2 stores and shops
  { name: 'stone', color: 0x2c2622, rough: 0.9 },     // 3 church
  { name: 'steel', color: 0x33302c, rough: 0.7 },     // 4 factory
  { name: 'ruin', color: 0x2e2a27, rough: 1 },        // 5 collapsed buildings
  { name: 'wood', color: 0x4a3423, rough: 0.95 },     // 6 barricades
  { name: 'metal', color: 0x2b2b2f, rough: 0.55 },    // 7 abandoned cars
  { name: 'canvas', color: 0x4a3b2a, rough: 0.98 },   // 8 camp tents
  { name: 'iron', color: 0x1b1b1b, rough: 0.6 },      // 9 lamp posts
  { name: 'rubble', color: 0x241f1c, rough: 1 },      // 10 loose debris
  { name: 'roof', color: 0x1f1a18, rough: 0.9 },      // 11 flat roofs
  { name: 'asphalt', color: 0x14100f, rough: 0.8 },   // 12 road surface
  { name: 'dirt', color: 0x1d1412, rough: 0.98 },     // 13 bare ground
  { name: 'wall', color: 0x2a2523, rough: 0.95 },     // 14 town perimeter wall
];

// Voxel people: a 1x2x1 body, head on top, arms out. Built once and shared.
const FIGURE = {
  torso: [[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1], [0, 1, 0], [1, 1, 0], [0, 1, 1], [1, 1, 1]],
  arms: [[-1, 1, 0], [2, 1, 0], [-1, 1, 1], [2, 1, 1]],
  head: [[0, 2, 0], [1, 2, 0], [0, 2, 1], [1, 2, 1]],
};

const KIND_MAT = {
  house: 1, shop: 2, store: 2, church: 3, factory: 4, ruin: 5,
};

// Face tables: `n` is the neighbour direction, `v` the four corner positions
// in cell-local units, wound counter-clockwise seen from outside.
const FACES = [
  { n: [1, 0, 0], v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.9 },
  { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.9 },
  { n: [0, 1, 0], v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.06 },
  { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.86 },
  { n: [0, 0, -1], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.8 },
];

const AO_LEVELS = [1, 0.82, 0.66, 0.52];

/** Deterministic hash so the same cell always gets the same tint. */
function hash3(x, y, z) {
  let h = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Rasterise the town into a byte grid. Returns `{ data, nx, ny, nz, size, half }`
 * where `data[(y * nz + z) * nx + x]` is a material id (0 = air).
 */
export function buildVoxels(town, cfg = {}) {
  const size = cfg.size ?? VOXEL;
  const half = town.bounds;
  const nx = Math.ceil((half * 2) / size);
  const nz = nx;
  const G = 1;                 // ground sits at level 0, everything else on top
  const ny = (cfg.levels ?? 8) + G;
  const data = new Uint8Array(nx * ny * nz);
  const rng = makeRng(town.seed ?? 1337);

  const put = (x, y, z, m) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return;
    data[(y * nz + z) * nx + x] = m;
  };
  const at = (x, y, z) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return 0;
    return data[(y * nz + z) * nx + x];
  };
  // Fill a world-space rectangle from level y0 up to (not including) y1.
  const fill = (x0, z0, x1, z1, y0, y1, m) => {
    const cx0 = Math.floor((x0 + half) / size), cx1 = Math.ceil((x1 + half) / size);
    const cz0 = Math.floor((z0 + half) / size), cz1 = Math.ceil((z1 + half) / size);
    for (let y = y0; y < y1; y++) {
      for (let z = cz0; z < cz1; z++) {
        for (let x = cx0; x < cx1; x++) put(x, y, z, m);
      }
    }
  };

  // --- ground: one flat layer of road and dirt voxels -----------------------
  const onStreet = (wx, wz) => town.streets.some((r) =>
    wx >= r.x - r.w / 2 && wx <= r.x + r.w / 2 && wz >= r.z - r.d / 2 && wz <= r.z + r.d / 2);
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < nx; x++) {
      const wx = -half + (x + 0.5) * size, wz = -half + (z + 0.5) * size;
      put(x, 0, z, onStreet(wx, wz) ? 12 : 13);
    }
  }

  // --- perimeter wall: the town ends at a real wall, not an invisible one ---
  for (let i = 0; i < Math.max(nx, nz); i++) {
    for (let y = G; y < G + 2; y++) {
      put(i, y, 0, 14); put(i, y, nz - 1, 14);
      put(0, y, i, 14); put(nx - 1, y, i, 14);
    }
  }

  // --- buildings -----------------------------------------------------------
  for (const b of town.buildings) {
    const mat = KIND_MAT[b.kind] ?? 1;
    const levels = Math.max(1, Math.round(b.h / size));
    fill(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, G, G + levels, mat);
    // Roof cap in a darker material so tops read separately from walls.
    fill(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, G + levels - 1, G + levels, 11);
    // Ruins get their upper levels chewed away: a broken voxel roofline.
    if (b.kind === 'ruin') {
      for (let y = Math.max(G + 1, G + levels - 2); y < G + levels; y++) {
        for (let x = 0; x < nx; x++) {
          for (let z = 0; z < nz; z++) {
            if (at(x, y, z) !== 5 && at(x, y, z) !== 11) continue;
            const wx = -half + (x + 0.5) * size, wz = -half + (z + 0.5) * size;
            if (Math.abs(wx - b.x) > b.w / 2 || Math.abs(wz - b.z) > b.d / 2) continue;
            if (rng() < 0.45) put(x, y, z, 0);
          }
        }
      }
    }
  }

  // --- street furniture ----------------------------------------------------
  for (const bar of town.barricades) {
    fill(bar.x - bar.w / 2, bar.z - bar.d / 2, bar.x + bar.w / 2, bar.z + bar.d / 2, G, G + 1, 6);
  }
  for (const car of town.parked) {
    const c = Math.abs(Math.cos(car.rot)) > 0.5;
    const w = c ? 2.4 : 4.4, d = c ? 4.4 : 2.4;
    fill(car.x - w / 2, car.z - d / 2, car.x + w / 2, car.z + d / 2, G, G + 1, 7);
    // Cabin: one narrower level on top.
    fill(car.x - w / 4, car.z - d / 4, car.x + w / 4, car.z + d / 4, G + 1, G + 2, 7);
  }
  for (const lamp of town.lamps) {
    fill(lamp.x - 0.4, lamp.z - 0.4, lamp.x + 0.4, lamp.z + 0.4, G, G + 3, 9);
  }
  for (const camp of town.camps) {
    // Tent walls: a small hollow box around the fire.
    fill(camp.x - 2.4, camp.z - 2.4, camp.x + 2.4, camp.z + 2.4, G, G + 1, 8);
    fill(camp.x - 1.6, camp.z - 1.6, camp.x + 1.6, camp.z + 1.6, G + 1, G + 2, 8);
    fill(camp.x - 0.8, camp.z - 0.8, camp.x + 0.8, camp.z + 0.8, G, G + 1, 0);
  }
  // Loose rubble scattered over the streets (one voxel high, never a building).
  for (let i = 0; i < 140; i++) {
    const x = 1 + Math.floor(rng() * (nx - 2)), z = 1 + Math.floor(rng() * (nz - 2));
    if (at(x, 1, z)) continue;
    put(x, 1, z, 10);
  }

  return { data, nx, ny, nz, size, half, groundLevel: G, seed: town.seed ?? 1337 };
}

/**
 * A voxel person, built once and shared by every zombie and bandit: a shared
 * geometry is the difference between ~20 KB of buffers and ~20 MB.
 */
export function voxelFigureGeometry(size = 0.34) {
  const cells = [...FIGURE.torso, ...FIGURE.arms, ...FIGURE.head];
  const quads = [];
  const key = (c) => c.join(',');
  const solidCells = new Set(cells.map(key));
  const offsets = [[1, 0, 0, 0], [-1, 0, 0, 1], [0, 1, 0, 2], [0, 0, 1, 3], [0, 0, -1, 4]];
  for (const [cx, cy, cz] of cells) {
    for (const [dx, dy, dz, fi] of offsets) {
      if (solidCells.has(key([cx + dx, cy + dy, cz + dz]))) continue;
      const f = FACES[fi];
      quads.push({ cx, cy, cz, f });
    }
  }
  const pos = new Float32Array(quads.length * 6 * 3);
  const nor = new Float32Array(quads.length * 6 * 3);
  const col = new Float32Array(quads.length * 6 * 3);
  let p = 0;
  const order = [0, 1, 2, 0, 2, 3];
  for (const { cx, cy, cz, f } of quads) {
    for (let k = 0; k < 6; k++) {
      const c = f.v[order[k]];
      pos[p * 3] = (cx + c[0] - 0.5) * size;
      pos[p * 3 + 1] = (cy + c[1]) * size;
      pos[p * 3 + 2] = (cz + c[2] - 0.5) * size;
      nor[p * 3] = f.n[0]; nor[p * 3 + 1] = f.n[1]; nor[p * 3 + 2] = f.n[2];
      col[p * 3] = f.shade; col[p * 3 + 1] = f.shade; col[p * 3 + 2] = f.shade;
      p++;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

/** Is the cell solid? Out-of-range counts as air, below the floor as solid. */
function solid(w, x, y, z) {
  if (y < 0) return true;
  if (x < 0 || z < 0 || y >= w.ny || x >= w.nx || z >= w.nz) return false;
  return w.data[(y * w.nz + z) * w.nx + x] !== 0;
}

/**
 * Ambient occlusion for one corner of one face: how many of the three cells
 * hugging that corner (two edges + the diagonal) are filled.
 */
function aoFor(w, x, y, z, n, corner) {
  const axes = [0, 1, 2].filter((i) => n[i] === 0);
  const [a, b] = axes;
  const o = [x + n[0], y + n[1], z + n[2]];
  const sA = corner[a] ? 1 : -1, sB = corner[b] ? 1 : -1;
  const cell = (i, da, db) => {
    const p = [o[0], o[1], o[2]];
    p[a] += da; p[b] += db;
    return solid(w, p[0], p[1], p[2]);
  };
  const side1 = cell(a, sA, 0), side2 = cell(b, 0, sB);
  if (side1 && side2) return 3;
  return (side1 ? 1 : 0) + (side2 ? 1 : 0) + (cell(0, sA, sB) ? 1 : 0);
}

/**
 * Turn a voxel field into geometry, one BufferGeometry per chunk so the
 * renderer can frustum-cull most of the town. Only faces touching air are
 * emitted: a solid 6x6x10 block costs 2 faces per side, not 6 per voxel.
 */
export function voxelGeometries(w, chunkCells = 16) {
  const { nx, ny, nz, size, half } = w;
  const chunks = Math.ceil(nx / chunkCells);
  const counts = new Int32Array(chunks * chunks); // quads per chunk
  for (let y = 0; y < ny; y++) {
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        if (!w.data[(y * nz + z) * nx + x]) continue;
        const ci = Math.floor(x / chunkCells) + Math.floor(z / chunkCells) * chunks;
        for (const f of FACES) {
          if (!solid(w, x + f.n[0], y + f.n[1], z + f.n[2])) counts[ci]++;
        }
      }
    }
  }

  const out = [];
  const total = counts.reduce((n, q) => n + q, 0);
  let emitted = 0;
  for (let ci = 0; ci < counts.length; ci++) {
    if (!counts[ci]) continue;
    const quads = counts[ci];
    const verts = quads * 6; // two triangles per quad
    const pos = new Float32Array(verts * 3);
    const nor = new Float32Array(verts * 3);
    const col = new Float32Array(verts * 3);
    const col3 = new THREE.Color();
    let p = 0;

    const cx = (ci % chunks) * chunkCells, cz = Math.floor(ci / chunks) * chunkCells;
    for (let y = 0; y < ny; y++) {
      for (let z = cz; z < Math.min(cz + chunkCells, nz); z++) {
        for (let x = cx; x < Math.min(cx + chunkCells, nx); x++) {
          const m = w.data[(y * nz + z) * nx + x];
          if (!m) continue;
          const mat = VOXEL_MATERIALS[m];
          const tint = 0.86 + hash3(x, y, z) * 0.28; // per-voxel brightness jitter
          for (const f of FACES) {
            if (solid(w, x + f.n[0], y + f.n[1], z + f.n[2])) continue;
            col3.setHex(mat.color, THREE.SRGBColorSpace);
            const r = col3.r * tint, g = col3.g * tint, b = col3.b * tint;
            // Winding order for the quad's two triangles.
            const order = [0, 1, 2, 0, 2, 3];
            for (let k = 0; k < 6; k++) {
              const vi = order[k];
              const c = f.v[vi];
              pos[p * 3] = -half + (x + c[0]) * size;
              pos[p * 3 + 1] = (y + c[1] - 1) * size; // level 0 is the sub-floor
              pos[p * 3 + 2] = -half + (z + c[2]) * size;
              nor[p * 3] = f.n[0]; nor[p * 3 + 1] = f.n[1]; nor[p * 3 + 2] = f.n[2];
              const ao = AO_LEVELS[aoFor(w, x, y, z, f.n, c)] * f.shade;
              col[p * 3] = r * ao; col[p * 3 + 1] = g * ao; col[p * 3 + 2] = b * ao;
              p++;
            }
            emitted++;
          }
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeBoundingSphere();
    out.push({
      geometry: geo,
      cx: -half + cx * size + (chunkCells * size) / 2,
      cz: -half + cz * size + (chunkCells * size) / 2,
      quads: quads,
    });
  }

  return {
    chunks: out,
    stats: {
      cells: nx * ny * nz,
      bytes: w.data.byteLength,
      quads: emitted,
      vertices: emitted * 6,
      gpuBytes: emitted * 6 * 9 * 4, // position + normal + colour floats
      chunkCount: out.length,
      totalQuadsIfNaive: total,
    },
  };
}
