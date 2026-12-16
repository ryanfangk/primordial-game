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
import { TUNING } from '../../core/simulation-tuning.ts';
import { boxesOf, doorOpen } from '../../core/simulation-setup.ts';
import { complete } from '../../core/simulation-step.ts';
import { finishReload, fireSmg, updateFlame } from '../../item/weapon/weapon-fire.ts';

export function updatePlayer(s: SimState, p: PlayerState, dt: number, ev: SimEvent[]): void {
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

