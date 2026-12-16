declare const process: { exit(code: number): never };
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
