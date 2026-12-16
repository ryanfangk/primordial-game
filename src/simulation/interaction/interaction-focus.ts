import type {
  BonusId, Command, Difficulty, CreatureState, HideSpot, ItemId, ObjectiveId, PlayerState, SimEvent, SimState, Stage, Vec2, WeaponId,
} from '../state/simulation-state-types.ts';
import { STAGE_NAMES } from '../state/simulation-state-types.ts';
import { rand, randRange } from '../core/seeded-random.ts';
import { angleTo, clamp, dist, forwardOf, lineClear, moveCircle, rayBoxes, rayCircle, rightOf, wrapAngle } from '../core/collision-geometry.ts';
import {
  BREAKER_LABELS, CREATURE_SPAWNS, DOORS, EXIT_X, FREQUENCIES, HIDE_SPOTS, INTERACTABLES, NAV_POINTS, PLAYER_START,
  PLAYER_START_YAW, collidables, insidePlayable, roomAt, roomLit,
} from '../world/stage1-layout.ts';
import { findPath } from '../world/navigation-pathfinding.ts';
import { BONUSES, ITEMS } from '../content/stage1-content-definitions.ts';
import { TUNING } from '../core/simulation-tuning.ts';
import { boxesOf, breakerSequenceText, doorOpen } from '../core/simulation-setup.ts';
import { interact } from './interaction-handlers.ts';

export function itemText(s: SimState, line: string): string {
  return line.replace('{freq}', FREQUENCIES[s.freqTarget].toFixed(1)).replace('{breakers}', breakerSequenceText(s));
}

/** What the player is looking at and can interact with (pure; used by HUD). */
export function getFocus(s: SimState, playerId: string): { id: string; label: string } | null {
  const p = s.players[playerId];
  if (!p) return null;
  if (p.hidden) return { id: p.hidden, label: 'Leave hiding' };
  const f = forwardOf(p.yaw);
  let best: { id: string; label: string } | null = null, bestScore = -Infinity;
  const consider = (id: string, pos: Vec2, label: string, range = TUNING.interactRange) => {
    const d = dist(p.pos, pos);
    if (d > range) return;
    const dot = ((pos.x - p.pos.x) * f.x + (pos.z - p.pos.z) * f.z) / Math.max(d, 1e-3);
    if (dot < 0.4 && d > 0.6) return;
    // No reaching through walls: the line to the item may only end inside the furniture it sits on.
    if (d > 0.7) {
      const dir = { x: (pos.x - p.pos.x) / d, z: (pos.z - p.pos.z) / d };
      if (rayBoxes(p.pos, dir, d, boxesOf(s)) < d - 0.75) return;
    }
    const score = dot - d * 0.25;
    if (score > bestScore) { bestScore = score; best = { id, label }; }
  };
  for (const it of INTERACTABLES) {
    if (!interactableAvailable(s, it.id)) continue;
    consider(it.id, it.pos, labelFor(s, it.id, it.label));
  }
  // A hide spot is reached from its exit point and aimed at by looking toward the cover itself, so
  // a console or screen on the same desk does not steal the prompt from it.
  for (const h of HIDE_SPOTS) {
    const d = dist(p.pos, h.exit);
    if (d > 1.4) continue;
    const to = dist(p.pos, h.pos);
    const dot = ((h.pos.x - p.pos.x) * f.x + (h.pos.z - p.pos.z) * f.z) / Math.max(to, 1e-3);
    if (dot < 0.6) continue;
    const score = dot - d * 0.25 + 0.3;
    if (score > bestScore) { bestScore = score; best = { id: h.id, label: h.kind === 'locker' ? 'Hide in the locker' : 'Hide underneath' }; }
  }
  return best;
}

/**
 * Story gates. An interactable only exists while the story allows it, so a prompt can never name a
 * person or a step that no longer applies (Nadia's check-in prompt after her death, her lanyard
 * before it). Every interactable with a story condition is listed here, in one place, and the sim
 * smoke test walks the story beat by beat and checks every prompt against it.
 */
export const STORY_GATES: Partial<Record<string, (s: SimState) => boolean>> = {
  // Nadia checks you in only while she is at her desk, before her scene starts.
  frontdesk: (s) => s.assistant.phase === 'desk',
  // Her lanyard is left behind when K-6 drags her away; it is not there before.
  lanyard: (s) => s.assistant.phase === 'dragged' || s.assistant.phase === 'done',
  officeDoor: (s) => !doorOpen(s, 'office'),
  blastPanel: (s) => !doorOpen(s, 'blast'),
};

export function interactableAvailable(s: SimState, id: string): boolean {
  if (s.taken.includes(id)) return false;
  const gate = STORY_GATES[id];
  return !gate || gate(s);
}

export function labelFor(s: SimState, id: string, base: string): string {
  if (id === 'tuner') return s.power ? `Tune the lock (now ${FREQUENCIES[s.freqIndex].toFixed(1)} MHz)` : 'Lock tuner (no power)';
  if (id.startsWith('breaker')) return s.power ? `Breaker ${BREAKER_LABELS[Number(id.slice(7))]} (on)` : base;
  return base;
}

// ------------------------------------------------------------------------------------------
