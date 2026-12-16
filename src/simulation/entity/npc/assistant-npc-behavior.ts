// Nadia Okafor, the front desk assistant. She greets Julian at check-in, then walks off down the
// dark corridor to fetch Dr. Rostova. Her torn lanyard is found there later.
import type { AssistantNpcState, SimEvent, SimState } from '../../state/simulation-state-types.ts';

const DESK_POS = { x: -38, z: -7.2 };
const WALK_SPEED = 1.35;
const WALK_ROUTE = [{ x: -35.3, z: -7.2 }, { x: -34.2, z: -2.2 }, { x: -30, z: 0 }, { x: -24, z: 0 }, { x: -12, z: 0 }];

export const ASSISTANT_GREETING_LINES: { at: number; text: string }[] = [
  { at: 0, text: 'Nadia: "Dr. Vance? Welcome to the Kessler Annex. Here is your visitor pass."' },
  { at: 3.6, text: 'Nadia: "Dr. Rostova is still in her office and her phone is off again. I will go and fetch her."' },
  { at: 7.4, text: 'Nadia: "Help yourself to coffee, I will be back in five!"' },
];
const WALK_START = 9.4;

export function createAssistantNpc(): AssistantNpcState {
  return { pos: { ...DESK_POS }, yaw: Math.PI, phase: 'desk', timer: 0, lineIndex: 0, waypoint: 0, walking: false };
}

/** Called when Julian checks in at the front desk. */
export function startAssistantGreeting(s: SimState) {
  const n = s.assistant;
  if (n.phase !== 'desk') return;
  n.phase = 'talking'; n.timer = 0; n.lineIndex = 0;
}

export function updateAssistantNpc(s: SimState, dt: number, ev: SimEvent[]) {
  const n = s.assistant;
  const p = Object.values(s.players)[0];
  if (n.phase === 'desk' || n.phase === 'talking') {
    if (p) { // face the visitor
      const want = Math.atan2(-(p.pos.x - n.pos.x), -(p.pos.z - n.pos.z));
      let d = want - n.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      n.yaw += d * Math.min(1, dt * 3);
    }
  }
  if (n.phase === 'talking') {
    n.timer += dt;
    while (n.lineIndex < ASSISTANT_GREETING_LINES.length && n.timer >= ASSISTANT_GREETING_LINES[n.lineIndex].at) {
      ev.push({ type: 'message', text: ASSISTANT_GREETING_LINES[n.lineIndex].text, tone: 'info' });
      n.lineIndex++;
    }
    if (n.timer >= WALK_START) { n.phase = 'walking'; n.waypoint = 0; }
  }
  n.walking = n.phase === 'walking';
  if (n.phase === 'walking') {
    const t = WALK_ROUTE[n.waypoint];
    const dx = t.x - n.pos.x, dz = t.z - n.pos.z, d = Math.hypot(dx, dz);
    const stepLen = WALK_SPEED * dt;
    if (d <= stepLen) {
      n.pos = { ...t }; n.waypoint++;
      if (n.waypoint >= WALK_ROUTE.length) n.phase = 'gone';
    } else {
      n.pos.x += (dx / d) * stepLen; n.pos.z += (dz / d) * stepLen;
      n.yaw = Math.atan2(-dx, -dz);
    }
  }
}
