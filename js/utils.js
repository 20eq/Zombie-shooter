export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const horizDist = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);
export const formatTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function pickWeighted(entries) {
  let r = Math.random() * entries.reduce((s, e) => s + e.weight, 0);
  for (const e of entries) { r -= e.weight; if (r <= 0) return e.value; }
  return entries[entries.length - 1].value;
}

/** Deterministic PRNG so the town is identical every load. */
export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Closest point on segment AB to P, plus the distance to it. */
export function closestOnSegment(ax, az, bx, bz, px, pz) {
  const dx = bx - ax, dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  let t = lenSq > 1e-9 ? ((px - ax) * dx + (pz - az) * dz) / lenSq : 0;
  t = clamp(t, 0, 1);
  const cx = ax + dx * t, cz = az + dz * t;
  return { x: cx, z: cz, t, dist: Math.hypot(px - cx, pz - cz) };
}

/** Swept ray-vs-circle: returns t in [0,1] of first contact, or null. */
export function segmentHitsCircle(ax, az, bx, bz, cx, cz, r) {
  const c = closestOnSegment(ax, az, bx, bz, cx, cz);
  return c.dist <= r ? c.t : null;
}

/** Clearance from a point to the nearest of several boxes. */
function clearanceFrom(x, z, boxes) {
  let best = Infinity;
  for (const b of boxes) {
    const dx = Math.max(Math.abs(x - b.x) - b.w / 2, 0);
    const dz = Math.max(Math.abs(z - b.z) - b.d / 2, 0);
    const d = Math.hypot(dx, dz);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Push a circle out of a list of axis-aligned boxes ({x,z,w,d}).
 *
 * Two subtleties matter in a town made of touching buildings:
 *  - a push out of one box can land inside its neighbour, so we run a few
 *    passes until the circle is clear;
 *  - when the centre is itself inside a box, the nearest face is often the one
 *    shared with a neighbour, so instead we test all four exits and take the
 *    one with the most room.
 */
export function resolveBoxes(x, z, radius, boxes, passes = 3) {
  for (let pass = 0; pass < passes; pass++) {
    let moved = false;
    for (const b of boxes) {
      const minX = b.x - b.w / 2, maxX = b.x + b.w / 2;
      const minZ = b.z - b.d / 2, maxZ = b.z + b.d / 2;
      const nx = clamp(x, minX, maxX), nz = clamp(z, minZ, maxZ);
      const dx = x - nx, dz = z - nz;
      const dist = Math.hypot(dx, dz);
      if (dist > radius) continue;
      moved = true;
      if (dist < 1e-6) {
        // Centre inside the box: leave through a face that is actually free.
        // Nearest free exit wins, so we never teleport across the building.
        const exits = [
          { x: minX - radius, z }, { x: maxX + radius, z },
          { x, z: minZ - radius }, { x, z: maxZ + radius },
        ].map((e) => ({ e, gap: clearanceFrom(e.x, e.z, boxes), cost: Math.hypot(e.x - x, e.z - z) }));
        const free = exits.filter((o) => o.gap >= radius - 1e-6).sort((a, b) => a.cost - b.cost);
        const pick = free[0] ?? exits.sort((a, b) => b.gap - a.gap)[0];
        x = pick.e.x; z = pick.e.z;
        continue;
      }
      const push = radius - dist;
      x += (dx / dist) * push;
      z += (dz / dist) * push;
    }
    if (!moved) break;
  }
  return { x, z };
}

/**
 * True when a straight sight line is blocked by any collider. Used for bandit
 * line-of-sight and by the smoke tests, so gameplay and tests agree.
 */
export function segmentBlocked(ax, az, bx, bz, boxes, pad = 0) {
  for (const b of boxes) {
    if (segmentHitsBox(ax, az, bx, bz, b.x - b.w / 2 - pad, b.z - b.d / 2 - pad, b.x + b.w / 2 + pad, b.z + b.d / 2 + pad)) return true;
  }
  return false;
}

/** Slab test for a segment against an axis-aligned rectangle. */
export function segmentHitsBox(ax, az, bx, bz, minX, minZ, maxX, maxZ) {
  const dx = bx - ax, dz = bz - az;
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[ax, dx, minX, maxX], [az, dz, minZ, maxZ]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let ta = (lo - p) / d, tb = (hi - p) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}

/**
 * Greedy vertical merge: sorts boxes by column/start and merges neighbours that
 * share a footprint, which collapses a 24-cell building grid into a handful of
 * draw calls instead of hundreds.
 */
export function mergeBoxes(list) {
  const open = [...list];
  const out = [];
  while (open.length) {
    let cur = open.pop();
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = 0; i < open.length; i++) {
        const b = open[i];
        const horizontal = b.z === cur.z && b.d === cur.d && Math.abs(b.x - cur.x) === (b.w + cur.w) / 2;
        const vertical = b.x === cur.x && b.w === cur.w && Math.abs(b.z - cur.z) === (b.d + cur.d) / 2;
        if (horizontal || vertical) {
          cur = horizontal
            ? { x: (b.x + cur.x) / 2, z: cur.z, w: b.w + cur.w, d: cur.d }
            : { x: cur.x, z: (b.z + cur.z) / 2, w: cur.w, d: b.d + cur.d };
          open.splice(i, 1);
          merged = true;
          break;
        }
      }
    }
    out.push(cur);
  }
  return out;
}
