import { CONFIG } from './config.js';
import { makeRng, mergeBoxes, resolveBoxes, segmentBlocked } from './utils.js';

// Town layout is generated from a seed so it is identical on every load and
// can be tested without a renderer. Output is a plain data description; the
// renderer (`world3d.js`) turns it into geometry.

const BUILDING_TILES = {
  // Building footprints as cell offsets inside a block. `h` = floors.
  house:   { cells: [[0, 0], [1, 0], [0, 1], [1, 1]], h: 2, color: 0x3b3530 },
  shop:    { cells: [[0, 0], [1, 0], [2, 0], [1, 1]], h: 2, color: 0x413a33 },
  church:  { cells: [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [2, 1]], h: 4, color: 0x2c2622 },
  ruin:    { cells: [[0, 0], [1, 0], [2, 1]], h: 1, color: 0x2e2a27 },
  factory: { cells: [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1]], h: 3, color: 0x33302c },
  store:   { cells: [[0, 0], [1, 0], [0, 1]], h: 2, color: 0x3a322c },
};

const NAMES = ['house', 'shop', 'ruin', 'store', 'house', 'ruin', 'shop', 'house', 'store', 'ruin', 'house', 'shop', 'church', 'factory'];

export function generateTown(cfg = CONFIG) {
  const rng = makeRng(cfg.town.seed);
  const { blocks, blockSize, road } = cfg.town;
  const cell = blockSize / 4;
  const pitch = blockSize + road;
  const half = (blocks * pitch) / 2;

  const buildings = [];   // { x, z, w, d, h, color, kind, windows[] }
  const boxes = [];       // collision AABBs { x, z, w, d, h }
  const lamps = [];       // { x, z, light:boolean }
  const camps = [];       // { x, z, radius, fire:boolean }
  const barricades = [];  // { x, z, w, d }
  const parked = [];      // abandoned cars { x, z, rot }
  const streets = [];

  let nameIdx = 0;

  for (let bx = 0; bx < blocks; bx++) {
    for (let bz = 0; bz < blocks; bz++) {
      const ox = -half + bx * pitch + road + blockSize / 2 - blockSize / 2 + blockSize / 2;
      const oz = -half + bz * pitch + road + blockSize / 2 - blockSize / 2 + blockSize / 2;

      // Blocks on the outer rim are flattened into ruins more often.
      const rim = bx === 0 || bz === 0 || bx === blocks - 1 || bz === blocks - 1;
      let kind = NAMES[nameIdx++ % NAMES.length];
      if (rim && rng() < 0.5) kind = 'ruin';
      if (bx === blocks - 1 && bz === blocks - 1) kind = 'church';

      const def = BUILDING_TILES[kind];
      const margin = 2;
      // Offsets are kept inside the block so streets stay walkable.
      for (const [cx, cz] of def.cells) {
        if (rng() < 0.08 && kind === 'ruin') continue; // collapsed corner
        const x = ox - blockSize / 2 + cell * (cx + 0.5);
        const z = oz - blockSize / 2 + cell * (cz + 0.5);
        if (Math.abs(x - ox) > blockSize / 2 - margin || Math.abs(z - oz) > blockSize / 2 - margin) continue;
        // Keep a walkable gap between the town wall and the outermost buildings.
        if (Math.abs(x) + cell / 2 > half - 1.5 || Math.abs(z) + cell / 2 > half - 1.5) continue;
        const h = def.h * (2.6 + rng() * 0.6);
        const windows = [];
        if (rng() < 0.55) windows.push([rng() < 0.5 ? -1 : 1, rng() < 0.5 ? -1 : 1]);
        buildings.push({ x, z, w: cell, d: cell, h, color: def.color, kind, windows });
        boxes.push({ x, z, w: cell, d: cell, h });
      }
    }
  }

  // Road intersections: lamps at the corners of every block, only a few lit so
  // the town stays dark and the point-light budget stays tiny.
  let lampSpots = [];
  for (let bx = 0; bx <= blocks; bx++) {
    for (let bz = 0; bz <= blocks; bz++) {
      const x = -half + bx * pitch + road / 2;
      const z = -half + bz * pitch + road / 2;
      if (Math.abs(x) > half - 2 || Math.abs(z) > half - 2) continue;
      lampSpots.push({ x, z });
    }
  }
  // Sort by proximity to the middle so the lit ones are near the player.
  lampSpots.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  lampSpots.forEach((s, i) => lamps.push({ x: s.x, z: s.z, lit: i < cfg.town.lampLights }));

  // Survivor camps in the open plazas between blocks.
  const campSpots = [
    { x: -pitch / 2, z: pitch / 2 },
    { x: pitch / 2, z: -pitch / 2 },
    { x: pitch, z: pitch },
    { x: -pitch, z: -pitch },
  ].filter((c) => Math.abs(c.x) < half - 6 && Math.abs(c.z) < half - 6);
  campSpots.slice(0, cfg.quests.camps).forEach((c, i) => {
    camps.push({ x: c.x, z: c.z, radius: 5, lit: i < cfg.town.campfireLights });
  });

  // Road barricades + abandoned cars block sight lines down the longest streets.
  for (let i = 0; i < 6; i++) {
    const t = -half + (i + 1) * (pitch / 1.5);
    if (Math.abs(t) > half - 4) continue;
    const vertical = i % 2 === 0;
    const x = vertical ? t : -half + road + rng() * (2 * half - road * 2);
    const z = vertical ? -half + road + rng() * (2 * half - road * 2) : t;
    const w = vertical ? 1.2 : 5.5;
    const d = vertical ? 5.5 : 1.2;
    if (buildings.some((b) => Math.abs(b.x - x) < 3 && Math.abs(b.z - z) < 3)) continue;
    barricades.push({ x, z, w, d });
    boxes.push({ x, z, w, d, h: 1.5 });
  }
  for (let i = 0; i < 7; i++) {
    const x = (rng() * 2 - 1) * (half - road);
    const z = (rng() * 2 - 1) * (half - road);
    if (buildings.some((b) => Math.abs(b.x - x) < 3.5 && Math.abs(b.z - z) < 3.5)) continue;
    if (camps.some((c) => Math.hypot(c.x - x, c.z - z) < 8)) continue;
    parked.push({ x, z, rot: rng() * Math.PI });
    boxes.push({ x, z, w: 2.4, d: 4.4, h: 1.4 });
  }

  // Street grid segments for the road surface.
  for (let i = 0; i <= blocks; i++) {
    const p = -half + i * pitch + road / 2;
    streets.push({ x: p, z: 0, w: road, d: blocks * pitch + road, vertical: true });
    streets.push({ x: 0, z: p, w: blocks * pitch + road, d: road, vertical: false });
  }

  return {
    seed: cfg.town.seed,
    bounds: half,
    buildings,
    boxes,
    lamps,
    camps,
    barricades,
    parked,
    streets,
    merged: mergeBoxes(boxes.map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d }))),
  };
}

// ---------------------------------------------------------------------------
// Pure gameplay helpers — shared by the game and the tests.
// ---------------------------------------------------------------------------

/**
 * Slide a circle through the town's collision boxes. Movement is split into
 * sub-steps so a fast dash can never jump clean through a wall between frames.
 */
export function moveWithCollision(town, x, z, dx, dz, radius) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (radius * 0.5)));
  const sx = dx / steps, sz = dz / steps;
  const lim = town.bounds - radius;
  let nx = x, nz = z;
  for (let i = 0; i < steps; i++) {
    nx = Math.max(-lim, Math.min(lim, nx + sx));
    nz = Math.max(-lim, Math.min(lim, nz + sz));
    const out = resolveBoxes(nx, nz, radius, town.boxes);
    nx = Math.max(-lim, Math.min(lim, out.x));
    nz = Math.max(-lim, Math.min(lim, out.z));
  }
  return { x: nx, z: nz };
}

/** Can an attacker at A see a target at B? Blocked by any town box. */
export function hasLineOfSight(town, ax, az, bx, bz) {
  return !segmentBlocked(ax, az, bx, bz, town.boxes);
}

/**
 * Steer around the first building that blocks the straight path. Picks the
 * tangent direction that stays closest to the goal — enough to stop shooters
 * and zombies from grinding along walls forever.
 */
export function steerAround(town, x, z, tx, tz) {
  const dx = tx - x, dz = tz - z;
  const dist = Math.hypot(dx, dz) || 1;
  if (hasLineOfSight(town, x, z, tx, tz)) return { x: dx / dist, z: dz / dist };
  const perp = Math.random() < 0.5 ? 1 : -1;
  const sx = -dz / dist * perp, sz = dx / dist * perp;
  return { x: (dx / dist * 0.35 + sx) / 1.02, z: (dz / dist * 0.35 + sz) / 1.02 };
}

/** Which camp (if any) the player is standing in. */
export function campAt(town, x, z) {
  return town.camps.find((c) => Math.hypot(c.x - x, c.z - z) <= c.radius) ?? null;
}
