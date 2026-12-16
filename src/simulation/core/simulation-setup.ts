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
import { bonus, complete } from './simulation-step.ts';
import { WEAPONS } from './simulation-tuning.ts';
import { createAssistantNpc } from '../entity/npc/assistant-npc-behavior.ts';

export function createSim(seed = 1, difficulty: Difficulty = 'normal'): SimState {
  const s: SimState = {
    seed, difficulty, rng: seed | 0, tick: 0, time: 0, stage: 0, manualStage: false,
    players: {}, creatures: [],
    phantom: { active: false, pos: { x: 0, z: 0 }, visible: false, relocateTimer: 0, whistleTimer: 6, moving: 0 },
    lure: { active: false, pos: { x: 0, z: 0 }, time: 0 },
    assistant: createAssistantNpc(),
    echoes: [],
    objectives: { checkin: false, keycard: false, office: false, clipboard: false, power: false, frequency: false, exit: false },
    bonus: { dictaphone: false, tag: false, vial: false, hidden: false },
    catalog: ['phone'], taken: [],
    breakerOrder: [0, 1, 2], breakerInput: [],
    freqIndex: 0, freqTarget: 3,
    power: false, doorsOpen: [], complete: false, flicker: 0, cutscenes: [],
  };
  for (let i = 2; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1));
    [s.breakerOrder[i], s.breakerOrder[j]] = [s.breakerOrder[j], s.breakerOrder[i]];
  }
  s.freqTarget = 1 + Math.floor(rand(s) * (FREQUENCIES.length - 1));
  // K-6 starts somewhere random, but always well away from the player.
  const far = CREATURE_SPAWNS.filter((p) => dist(p, PLAYER_START) > 24);
  const spawn = far[Math.floor(rand(s) * far.length)];
  s.creatures.push(makeCreature(spawn, s));
  addPlayer(s, 'p1');
  return s;
}

export function makeCreature(pos: Vec2, s: SimState): CreatureState {
  return {
    id: 'K-6', pos: { ...pos }, heading: randRange(s, -Math.PI, Math.PI), speed: 0,
    mode: 'wander', modeTime: 0, target: { ...pos }, path: [], repath: 0, lostSight: 0, pain: 0,
    mimicTimer: 8, vocalTimer: 4, observed: false, huntSpot: null, nearHidden: 0,
  };
}

export function addPlayer(s: SimState, id: string): PlayerState {
  const p: PlayerState = {
    id, pos: { ...PLAYER_START }, yaw: PLAYER_START_YAW, pitch: 0, height: 0, vy: 0,
    intent: { forward: 0, strafe: 0, sprint: false, crouch: false },
    stance: 'walk', speed: 0, noise: 0, strideAcc: 0, composure: 100,
    stamina: 100, exhausted: false, staminaDelay: 0,
    weapon: 'tranq', weapons: [],
    ammo: { tranq: { ...WEAPONS.tranq.start }, smg: { ...WEAPONS.smg.start }, flame: { ...WEAPONS.flame.start } },
    trigger: false, fireCooldown: 0, reloadTime: 0, firing: false,
    lures: 0, flashlight: false, items: ['phone', 'carkey'], hidden: null, hideTime: 0,
    checkpoint: { ...PLAYER_START }, room: 'atrium',
  };
  s.players[id] = p;
  return p;
}

export const breakerSequenceText = (s: SimState) => s.breakerOrder.map((i) => BREAKER_LABELS[i]).join(' → ');
export const hideSpot = (id: string | null) => HIDE_SPOTS.find((h) => h.id === id) ?? null;
export const doorOpen = (s: SimState, id: string) => s.doorsOpen.includes(id);
export const boxesOf = (s: SimState) => collidables(s.doorsOpen);

/** Fill an item's printed text with this run's clue values. */
