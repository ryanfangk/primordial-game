// Nadia Okafor, the front desk assistant. She greets Julian at check-in, then walks into the dark
// corridor to fetch Dr. Rostova with her phone light on. The light draws K-6, and it kills her in
// front of Julian: the scene that teaches the rule "it hunts the light". Her torn lanyard is left
// on the drag trail. Until this scene ends, K-6 stays still somewhere out of the way.
import type { AssistantNpcState, PlayerState, SimEvent, SimState, Vec2 } from '../../state/simulation-state-types.ts';
import { complete } from '../../core/simulation-step.ts';
import { CREATURE_SPAWNS } from '../../world/stage1-layout.ts';

const DESK_POS = { x: -38, z: -7.2 };
const WALK_SPEED = 1.35;
const WALK_ROUTE = [{ x: -35.3, z: -7.2 }, { x: -34.2, z: -2.2 }, { x: -30, z: 0 }, { x: -24, z: 0 }, { x: -17, z: 0 }];
const AMBUSH_FROM = { x: -4, z: 0 };
const DRAG_END_X = -3;

export const ASSISTANT_GREETING_LINES: { at: number; text: string }[] = [
  { at: 0, text: 'Nadia: "Dr. Vance? Welcome to the Kessler Annex. Here is your visitor pass."' },
  { at: 3.6, text: 'Nadia: "Dr. Rostova is still in her office and her phone is off again. I will go and fetch her."' },
  { at: 7.4, text: 'Nadia: "Help yourself to coffee, I will be back in five!"' },
];
const WALK_START = 9.4;

export function createAssistantNpc(): AssistantNpcState {
  return { pos: { ...DESK_POS }, yaw: Math.PI, phase: 'desk', timer: 0, lineIndex: 0, waypoint: 0, walking: false, lightOn: false, killPos: null, dragX: 0 };
}

/** Called when Julian checks in at the front desk. */
export function startAssistantGreeting(s: SimState) {
  const n = s.assistant;
  if (n.phase !== 'desk') return;
  n.phase = 'talking'; n.timer = 0; n.lineIndex = 0;
}

/** K-6 holds still until Nadia's scene is over, so the first time Julian sees it is the attack. */
export const creatureIntroPending = (s: SimState) => s.assistant.phase !== 'done';

const yawTo = (from: Vec2, to: Vec2) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const sees = (p: PlayerState, at: Vec2) => {
  const d = Math.hypot(at.x - p.pos.x, at.z - p.pos.z);
  if (d > 32) return false;
  let a = yawTo(p.pos, at) - p.yaw; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
  return Math.abs(a) < 0.75;
};

export function updateAssistantNpc(s: SimState, dt: number, ev: SimEvent[]) {
  const n = s.assistant;
  const p = Object.values(s.players)[0];
  const c = s.creatures[0];
  if ((n.phase === 'desk' || n.phase === 'talking') && p) { // face the visitor
    let d = yawTo(n.pos, p.pos) - n.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    n.yaw += d * Math.min(1, dt * 3);
  }
  n.timer += dt;
  switch (n.phase) {
    case 'talking':
      while (n.lineIndex < ASSISTANT_GREETING_LINES.length && n.timer >= ASSISTANT_GREETING_LINES[n.lineIndex].at) {
        ev.push({ type: 'message', text: ASSISTANT_GREETING_LINES[n.lineIndex].text, tone: 'info' });
        n.lineIndex++;
      }
      if (n.timer >= WALK_START) { n.phase = 'walking'; n.waypoint = 0; n.timer = 0; }
      break;
    case 'walking': {
      const t = WALK_ROUTE[n.waypoint];
      if (moveToward(n.pos, t, WALK_SPEED * dt)) {
        n.waypoint++;
        if (n.waypoint === 3) { n.lightOn = true; ev.push({ type: 'message', text: 'Nadia switches on her phone light. The corridor ahead is dark.', tone: 'info' }); }
        if (n.waypoint >= WALK_ROUTE.length) {
          n.phase = 'waiting'; n.timer = 0;
          ev.push({ type: 'message', text: 'Nadia: "Dr. Rostova? The lights are out down here..."', tone: 'info' });
        }
      } else n.yaw = yawTo(n.pos, t);
      break;
    }
    case 'waiting':
      n.yaw = -Math.PI / 2 + Math.sin(n.timer * 0.7) * 0.4; // looking east, sweeping her light
      if (n.timer > 3 && ((p && sees(p, n.pos)) || n.timer > 12)) {
        n.phase = 'ambush'; n.timer = 0;
        if (c) { c.mode = 'scripted'; c.pos = { ...AMBUSH_FROM }; c.heading = Math.PI / 2; c.speed = 0; c.path = []; }
        ev.push({ type: 'creature_vocal', kind: 'click', x: AMBUSH_FROM.x, z: AMBUSH_FROM.z });
      }
      break;
    case 'ambush': {
      if (n.timer > 0.5 && n.timer - dt <= 0.5) ev.push({ type: 'message', text: 'Nadia: "...Hello? Is someone there?"', tone: 'warn' });
      if (!c) { n.phase = 'done'; break; }
      if (n.timer < 1.6) { n.yaw = -Math.PI / 2; break; }
      if (n.timer - dt < 1.6) { ev.push({ type: 'creature_vocal', kind: 'shriek', x: c.pos.x, z: c.pos.z }); ev.push({ type: 'npc_scream', x: n.pos.x, z: n.pos.z }); }
      n.yaw = Math.PI / 2; moveToward(n.pos, { x: -40, z: 0 }, 3 * dt); n.walking = true; // she turns and runs
      c.speed = 10; c.heading = yawTo(c.pos, n.pos);
      if (moveToward(c.pos, n.pos, 10 * dt, 1.1)) {
        n.phase = 'attacked'; n.timer = 0; n.walking = false; n.killPos = { ...n.pos }; n.dragX = n.pos.x;
        c.speed = 0;
        if (p) {
          p.composure = Math.max(15, p.composure - 30);
          ev.push({ type: 'startle', playerId: p.id, x: n.pos.x, z: n.pos.z });
        }
        ev.push({ type: 'message', text: 'It was on her before she could scream twice.', tone: 'warn' });
      }
      break;
    }
    case 'attacked':
      if (c) { c.speed = 0; if (Math.floor(n.timer * 1.2) !== Math.floor((n.timer - dt) * 1.2)) ev.push({ type: 'creature_vocal', kind: 'chuff', x: c.pos.x, z: c.pos.z }); }
      if (n.timer > 2.6) { n.phase = 'dragged'; n.timer = 0; }
      break;
    case 'dragged':
      if (!c) { n.phase = 'done'; break; }
      // K-6 backs away east into the dark, her body in its jaws, the phone light still on.
      c.heading = Math.PI / 2; c.speed = 1.6; c.pos.x += 1.6 * dt;
      n.pos = { x: c.pos.x - 1.4, z: c.pos.z }; n.dragX = n.pos.x;
      if (c.pos.x >= DRAG_END_X) finishScene(s, ev);
      break;
  }
  n.walking = n.phase === 'walking' || (n.phase === 'ambush' && n.timer >= 1.6);
}

function finishScene(s: SimState, ev: SimEvent[]) {
  const n = s.assistant, c = s.creatures[0], p = Object.values(s.players)[0];
  n.phase = 'done'; n.lightOn = false;
  if (c) { // gone into the dark, then back to hunting from somewhere far from the player
    const far = [...CREATURE_SPAWNS].sort((a, b) => (p ? Math.hypot(b.x - p.pos.x, b.z - p.pos.z) - Math.hypot(a.x - p.pos.x, a.z - p.pos.z) : 0))[0];
    if (far) c.pos = { ...far };
    c.mode = 'wander'; c.modeTime = 0; c.speed = 0; c.path = [];
  }
  ev.push({ type: 'message', text: 'Her light went out. It went for the light.', tone: 'warn' });
  if (p) complete(s, p, 'checkin', ev);
}

/** Moves a point toward a target. Returns true once within `stopAt`. */
function moveToward(pos: Vec2, to: Vec2, stepLen: number, stopAt = 0): boolean {
  const dx = to.x - pos.x, dz = to.z - pos.z, d = Math.hypot(dx, dz);
  if (d - stopAt <= stepLen) { if (stopAt === 0) { pos.x = to.x; pos.z = to.z; } return true; }
  pos.x += (dx / d) * stepLen; pos.z += (dz / d) * stepLen;
  return false;
}
