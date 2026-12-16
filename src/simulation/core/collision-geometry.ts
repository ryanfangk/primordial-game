import type { Box, Vec2 } from '../state/simulation-state-types.ts';

export const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
export const forwardOf = (yaw: number): Vec2 => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
export const rightOf = (yaw: number): Vec2 => ({ x: Math.cos(yaw), z: -Math.sin(yaw) });
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const angleTo = (from: Vec2, to: Vec2) => Math.atan2(-(to.x - from.x), -(to.z - from.z)); // yaw convention

export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Move a circle by (dx,dz) with per-axis resolution against boxes (wall sliding). */
export function moveCircle(p: Vec2, dx: number, dz: number, r: number, boxes: Box[]): void {
  const len = Math.hypot(dx, dz), maxStep = Math.min(0.15, r * 0.5);
  if (len > maxStep) {
    const n = Math.ceil(len / maxStep);
    for (let i = 0; i < n; i++) moveCircleStep(p, dx / n, dz / n, r, boxes);
    return;
  }
  moveCircleStep(p, dx, dz, r, boxes);
}

function moveCircleStep(p: Vec2, dx: number, dz: number, r: number, boxes: Box[]): void {
  p.x += dx;
  for (const b of boxes) if (overlap(p, r, b)) p.x = dx > 0 ? b.minX - r - 1e-4 : b.maxX + r + 1e-4;
  p.z += dz;
  for (const b of boxes) if (overlap(p, r, b)) p.z = dz > 0 ? b.minZ - r - 1e-4 : b.maxZ + r + 1e-4;
}

export function overlap(p: Vec2, r: number, b: Box): boolean {
  const cx = clamp(p.x, b.minX, b.maxX), cz = clamp(p.z, b.minZ, b.maxZ);
  return (p.x - cx) ** 2 + (p.z - cz) ** 2 < r * r;
}

/** Distance along ray to first box hit (Infinity if none within maxT). */
export function rayBoxes(o: Vec2, d: Vec2, maxT: number, boxes: Box[]): number {
  let best = maxT;
  for (const b of boxes) {
    let t0 = 0, t1 = best;
    const axes: [number, number, number, number][] = [[o.x, d.x, b.minX, b.maxX], [o.z, d.z, b.minZ, b.maxZ]];
    let hit = true;
    for (const [oo, dd, mn, mx] of axes) {
      if (Math.abs(dd) < 1e-9) { if (oo < mn || oo > mx) { hit = false; break; } continue; }
      let a = (mn - oo) / dd, c = (mx - oo) / dd;
      if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, c);
      if (t0 > t1) { hit = false; break; }
    }
    if (hit && t0 < best) best = t0;
  }
  return best;
}

export function lineClear(a: Vec2, b: Vec2, boxes: Box[]): boolean {
  const L = dist(a, b);
  if (L < 1e-6) return true;
  const d = { x: (b.x - a.x) / L, z: (b.z - a.z) / L };
  return rayBoxes(a, d, L, boxes) >= L - 1e-3;
}

/** Ray vs circle: returns t or Infinity. */
export function rayCircle(o: Vec2, d: Vec2, c: Vec2, r: number): number {
  const fx = o.x - c.x, fz = o.z - c.z;
  const b = fx * d.x + fz * d.z;
  const cc = fx * fx + fz * fz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : Infinity;
}
