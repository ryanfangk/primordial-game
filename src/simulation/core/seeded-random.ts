// Deterministic RNG stored as a plain number inside SimState (mulberry32).
import type { SimState } from '../state/simulation-state-types.ts';

export function rand(s: SimState): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randRange = (s: SimState, a: number, b: number) => a + (b - a) * rand(s);
