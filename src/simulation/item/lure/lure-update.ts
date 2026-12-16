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


export function updateLure(s: SimState, dt: number, ev: SimEvent[]): void {
  if (!s.lure.active) return;
  s.lure.time -= dt;
  if (s.lure.time <= 0) { s.lure.active = false; ev.push({ type: 'lure_end', x: s.lure.pos.x, z: s.lure.pos.z }); }
}

