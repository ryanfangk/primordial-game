// Navigation graph over hand-placed points. Edges link points with a clear, body-wide line between them;
// an edge that passes through a lockable door is only usable while that door is open.
import type { Box, Vec2 } from '../state/simulation-state-types.ts';
import { dist, lineClear } from '../core/collision-geometry.ts';
import { DOORS, NAV_POINTS, STATIC_BOXES } from './stage1-layout.ts';

const BODY = 0.42; // half-width checked either side of an edge

/** Centre line plus two parallel lines either side, so a body of this half-width fits. */
export function wideClear(a: Vec2, b: Vec2, boxes: Box[], half = BODY): boolean {
  const L = dist(a, b);
  if (L < 1e-6) return true;
  const nx = -(b.z - a.z) / L * half, nz = (b.x - a.x) / L * half;
  return lineClear(a, b, boxes)
    && lineClear({ x: a.x + nx, z: a.z + nz }, { x: b.x + nx, z: b.z + nz }, boxes)
    && lineClear({ x: a.x - nx, z: a.z - nz }, { x: b.x - nx, z: b.z - nz }, boxes);
}

interface Edge { to: number; cost: number; door: string | null }
export const NODES: Vec2[] = NAV_POINTS;
const EDGES: Edge[][] = NODES.map(() => []);
for (let i = 0; i < NODES.length; i++) {
  for (let j = i + 1; j < NODES.length; j++) {
    const a = NODES[i], b = NODES[j], d = dist(a, b);
    if (d > 16 || !wideClear(a, b, STATIC_BOXES)) continue;
    const door = DOORS.find((dd) => !lineClear(a, b, [dd.box]))?.id ?? null;
    EDGES[i].push({ to: j, cost: d, door });
    EDGES[j].push({ to: i, cost: d, door });
  }
}

function attach(p: Vec2, boxes: Box[]): number[] {
  const order = NODES.map((n, i) => ({ i, d: dist(n, p) })).filter((o) => o.d < 14).sort((x, y) => x.d - y.d);
  const out: number[] = [];
  for (const o of order) {
    if (wideClear(p, NODES[o.i], boxes, 0.3)) out.push(o.i);
    if (out.length >= 4) break;
  }
  if (!out.length) for (const o of order) { if (lineClear(p, NODES[o.i], boxes)) { out.push(o.i); break; } }
  return out;
}

/**
 * Path from `from` to `to` as a list of points (excluding `from`). Empty if unreachable.
 * Straight line when nothing is in the way.
 */
export function findPath(from: Vec2, to: Vec2, boxes: Box[], doorsOpen: string[]): Vec2[] {
  if (wideClear(from, to, boxes, 0.3)) return [{ ...to }];
  const starts = attach(from, boxes), goals = new Set(attach(to, boxes));
  if (!starts.length || !goals.size) return [];
  const g = new Map<number, number>(), prev = new Map<number, number>(), open: number[] = [];
  for (const s of starts) { g.set(s, dist(from, NODES[s])); open.push(s); prev.set(s, -1); }
  const closed = new Set<number>();
  while (open.length) {
    let bi = 0, bf = Infinity;
    for (let k = 0; k < open.length; k++) {
      const n = open[k], f = g.get(n)! + dist(NODES[n], to);
      if (f < bf) { bf = f; bi = k; }
    }
    const cur = open.splice(bi, 1)[0];
    if (goals.has(cur)) {
      const out: Vec2[] = [{ ...to }];
      for (let n = cur; n !== -1; n = prev.get(n)!) out.unshift({ ...NODES[n] });
      return out;
    }
    closed.add(cur);
    for (const e of EDGES[cur]) {
      if (closed.has(e.to) || (e.door && !doorsOpen.includes(e.door))) continue;
      const ng = g.get(cur)! + e.cost;
      if (ng < (g.get(e.to) ?? Infinity)) { g.set(e.to, ng); prev.set(e.to, cur); if (!open.includes(e.to)) open.push(e.to); }
    }
  }
  return [];
}

/** Debug: nodes with no edges (badly placed points). */
export const isolatedNodes = () => NODES.filter((_, i) => EDGES[i].length === 0);
/** Debug: connected components of the graph with every door open. */
export function components(): Vec2[][] {
  const seen = new Set<number>(), out: Vec2[][] = [];
  for (let i = 0; i < NODES.length; i++) {
    if (seen.has(i)) continue;
    const comp: Vec2[] = [], st = [i]; seen.add(i);
    while (st.length) { const c = st.pop()!; comp.push(NODES[c]); for (const e of EDGES[c]) if (!seen.has(e.to)) { seen.add(e.to); st.push(e.to); } }
    out.push(comp);
  }
  return out;
}
