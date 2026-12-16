// Headless check: runs the sim with no browser, scripts a full solve, and verifies the core rules.
import {
  createSim, step, getFocus, interactableAvailable, labelFor, STORY_GATES, breakerSequenceText, FREQUENCIES, INTERACTABLES, HIDE_SPOTS, PLAYER_START, insidePlayable,
  type Command, type SimEvent, type SimState,
} from '../src/simulation/index.ts';

const DT = 1 / 60;
const fail = (m: string): never => { console.error('FAIL:', m); process.exit(1); };
const tick = (s: SimState, n: number, cmds: Command[] = []) => {
  const out: SimEvent[] = [];
  for (let i = 0; i < n; i++) out.push(...step(s, i === 0 ? cmds : [], DT));
  return out;
};
/** Stand 1 m in front of a point and face it. */
function faceAt(s: SimState, x: number, z: number, id?: string) {
  const p = s.players.p1;
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7], [0, 0.8], [0, -0.8], [0.8, 0], [-0.8, 0]];
  for (const [dx, dz] of dirs) {
    const pos = { x: x + dx * 1.1, z: z + dz * 1.1 };
    if (!insidePlayable(pos)) continue;
    p.pos = pos; p.yaw = Math.atan2(-(x - pos.x), -(z - pos.z));
    tick(s, 1);
    if (Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z) < 0.05 && (!id || getFocus(s, 'p1')?.id === id)) return;
  }
}
const use = (s: SimState, id: string) => {
  const it = INTERACTABLES.find((i) => i.id === id)!;
  faceAt(s, it.pos.x, it.pos.z, id);
  const f = getFocus(s, 'p1');
  if (f?.id !== id) fail(`could not focus ${id} (got ${f?.id})`);
  return tick(s, 1, [{ type: 'INTERACT', playerId: 'p1' }]);
};
const calm = (s: SimState) => { for (const c of s.creatures) { c.mode = 'sedated'; c.modeTime = 1e6; } };

/**
 * Story beats vs prompts: every interactable that is offered at a beat must still make sense then.
 * No prompt may name a step that is finished or a person who is gone, and story items must not
 * appear before the story puts them there.
 */
function checkPrompts(s: SimState, beat: string) {
  const nadiaGone = ['attacked', 'dragged', 'done'].includes(s.assistant.phase);
  for (const it of INTERACTABLES) {
    if (!interactableAvailable(s, it.id)) continue;
    const label = labelFor(s, it.id, it.label);
    const bad = (why: string) => fail(`at "${beat}" the prompt "${label}" (${it.id}) is offered but ${why}`);
    if (s.taken.includes(it.id)) bad('it was already taken');
    if (/check in/i.test(label) && (s.objectives.checkin || s.assistant.phase !== 'desk')) bad('check-in has already started');
    if (/nadia/i.test(label) && nadiaGone && /talk|ask|speak/i.test(label)) bad('Nadia is dead');
    if (it.id === 'lanyard' && !nadiaGone) bad('Nadia has not been attacked yet');
  }
}
for (const id of Object.keys(STORY_GATES)) if (!INTERACTABLES.some((i) => i.id === id)) fail(`story gate for unknown interactable ${id}`);

function solve(seed: number): SimState {
  const s = createSim(seed);
  calm(s);
  tick(s, 30, [{ type: 'MOVE', playerId: 'p1', forward: 1, strafe: 0, sprint: false, crouch: false }]);
  tick(s, 1, [{ type: 'MOVE', playerId: 'p1', forward: 0, strafe: 0, sprint: false, crouch: false }]);
  checkPrompts(s, 'arrival');
  use(s, 'frontdesk');
  checkPrompts(s, 'talking to Nadia');
  // Nadia's scene: she walks into the corridor, K-6 kills her, and only then does check-in complete.
  tick(s, 60 * 60, []);
  if (s.assistant.phase !== 'done' || !s.assistant.killPos) fail(`Nadia's scene did not finish (${s.assistant.phase})`);
  if (!s.objectives.checkin) fail('check-in did not complete after the scene');
  checkPrompts(s, 'after Nadia dies');
  if (s.creatures[0].mode === 'scripted') fail('K-6 stayed scripted after the scene');
  calm(s);
  use(s, 'tranq'); use(s, 'lanyard'); use(s, 'keycard'); use(s, 'smg'); use(s, 'clipboard');
  const wrong = use(s, `breaker${s.breakerOrder[1]}`);
  if (!wrong.some((e) => e.type === 'puzzle_fail')) fail('wrong breaker accepted');
  for (const b of s.breakerOrder) use(s, `breaker${b}`);
  if (!s.power) fail('power not restored');
  checkPrompts(s, 'power restored');
  use(s, 'officeDoor'); use(s, 'polaroid');
  while (s.freqIndex !== s.freqTarget) use(s, 'tuner');
  use(s, 'flame'); use(s, 'blastPanel');
  if (!s.doorsOpen.includes('blast')) fail('blast door stayed shut');
  checkPrompts(s, 'blast door open');
  const p = s.players.p1; p.pos = { x: 29, z: 0 }; p.yaw = -Math.PI / 2;
  tick(s, 120, [{ type: 'MOVE', playerId: 'p1', forward: 1, strafe: 0, sprint: false, crouch: false }]);
  if (!s.complete) fail('exit not reached');
  return s;
}

const a = solve(7), b = solve(7);
if (JSON.stringify(a) !== JSON.stringify(b)) fail('non-deterministic');
console.log('OK: full solve, deterministic. breakers', breakerSequenceText(a), '| freq', FREQUENCIES[a.freqTarget], '| stage', a.stage,
  '| objectives', Object.values(a.objectives).every(Boolean));
if (!Object.values(a.objectives).every(Boolean)) fail('not every objective done');

// Random spawn is far from the start for many seeds.
for (let seed = 1; seed < 40; seed++) {
  const s = createSim(seed);
  const c = s.creatures[0];
  if (Math.hypot(c.pos.x - PLAYER_START.x, c.pos.z - PLAYER_START.z) < 24) fail(`spawn too close for seed ${seed}`);
}
console.log('OK: K-6 spawns at least 24 m away');

// Jump.
{
  const s = createSim(3); s.assistant.phase = 'done'; calm(s);
  tick(s, 1, [{ type: 'JUMP', playerId: 'p1' }]);
  let peak = 0;
  for (let i = 0; i < 90; i++) { tick(s, 1); peak = Math.max(peak, s.players.p1.height); }
  if (peak < 0.5 || s.players.p1.height !== 0) fail('jump');
  console.log('OK: jump peak', peak.toFixed(2));
}

// Stamina: sprinting runs out, then recovers.
{
  const s = createSim(3); s.assistant.phase = 'done'; calm(s);
  const p = s.players.p1; p.pos = { x: -27, z: 0 }; p.yaw = -Math.PI / 2;
  tick(s, 360, [{ type: 'MOVE', playerId: 'p1', forward: 1, strafe: 0, sprint: true, crouch: false }]);
  if (!p.exhausted && p.stamina > 5) fail(`stamina did not drain (${p.stamina})`);
  tick(s, 1, [{ type: 'MOVE', playerId: 'p1', forward: 0, strafe: 0, sprint: false, crouch: false }]);
  tick(s, 300);
  if (p.exhausted || p.stamina < 50) fail('stamina did not recover');
  console.log('OK: stamina drains when sprinting and recovers');
}

// Knockback next to walls never leaves the building.
{
  const s = createSim(5); s.assistant.phase = 'done';
  const p = s.players.p1, c = s.creatures[0];
  for (const [px, pz, cx, cz] of [[-27.4, 0, -26.5, 0], [0, -11.1, 0, -10.2], [10, 1.15, 10, 0.2], [-39.5, 5.5, -38.6, 4.6]]) {
    p.pos = { x: px, z: pz }; p.composure = 100; p.hidden = null;
    c.pos = { x: cx, z: cz }; c.mode = 'stalk'; c.modeTime = 0;
    tick(s, 30);
    if (!insidePlayable(p.pos)) fail(`pushed out at ${px},${pz}`);
  }
  console.log('OK: knockback keeps the player inside');
}

// SMG makes K-6 run; flame makes K-6 bolt; tranq sedates. Never killed.
for (const w of ['smg', 'flame', 'tranq'] as const) {
  const s = createSim(9); s.assistant.phase = 'done';
  const p = s.players.p1, c = s.creatures[0];
  if (!p.weapons.includes(w)) p.weapons.push(w);
  p.weapon = w; p.pos = { x: -20, z: 0 }; p.yaw = -Math.PI / 2;
  c.pos = { x: -16, z: 0 }; c.mode = 'wander'; c.heading = Math.PI / 2;
  const seen = new Set<string>();
  tick(s, 1, [{ type: 'TRIGGER', playerId: 'p1', down: true }]);
  for (let i = 0; i < 240; i++) { tick(s, 1); seen.add(c.mode); c.pos.x = Math.max(c.pos.x, -16); }
  tick(s, 1, [{ type: 'TRIGGER', playerId: 'p1', down: false }]);
  const want = w === 'tranq' ? 'sedated' : 'flee';
  if (!seen.has(want)) fail(`${w} did not cause ${want} (saw ${[...seen].join(',')})`);
  if (s.creatures.length !== 1) fail('creature removed');
  console.log(`OK: ${w} -> ${want}`);
}

// Hiding: unseen hide is safe; flashlight while hidden gets you found.
{
  const s = createSim(11); s.assistant.phase = 'done';
  const p = s.players.p1, c = s.creatures[0];
  const spot = HIDE_SPOTS.find((h) => h.id === 'table')!;
  c.pos = { x: 25, z: 6 }; c.mode = 'wander';
  p.pos = { ...spot.exit }; p.yaw = Math.atan2(-(spot.pos.x - p.pos.x), -(spot.pos.z - p.pos.z));
  tick(s, 1, [{ type: 'INTERACT', playerId: 'p1' }]);
  if (p.hidden !== 'table') fail('could not hide');
  c.pos = { x: -3, z: 0 }; c.mode = 'investigate'; c.target = { x: -5, z: 3 };
  let found = false;
  for (let i = 0; i < 300; i++) if (tick(s, 1).some((e) => e.type === 'found')) found = true;
  if (found) fail('found while hidden with the light off');
  tick(s, 1, [{ type: 'USE_TOOL', playerId: 'p1', tool: 'flashlight', active: true }]);
  for (let i = 0; i < 900 && !found; i++) if (tick(s, 1).some((e) => e.type === 'found')) found = true;
  if (!found) fail('flashlight while hidden did not give you away');
  console.log('OK: hiding works; a lit flashlight gets you found');
}
{
  // Every hide spot can be entered from its exit point while looking at the cover.
  const s = createSim(7); const pid = Object.keys(s.players)[0]; const p = s.players[pid];
  for (const h of HIDE_SPOTS) {
    p.pos.x = h.exit.x; p.pos.z = h.exit.z; p.yaw = Math.atan2(-(h.pos.x - h.exit.x), -(h.pos.z - h.exit.z));
    const f = getFocus(s, pid);
    if (f?.id !== h.id) fail(`hide spot ${h.id} is not offered from its exit point (got ${f?.id ?? 'nothing'})`);
  }
  console.log(`OK: all ${HIDE_SPOTS.length} hide spots can be entered`);
}
console.log('ALL OK');
