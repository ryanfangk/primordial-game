import type {
  BonusId, Command, Difficulty, CreatureState, HideSpot, ItemId, ObjectiveId, PlayerState, SimEvent, SimState, Stage, Vec2, WeaponId,
} from '../state/simulation-state-types.ts';
import { STAGE_NAMES } from '../state/simulation-state-types.ts';
import { rand, randRange } from '../core/seeded-random.ts';
import { angleTo, clamp, dist, forwardOf, lineClear, moveCircle, rayBoxes, rayCircle, rightOf, wrapAngle } from '../core/collision-geometry.ts';
import {
  BREAKER_LABELS, CREATURE_SPAWNS, DOORS, EXIT_X, FREQUENCIES, HIDE_SPOTS, INTERACTABLES, NAV_POINTS, PLAYER_START,
  PLAYER_START_YAW, collidables, insidePlayable, roomAt, roomLit,
} from './stage1-layout.ts';
import { findPath } from './navigation-pathfinding.ts';
import { BONUSES, ITEMS } from '../content/stage1-content-definitions.ts';
import { hideSpot } from '../core/simulation-setup.ts';
import { getFocus } from '../interaction/interaction-focus.ts';
import { addCatalog } from '../core/simulation-step.ts';
import { playerSees } from '../entity/creature/creature-behavior.ts';

export function updateCatalog(s: SimState, ev: SimEvent[]) {
  const p = s.players.p1 ?? Object.values(s.players)[0];
  if (!p || p.hidden) return;
  for (const c of s.creatures) if (playerSees(s, p, c.pos, 20, 0.7)) addCatalog(s, 'k6', ev);
  if (s.phantom.active && playerSees(s, p, s.phantom.pos, 22, 0.5)) addCatalog(s, 'phantom', ev);
  if (p.room === 'holding') addCatalog(s, 'pens', ev);
  const f = getFocus(s, p.id);
  if (!f) return;
  const map: Record<string, string> = {
    'supply-reception': 'supply', 'supply-electrical': 'supply', breaker0: 'breakers', breaker1: 'breakers', breaker2: 'breakers',
    tuner: 'tuner', blastPanel: 'blastdoor',
  };
  const spot = hideSpot(f.id);
  const id = spot ? (spot.kind === 'locker' ? 'locker' : 'deskhide') : map[f.id];
  if (id) addCatalog(s, id, ev);
}

/** Deterministic light flicker amount for the renderer. */
export function computeFlicker(s: SimState): number {
  if (s.stage === 0) return 0;
  const t = s.time;
  if (s.stage === 1) return (Math.sin(t * 0.7) > 0.93 ? 1 : 0) * (Math.sin(t * 47) > 0 ? 0.8 : 0.1);
  return 0.35 + 0.35 * Math.sin(t * 0.9);
}

