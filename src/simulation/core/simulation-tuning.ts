import type {
  BonusId, Command, Difficulty, CreatureState, HideSpot, ItemId, ObjectiveId, PlayerState, SimEvent, SimState, Stage, Vec2, WeaponId,
} from '../state/simulation-state-types.ts';
import { STAGE_NAMES } from '../state/simulation-state-types.ts';
import { rand, randRange } from './seeded-random.ts';
import { angleTo, clamp, dist, forwardOf, lineClear, moveCircle, rayBoxes, rayCircle, rightOf, wrapAngle } from './collision-geometry.ts';
import {
  BREAKER_LABELS, CREATURE_SPAWNS, DOORS, EXIT_X, FREQUENCIES, HIDE_SPOTS, INTERACTABLES, NAV_POINTS, PLAYER_START,
  PLAYER_START_YAW, collidables, insidePlayable, roomAt, roomLit,
} from '../world/stage1-layout.ts';
import { findPath } from '../world/navigation-pathfinding.ts';
import { BONUSES, ITEMS } from '../content/stage1-content-definitions.ts';


export const TUNING = {
  playerRadius: 0.35,
  walkSpeed: 3.2, sprintSpeed: 5.8, crouchSpeed: 1.6,
  stride: { walk: 0.75, sprint: 1.1, crouch: 0.55 },
  noise: { walk: 0.45, sprint: 1, crouch: 0.12 },
  hearingRange: 15,
  sightRange: 11, sightFov: Math.PI * 0.7,
  lightRange: 16,               // a lit flashlight is noticed this far away (line of sight)
  creatureRadius: 0.55,
  creatureSpeed: { wander: 1.4, investigate: 2.4, stalk: 4.4, flee: 5.6, search: 2.6 },
  contactDist: 1.35, contactComposure: 34, foundComposure: 45,
  sedateTime: 20, vialBonus: 10, recoverTime: 4,
  stamina: { drain: 20, regen: 15, delay: 0.9, recoverAt: 35, jump: 10 },
  lureTime: 8, lureThrow: 7, maxLures: 2,
  ringRange: 22,
  interactRange: 2.3,
  jumpSpeed: 4.6, gravity: 14,
};

export const WEAPONS: Record<WeaponId, { name: string; mag: number; maxReserve: number; start: { mag: number; reserve: number };
  interval: number; reload: number; range: number; noise: number }> = {
  tranq: { name: 'Dart rifle', mag: 1, maxReserve: 4, start: { mag: 1, reserve: 3 }, interval: 0.5, reload: 1.3, range: 24, noise: 0.25 },
  smg: { name: 'Stun SMG', mag: 30, maxReserve: 120, start: { mag: 30, reserve: 60 }, interval: 0.085, reload: 1.8, range: 20, noise: 1 },
  flame: { name: 'Thermal deterrent', mag: 100, maxReserve: 100, start: { mag: 100, reserve: 100 }, interval: 0, reload: 2.2, range: 5.5, noise: 0.8 },
};
export const SMG_FLEE_HITS = 8;
export const FLAME_DRAIN = 14; // fuel per second
export const FLAME_HALF_ANGLE = 0.38;

/** How hard K-6 hunts on each difficulty. Help options (markers, ring, prompts) live in the UI settings. */
export const DIFFICULTY: Record<Difficulty, { speed: number; sense: number; hurt: number; label: string; desc: string }> = {
  story: { speed: 0.8, sense: 0.7, hurt: 0.6, label: 'Story', desc: 'K-6 is slower and less alert. Every help on.' },
  normal: { speed: 1, sense: 1, hurt: 1, label: 'Normal', desc: 'The intended balance.' },
  hard: { speed: 1.12, sense: 1.25, hurt: 1.3, label: 'Hard', desc: 'K-6 is faster and hears more.' },
  realism: { speed: 1.12, sense: 1.25, hurt: 1.5, label: 'Realism', desc: 'Hard, and the screen shows almost nothing: no markers, ring or composure bar.' },
};

