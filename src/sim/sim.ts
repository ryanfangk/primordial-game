// Deterministic, headless simulation. step(state, commands, dt) mutates state and returns events.
import type { Command, CreatureState, PlayerState, SimEvent, SimState, Stage, TaskId, Vec2 } from './types.ts';
import { STAGE_NAMES } from './types.ts';
import { rand, randRange } from './rng.ts';
import {
  angleTo, clamp, dist, forwardOf, lineClear, moveCircle, rayBoxes, rayCircle, rightOf, wrapAngle,
} from './geometry.ts';
import {
  BREAKER_LABELS, CREATURE_STARTS, EXIT_Z, FREQUENCIES, INTERACTABLES, PLAYER_START, WAYPOINTS, collidables, insidePlayable, ROOM,
} from './layout.ts';

export const TUNING = {
  playerRadius: 0.35,
  walkSpeed: 3.2, sprintSpeed: 5.6, crouchSpeed: 1.6,
  stride: { walk: 0.75, sprint: 1.1, crouch: 0.55 },
  noise: { walk: 0.5, sprint: 1, crouch: 0.15 },
  hearingRange: 14,            // noise 1.0 heard at this distance
  sightRange: 9, sightFov: Math.PI * 0.66,
  creatureRadius: 0.6,
  creatureSpeed: { wander: 1.3, investigate: 2.2, stalk: 3.5 },
  contactDist: 1.15, contactComposure: 34,
  sedateTime: 12, recoverTime: 4,
  dartRange: 18, dartCooldown: 0.8, maxDarts: 3,
  lureTime: 8, lureThrow: 7, maxLures: 2,
  trackerRange: 20,
  interactRange: 2.3,
  jumpSpeed: 4.6, gravity: 14,
};

export function createSim(seed = 1): SimState {
  const s: SimState = {
    seed, rng: seed | 0, tick: 0, time: 0, stage: 0, manualStage: false,
    players: {},
    creatures: CREATURE_STARTS.map((pos, i) => makeCreature(i, pos)),
    phantom: { active: false, pos: { x: 0, z: 0 }, visible: false, relocateTimer: 0, whistleTimer: 6, moving: 0 },
    lure: { active: false, pos: { x: 0, z: 0 }, time: 0 },
    echoes: [],
    tasks: { keycard: false, power: false, frequency: false, door: false, exit: false },
    breakerOrder: [0, 1, 2], breakerInput: [],
    freqIndex: 0, freqTarget: 3,
    doorOpen: false, complete: false, flicker: 0,
  };
  // Shuffle the breaker order and pick a target frequency deterministically from the seed.
  for (let i = 2; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1));
    [s.breakerOrder[i], s.breakerOrder[j]] = [s.breakerOrder[j], s.breakerOrder[i]];
  }
  s.freqTarget = 1 + Math.floor(rand(s) * (FREQUENCIES.length - 1));
  addPlayer(s, 'p1');
  return s;
}

function makeCreature(i: number, pos: Vec2): CreatureState {
  return {
    id: `K-${4 + i}`, kind: 'wader', pos: { ...pos }, heading: Math.PI, speed: 0,
    mode: 'wander', modeTime: 0, target: { ...WAYPOINTS[(i * 3) % WAYPOINTS.length] }, lostSight: 0,
    mimicTimer: 8 + i * 3, vocalTimer: 4 + i * 2.5, observed: false,
  };
}

export function addPlayer(s: SimState, id: string): PlayerState {
  const p: PlayerState = {
    id, pos: { ...PLAYER_START }, yaw: 0, pitch: 0, height: 0, vy: 0,
    intent: { forward: 0, strafe: 0, sprint: false, crouch: false },
    stance: 'walk', speed: 0, noise: 0, strideAcc: 0, composure: 100,
    darts: TUNING.maxDarts, lures: TUNING.maxLures, dartCooldown: 0,
    flashlight: false, trackerUp: false, pingTimer: 0, hasKeycard: false,
    checkpoint: { ...PLAYER_START },
  };
  s.players[id] = p;
  return p;
}

export const breakerSequenceText = (s: SimState) => s.breakerOrder.map((i) => BREAKER_LABELS[i]).join(' → ');

/** What the player is looking at and can interact with (pure; used by HUD). */
export function getFocus(s: SimState, playerId: string): { id: string; label: string } | null {
  const p = s.players[playerId];
  if (!p) return null;
  const f = forwardOf(p.yaw);
  let best: { id: string; label: string } | null = null, bestScore = -Infinity;
  for (const it of INTERACTABLES) {
    if (it.id === 'keycard' && p.hasKeycard) continue;
    const d = dist(p.pos, it.pos);
    if (d > TUNING.interactRange) continue;
    const dot = ((it.pos.x - p.pos.x) * f.x + (it.pos.z - p.pos.z) * f.z) / Math.max(d, 1e-3);
    if (dot < 0.45) continue;
    const score = dot - d * 0.2;
    if (score > bestScore) { bestScore = score; best = { id: it.id, label: labelFor(s, it.id, it.label) }; }
  }
  return best;
}

function labelFor(s: SimState, id: string, base: string): string {
  if (id === 'freq') return s.tasks.power ? `Tune frequency (now ${FREQUENCIES[s.freqIndex].toFixed(1)} MHz)` : 'Frequency terminal (no power)';
  if (id.startsWith('breaker')) {
    const i = Number(id.slice(7));
    return s.tasks.power ? `Breaker ${BREAKER_LABELS[i]} (on)` : base;
  }
  return base;
}

// ------------------------------------------------------------------------------------------
export function step(s: SimState, commands: Command[], dt: number): SimEvent[] {
  const ev: SimEvent[] = [];
  for (const c of commands) applyCommand(s, c, ev);
  const safe = Object.values(s.players).map((pl) => ({ pl, pos: { ...pl.pos } }));
  s.tick++;
  s.time += dt;
  s.flicker = computeFlicker(s);
  for (const p of Object.values(s.players)) updatePlayer(s, p, dt, ev);
  updateLure(s, dt, ev);
  for (const c of s.creatures) updateCreature(s, c, dt, ev);
  updatePhantom(s, dt, ev);
  updateTracker(s, dt, ev);
  // Last line of defence: nothing (knockback included) may leave the playable area.
  for (const { pl, pos } of safe) if (!insidePlayable(pl.pos, s.doorOpen)) pl.pos = insidePlayable(pos, s.doorOpen) ? pos : { ...pl.checkpoint };
  for (const c of s.creatures) if (!insidePlayable(c.pos, s.doorOpen)) { c.pos.x = clamp(c.pos.x, -ROOM.half + 0.7, ROOM.half - 0.7); c.pos.z = clamp(c.pos.z, -ROOM.half + 0.7, ROOM.half - 0.7); }
  return ev;
}

function applyCommand(s: SimState, c: Command, ev: SimEvent[]): void {
  if (c.type === 'RESET') { resetInPlace(s); ev.push({ type: 'reset' }); return; }
  if (c.type === 'SET_STAGE') { s.manualStage = true; setStage(s, c.stage, ev); return; }
  const p = s.players[c.playerId];
  if (!p) return;
  switch (c.type) {
    case 'MOVE':
      p.intent = { forward: clamp(c.forward, -1, 1), strafe: clamp(c.strafe, -1, 1), sprint: c.sprint, crouch: c.crouch };
      break;
    case 'JUMP':
      if (p.height === 0 && !p.intent.crouch) { p.vy = TUNING.jumpSpeed; ev.push({ type: 'jump', playerId: p.id }); }
      break;
    case 'LOOK':
      p.yaw = wrapAngle(c.yaw); p.pitch = clamp(c.pitch, -1.4, 1.4);
      break;
    case 'INTERACT': interact(s, p, ev); break;
    case 'USE_TOOL': useTool(s, p, c.tool, c.active, ev); break;
    case 'COMPLETE_TASK': completeTask(s, c.taskId, ev); break;
    case 'SOLVE_PUZZLE': solvePuzzle(s, p, c.puzzleId, c.input, ev); break;
  }
}

function resetInPlace(s: SimState): void {
  const fresh = createSim(s.seed);
  Object.assign(s, fresh);
}

function setStage(s: SimState, stage: Stage, ev: SimEvent[]): void {
  if (s.stage === stage) return;
  s.stage = stage;
  s.phantom.active = stage === 2;
  if (stage === 2) relocatePhantom(s);
  ev.push({ type: 'stage_change', stage });
  ev.push({ type: 'message', text: `Atmosphere: ${STAGE_NAMES[stage]}`, tone: stage === 2 ? 'warn' : 'info' });
}

function completeTask(s: SimState, id: TaskId, ev: SimEvent[]): void {
  if (s.tasks[id]) return;
  s.tasks[id] = true;
  ev.push({ type: 'task_complete', taskId: id });
  // Progression hook: tasks push the uncanny curve forward unless the user took manual control.
  if (!s.manualStage) {
    if (id === 'power') setStage(s, 1, ev);
    if (id === 'frequency') setStage(s, 2, ev);
  }
  if (id === 'exit') {
    s.complete = true;
    ev.push({ type: 'message', text: 'Calibration Bay cleared. Foundation slice complete.', tone: 'good' });
  }
}

function interact(s: SimState, p: PlayerState, ev: SimEvent[]): void {
  const f = getFocus(s, p.id);
  if (!f) return;
  const id = f.id;
  if (id === 'keycard') {
    p.hasKeycard = true;
    ev.push({ type: 'interact', id, ok: true });
    ev.push({ type: 'message', text: 'Access keycard collected.', tone: 'good' });
    completeTask(s, 'keycard', ev);
  } else if (id.startsWith('breaker')) {
    solvePuzzle(s, p, 'breakers', Number(id.slice(7)), ev);
  } else if (id === 'freq') {
    solvePuzzle(s, p, 'frequency', (s.freqIndex + 1) % FREQUENCIES.length, ev);
  } else if (id === 'doorPanel') {
    const missing: string[] = [];
    if (!p.hasKeycard) missing.push('keycard');
    if (!s.tasks.power) missing.push('power');
    if (!s.tasks.frequency) missing.push('lock frequency');
    if (s.doorOpen) return;
    if (missing.length) {
      ev.push({ type: 'interact', id, ok: false });
      ev.push({ type: 'message', text: `Door locked. Needs: ${missing.join(', ')}.`, tone: 'warn' });
    } else {
      s.doorOpen = true;
      ev.push({ type: 'interact', id, ok: true }, { type: 'door_open', id: 'door' });
      ev.push({ type: 'message', text: 'Security door open. Step through to finish.', tone: 'good' });
      completeTask(s, 'door', ev);
    }
  } else if (id === 'dispenser') {
    p.darts = TUNING.maxDarts; p.lures = TUNING.maxLures;
    ev.push({ type: 'interact', id, ok: true }, { type: 'refill' });
    ev.push({ type: 'message', text: 'Darts and lures restocked.', tone: 'info' });
  }
}

function solvePuzzle(s: SimState, _p: PlayerState, id: 'breakers' | 'frequency', input: number, ev: SimEvent[]): void {
  if (id === 'breakers') {
    if (s.tasks.power) return;
    const expected = s.breakerOrder[s.breakerInput.length];
    if (input === expected) {
      s.breakerInput.push(input);
      ev.push({ type: 'puzzle_progress', puzzleId: id, value: s.breakerInput.length });
      if (s.breakerInput.length === 3) {
        ev.push({ type: 'puzzle_solved', puzzleId: id });
        ev.push({ type: 'message', text: 'Power restored.', tone: 'good' });
        completeTask(s, 'power', ev);
      }
    } else {
      s.breakerInput = [];
      ev.push({ type: 'puzzle_fail', puzzleId: id });
      ev.push({ type: 'message', text: `Breakers tripped. Follow the diagram: ${breakerSequenceText(s)}`, tone: 'warn' });
    }
  } else {
    if (!s.tasks.power) {
      ev.push({ type: 'puzzle_fail', puzzleId: id });
      ev.push({ type: 'message', text: 'Terminal is dark. Restore power first.', tone: 'warn' });
      return;
    }
    if (s.tasks.frequency) return;
    s.freqIndex = ((input % FREQUENCIES.length) + FREQUENCIES.length) % FREQUENCIES.length;
    ev.push({ type: 'puzzle_progress', puzzleId: id, value: s.freqIndex });
    if (s.freqIndex === s.freqTarget) {
      ev.push({ type: 'puzzle_solved', puzzleId: id });
      ev.push({ type: 'message', text: `Lock frequency matched (${FREQUENCIES[s.freqTarget].toFixed(1)} MHz).`, tone: 'good' });
      completeTask(s, 'frequency', ev);
    }
  }
}

function useTool(s: SimState, p: PlayerState, tool: string, active: boolean | undefined, ev: SimEvent[]): void {
  if (tool === 'flashlight') {
    p.flashlight = active ?? !p.flashlight;
    ev.push({ type: 'tool_toggle', tool, on: p.flashlight });
  } else if (tool === 'tracker') {
    const next = active ?? !p.trackerUp;
    if (next !== p.trackerUp) { p.trackerUp = next; p.pingTimer = 0.2; ev.push({ type: 'tool_toggle', tool, on: next }); }
  } else if (tool === 'dart') {
    if (p.dartCooldown > 0) return;
    if (p.darts <= 0) { ev.push({ type: 'message', text: 'Out of darts. Restock at the dispenser.', tone: 'warn' }); return; }
    p.darts--; p.dartCooldown = TUNING.dartCooldown;
    const f = forwardOf(p.yaw);
    const wallT = rayBoxes(p.pos, f, TUNING.dartRange, collidables(s.doorOpen));
    let c = s.creatures[0], t = Infinity;
    for (const k of s.creatures) {
      const kt = rayCircle(p.pos, f, k.pos, TUNING.creatureRadius + 0.25);
      if (kt < t) { t = kt; c = k; }
    }
    ev.push({ type: 'dart_fire', x: p.pos.x, z: p.pos.z });
    if (t < wallT) {
      const hx = p.pos.x + f.x * t, hz = p.pos.z + f.z * t;
      ev.push({ type: 'dart_hit', x: hx, z: hz });
      if (c.mode !== 'sedated') {
        c.mode = 'sedated'; c.modeTime = TUNING.sedateTime; c.speed = 0;
        ev.push({ type: 'creature_vocal', kind: 'sigh', x: c.pos.x, z: c.pos.z });
        ev.push({ type: 'message', text: `Specimen ${c.id} sedated for ${TUNING.sedateTime}s.`, tone: 'good' });
      } else {
        c.modeTime = Math.max(c.modeTime, TUNING.sedateTime);
      }
    } else {
      const tt = Math.min(wallT, TUNING.dartRange);
      ev.push({ type: 'dart_miss', x: p.pos.x + f.x * tt, z: p.pos.z + f.z * tt });
    }
  } else if (tool === 'lure') {
    if (p.lures <= 0) { ev.push({ type: 'message', text: 'No lures left. Restock at the dispenser.', tone: 'warn' }); return; }
    p.lures--;
    const f = forwardOf(p.yaw);
    const t = Math.max(0.5, rayBoxes(p.pos, f, TUNING.lureThrow, collidables(s.doorOpen)) - 0.4);
    s.lure = { active: true, pos: { x: p.pos.x + f.x * t, z: p.pos.z + f.z * t }, time: TUNING.lureTime };
    ev.push({ type: 'lure_throw', x: p.pos.x, z: p.pos.z }, { type: 'lure_land', x: s.lure.pos.x, z: s.lure.pos.z });
  }
}

function updatePlayer(s: SimState, p: PlayerState, dt: number, ev: SimEvent[]): void {
  p.dartCooldown = Math.max(0, p.dartCooldown - dt);
  const { forward, strafe, sprint, crouch } = p.intent;
  p.stance = crouch ? 'crouch' : sprint && forward > 0 ? 'sprint' : 'walk';
  const base = p.stance === 'crouch' ? TUNING.crouchSpeed : p.stance === 'sprint' ? TUNING.sprintSpeed : TUNING.walkSpeed;
  const f = forwardOf(p.yaw), r = rightOf(p.yaw);
  let mx = f.x * forward + r.x * strafe, mz = f.z * forward + r.z * strafe;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const before = { ...p.pos };
  moveCircle(p.pos, mx * base * dt, mz * base * dt, TUNING.playerRadius, collidables(s.doorOpen));
  const moved = dist(before, p.pos);
  p.speed = moved / dt;
  p.noise = p.speed > 0.3 ? TUNING.noise[p.stance] : 0;
  p.strideAcc += moved;
  if (p.strideAcc >= TUNING.stride[p.stance]) {
    p.strideAcc = 0;
    ev.push({ type: 'footstep', playerId: p.id, stance: p.stance, x: p.pos.x, z: p.pos.z });
  }
  if (p.height > 0 || p.vy > 0) {
    p.vy -= TUNING.gravity * dt;
    p.height += p.vy * dt;
    if (p.height <= 0) { // landing is a loud step
      p.height = 0; p.vy = 0;
      ev.push({ type: 'footstep', playerId: p.id, stance: 'sprint', x: p.pos.x, z: p.pos.z });
    }
  }
  p.composure = Math.min(100, p.composure + dt * 2.5); // slow recovery
  if (s.doorOpen && !s.tasks.exit && p.pos.z < EXIT_Z) completeTask(s, 'exit', ev);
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

function playerSees(s: SimState, p: PlayerState, target: Vec2, range: number, halfFov: number): boolean {
  const d = dist(p.pos, target);
  if (d > range) return false;
  const a = Math.abs(wrapAngle(angleTo(p.pos, target) - p.yaw));
  return a < halfFov && lineClear(p.pos, target, collidables(s.doorOpen));
}

function chooseWander(s: SimState): Vec2 {
  const wp = WAYPOINTS[Math.floor(rand(s) * WAYPOINTS.length)];
  return { x: wp.x + randRange(s, -1, 1), z: wp.z + randRange(s, -1, 1) };
}

function updateCreature(s: SimState, c: CreatureState, dt: number, ev: SimEvent[]): void {
  const boxes = collidables(s.doorOpen);
  const p = nearestPlayer(s, c.pos);
  if (!p) return;
  const dP = dist(c.pos, p.pos);

  // Observation (used for Stage 2 "moves only when unobserved").
  c.observed = Object.values(s.players).some((pl) => playerSees(s, pl, c.pos, 22, 0.55));

  // Timed modes.
  if (c.mode === 'sedated' || c.mode === 'recover' || c.mode === 'listen' || c.mode === 'hesitate') {
    c.modeTime -= dt;
    if (c.modeTime <= 0) {
      if (c.mode === 'sedated') { c.mode = 'recover'; c.modeTime = 2.5; ev.push({ type: 'creature_vocal', kind: 'chuff', x: c.pos.x, z: c.pos.z }); }
      else if (c.mode === 'hesitate') { c.mode = 'stalk'; ev.push({ type: 'creature_vocal', kind: 'hiss', x: c.pos.x, z: c.pos.z }); }
      else { c.mode = 'wander'; c.target = chooseWander(s); }
    }
  }
  if (c.mode === 'sedated') { c.speed = 0; return; }

  // Senses: lure > sight > hearing.
  const canSense = c.mode !== 'recover';
  if (canSense && s.lure.active && dist(c.pos, s.lure.pos) < 25) {
    if (c.mode !== 'lured') ev.push({ type: 'creature_vocal', kind: 'click', x: c.pos.x, z: c.pos.z });
    c.mode = 'lured'; c.target = { ...s.lure.pos };
  } else if (c.mode === 'lured' && !s.lure.active) {
    c.mode = 'listen'; c.modeTime = 2;
  }
  if (canSense && c.mode !== 'lured' && c.mode !== 'listen') {
    const fwd = { x: -Math.sin(c.heading), z: -Math.cos(c.heading) };
    const toP = { x: (p.pos.x - c.pos.x) / Math.max(dP, 1e-3), z: (p.pos.z - c.pos.z) / Math.max(dP, 1e-3) };
    const inFov = fwd.x * toP.x + fwd.z * toP.z > Math.cos(TUNING.sightFov / 2);
    const sightRange = p.stance === 'crouch' ? TUNING.sightRange * 0.6 : TUNING.sightRange;
    const sees = dP < sightRange && inFov && lineClear(c.pos, p.pos, boxes);
    const hears = p.noise > 0 && dP < p.noise * TUNING.hearingRange;
    // Stage 0 flashlight aversion: a beam in the face makes it back off (beginner help).
    const beamed = s.stage === 0 && p.flashlight && dP < 10 && playerSees(s, p, c.pos, 10, 0.3);
    if (beamed && c.mode === 'stalk') {
      c.mode = 'recover'; c.modeTime = 2; c.target = chooseWander(s);
      ev.push({ type: 'creature_vocal', kind: 'hiss', x: c.pos.x, z: c.pos.z });
    } else if (sees) {
      if (c.mode !== 'stalk' && c.mode !== 'hesitate') {
        // Telegraph before chasing so a new player has time to react.
        c.mode = 'hesitate'; c.modeTime = s.stage === 1 ? 1.4 : 0.8;
        ev.push({ type: 'creature_vocal', kind: s.stage >= 1 ? 'click' : 'chuff', x: c.pos.x, z: c.pos.z });
      }
      c.lostSight = 0; c.target = { ...p.pos };
    } else if (hears && c.mode !== 'stalk' && c.mode !== 'hesitate') {
      c.mode = 'investigate'; c.target = { ...p.pos };
    } else if (c.mode === 'stalk') {
      c.lostSight += dt;
      if (c.lostSight > 3) { c.mode = 'investigate'; }
    }
  }

  // Stage 1: random listening pauses; Stage 2: freezes when observed, moves only while the player moves.
  if (s.stage === 1 && (c.mode === 'wander' || c.mode === 'investigate') && rand(s) < dt * 0.12) {
    c.mode = 'listen'; c.modeTime = randRange(s, 1.2, 2.4);
  }
  const frozen = s.stage === 2 && c.mode !== 'lured' && (c.observed || p.speed < 0.3);

  let speed = 0;
  if (!frozen && c.mode !== 'listen' && c.mode !== 'hesitate') {
    speed = c.mode === 'stalk' ? TUNING.creatureSpeed.stalk
      : c.mode === 'investigate' || c.mode === 'lured' ? TUNING.creatureSpeed.investigate
      : c.mode === 'recover' ? 1.0 : TUNING.creatureSpeed.wander;
    if (s.stage === 2) speed *= 1.25;
    if (c.mode === 'recover') {
      // back away from the player
      const away = { x: c.pos.x - p.pos.x, z: c.pos.z - p.pos.z };
      const L = Math.hypot(away.x, away.z) || 1;
      c.target = { x: c.pos.x + (away.x / L) * 3, z: c.pos.z + (away.z / L) * 3 };
    }
  }
  if (c.mode === 'hesitate' || c.mode === 'listen' || frozen) {
    // turn toward the player while still — the "listening" pose
    turnToward(c, angleTo(c.pos, p.pos), dt * 2.5);
  }

  if (speed > 0) {
    const goal = navGoal(c.pos, c.target, boxes);
    const desired = angleTo(c.pos, goal);
    turnToward(c, desired, dt * 4);
    const fwd = { x: -Math.sin(c.heading), z: -Math.cos(c.heading) };
    const before = { ...c.pos };
    moveCircle(c.pos, fwd.x * speed * dt, fwd.z * speed * dt, TUNING.creatureRadius, boxes);
    c.speed = dist(before, c.pos) / dt;
    if (dist(c.pos, c.target) < 0.8) {
      if (c.mode === 'investigate') { c.mode = 'listen'; c.modeTime = 2.5; }
      else if (c.mode === 'wander') c.target = chooseWander(s);
    }
    if (c.speed < speed * 0.2 && c.mode === 'wander') c.target = chooseWander(s); // stuck
  } else {
    c.speed = 0;
  }

  // Contact: non-lethal startle, composure loss, knockback.
  if (dP < TUNING.contactDist && c.mode !== 'recover' && c.mode !== 'lured') {
    p.composure -= TUNING.contactComposure;
    const away = { x: (p.pos.x - c.pos.x) / Math.max(dP, 1e-3), z: (p.pos.z - c.pos.z) / Math.max(dP, 1e-3) };
    moveCircle(p.pos, away.x * 1.2, away.z * 1.2, TUNING.playerRadius, boxes);
    c.mode = 'recover'; c.modeTime = TUNING.recoverTime;
    ev.push({ type: 'startle', playerId: p.id, x: c.pos.x, z: c.pos.z });
    ev.push({ type: 'creature_vocal', kind: 'hiss', x: c.pos.x, z: c.pos.z });
    if (p.composure <= 0) {
      p.composure = 100; p.pos = { ...p.checkpoint }; p.yaw = 0;
      ev.push({ type: 'blackout', playerId: p.id });
      ev.push({ type: 'message', text: 'You blacked out and came to at the entrance. Progress kept.', tone: 'warn' });
    } else {
      ev.push({ type: 'message', text: 'Startled! Back off and calm it with a dart or lure.', tone: 'warn' });
    }
  }

  // Ambient vocalizations and Stage 1+ mimicry of the tracker ping.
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
        s.echoes.push({ x: c.pos.x + randRange(s, -3, 3), z: c.pos.z + randRange(s, -3, 3), kind: 'echo', life: 1.5 });
      }
    }
  }
}

function turnToward(c: CreatureState, desired: number, maxStep: number): void {
  const d = wrapAngle(desired - c.heading);
  c.heading = wrapAngle(c.heading + clamp(d, -maxStep, maxStep));
}

/** Go straight if possible, otherwise via the best visible waypoint around the pillar. */
function navGoal(from: Vec2, to: Vec2, boxes: ReturnType<typeof collidables>): Vec2 {
  if (lineClear(from, to, boxes)) return to;
  let best = to, bestCost = Infinity;
  for (const wp of WAYPOINTS) {
    if (dist(from, wp) < 0.6 || !lineClear(from, wp, boxes)) continue;
    const cost = dist(from, wp) + dist(wp, to) + (lineClear(wp, to, boxes) ? 0 : 6);
    if (cost < bestCost) { bestCost = cost; best = wp; }
  }
  return best;
}

function relocatePhantom(s: SimState): void {
  const p = s.players.p1 ?? Object.values(s.players)[0];
  // Pick a waypoint behind the player, out of view.
  const candidates = WAYPOINTS.filter((w) => !p || (!playerSees(s, p, w, 30, 0.9) && dist(w, p.pos) > 4));
  const pool = candidates.length ? candidates : WAYPOINTS;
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
  const seen = playerSees(s, p, ph.pos, 25, 0.5);
  ph.visible = true;
  ph.relocateTimer -= dt;
  if (!seen && ph.relocateTimer <= 0) relocatePhantom(s);
  if (seen && dist(p.pos, ph.pos) < 3.5) {
    ev.push({ type: 'phantom_vanish', x: ph.pos.x, z: ph.pos.z });
    relocatePhantom(s);
  }
  ph.whistleTimer -= dt;
  if (ph.whistleTimer <= 0) {
    ph.whistleTimer = randRange(s, 9, 16);
    ev.push({ type: 'phantom_whistle', x: ph.pos.x, z: ph.pos.z });
  }
}

/** Motion tracker: only moving things show. Stage 1 adds echoes; Stage 2 adds phantoms. */
export function trackerContacts(s: SimState, playerId: string) {
  const p = s.players[playerId];
  const out: { x: number; z: number; kind: 'real' | 'echo' | 'phantom' }[] = [];
  if (!p) return out;
  for (const c of s.creatures) {
    if (c.speed > 0.2 && dist(c.pos, p.pos) < TUNING.trackerRange) out.push({ x: c.pos.x, z: c.pos.z, kind: 'real' });
  }
  if (s.lure.active && dist(s.lure.pos, p.pos) < TUNING.trackerRange) out.push({ x: s.lure.pos.x, z: s.lure.pos.z, kind: 'echo' });
  for (const e of s.echoes) if (dist(e, p.pos) < TUNING.trackerRange) out.push({ x: e.x, z: e.z, kind: 'echo' });
  if (s.phantom.active && s.phantom.moving > 0 && dist(s.phantom.pos, p.pos) < TUNING.trackerRange) {
    out.push({ x: s.phantom.pos.x, z: s.phantom.pos.z, kind: 'phantom' });
  }
  return out;
}

function updateTracker(s: SimState, dt: number, ev: SimEvent[]): void {
  for (const e of s.echoes) e.life -= dt;
  s.echoes = s.echoes.filter((e) => e.life > 0);
  // Stage 2: random phantom contacts that are never really there.
  if (s.stage === 2 && rand(s) < dt * 0.25) {
    const p = Object.values(s.players)[0];
    if (p) {
      const a = rand(s) * Math.PI * 2, r = randRange(s, 3, 12);
      s.echoes.push({ x: p.pos.x + Math.cos(a) * r, z: p.pos.z + Math.sin(a) * r, kind: 'phantom', life: 0.8 });
    }
  }
  for (const p of Object.values(s.players)) {
    if (!p.trackerUp) continue;
    p.pingTimer -= dt;
    if (p.pingTimer > 0) continue;
    const contacts = trackerContacts(s, p.id).filter((k) => k.kind === 'real' || k.kind === 'phantom');
    let nearest = Infinity;
    for (const k of contacts) nearest = Math.min(nearest, dist(k, p.pos));
    if (nearest === Infinity) { p.pingTimer = 2; ev.push({ type: 'tracker_ping', dist: -1 }); }
    else {
      const k = clamp((nearest - 2) / 18, 0, 1);
      p.pingTimer = 0.35 + k * 1.25;
      ev.push({ type: 'tracker_ping', dist: nearest });
    }
  }
}

/** Deterministic light flicker amount for the renderer. */
function computeFlicker(s: SimState): number {
  if (s.stage === 0) return 0;
  const t = s.time;
  if (s.stage === 1) {
    const burst = Math.sin(t * 0.7) > 0.93 ? 1 : 0;
    return burst * (Math.sin(t * 47) > 0 ? 0.8 : 0.1);
  }
  return 0.35 + 0.35 * Math.sin(t * 0.9); // stage 2: slow breathing
}
