export function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function rand(min, max) { return min + Math.random() * (max - min); }
export function randInt(min, max) { return Math.floor(rand(min, max + 1)); }
export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
export function pickWeighted(entries) {
  const total = entries.reduce((s, e) => s + e.weight, 0);
  let r = Math.random() * total;
  for (const e of entries) { r -= e.weight; if (r <= 0) return e.value; }
  return entries[entries.length - 1].value;
}

// --- 3D helpers -------------------------------------------------------------

export function horizDist(ax, az, bx, bz) {
  return Math.hypot(bx - ax, bz - az);
}

/** Clamp a point onto the circular arena (x, z plane). */
export function clampToArena(x, z, radius) {
  const d = Math.hypot(x, z);
  if (d <= radius) return { x, z };
  const s = radius / d;
  return { x: x * s, z: z * s };
}

/**
 * Ray vs vertical capsule-ish test in the XZ plane, expanded to a cylinder
 * with a half-height. `seg` is the bullet's path this frame (swept) so fast
 * rounds cannot tunnel through thin zombies.
 * Returns fraction t in [0,1] of the closest approach along the segment, or
 * null when there is no hit.
 */
export function segmentHitsCylinder(ax, az, bx, bz, cx, cz, radius) {
  const dx = bx - ax, dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  let t = 0;
  if (lenSq > 1e-9) t = ((cx - ax) * dx + (cz - az) * dz) / lenSq;
  t = clamp(t, 0, 1);
  const px = ax + dx * t, pz = az + dz * t;
  if (horizDist(px, pz, cx, cz) > radius) return null;
  return t;
}

/** Length of a forward ray cast perpendicular distance to the zombie head. */
export function rayPointDistance(ox, oz, ux, uz, px, pz) {
  const tx = px - ox, tz = pz - oz;
  const along = tx * ux + tz * uz;
  if (along <= 0) return Math.hypot(tx, tz);
  return Math.abs(tx * uz - tz * ux);
}
