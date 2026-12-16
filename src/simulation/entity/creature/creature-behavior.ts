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
import { DIFFICULTY, TUNING } from '../../core/simulation-tuning.ts';
import { boxesOf, hideSpot } from '../../core/simulation-setup.ts';
import { bonus } from '../../core/simulation-step.ts';

export function nearestPlayer(s: SimState, from: Vec2): PlayerState | null {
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

export function randomNavTarget(s: SimState, near?: Vec2, maxD = 18): Vec2 {
  const pool = NAV_POINTS.filter((n) => n.x < 28 && (!near || dist(n, near) < maxD));
  const list = pool.length ? pool : NAV_POINTS;
  const n = list[Math.floor(rand(s) * list.length)];
  return { x: n.x + randRange(s, -0.6, 0.6), z: n.z + randRange(s, -0.6, 0.6) };
}

export function fleeTarget(s: SimState, c: CreatureState, from: Vec2): Vec2 {
  let best = c.pos, bs = -Infinity;
  for (const n of NAV_POINTS) {
    if (n.x >= 28) continue;
    const score = dist(n, from) - dist(n, c.pos) * 0.35 + rand(s) * 3;
    if (dist(n, from) > 14 && score > bs) { bs = score; best = n; }
  }
  return { ...best };
}

export function setMode(c: CreatureState, mode: CreatureState['mode'], time = 0) {
  c.mode = mode; c.modeTime = time; c.repath = 0;
}

// ---- K-6 ----
export function updateCreature(s: SimState, c: CreatureState, dt: number, ev: SimEvent[]): void {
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

export function blackoutCheck(p: PlayerState, ev: SimEvent[]): boolean {
  if (p.composure > 0) return false;
  p.composure = 100; p.hidden = null; p.pos = { ...p.checkpoint }; p.stamina = 100; p.exhausted = false;
  ev.push({ type: 'blackout', playerId: p.id });
  ev.push({ type: 'message', text: 'You blacked out and came to somewhere safer. Progress kept.', tone: 'warn' });
  return true;
}

export function turnToward(c: CreatureState, desired: number, maxStep: number): void {
  const d = wrapAngle(desired - c.heading);
  c.heading = wrapAngle(c.heading + clamp(d, -maxStep, maxStep));
}

// ---- The figure (Uncanny only) ----
