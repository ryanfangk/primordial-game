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
import { FLAME_DRAIN, FLAME_HALF_ANGLE, SMG_FLEE_HITS, TUNING, WEAPONS } from '../../core/simulation-tuning.ts';
import { boxesOf } from '../../core/simulation-setup.ts';
import { addCatalog } from '../../core/simulation-step.ts';

export function switchWeapon(p: PlayerState, w: WeaponId | 'next' | 'prev', ev: SimEvent[]) {
  let next: WeaponId = p.weapon;
  if (w === 'next' || w === 'prev') {
    const i = p.weapons.indexOf(p.weapon), k = p.weapons.length;
    next = p.weapons[(i + (w === 'next' ? 1 : k - 1)) % k];
  } else if (p.weapons.includes(w)) next = w;
  if (next === p.weapon) return;
  p.weapon = next; p.reloadTime = 0; p.firing = false; p.fireCooldown = 0.25;
  ev.push({ type: 'weapon', weapon: next });
}
export function startReload(p: PlayerState, ev: SimEvent[]) {
  const a = p.ammo[p.weapon], W = WEAPONS[p.weapon];
  if (p.reloadTime > 0 || a.mag >= W.mag || a.reserve <= 0) return;
  p.reloadTime = W.reload; p.firing = false;
  ev.push({ type: 'reload', weapon: p.weapon });
}
export function finishReload(p: PlayerState) {
  const a = p.ammo[p.weapon], W = WEAPONS[p.weapon];
  const take = Math.min(W.mag - a.mag, a.reserve);
  a.mag += take; a.reserve -= take;
}

export function shootRay(s: SimState, p: PlayerState, spread: number): { c: CreatureState | null; t: number; hx: number; hz: number } {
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

export function fireTranq(s: SimState, p: PlayerState, ev: SimEvent[]) {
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

export function fireSmg(s: SimState, p: PlayerState, ev: SimEvent[]) {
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

export function updateFlame(s: SimState, p: PlayerState, dt: number, ev: SimEvent[]) {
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

export function stun(s: SimState, c: CreatureState, time: number, ev: SimEvent[]) {
  c.mode = 'stunned'; c.modeTime = time; c.speed = 0; c.pain = 0; c.path = []; c.huntSpot = null;
  ev.push({ type: 'creature_vocal', kind: 'hiss', x: c.pos.x, z: c.pos.z });
  void s;
}

/** Loud actions alert K-6 directly (a gunshot carries further than footsteps). */
export function makeNoise(s: SimState, p: PlayerState, loud: number) {
  for (const c of s.creatures) {
    if (c.mode === 'sedated' || c.mode === 'flee' || c.mode === 'stunned' || c.mode === 'stalk') continue;
    if (dist(c.pos, p.pos) < loud * TUNING.hearingRange * 1.6) { c.mode = 'investigate'; c.target = { ...p.pos }; c.repath = 0; }
  }
}

export function throwLure(s: SimState, p: PlayerState, ev: SimEvent[]) {
  if (p.lures <= 0) { ev.push({ type: 'message', text: 'No lures left. Restock at a supply cabinet.', tone: 'warn' }); return; }
  p.lures--;
  const f = forwardOf(p.yaw);
  const t = Math.max(0.5, rayBoxes(p.pos, f, TUNING.lureThrow, boxesOf(s)) - 0.4);
  s.lure = { active: true, pos: { x: p.pos.x + f.x * t, z: p.pos.z + f.z * t }, time: TUNING.lureTime };
  addCatalog(s, 'lure', ev);
  ev.push({ type: 'lure_throw', x: p.pos.x, z: p.pos.z }, { type: 'lure_land', x: s.lure.pos.x, z: s.lure.pos.z });
}

// ---- Player ----
