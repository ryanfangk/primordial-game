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
import { TUNING, WEAPONS } from '../core/simulation-tuning.ts';
import { boxesOf, hideSpot } from '../core/simulation-setup.ts';
import { getFocus } from './interaction-focus.ts';
import { addCatalog, bonus, complete, cutscene, give } from '../core/simulation-step.ts';
import { switchWeapon } from '../item/weapon/weapon-fire.ts';

import { startAssistantGreeting } from '../entity/npc/assistant-npc-behavior.ts';

export function interact(s: SimState, p: PlayerState, ev: SimEvent[]): void {
  const f = getFocus(s, p.id);
  if (!f) return;
  const id = f.id;
  const spot = hideSpot(id);
  if (spot) { if (p.hidden) leaveHiding(p, spot, ev); else enterHiding(s, p, spot, ev); return; }
  const it = INTERACTABLES.find((x) => x.id === id);
  if (!it) return;
  switch (id) {
    case 'frontdesk':
      give(s, p, 'badge', ev); addCatalog(s, 'badge', ev);
      startAssistantGreeting(s);
      complete(s, p, 'checkin', ev);
      break;
    case 'lanyard':
      give(s, p, 'lanyard', ev);
      ev.push({ type: 'message', text: "Nadia's lanyard, torn at the clip.", tone: 'warn' });
      break;
    case 'tranq':
      give(s, p, 'tranq', ev);
      if (!p.weapons.includes('tranq')) p.weapons.push('tranq');
      p.weapon = 'tranq'; ev.push({ type: 'weapon', weapon: 'tranq' });
      ev.push({ type: 'message', text: 'Dart rifle, 4 darts. Left click to fire, R to reload. A hit puts K-6 down for a while.', tone: 'good' });
      break;
    case 'keycard':
      give(s, p, 'keycard', ev);
      ev.push({ type: 'message', text: 'Security keycard. It opens the Director\'s Office.', tone: 'good' });
      complete(s, p, 'keycard', ev);
      break;
    case 'smg': case 'flame': {
      give(s, p, id, ev);
      if (!p.weapons.includes(id)) p.weapons.push(id);
      switchWeapon(p, id, ev);
      ev.push({ type: 'message', text: `${ITEMS[id].name}: ${id === 'smg' ? 'rubber rounds, [2]. Enough hits make K-6 run.' : 'short range, [3]. K-6 bolts from flame.'}`, tone: 'good' });
      break;
    }
    case 'vial':
      give(s, p, 'vial', ev); bonus(s, 'vial', ev);
      ev.push({ type: 'message', text: `Darts now keep K-6 down ${TUNING.sedateTime + TUNING.vialBonus} seconds.`, tone: 'info' });
      break;
    case 'tag': give(s, p, 'tag', ev); bonus(s, 'tag', ev); break;
    case 'dictaphone': give(s, p, 'dictaphone', ev); bonus(s, 'dictaphone', ev); break;
    case 'polaroid':
      give(s, p, 'polaroid', ev);
      ev.push({ type: 'message', text: 'Something is written on the back. Inspect it in your notebook [Tab].', tone: 'info' });
      complete(s, p, 'office', ev);
      break;
    case 'clipboard':
      give(s, p, 'clipboard', ev);
      ev.push({ type: 'message', text: 'A restart procedure is clipped on top. Inspect it in your notebook [Tab].', tone: 'info' });
      complete(s, p, 'clipboard', ev);
      break;
    case 'supply-reception': case 'supply-electrical':
      for (const w of p.weapons) p.ammo[w].reserve = WEAPONS[w].maxReserve;
      p.ammo.flame.mag = Math.max(p.ammo.flame.mag, p.weapons.includes('flame') ? 100 : p.ammo.flame.mag);
      p.lures = TUNING.maxLures; addCatalog(s, 'lure', ev);
      ev.push({ type: 'interact', id, ok: true }, { type: 'refill' });
      ev.push({ type: 'message', text: 'Restocked ammunition, fuel and lures.', tone: 'info' });
      break;
    case 'breaker0': case 'breaker1': case 'breaker2':
      solvePuzzle(s, p, 'breakers', Number(id.slice(7)), ev); break;
    case 'tuner': solvePuzzle(s, p, 'frequency', (s.freqIndex + 1) % FREQUENCIES.length, ev); break;
    case 'officeDoor':
      if (!p.items.includes('keycard')) {
        ev.push({ type: 'interact', id, ok: false }, { type: 'message', text: 'Locked. The reader wants a keycard.', tone: 'warn' });
      } else {
        s.doorsOpen.push('office');
        ev.push({ type: 'interact', id, ok: true }, { type: 'door_open', id: 'office' });
        cutscene(s, 'office', ev);
      }
      break;
    case 'blastPanel': {
      const missing: string[] = [];
      if (!p.items.includes('keycard')) missing.push('keycard');
      if (!s.power) missing.push('power');
      if (!s.objectives.frequency) missing.push('lock frequency');
      if (missing.length) {
        ev.push({ type: 'interact', id, ok: false }, { type: 'message', text: `Blast door sealed. Needs: ${missing.join(', ')}.`, tone: 'warn' });
      } else {
        s.doorsOpen.push('blast');
        ev.push({ type: 'interact', id, ok: true }, { type: 'door_open', id: 'blast' });
        ev.push({ type: 'message', text: 'Blast door opening. Get to the lift.', tone: 'good' });
      }
      break;
    }
  }
}

export function enterHiding(s: SimState, p: PlayerState, spot: HideSpot, ev: SimEvent[]) {
  if (s.players && Object.values(s.players).some((o) => o.hidden === spot.id)) return;
  // If K-6 is watching when you climb in, it knows where you are.
  for (const c of s.creatures) {
    const active = c.mode === 'stalk' || c.mode === 'hesitate' || c.mode === 'investigate' || c.mode === 'search';
    if (active && dist(c.pos, p.pos) < TUNING.sightRange && lineClear(c.pos, p.pos, boxesOf(s))) c.huntSpot = spot.id;
  }
  p.hidden = spot.id; p.hideTime = 0;
  p.pos = { ...spot.pos }; p.intent = { forward: 0, strafe: 0, sprint: false, crouch: false };
  p.trigger = false; p.firing = false;
  addCatalog(s, spot.kind === 'locker' ? 'locker' : 'deskhide', ev);
  ev.push({ type: 'hide', playerId: p.id, on: true, spot: spot.id });
}
export function leaveHiding(p: PlayerState, spot: HideSpot, ev: SimEvent[]) {
  p.hidden = null; p.pos = { ...spot.exit };
  ev.push({ type: 'hide', playerId: p.id, on: false, spot: spot.id });
}

export function solvePuzzle(s: SimState, p: PlayerState, id: 'breakers' | 'frequency', input: number, ev: SimEvent[]): void {
  if (id === 'breakers') {
    if (s.power) return;
    const expected = s.breakerOrder[s.breakerInput.length];
    if (input === expected) {
      s.breakerInput.push(input);
      ev.push({ type: 'puzzle_progress', puzzleId: id, value: s.breakerInput.length });
      if (s.breakerInput.length === 3) {
        s.power = true;
        ev.push({ type: 'puzzle_solved', puzzleId: id }, { type: 'message', text: 'Power restored.', tone: 'good' });
        complete(s, p, 'power', ev);
        cutscene(s, 'power', ev);
      }
    } else {
      s.breakerInput = [];
      ev.push({ type: 'puzzle_fail', puzzleId: id });
      const hint = p.items.includes('clipboard') ? 'Wrong order. Check the clipboard in your notebook [Tab].'
        : 'The panel tripped. The restart order must be written down somewhere.';
      ev.push({ type: 'message', text: hint, tone: 'warn' });
    }
  } else {
    if (!s.power) {
      ev.push({ type: 'puzzle_fail', puzzleId: id }, { type: 'message', text: 'The tuner is dark. Restore power first.', tone: 'warn' });
      return;
    }
    if (s.objectives.frequency) return;
    s.freqIndex = ((input % FREQUENCIES.length) + FREQUENCIES.length) % FREQUENCIES.length;
    ev.push({ type: 'puzzle_progress', puzzleId: id, value: s.freqIndex });
    if (s.freqIndex === s.freqTarget) {
      ev.push({ type: 'puzzle_solved', puzzleId: id });
      ev.push({ type: 'message', text: `Lock frequency matched (${FREQUENCIES[s.freqTarget].toFixed(1)} MHz).`, tone: 'good' });
      complete(s, p, 'frequency', ev);
    }
  }
}

// ---- Weapons ----
