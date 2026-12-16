import { OBJECTIVES } from '../content/stage1-content-definitions.ts';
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
import { TUNING } from './simulation-tuning.ts';
import { createSim } from './simulation-setup.ts';
import { interact, solvePuzzle } from '../interaction/interaction-handlers.ts';
import { fireTranq, startReload, switchWeapon, throwLure } from '../item/weapon/weapon-fire.ts';
import { updatePlayer } from '../entity/player/player-update.ts';
import { updateLure } from '../item/lure/lure-update.ts';
import { creatureIntroPending, updateAssistantNpc } from '../entity/npc/assistant-npc-behavior.ts';
import { updateCreature } from '../entity/creature/creature-behavior.ts';
import { relocatePhantom, updateEchoes, updatePhantom } from '../entity/phantom/phantom-behavior.ts';
import { computeFlicker, updateCatalog } from '../world/room-state-update.ts';

export function step(s: SimState, commands: Command[], dt: number): SimEvent[] {
  const ev: SimEvent[] = [];
  for (const c of commands) applyCommand(s, c, ev);
  const safeP = Object.values(s.players).map((pl) => ({ pl, pos: { ...pl.pos } }));
  const safeC = s.creatures.map((c) => ({ c, pos: { ...c.pos } }));
  s.tick++;
  s.time += dt;
  s.flicker = computeFlicker(s);
  for (const p of Object.values(s.players)) updatePlayer(s, p, dt, ev);
  updateLure(s, dt, ev);
  updateAssistantNpc(s, dt, ev);
  // K-6 is held back until Nadia's scene; during it the scene moves it.
  if (!creatureIntroPending(s)) for (const c of s.creatures) updateCreature(s, c, dt, ev);
  updatePhantom(s, dt, ev);
  updateEchoes(s, dt);
  if (s.tick % 6 === 0) updateCatalog(s, ev);
  // Last line of defence: nothing (knockback included) may leave the building.
  for (const { pl, pos } of safeP) if (!pl.hidden && !insidePlayable(pl.pos)) pl.pos = insidePlayable(pos) ? pos : { ...pl.checkpoint };
  for (const { c, pos } of safeC) if (!insidePlayable(c.pos)) c.pos = pos;
  return ev;
}

export function applyCommand(s: SimState, c: Command, ev: SimEvent[]): void {
  if (c.type === 'RESET') { Object.assign(s, createSim(s.seed, s.difficulty)); ev.push({ type: 'reset' }); return; }
  if (c.type === 'SET_STAGE') { s.manualStage = true; setStage(s, c.stage, ev); return; }
  const p = s.players[c.playerId];
  if (!p) return;
  switch (c.type) {
    case 'MOVE':
      p.intent = { forward: clamp(c.forward, -1, 1), strafe: clamp(c.strafe, -1, 1), sprint: c.sprint, crouch: c.crouch };
      break;
    case 'JUMP':
      if (!p.hidden && p.height === 0 && !p.intent.crouch && p.stamina >= TUNING.stamina.jump) {
        p.vy = TUNING.jumpSpeed; p.stamina -= TUNING.stamina.jump; p.staminaDelay = TUNING.stamina.delay;
        ev.push({ type: 'jump', playerId: p.id });
      }
      break;
    case 'LOOK': p.yaw = wrapAngle(c.yaw); p.pitch = clamp(c.pitch, -1.45, 1.45); break;
    case 'INTERACT': interact(s, p, ev); break;
    case 'TRIGGER':
      if (!p.weapons.includes(p.weapon)) { if (c.down) ev.push({ type: 'message', text: 'You have no weapon. Hide, or keep moving.', tone: 'warn' }); break; }
      if (c.down && !p.trigger && !p.hidden && p.weapon === 'tranq') fireTranq(s, p, ev);
      p.trigger = c.down;
      break;
    case 'SWITCH_WEAPON': switchWeapon(p, c.weapon, ev); break;
    case 'RELOAD': startReload(p, ev); break;
    case 'USE_TOOL':
      if (c.tool === 'flashlight') {
        p.flashlight = c.active ?? !p.flashlight;
        ev.push({ type: 'tool_toggle', tool: 'flashlight', on: p.flashlight });
      } else if (c.tool === 'lure' && !p.hidden) throwLure(s, p, ev);
      break;
    case 'SOLVE_PUZZLE': solvePuzzle(s, p, c.puzzleId, c.input, ev); break;
  }
}

export function setStage(s: SimState, stage: Stage, ev: SimEvent[]): void {
  if (s.stage === stage) return;
  s.stage = stage;
  s.phantom.active = stage === 2;
  if (stage === 2) relocatePhantom(s);
  ev.push({ type: 'stage_change', stage });
  ev.push({ type: 'message', text: `Atmosphere: ${STAGE_NAMES[stage]}`, tone: stage === 2 ? 'warn' : 'info' });
}

const OBJECTIVE_ORDER: ObjectiveId[] = OBJECTIVES.map((o) => o.id);

export function complete(s: SimState, p: PlayerState, id: ObjectiveId, ev: SimEvent[]): void {
  if (s.objectives[id]) return;
  s.objectives[id] = true;
  // The steps are one story in order: reaching a later step settles every earlier one (you can
  // guess the breaker order without the clipboard), so the checklist never shows a gap.
  const at = OBJECTIVE_ORDER.indexOf(id);
  for (let i = 0; i < at; i++) s.objectives[OBJECTIVE_ORDER[i]] = true;
  p.checkpoint = { ...p.pos };
  ev.push({ type: 'objective', id });
  if (!s.manualStage) {
    if (id === 'power') setStage(s, 1, ev);
    if (id === 'frequency') setStage(s, 2, ev);
  }
  if (id === 'exit') { s.complete = true; cutscene(s, 'ending', ev); }
}
export function bonus(s: SimState, id: BonusId, ev: SimEvent[]): void {
  if (s.bonus[id]) return;
  s.bonus[id] = true;
  ev.push({ type: 'bonus', id });
  ev.push({ type: 'message', text: `Bonus found: ${BONUSES.find((b) => b.id === id)!.text}`, tone: 'good' });
}
export function cutscene(s: SimState, id: 'power' | 'office' | 'ending', ev: SimEvent[]) {
  if (s.cutscenes.includes(id)) return;
  s.cutscenes.push(id);
  ev.push({ type: 'cutscene', id });
}
export function addCatalog(s: SimState, id: string, ev: SimEvent[]) {
  if (s.catalog.includes(id)) return;
  s.catalog.push(id);
  ev.push({ type: 'catalog', id });
}
export function give(s: SimState, p: PlayerState, item: ItemId, ev: SimEvent[]) {
  if (!p.items.includes(item)) p.items.push(item);
  s.taken.push(item);
  addCatalog(s, item, ev);
  ev.push({ type: 'pickup', item });
}

