// Calibration Bay — the single mechanics test chamber. Pure data, shared by sim and renderer.
import type { Box, Interactable, Vec2 } from './types.ts';

export const ROOM = { half: 10, height: 4.2, wall: 0.4 };
export const PILLAR: Box = { minX: -3, maxX: 3, minZ: -3, maxZ: 3, height: ROOM.height, id: 'pillar' };
export const DOOR: Box = { minX: -1.5, maxX: 1.5, minZ: -10.15, maxZ: -9.85, height: 3, id: 'door' };
export const VESTIBULE = { minX: -3, maxX: 3, minZ: -14, maxZ: -10 };

const h = ROOM.half, w = ROOM.wall, H = ROOM.height;
export const WALLS: Box[] = [
  { minX: -h - w, maxX: -1.5, minZ: -h - w, maxZ: -h, height: H, id: 'wallN1' },
  { minX: 1.5, maxX: h + w, minZ: -h - w, maxZ: -h, height: H, id: 'wallN2' },
  { minX: -1.5, maxX: 1.5, minZ: -h - w, maxZ: -h, height: H - 3, id: 'lintel' }, // above door (not blocking at floor level, see collidables)
  { minX: -h - w, maxX: h + w, minZ: h, maxZ: h + w, height: H, id: 'wallS' },
  { minX: -h - w, maxX: -h, minZ: -h, maxZ: h, height: H, id: 'wallW' },
  { minX: h, maxX: h + w, minZ: -h, maxZ: h, height: H, id: 'wallE' },
  { minX: -3 - w, maxX: -3, minZ: -14, maxZ: -h - w, height: 3.2, id: 'vestW' },
  { minX: 3, maxX: 3 + w, minZ: -14, maxZ: -h - w, height: 3.2, id: 'vestE' },
  { minX: -3 - w, maxX: 3 + w, minZ: -14 - w, maxZ: -14, height: 3.2, id: 'vestN' },
  PILLAR,
  { minX: 5.4, maxX: 6.6, minZ: 5.4, maxZ: 6.6, height: 1.2, id: 'crate1' },
  { minX: -7.6, maxX: -6.4, minZ: 3.4, maxZ: 4.6, height: 1.0, id: 'crate2' },
  { minX: -9.6, maxX: -6.8, minZ: 7.3, maxZ: 8.3, height: 0.9, id: 'desk' },
  { minX: -10, maxX: -9.2, minZ: -0.5, maxZ: 0.5, height: 1.6, id: 'terminal' },
  { minX: 9.4, maxX: 10, minZ: 7.5, maxZ: 8.5, height: 1.9, id: 'dispenserBox' },
];

/** Boxes that block movement at floor level (door added while closed). */
export function collidables(doorOpen: boolean): Box[] {
  const b = WALLS.filter((x) => x.id !== 'lintel');
  if (!doorOpen) b.push(DOOR);
  return b;
}

/** True if a point is somewhere a body may legally stand (inside the bay, or the vestibule once open). */
export function insidePlayable(p: Vec2, doorOpen: boolean): boolean {
  const inRoom = Math.abs(p.x) < ROOM.half && Math.abs(p.z) < ROOM.half;
  const inVest = doorOpen && p.x > VESTIBULE.minX && p.x < VESTIBULE.maxX && p.z > VESTIBULE.minZ && p.z <= -ROOM.half + 0.01;
  return inRoom || inVest;
}

export const PLAYER_START: Vec2 = { x: 0, z: 8 };
export const CREATURE_STARTS: Vec2[] = [{ x: 0, z: -7 }, { x: 7.5, z: -7.5 }, { x: -7.5, z: -3 }];
export const EXIT_Z = -11.2;

export const INTERACTABLES: Interactable[] = [
  { id: 'keycard', pos: { x: -8.2, z: 7.8 }, label: 'Take access keycard' },
  { id: 'breaker0', pos: { x: 9.6, z: -2.2 }, label: 'Flip breaker A' },
  { id: 'breaker1', pos: { x: 9.6, z: 0 }, label: 'Flip breaker B' },
  { id: 'breaker2', pos: { x: 9.6, z: 2.2 }, label: 'Flip breaker C' },
  { id: 'freq', pos: { x: -9.6, z: 0 }, label: 'Tune frequency' },
  { id: 'doorPanel', pos: { x: 2.4, z: -9.6 }, label: 'Use security door panel' },
  { id: 'dispenser', pos: { x: 9.6, z: 8 }, label: 'Restock darts & lures' },
];

/** Patrol ring around the pillar used for simple navigation. */
export const WAYPOINTS: Vec2[] = [
  { x: -6.5, z: -6.5 }, { x: 0, z: -6.5 }, { x: 6.5, z: -6.5 }, { x: 6.5, z: 0 },
  { x: 6.5, z: 6.5 }, { x: 0, z: 6.5 }, { x: -6.5, z: 6.5 }, { x: -6.5, z: 0 },
];

export const FREQUENCIES = [88.4, 91.7, 96.2, 101.5, 107.9, 112.3];
export const BREAKER_LABELS = ['A', 'B', 'C'];
