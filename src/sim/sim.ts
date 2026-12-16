// Deterministic, headless simulation. step(state, commands, dt) mutates state and returns events.
import type {
  BonusId, Command, Difficulty, CreatureState, HideSpot, ItemId, ObjectiveId, PlayerState, SimEvent, SimState, Stage, Vec2, WeaponId,
} from './types.ts';
import { STAGE_NAMES } from './types.ts';
import { rand, randRange } from './rng.ts';
import { angleTo, clamp, dist, forwardOf, lineClear, moveCircle, rayBoxes, rayCircle, rightOf, wrapAngle } from './geometry.ts';
import {
  BREAKER_LABELS, CREATURE_SPAWNS, DOORS, EXIT_X, FREQUENCIES, HIDE_SPOTS, INTERACTABLES, NAV_POINTS, PLAYER_START,
  PLAYER_START_YAW, collidables, insidePlayable, roomAt, roomLit,
} from './layout.ts';
import { findPath } from './nav.ts';
import { BONUSES, ITEMS } from './content.ts';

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
const SMG_FLEE_HITS = 8;
const FLAME_DRAIN = 14; // fuel per second
const FLAME_HALF_ANGLE = 0.38;

/** How hard K-6 hunts on each difficulty. Help options (markers, ring, prompts) live in the UI settings. */
export const DIFFICULTY: Record<Difficulty, { speed: number; sense: number; hurt: number; label: string; desc: string }> = {
  story: { speed: 0.8, sense: 0.7, hurt: 0.6, label: 'Story', desc: 'K-6 is slower and less alert. Every help on.' },
  normal: { speed: 1, sense: 1, hurt: 1, label: 'Normal', desc: 'The intended balance.' },
  hard: { speed: 1.12, sense: 1.25, hurt: 1.3, label: 'Hard', desc: 'K-6 is faster and hears more.' },
  realism: { speed: 1.12, sense: 1.25, hurt: 1.5, label: 'Realism', desc: 'Hard, and the screen shows almost nothing: no markers, ring or composure bar.' },
};

export function createSim(seed = 1, difficulty: Difficulty = 'normal'): SimState {
  const s: SimState = {
    seed, difficulty, rng: seed | 0, tick: 0, time: 0, stage: 0, manualStage: false,
    players: {}, creatures: [],
    phantom: { active: false, pos: { x: 0, z: 0 }, visible: false, relocateTimer: 0, whistleTimer: 6, moving: 0 },
    lure: { active: false, pos: { x: 0, z: 0 }, time: 0 },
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

function makeCreature(pos: Vec2, s: SimState): CreatureState {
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
const doorOpen = (s: SimState, id: string) => s.doorsOpen.includes(id);
const boxesOf = (s: SimState) => collidables(s.doorsOpen);

/** Fill an item's printed text with this run's clue values. */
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
    if (s.taken.includes(it.id)) continue;
    if (it.id === 'officeDoor' && doorOpen(s, 'office')) continue;
    if (it.id === 'blastPanel' && doorOpen(s, 'blast')) continue;
    consider(it.id, it.pos, labelFor(s, it.id, it.label));
  }
  for (const h of HIDE_SPOTS) consider(h.id, h.exit, h.kind === 'locker' ? 'Hide in the locker' : 'Hide underneath', 1.4);
  return best;
}

function labelFor(s: SimState, id: string, base: string): string {
  if (id === 'tuner') return s.power ? `Tune the lock (now ${FREQUENCIES[s.freqIndex].toFixed(1)} MHz)` : 'Lock tuner (no power)';
  if (id.startsWith('breaker')) return s.power ? `Breaker ${BREAKER_LABELS[Number(id.slice(7))]} (on)` : base;
  return base;
}

// ------------------------------------------------------------------------------------------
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
  for (const c of s.creatures) updateCreature(s, c, dt, ev);
  updatePhantom(s, dt, ev);
  updateEchoes(s, dt);
  if (s.tick % 6 === 0) updateCatalog(s, ev);
  // Last line of defence: nothing (knockback included) may leave the building.
  for (const { pl, pos } of safeP) if (!pl.hidden && !insidePlayable(pl.pos)) pl.pos = insidePlayable(pos) ? pos : { ...pl.checkpoint };
  for (const { c, pos } of safeC) if (!insidePlayable(c.pos)) c.pos = pos;
  return ev;
}

function applyCommand(s: SimState, c: Command, ev: SimEvent[]): void {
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

function setStage(s: SimState, stage: Stage, ev: SimEvent[]): void {
  if (s.stage === stage) return;
  s.stage = stage;
  s.phantom.active = stage === 2;
  if (stage === 2) relocatePhantom(s);
  ev.push({ type: 'stage_change', stage });
  ev.push({ type: 'message', text: `Atmosphere: ${STAGE_NAMES[stage]}`, tone: stage === 2 ? 'warn' : 'info' });
}

function complete(s: SimState, p: PlayerState, id: ObjectiveId, ev: SimEvent[]): void {
  if (s.objectives[id]) return;
  s.objectives[id] = true;
  p.checkpoint = { ...p.pos };
  ev.push({ type: 'objective', id });
  if (!s.manualStage) {
    if (id === 'power') setStage(s, 1, ev);
    if (id === 'frequency') setStage(s, 2, ev);
  }
  if (id === 'exit') { s.complete = true; cutscene(s, 'ending', ev); }
}
function bonus(s: SimState, id: BonusId, ev: SimEvent[]): void {
  if (s.bonus[id]) return;
  s.bonus[id] = true;
  ev.push({ type: 'bonus', id });
  ev.push({ type: 'message', text: `Bonus found: ${BONUSES.find((b) => b.id === id)!.text}`, tone: 'good' });
}
function cutscene(s: SimState, id: 'power' | 'office' | 'ending', ev: SimEvent[]) {
  if (s.cutscenes.includes(id)) return;
  s.cutscenes.push(id);
  ev.push({ type: 'cutscene', id });
}
function addCatalog(s: SimState, id: string, ev: SimEvent[]) {
  if (s.catalog.includes(id)) return;
  s.catalog.push(id);
  ev.push({ type: 'catalog', id });
}
function give(s: SimState, p: PlayerState, item: ItemId, ev: SimEvent[]) {
  if (!p.items.includes(item)) p.items.push(item);
  s.taken.push(item);
  addCatalog(s, item, ev);
  ev.push({ type: 'pickup', item });
}

function interact(s: SimState, p: PlayerState, ev: SimEvent[]): void {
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
      ev.push({ type: 'message', text: 'A sticky note on your visitor pass: "Gone to fetch Dr. Rostova, back in 5! Nadia." Her coffee is still warm.', tone: 'info' });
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

function enterHiding(s: SimState, p: PlayerState, spot: HideSpot, ev: SimEvent[]) {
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
function leaveHiding(p: PlayerState, spot: HideSpot, ev: SimEvent[]) {
  p.hidden = null; p.pos = { ...spot.exit };
  ev.push({ type: 'hide', playerId: p.id, on: false, spot: spot.id });
}

function solvePuzzle(s: SimState, p: PlayerState, id: 'breakers' | 'frequency', input: number, ev: SimEvent[]): void {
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
function switchWeapon(p: PlayerState, w: WeaponId | 'next' | 'prev', ev: SimEvent[]) {
  let next: WeaponId = p.weapon;
  if (w === 'next' || w === 'prev') {
    const i = p.weapons.indexOf(p.weapon), k = p.weapons.length;
    next = p.weapons[(i + (w === 'next' ? 1 : k - 1)) % k];
  } else if (p.weapons.includes(w)) next = w;
  if (next === p.weapon) return;
  p.weapon = next; p.reloadTime = 0; p.firing = false; p.fireCooldown = 0.25;
  ev.push({ type: 'weapon', weapon: next });
}
function startReload(p: PlayerState, ev: SimEvent[]) {
  const a = p.ammo[p.weapon], W = WEAPONS[p.weapon];
  if (p.reloadTime > 0 || a.mag >= W.mag || a.reserve <= 0) return;
  p.reloadTime = W.reload; p.firing = false;
  ev.push({ type: 'reload', weapon: p.weapon });
}
function finishReload(p: PlayerState) {
  const a = p.ammo[p.weapon], W = WEAPONS[p.weapon];
  const take = Math.min(W.mag - a.mag, a.reserve);
  a.mag += take; a.reserve -= take;
}

function shootRay(s: SimState, p: PlayerState, spread: number): { c: CreatureState | null; t: number; hx: number; hz: number } {
  const yaw = p.yaw + spread;
  const f = forwardOf(yaw);
  const range = WEAPONS[p.weapon].range;
  const wallT = rayBoxes(p.pos, f, range, boxesOf(s));
  let hit: CreatureState | null = null, t = Infinity;
  for (const k of s.creatures) {
    const kt = rayCircle(p.pos, f, k.pos, TUNING.creatureRadius + 0.35);
    if (kt < t) { t = kt; hit = k; }
  }
  if (t < wallT) return { c: hit, t, hx: p.pos.x + f.x * t, hz: p.pos.z + f.z * t };
  const tt = Math.min(wallT, range);
  return { c: null, t: tt, hx: p.pos.x + f.x * tt, hz: p.pos.z + f.z * tt };
}

function fireTranq(s: SimState, p: PlayerState, ev: SimEvent[]) {
  const a = p.ammo.tranq;
  if (p.fireCooldown > 0 || p.reloadTime > 0) return;
  if (a.mag <= 0) {
    if (a.reserve > 0) startReload(p, ev);
    else { ev.push({ type: 'dry_fire', weapon: 'tranq' }, { type: 'message', text: 'Out of darts. Restock at a supply cabinet.', tone: 'warn' }); }
    return;
  }
  a.mag--; p.fireCooldown = WEAPONS.tranq.interval;
  makeNoise(s, p, WEAPONS.tranq.noise);
  const r = shootRay(s, p, 0);
  ev.push({ type: 'shot', weapon: 'tranq', x: p.pos.x, z: p.pos.z, hx: r.hx, hz: r.hz, hit: !!r.c });
  if (r.c) {
    const c = r.c;
    const time = TUNING.sedateTime + (p.items.includes('vial') ? TUNING.vialBonus : 0);
    if (c.mode !== 'sedated') {
      c.mode = 'sedated'; c.modeTime = time; c.speed = 0; c.huntSpot = null; c.path = [];
      ev.push({ type: 'creature_vocal', kind: 'sigh', x: c.pos.x, z: c.pos.z });
      ev.push({ type: 'message', text: `K-6 sedated for ${time} seconds.`, tone: 'good' });
    } else c.modeTime = Math.max(c.modeTime, time);
  }
  if (a.mag <= 0 && a.reserve > 0) startReload(p, ev);
}

function fireSmg(s: SimState, p: PlayerState, ev: SimEvent[]) {
  const a = p.ammo.smg;
  if (a.mag <= 0) {
    if (a.reserve > 0) startReload(p, ev);
    else { p.trigger = false; ev.push({ type: 'dry_fire', weapon: 'smg' }, { type: 'message', text: 'Out of stun rounds. Restock at a supply cabinet.', tone: 'warn' }); }
    return;
  }
  a.mag--; p.fireCooldown = WEAPONS.smg.interval;
  makeNoise(s, p, WEAPONS.smg.noise);
  const r = shootRay(s, p, randRange(s, -0.025, 0.025));
  ev.push({ type: 'shot', weapon: 'smg', x: p.pos.x, z: p.pos.z, hx: r.hx, hz: r.hz, hit: !!r.c });
  if (r.c) {
    const c = r.c;
    if (c.mode === 'sedated' || c.mode === 'flee' || c.mode === 'stunned') return;
    c.pain += 1;
    if (c.pain >= SMG_FLEE_HITS) {
      stun(s, c, 1.3, ev);
      ev.push({ type: 'message', text: 'K-6 staggers and runs.', tone: 'good' });
    } else if (c.mode !== 'stalk' && c.mode !== 'hesitate') {
      c.mode = 'hesitate'; c.modeTime = 0.5; c.target = { ...p.pos };
    }
  }
}

function updateFlame(s: SimState, p: PlayerState, dt: number, ev: SimEvent[]) {
  const a = p.ammo.flame;
  const want = p.trigger && p.weapon === 'flame' && p.weapons.includes('flame') && p.reloadTime <= 0 && !p.hidden;
  if (want && a.mag <= 0) {
    p.trigger = false;
    if (a.reserve > 0) startReload(p, ev);
    else ev.push({ type: 'dry_fire', weapon: 'flame' }, { type: 'message', text: 'Out of fuel. Restock at a supply cabinet.', tone: 'warn' });
  }
  const on = want && a.mag > 0;
  if (on !== p.firing) { p.firing = on; ev.push({ type: 'flame', on }); }
  if (!on) return;
  a.mag = Math.max(0, a.mag - FLAME_DRAIN * dt);
  makeNoise(s, p, WEAPONS.flame.noise);
  for (const c of s.creatures) {
    const d = dist(p.pos, c.pos);
    if (d > WEAPONS.flame.range + TUNING.creatureRadius) continue;
    const ang = Math.abs(wrapAngle(angleTo(p.pos, c.pos) - p.yaw));
    if (ang > FLAME_HALF_ANGLE + Math.atan2(TUNING.creatureRadius, Math.max(d, 0.5))) continue;
    if (!lineClear(p.pos, c.pos, boxesOf(s))) continue;
    if (c.mode === 'flee' || c.mode === 'stunned') continue;
    stun(s, c, 0.5, ev);
    ev.push({ type: 'creature_vocal', kind: 'shriek', x: c.pos.x, z: c.pos.z });
    ev.push({ type: 'message', text: 'K-6 bolts from the flame.', tone: 'good' });
  }
}

function stun(s: SimState, c: CreatureState, time: number, ev: SimEvent[]) {
  c.mode = 'stunned'; c.modeTime = time; c.speed = 0; c.pain = 0; c.path = []; c.huntSpot = null;
  ev.push({ type: 'creature_vocal', kind: 'hiss', x: c.pos.x, z: c.pos.z });
  void s;
}

/** Loud actions alert K-6 directly (a gunshot carries further than footsteps). */
function makeNoise(s: SimState, p: PlayerState, loud: number) {
  for (const c of s.creatures) {
    if (c.mode === 'sedated' || c.mode === 'flee' || c.mode === 'stunned' || c.mode === 'stalk') continue;
    if (dist(c.pos, p.pos) < loud * TUNING.hearingRange * 1.6) { c.mode = 'investigate'; c.target = { ...p.pos }; c.repath = 0; }
  }
}

function throwLure(s: SimState, p: PlayerState, ev: SimEvent[]) {
  if (p.lures <= 0) { ev.push({ type: 'message', text: 'No lures left. Restock at a supply cabinet.', tone: 'warn' }); return; }
  p.lures--;
  const f = forwardOf(p.yaw);
  const t = Math.max(0.5, rayBoxes(p.pos, f, TUNING.lureThrow, boxesOf(s)) - 0.4);
  s.lure = { active: true, pos: { x: p.pos.x + f.x * t, z: p.pos.z + f.z * t }, time: TUNING.lureTime };
  addCatalog(s, 'lure', ev);
  ev.push({ type: 'lure_throw', x: p.pos.x, z: p.pos.z }, { type: 'lure_land', x: s.lure.pos.x, z: s.lure.pos.z });
}

// ---- Player ----
function updatePlayer(s: SimState, p: PlayerState, dt: number, ev: SimEvent[]): void {
  p.fireCooldown = Math.max(0, p.fireCooldown - dt);
  if (p.reloadTime > 0) { p.reloadTime -= dt; if (p.reloadTime <= 0) { p.reloadTime = 0; finishReload(p); } }
  p.room = roomAt(p.pos)?.id ?? p.room;
  p.composure = Math.min(100, p.composure + dt * 2.5);

  if (p.hidden) {
    p.hideTime += dt; p.speed = 0; p.noise = 0; p.stance = 'crouch';
    p.stamina = Math.min(100, p.stamina + TUNING.stamina.regen * 1.3 * dt);
    if (p.firing) { p.firing = false; ev.push({ type: 'flame', on: false }); }
    return;
  }

  if (p.weapon === 'smg' && p.weapons.includes('smg') && p.trigger && p.fireCooldown <= 0 && p.reloadTime <= 0) fireSmg(s, p, ev);
  updateFlame(s, p, dt, ev);

  const { forward, strafe, sprint, crouch } = p.intent;
  const canSprint = sprint && forward > 0 && !p.exhausted && p.stamina > 0;
  p.stance = crouch ? 'crouch' : canSprint ? 'sprint' : 'walk';
  let base = p.stance === 'crouch' ? TUNING.crouchSpeed : p.stance === 'sprint' ? TUNING.sprintSpeed : TUNING.walkSpeed;
  if (p.weapon === 'flame' && p.firing) base *= 0.75;
  const f = forwardOf(p.yaw), r = rightOf(p.yaw);
  let mx = f.x * forward + r.x * strafe, mz = f.z * forward + r.z * strafe;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const before = { ...p.pos };
  moveCircle(p.pos, mx * base * dt, mz * base * dt, TUNING.playerRadius, boxesOf(s));
  const moved = dist(before, p.pos);
  p.speed = moved / dt;
  p.noise = p.speed > 0.3 ? TUNING.noise[p.stance] : 0;

  // Stamina: sprinting drains it; it refills after a short pause. Running dry leaves you winded.
  const St = TUNING.stamina;
  if (p.stance === 'sprint' && p.speed > 0.5) {
    p.stamina = Math.max(0, p.stamina - St.drain * dt); p.staminaDelay = St.delay;
    if (p.stamina <= 0 && !p.exhausted) {
      p.exhausted = true;
      ev.push({ type: 'exhausted', playerId: p.id }, { type: 'message', text: 'Out of breath. Walk until you recover.', tone: 'warn' });
    }
  } else if (p.staminaDelay > 0) p.staminaDelay -= dt;
  else p.stamina = Math.min(100, p.stamina + St.regen * (p.speed < 0.3 ? 1.4 : 1) * dt);
  if (p.exhausted && p.stamina >= St.recoverAt) p.exhausted = false;

  p.strideAcc += moved;
  if (p.strideAcc >= TUNING.stride[p.stance]) {
    p.strideAcc = 0;
    ev.push({ type: 'footstep', playerId: p.id, stance: p.stance, x: p.pos.x, z: p.pos.z });
  }
  if (p.height > 0 || p.vy > 0) {
    p.vy -= TUNING.gravity * dt;
    p.height += p.vy * dt;
    if (p.height <= 0) {
      p.height = 0; p.vy = 0;
      ev.push({ type: 'footstep', playerId: p.id, stance: 'sprint', x: p.pos.x, z: p.pos.z });
    }
  }
  if (doorOpen(s, 'blast') && !s.objectives.exit && p.pos.x > EXIT_X) complete(s, p, 'exit', ev);
}

function updateLure(s: SimState, dt: number, ev: SimEvent[]): void {
  if (!s.lure.active) return;
  s.lure.time -= dt;
  if (s.lure.time <= 0) { s.lure.active = false; ev.push({ type: 'lure_end', x: s.lure.pos.x, z: s.lure.pos.z }); }
}

function nearestPlayer(s: SimState, from: Vec2): PlayerState | null {
  let best: PlayerState | null = null, bd = Infinity;
  for (const p of Object.values(s.players)) { const d = dist(p.pos, from); if (d < bd) { bd = d; best = p; } }
  return best;
}

export function playerSees(s: SimState, p: PlayerState, target: Vec2, range: number, halfFov: number): boolean {
  const d = dist(p.pos, target);
  if (d > range) return false;
  const a = Math.abs(wrapAngle(angleTo(p.pos, target) - p.yaw));
  return a < halfFov && lineClear(p.pos, target, boxesOf(s));
}

function randomNavTarget(s: SimState, near?: Vec2, maxD = 18): Vec2 {
  const pool = NAV_POINTS.filter((n) => n.x < 28 && (!near || dist(n, near) < maxD));
  const list = pool.length ? pool : NAV_POINTS;
  const n = list[Math.floor(rand(s) * list.length)];
  return { x: n.x + randRange(s, -0.6, 0.6), z: n.z + randRange(s, -0.6, 0.6) };
}

function fleeTarget(s: SimState, c: CreatureState, from: Vec2): Vec2 {
  let best = c.pos, bs = -Infinity;
  for (const n of NAV_POINTS) {
    if (n.x >= 28) continue;
    const score = dist(n, from) - dist(n, c.pos) * 0.35 + rand(s) * 3;
    if (dist(n, from) > 14 && score > bs) { bs = score; best = n; }
  }
  return { ...best };
}

function setMode(c: CreatureState, mode: CreatureState['mode'], time = 0) {
  c.mode = mode; c.modeTime = time; c.repath = 0;
}

// ---- K-6 ----
function updateCreature(s: SimState, c: CreatureState, dt: number, ev: SimEvent[]): void {
  const boxes = boxesOf(s);
  const p = nearestPlayer(s, c.pos);
  if (!p) return;
  const dP = dist(c.pos, p.pos);
  const D = DIFFICULTY[s.difficulty];
  c.observed = !p.hidden && playerSees(s, p, c.pos, 26, 0.6);
  c.pain = Math.max(0, c.pain - dt * 0.6);

  // Timed modes.
  if (['sedated', 'recover', 'listen', 'hesitate', 'stunned', 'flee'].includes(c.mode)) {
    c.modeTime -= dt;
    if (c.modeTime <= 0) {
      if (c.mode === 'sedated') { setMode(c, 'recover', 2.5); ev.push({ type: 'creature_vocal', kind: 'chuff', x: c.pos.x, z: c.pos.z }); }
      else if (c.mode === 'hesitate') { setMode(c, 'stalk'); ev.push({ type: 'creature_vocal', kind: 'hiss', x: c.pos.x, z: c.pos.z }); }
      else if (c.mode === 'stunned') { setMode(c, 'flee', 8); c.target = fleeTarget(s, c, p.pos); }
      else if (c.mode === 'flee') { setMode(c, 'recover', 3); }
      else { setMode(c, 'wander'); c.target = randomNavTarget(s); }
    }
  }
  if (c.mode === 'sedated' || c.mode === 'stunned') { c.speed = 0; return; }

  const sensing = c.mode !== 'recover' && c.mode !== 'flee';
  const hidden = hideSpot(p.hidden);

  if (sensing) {
    // Lure beats everything.
    if (s.lure.active && dist(c.pos, s.lure.pos) < 25) {
      if (c.mode !== 'lured') { ev.push({ type: 'creature_vocal', kind: 'click', x: c.pos.x, z: c.pos.z }); setMode(c, 'lured'); }
      c.target = { ...s.lure.pos };
    } else if (c.mode === 'lured') { setMode(c, 'listen', 2); }

    if (c.mode !== 'lured') {
      if (hidden) {
        // A lit flashlight inside a hiding place gives you away.
        const dE = dist(c.pos, hidden.exit);
        // Light spills out of a hiding place: noticed up close from any side, or from further off with a clear view.
        const glow = p.flashlight && (dE < 8 || (dE < TUNING.lightRange * 0.8 && lineClear(c.pos, hidden.exit, boxes)));
        if (glow && !c.huntSpot) { c.huntSpot = hidden.id; ev.push({ type: 'creature_vocal', kind: 'click', x: c.pos.x, z: c.pos.z }); }
        if (c.huntSpot === hidden.id) {
          if (c.mode !== 'search') setMode(c, 'search');
          c.target = { ...hidden.exit };
        } else {
          if (c.mode === 'stalk' || c.mode === 'hesitate') { setMode(c, 'investigate'); c.target = { ...p.pos }; }
          // Bonus: K-6 came close and never found you.
          const active = c.mode === 'wander' || c.mode === 'investigate' || c.mode === 'listen';
          if (active && dP < 6) { c.nearHidden += dt; if (c.nearHidden > 2) bonus(s, 'hidden', ev); }
        }
      } else {
        if (c.mode === 'search') { setMode(c, 'investigate'); c.huntSpot = null; }
        const fwd = { x: -Math.sin(c.heading), z: -Math.cos(c.heading) };
        const toP = { x: (p.pos.x - c.pos.x) / Math.max(dP, 1e-3), z: (p.pos.z - c.pos.z) / Math.max(dP, 1e-3) };
        const inFov = fwd.x * toP.x + fwd.z * toP.z > Math.cos(TUNING.sightFov / 2);
        const room = roomAt(p.pos);
        const dark = room ? !roomLit(room, s.power) && !p.flashlight : false;
        const range = D.sense * TUNING.sightRange * (p.stance === 'crouch' ? 0.6 : 1) * (dark ? 0.65 : 1);
        const clear = dP < TUNING.lightRange && lineClear(c.pos, p.pos, boxes);
        const sees = dP < range && (inFov || dP < 2.5) && clear;
        const light = p.flashlight && clear; // any line of sight to a lit flashlight
        const hears = p.noise > 0 && dP < p.noise * TUNING.hearingRange * D.sense;
        if (sees) {
          if (c.mode !== 'stalk' && c.mode !== 'hesitate') {
            setMode(c, 'hesitate', s.stage === 1 ? 1.3 : 0.9);
            ev.push({ type: 'creature_spotted', x: c.pos.x, z: c.pos.z });
            ev.push({ type: 'creature_vocal', kind: s.stage >= 1 ? 'click' : 'chuff', x: c.pos.x, z: c.pos.z });
          }
          c.lostSight = 0; c.target = { ...p.pos };
        } else if ((light || hears) && c.mode !== 'stalk' && c.mode !== 'hesitate') {
          if (c.mode !== 'investigate') ev.push({ type: 'creature_vocal', kind: 'click', x: c.pos.x, z: c.pos.z });
          if (c.mode !== 'investigate' || dist(c.target, p.pos) > 2) { setMode(c, 'investigate'); c.target = { ...p.pos }; }
        } else if (c.mode === 'stalk') {
          c.lostSight += dt;
          c.target = light || hears ? { ...p.pos } : c.target;
          if (c.lostSight > 3.5) { setMode(c, 'investigate'); }
        }
      }
    }
  }

  // Stage 1: random listening pauses; Stage 2: freezes when observed.
  if (s.stage === 1 && (c.mode === 'wander' || c.mode === 'investigate') && rand(s) < dt * 0.12) setMode(c, 'listen', randRange(s, 1.2, 2.4));
  const frozen = s.stage === 2 && c.observed && (c.mode === 'wander' || c.mode === 'investigate' || c.mode === 'stalk');

  let speed = 0;
  if (!frozen && c.mode !== 'listen' && c.mode !== 'hesitate') {
    const S = TUNING.creatureSpeed;
    speed = c.mode === 'stalk' ? S.stalk : c.mode === 'flee' ? S.flee : c.mode === 'search' ? S.search
      : c.mode === 'investigate' || c.mode === 'lured' ? S.investigate : c.mode === 'recover' ? 1.2 : S.wander;
    speed *= D.speed;
    if (c.mode === 'stalk' && dP < 9) c.target = { ...p.pos };
    if (c.mode === 'recover' && dP < 8) {
      const away = { x: c.pos.x - p.pos.x, z: c.pos.z - p.pos.z };
      const L = Math.hypot(away.x, away.z) || 1;
      c.target = { x: c.pos.x + (away.x / L) * 3, z: c.pos.z + (away.z / L) * 3 };
    }
  }
  if (c.mode === 'hesitate' || c.mode === 'listen' || frozen) turnToward(c, angleTo(c.pos, p.pos), dt * 2.5);

  if (speed > 0) {
    c.repath -= dt;
    if (c.repath <= 0 || !c.path.length) {
      c.path = findPath(c.pos, c.target, boxes, s.doorsOpen);
      c.repath = c.mode === 'stalk' ? 0.3 : 0.8;
      if (!c.path.length && (c.mode === 'wander' || c.mode === 'investigate')) { setMode(c, 'wander'); c.target = randomNavTarget(s, c.pos); }
    }
    while (c.path.length > 1 && dist(c.pos, c.path[0]) < 0.7) c.path.shift();
    const goal = c.path[0] ?? c.target;
    turnToward(c, angleTo(c.pos, goal), dt * (c.mode === 'stalk' || c.mode === 'flee' ? 6 : 4));
    const fwd = { x: -Math.sin(c.heading), z: -Math.cos(c.heading) };
    const facing = Math.cos(wrapAngle(angleTo(c.pos, goal) - c.heading));
    const k = Math.max(0.15, facing);
    const before = { ...c.pos };
    moveCircle(c.pos, fwd.x * speed * k * dt, fwd.z * speed * k * dt, TUNING.creatureRadius, boxes);
    c.speed = dist(before, c.pos) / dt;
    if (dist(c.pos, c.target) < 0.9) {
      if (c.mode === 'investigate' || c.mode === 'lured') setMode(c, 'listen', 2.5);
      else if (c.mode === 'wander') { c.target = randomNavTarget(s); c.repath = 0; }
      else if (c.mode === 'flee') setMode(c, 'recover', 2);
    }
    if (c.speed < speed * 0.1 && c.mode === 'wander') { c.target = randomNavTarget(s, c.pos); c.repath = 0; }
  } else c.speed = 0;

  // Found you in your hiding place.
  if (hidden && c.mode === 'search' && dist(c.pos, hidden.exit) < 1.4) {
    p.hidden = null; p.pos = { ...hidden.exit };
    p.composure -= TUNING.foundComposure * DIFFICULTY[s.difficulty].hurt;
    c.huntSpot = null; setMode(c, 'recover', TUNING.recoverTime);
    ev.push({ type: 'hide', playerId: p.id, on: false, spot: hidden.id });
    ev.push({ type: 'found', playerId: p.id, x: c.pos.x, z: c.pos.z }, { type: 'startle', playerId: p.id, x: c.pos.x, z: c.pos.z });
    ev.push({ type: 'creature_vocal', kind: 'shriek', x: c.pos.x, z: c.pos.z });
    ev.push({ type: 'message', text: p.flashlight ? 'K-6 found you. Your light gave you away.' : 'K-6 saw you hide and dragged you out.', tone: 'warn' });
    blackoutCheck(p, ev);
    return;
  }

  // Contact: non-lethal startle, composure loss, knockback.
  const touching = !p.hidden && dP < TUNING.contactDist && p.height < 0.9;
  if (touching && ['stalk', 'investigate', 'wander', 'search', 'listen', 'hesitate'].includes(c.mode)) {
    p.composure -= TUNING.contactComposure * D.hurt;
    const away = { x: (p.pos.x - c.pos.x) / Math.max(dP, 1e-3), z: (p.pos.z - c.pos.z) / Math.max(dP, 1e-3) };
    moveCircle(p.pos, away.x * 1.2, away.z * 1.2, TUNING.playerRadius, boxes);
    setMode(c, 'recover', TUNING.recoverTime);
    ev.push({ type: 'startle', playerId: p.id, x: c.pos.x, z: c.pos.z });
    ev.push({ type: 'creature_vocal', kind: 'hiss', x: c.pos.x, z: c.pos.z });
    if (!blackoutCheck(p, ev)) ev.push({ type: 'message', text: 'Startled! Get distance, then dart it, hide, or drive it off.', tone: 'warn' });
  }

  c.vocalTimer -= dt;
  if (c.vocalTimer <= 0) {
    c.vocalTimer = randRange(s, 5, 11);
    ev.push({ type: 'creature_vocal', kind: s.stage === 0 ? 'chuff' : 'click', x: c.pos.x, z: c.pos.z });
  }
  if (s.stage >= 1) {
    c.mimicTimer -= dt;
    if (c.mimicTimer <= 0) {
      c.mimicTimer = randRange(s, 6, 10);
      if (dP < 18) {
        ev.push({ type: 'mimic', x: c.pos.x, z: c.pos.z });
        s.echoes.push({ x: c.pos.x + randRange(s, -4, 4), z: c.pos.z + randRange(s, -4, 4), kind: 'echo', life: 1.5 });
      }
    }
  }
}

function blackoutCheck(p: PlayerState, ev: SimEvent[]): boolean {
  if (p.composure > 0) return false;
  p.composure = 100; p.hidden = null; p.pos = { ...p.checkpoint }; p.stamina = 100; p.exhausted = false;
  ev.push({ type: 'blackout', playerId: p.id });
  ev.push({ type: 'message', text: 'You blacked out and came to somewhere safer. Progress kept.', tone: 'warn' });
  return true;
}

function turnToward(c: CreatureState, desired: number, maxStep: number): void {
  const d = wrapAngle(desired - c.heading);
  c.heading = wrapAngle(c.heading + clamp(d, -maxStep, maxStep));
}

// ---- The figure (Uncanny only) ----
function relocatePhantom(s: SimState): void {
  const p = s.players.p1 ?? Object.values(s.players)[0];
  const candidates = NAV_POINTS.filter((w) => !p || (dist(w, p.pos) > 5 && dist(w, p.pos) < 20 && !playerSees(s, p, w, 30, 0.9)));
  const pool = candidates.length ? candidates : NAV_POINTS;
  const w = pool[Math.floor(rand(s) * pool.length)];
  s.phantom.pos = { x: w.x, z: w.z };
  s.phantom.moving = 1.2;
  s.phantom.relocateTimer = randRange(s, 7, 12);
}

function updatePhantom(s: SimState, dt: number, ev: SimEvent[]): void {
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

function updateEchoes(s: SimState, dt: number): void {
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
function updateCatalog(s: SimState, ev: SimEvent[]) {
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
function computeFlicker(s: SimState): number {
  if (s.stage === 0) return 0;
  const t = s.time;
  if (s.stage === 1) return (Math.sin(t * 0.7) > 0.93 ? 1 : 0) * (Math.sin(t * 47) > 0 ? 0.8 : 0.1);
  return 0.35 + 0.35 * Math.sin(t * 0.9);
}

export { DOORS };
