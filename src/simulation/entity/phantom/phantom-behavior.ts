import type {
  BonusId, Command, Difficulty, CreatureState, HideSpot, ItemId, ObjectiveId, PlayerState, SimEvent, SimState, Stage, Vec2, WeaponId,
} from '../../state/simulation-state-types.ts';
import { STAGE_NAMES } from '../../state/simulation-state-types.ts';
import { rand, randRange } from '../../core/seeded-random.ts';
import { angleTo, clamp, dist, forwardOf, lineClear, moveCircle, rayBoxes, rayCircle, rightOf, wrapAngle } from '../../core/collision-geometry.ts';
import {
  BREAKER_LABELS, CREATURE_SPAWNS, DOORS, EXIT_X, FREQUENCIES, HIDE_SPOTS, INTERACTABLES, NAV_POINTS, PLAYER_START,
  PLAYER_START_YAW, collidables, insidePlayable, roomAt, roomLit,
} from '../../world/stage1-layout.ts';
import { findPath } from '../../world/navigation-pathfinding.ts';
import { BONUSES, ITEMS } from '../../content/stage1-content-definitions.ts';
import { TUNING } from '../../core/simulation-tuning.ts';
import { playerSees } from '../creature/creature-behavior.ts';

export function relocatePhantom(s: SimState): void {
  const p = s.players.p1 ?? Object.values(s.players)[0];
  const candidates = NAV_POINTS.filter((w) => !p || (dist(w, p.pos) > 5 && dist(w, p.pos) < 20 && !playerSees(s, p, w, 30, 0.9)));
  const pool = candidates.length ? candidates : NAV_POINTS;
  const w = pool[Math.floor(rand(s) * pool.length)];
  s.phantom.pos = { x: w.x, z: w.z };
  s.phantom.moving = 1.2;
  s.phantom.relocateTimer = randRange(s, 7, 12);
}

export function updatePhantom(s: SimState, dt: number, ev: SimEvent[]): void {
  const ph = s.phantom;
  if (!ph.active) { ph.visible = false; return; }
  const p = s.players.p1 ?? Object.values(s.players)[0];
  if (!p) return;
  ph.moving = Math.max(0, ph.moving - dt);
  const seen = !p.hidden && playerSees(s, p, ph.pos, 25, 0.5);
  ph.visible = true;
  ph.relocateTimer -= dt;
  if (!seen && ph.relocateTimer <= 0) relocatePhantom(s);
  if (seen && dist(p.pos, ph.pos) < 3.5) { ev.push({ type: 'phantom_vanish', x: ph.pos.x, z: ph.pos.z }); relocatePhantom(s); }
  ph.whistleTimer -= dt;
  if (ph.whistleTimer <= 0) { ph.whistleTimer = randRange(s, 9, 16); ev.push({ type: 'phantom_whistle', x: ph.pos.x, z: ph.pos.z }); }
}

export function updateEchoes(s: SimState, dt: number): void {
  for (const e of s.echoes) e.life -= dt;
  s.echoes = s.echoes.filter((e) => e.life > 0);
  if (s.stage === 2 && rand(s) < dt * 0.2) {
    const p = Object.values(s.players)[0];
    if (p) {
      const a = rand(s) * Math.PI * 2, r = randRange(s, 4, 14);
      s.echoes.push({ x: p.pos.x + Math.cos(a) * r, z: p.pos.z + Math.sin(a) * r, kind: 'phantom', life: 0.8 });
    }
  }
}

/**
 * Directional ring: what's close by and in which direction. Real contacts carry K-6's state so the HUD can
 * colour it; echoes and phantoms only appear once things feel off.
 */
export function ringContacts(s: SimState, playerId: string) {
  const p = s.players[playerId];
  const out: { x: number; z: number; kind: 'real' | 'echo' | 'phantom'; strength: number; mode?: string }[] = [];
  if (!p) return out;
  for (const c of s.creatures) {
    const d = dist(c.pos, p.pos);
    if (d < TUNING.ringRange) out.push({ x: c.pos.x, z: c.pos.z, kind: 'real', strength: 1 - d / TUNING.ringRange, mode: c.mode });
  }
  for (const e of s.echoes) {
    const d = dist(e, p.pos);
    if (d < TUNING.ringRange) out.push({ x: e.x, z: e.z, kind: e.kind, strength: (1 - d / TUNING.ringRange) * Math.min(1, e.life) });
  }
  return out;
}

/** Catalog: unlock entries as the player meets creatures and objects. */
