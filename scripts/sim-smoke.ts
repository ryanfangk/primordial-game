// Headless check: runs the sim with no browser, scripts a full solve, and verifies determinism.
import { createSim, step, breakerSequenceText, FREQUENCIES, type Command, type SimState } from '../src/sim/index.ts';

function run(seed: number): { s: SimState; log: string[] } {
  const s = createSim(seed);
  const log: string[] = [];
  const dt = 1 / 60;
  const tickN = (n: number, cmds: Command[] = []) => {
    for (let i = 0; i < n; i++) for (const e of step(s, i === 0 ? cmds : [], dt)) if (e.type === 'message' || e.type === 'task_complete' || e.type === 'stage_change') log.push(JSON.stringify(e));
  };
  tickN(60, [{ type: 'MOVE', playerId: 'p1', forward: 1, strafe: 0, sprint: false, crouch: false }]);
  tickN(1, [{ type: 'COMPLETE_TASK', playerId: 'p1', taskId: 'keycard' }]);
  s.players.p1.hasKeycard = true;
  for (const b of s.breakerOrder) tickN(1, [{ type: 'SOLVE_PUZZLE', playerId: 'p1', puzzleId: 'breakers', input: b }]);
  tickN(1, [{ type: 'SOLVE_PUZZLE', playerId: 'p1', puzzleId: 'frequency', input: s.freqTarget }]);
  tickN(1, [{ type: 'USE_TOOL', playerId: 'p1', tool: 'dart' }]);
  tickN(600);
  return { s, log };
}

const a = run(7), b = run(7);
console.log('breaker order:', breakerSequenceText(a.s), '| target freq:', FREQUENCIES[a.s.freqTarget]);
for (const l of a.log) console.log(' ', l);
const sa = JSON.stringify({ ...a.s }), sb = JSON.stringify({ ...b.s });
if (sa !== sb) { console.error('NON-DETERMINISTIC'); process.exit(1); }
if (!a.s.tasks.power || !a.s.tasks.frequency || a.s.stage !== 2) { console.error('progression failed'); process.exit(1); }
console.log('OK: deterministic, power+frequency solved, stage =', a.s.stage, 'creature mode =', a.s.creatures.map((c) => c.mode).join(','));

// Jump: rises, then lands back on the floor.
{
  const s = createSim(3);
  step(s, [{ type: 'JUMP', playerId: 'p1' }], 1 / 60);
  let peak = 0;
  for (let i = 0; i < 90; i++) { step(s, [], 1 / 60); peak = Math.max(peak, s.players.p1.height); }
  if (peak < 0.5 || s.players.p1.height !== 0) { console.error('jump failed, peak', peak); process.exit(1); }
  console.log('OK: jump peak', peak.toFixed(2), 'm, landed');
}

// Knockback next to a wall must never push the player out of the bay.
{
  const s = createSim(5);
  const p = s.players.p1;
  for (const [px, pz, cx, cz] of [[9.6, 0, 8.7, 0], [-9.6, 5, -8.7, 5], [0, 9.6, 0, 8.7], [9.6, 9.6, 8.8, 8.8]]) {
    p.pos = { x: px, z: pz }; p.composure = 100;
    const c = s.creatures[0]; c.pos = { x: cx, z: cz }; c.mode = 'stalk';
    for (let i = 0; i < 30; i++) step(s, [], 1 / 60);
    if (Math.abs(p.pos.x) >= 10 || Math.abs(p.pos.z) >= 10) { console.error('pushed out of bounds at', px, pz, '->', p.pos); process.exit(1); }
  }
  console.log('OK: knockback keeps the player inside the walls');
}
