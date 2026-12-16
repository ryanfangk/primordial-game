// Stage 1 — Kessler Annex, Sub-level B. Pure data shared by the sim and the renderer.
//
// The plan follows a common real research-building layout: a double-loaded corridor running east-west,
// lab modules on one side (about 10 m deep, as in typical 3.3 m x 10 m lab modules), support rooms on the
// other, a reception and airlock at the west end and a goods lift behind a blast door at the east end.
// Axes: +x east, +z south, north is -z. Units are metres.
import type { Box, HideSpot, Interactable, Vec2 } from '../state/simulation-state-types.ts';

export const H = 3.2;           // ceiling height
const T = 0.3, t = T / 2;       // wall thickness

export interface Room {
  id: string; name: string;
  minX: number; maxX: number; minZ: number; maxZ: number;
  /** Lit before / after power comes back (windows count as lit). */
  litBefore: boolean; litAfter: boolean;
  sunlit?: boolean;
  /** What the room is for, and the state K-6 left it in. Drives furnishing and damage. */
  purpose: string;
  condition: 'pristine' | 'used' | 'disturbed' | 'ravaged';
}

export const ROOMS: Room[] = [
  { id: 'atrium', name: 'Atrium', minX: -48, maxX: -28, minZ: -10, maxZ: 10, litBefore: true, litAfter: true, sunlit: true, purpose: 'Public entrance, visitor check-in and cafe', condition: 'pristine' },
  { id: 'corridor', name: 'Main Corridor', minX: -28, maxX: 28, minZ: -1.5, maxZ: 1.5, litBefore: false, litAfter: true, purpose: 'Spine joining every room', condition: 'used' },
  { id: 'security', name: 'Security Office', minX: -28, maxX: -18, minZ: -11.5, maxZ: -1.5, litBefore: true, litAfter: true, purpose: 'Guard post, camera monitors and armory', condition: 'disturbed' },
  { id: 'wetlab', name: 'Wet Lab A', minX: -18, maxX: -4, minZ: -11.5, maxZ: -1.5, litBefore: false, litAfter: true, purpose: 'Sample prep and sedative mixing', condition: 'ravaged' },
  { id: 'holding', name: 'Specimen Holding', minX: -4, maxX: 10, minZ: -11.5, maxZ: -1.5, litBefore: false, litAfter: false, purpose: 'Three specimen pens behind bars', condition: 'ravaged' },
  { id: 'server', name: 'Server Room', minX: 10, maxX: 20, minZ: -11.5, maxZ: -1.5, litBefore: false, litAfter: true, purpose: 'Facility systems and the containment lock', condition: 'used' },
  { id: 'office', name: "Director's Office", minX: 20, maxX: 28, minZ: -11.5, maxZ: -1.5, litBefore: false, litAfter: true, purpose: "Dr. Rostova's office", condition: 'disturbed' },
  { id: 'lockers', name: 'Locker Room', minX: -28, maxX: -18, minZ: 1.5, maxZ: 11.5, litBefore: true, litAfter: true, sunlit: true, purpose: 'Staff changing room', condition: 'pristine' },
  { id: 'cold', name: 'Cold Storage', minX: -18, maxX: -8, minZ: 1.5, maxZ: 11.5, litBefore: false, litAfter: false, purpose: 'Sample freezers', condition: 'ravaged' },
  { id: 'break', name: 'Break Room', minX: -8, maxX: 2, minZ: 1.5, maxZ: 11.5, litBefore: true, litAfter: true, sunlit: true, purpose: 'Staff kitchen', condition: 'used' },
  { id: 'electrical', name: 'Electrical', minX: 2, maxX: 14, minZ: 1.5, maxZ: 11.5, litBefore: false, litAfter: true, purpose: 'Building power', condition: 'used' },
  { id: 'decon', name: 'Decontamination', minX: 14, maxX: 28, minZ: 1.5, maxZ: 11.5, litBefore: false, litAfter: true, purpose: 'Sterilising specimens and staff', condition: 'disturbed' },
  { id: 'lift', name: 'Goods Lift', minX: 28, maxX: 34, minZ: -3, maxZ: 3, litBefore: false, litAfter: true, purpose: 'Goods lift: the way out', condition: 'pristine' },
];

export function roomAt(p: Vec2): Room | null {
  for (const r of ROOMS) if (p.x >= r.minX && p.x <= r.maxX && p.z >= r.minZ && p.z <= r.maxZ) return r;
  return null;
}
export const roomById = (id: string) => ROOMS.find((r) => r.id === id)!;
export const roomLit = (r: Room, power: boolean) => (power ? r.litAfter : r.litBefore);

// ---- Walls: axis-aligned segments with door openings (gap centre + width) ----
type Gap = { c: number; w: number };
const walls: Box[] = [];
let n = 0;
function hwall(z: number, x1: number, x2: number, gaps: Gap[] = [], id = 'w') {
  let a = x1 - t;
  for (const g of [...gaps].sort((p, q) => p.c - q.c)) {
    walls.push({ minX: a, maxX: g.c - g.w / 2, minZ: z - t, maxZ: z + t, height: H, id: `${id}${n++}` });
    a = g.c + g.w / 2;
  }
  walls.push({ minX: a, maxX: x2 + t, minZ: z - t, maxZ: z + t, height: H, id: `${id}${n++}` });
}
function vwall(x: number, z1: number, z2: number, gaps: Gap[] = [], id = 'w') {
  let a = z1 - t;
  for (const g of [...gaps].sort((p, q) => p.c - q.c)) {
    walls.push({ minX: x - t, maxX: x + t, minZ: a, maxZ: g.c - g.w / 2, height: H, id: `${id}${n++}` });
    a = g.c + g.w / 2;
  }
  walls.push({ minX: x - t, maxX: x + t, minZ: a, maxZ: z2 + t, height: H, id: `${id}${n++}` });
}

hwall(-11.5, -28, 28, [], 'outerN');
hwall(11.5, -28, 28, [], 'outerS');
hwall(-1.5, -28, 28, [{ c: -23, w: 1.6 }, { c: -11, w: 1.8 }, { c: 3, w: 1.8 }, { c: 15, w: 1.6 }, { c: 24, w: 1.6 }], 'corrN');
hwall(1.5, -28, 28, [{ c: -23, w: 1.6 }, { c: -13, w: 1.6 }, { c: -3, w: 2.4 }, { c: 8, w: 1.8 }, { c: 21, w: 1.8 }], 'corrS');
vwall(-18, -11.5, -1.5); vwall(-4, -11.5, -1.5, [{ c: -4.5, w: 1.6 }]); vwall(10, -11.5, -1.5); vwall(20, -11.5, -1.5);
vwall(-18, 1.5, 11.5, [{ c: 7, w: 1.6 }]); vwall(-8, 1.5, 11.5); vwall(2, 1.5, 11.5, [{ c: 8, w: 1.6 }]); vwall(14, 1.5, 11.5);
vwall(-28, -11.5, -1.5); vwall(-28, 1.5, 11.5);
vwall(-48, -10, 10, [], 'airlock'); hwall(-10, -48, -28, [], 'atriumN'); hwall(10, -48, -28, [], 'receptionS');
vwall(28, -11.5, -1.5); vwall(28, 1.5, 11.5);
hwall(-3, 28, 34); hwall(3, 28, 34); vwall(34, -3, 3, [], 'liftE');

export const WALLS: Box[] = walls;

/** Windows are openings in the render only (glass); collision keeps the wall solid. */
export interface WindowDef { wall: 'outerS' | 'receptionS'; z: number; minX: number; maxX: number; sill: number; head: number; }
export const WINDOWS: WindowDef[] = [
  { wall: 'receptionS', z: 10, minX: -47.2, maxX: -42.2, sill: 0.25, head: 3.0 },
  { wall: 'receptionS', z: 10, minX: -41.8, maxX: -36.8, sill: 0.25, head: 3.0 },
  { wall: 'receptionS', z: 10, minX: -36.4, maxX: -31.4, sill: 0.25, head: 3.0 },
  { wall: 'outerS', z: 11.5, minX: -27, maxX: -19, sill: 2.1, head: 2.85 },
  { wall: 'outerS', z: 11.5, minX: -7.2, maxX: -3.4, sill: 0.9, head: 2.7 },
  { wall: 'outerS', z: 11.5, minX: -2.6, maxX: 1.2, sill: 0.9, head: 2.7 },
];

// ---- Lockable doors (blocking boxes while closed) ----
export interface DoorDef { id: string; box: Box; axis: 'x' | 'z'; lock: 'keycard' | 'final'; label: string; }
export const DOORS: DoorDef[] = [
  { id: 'office', axis: 'x', lock: 'keycard', label: "Director's Office", box: { minX: 23.2, maxX: 24.8, minZ: -1.6, maxZ: -1.4, height: H - 0.9, id: 'door-office' } },
  { id: 'blast', axis: 'z', lock: 'final', label: 'Blast door', box: { minX: 27.85, maxX: 28.15, minZ: -1.5, maxZ: 1.5, height: H, id: 'door-blast' } },
];

// ---- Props: furniture that blocks movement. `kind` tells the renderer what to build. ----
export interface Prop { kind: string; box: Box; rot?: number; }
const P = (kind: string, minX: number, maxX: number, minZ: number, maxZ: number, height: number, rot?: number): Prop =>
  ({ kind, rot, box: { minX, maxX, minZ, maxZ, height, id: kind } });
export const PROPS: Prop[] = [
  // Atrium: front desk facing the entrance, cafe kiosk, planters, benches, sculpture plinth
  P('frontdesk', -40, -36, -6.4, -5.2, 1.1),
  P('kiosk', -34, -30.6, 6.6, 8.4, 1.1),
  P('cafetable', -38.6, -37.6, 6.9, 7.9, 0.75), P('cafetable', -40.8, -39.8, 4.4, 5.4, 0.75),
  P('planter', -46.6, -45.4, -8.8, -7.6, 1.6), P('planter', -46.6, -45.4, 7.6, 8.8, 1.6),
  P('planter', -31.2, -30, -8.8, -7.6, 1.6),
  P('bench', -44.5, -41.5, 2.6, 3.2, 0.48), P('bench', -44.5, -41.5, -3.2, -2.6, 0.48),
  P('plinth', -37.6, -35.4, -1.1, 1.1, 0.7),
  P('brochures', -46.9, -46.4, -4.6, -3.6, 1.4),
  P('supply', -28.75, -28.15, -9.4, -8.2, 1.9, -Math.PI / 2),
  // Security office
  P('secdesk', -26.2, -21.8, -11.2, -10.1, 0.8),
  P('armory', -18.85, -18.15, -9.2, -6.8, 2.0, -Math.PI / 2),
  P('filing', -27.85, -27.2, -6.2, -4, 1.3, Math.PI / 2),
  // Wet lab
  P('labbench', -15, -7, -8.6, -7.4, 0.95),
  P('labbench', -15, -7, -5.1, -3.9, 0.95),
  P('hood', -17.6, -14.2, -11.35, -10.5, 2.3),
  P('hood', -9.2, -5.6, -11.35, -10.5, 2.3),
  // Specimen holding: three pens along the north wall; the middle one is broken open.
  P('penwall', 0.92, 1.08, -11.35, -7.5, H),
  P('penwall', 4.92, 5.08, -11.35, -7.5, H),
  P('bars', -3.85, 0.92, -7.58, -7.42, H),
  P('bars', 5.08, 9.85, -7.58, -7.42, H),
  P('bentbars', 1.08, 1.5, -7.58, -7.42, H),
  P('bentbars', 4.5, 4.92, -7.58, -7.42, H),
  P('console', -3.3, -1.1, -2.4, -1.7, 1.05),
  P('crate', 8.6, 9.8, -2.95, -1.7, 1.1),
  // Server room
  P('rack', 11.6, 18.4, -10.6, -10.0, 2.1),
  P('rack', 11.6, 18.4, -7.9, -7.3, 2.1),
  P('rack', 11.6, 18.4, -5.2, -4.6, 2.1),
  P('tuner', 19.3, 19.85, -3.4, -2.4, 1.6, -Math.PI / 2),
  // Director's office
  P('execdesk', 23, 26, -9.6, -8.5, 0.78),
  P('bookshelf', 20.15, 20.6, -10.5, -6, 2.2, Math.PI / 2),
  P('couch', 26.8, 27.85, -6.2, -3, 0.8, -Math.PI / 2),
  // Locker room
  P('lockers', -27.85, -27.2, 3, 10, 2.0, Math.PI / 2),
  P('lockerbench', -24, -22.8, 4.5, 9.5, 0.45),
  P('case', -21, -19, 10.6, 11.35, 0.9),
  // Cold storage
  P('shelf', -17.85, -17.25, 3, 10.5, 2.0, Math.PI / 2),
  P('shelf', -16, -10.5, 5.7, 6.3, 2.0),
  P('freezer', -10.5, -8.15, 9.6, 11.35, 1.0),
  // Break room
  P('table', -6, -4.4, 5, 6.2, 0.75),
  P('table', -2, -0.4, 5, 6.2, 0.75),
  P('kitchen', -7.85, -7.2, 3, 9, 0.95, Math.PI / 2),
  P('vending', 0.95, 1.85, 1.65, 2.6, 1.9, -Math.PI / 2),
  // Electrical
  P('generator', 6, 10, 7, 10, 1.8),
  P('breakerpanel', 13.6, 13.85, 2.8, 7.2, 2.2, -Math.PI / 2),
  P('supply', 2.15, 2.75, 2.4, 3.6, 1.9, Math.PI / 2),
  P('maintlocker', 2.15, 2.75, 9.6, 10.6, 2.0, Math.PI / 2),
  // Decontamination
  P('deconframe', 17, 17.2, 3, 8, H),
  P('deconframe', 22, 22.2, 3, 8, H),
  P('gurney', 24.5, 26.5, 8.6, 9.4, 0.9),
  P('cabinet', 26.85, 27.85, 3, 7, 2.0, -Math.PI / 2),
  // Corridor
  P('cart', -15, -13.9, 0.75, 1.35, 0.95),
];

/** Boxes that block movement at floor level (closed doors included). */
export function collidables(doorsOpen: string[]): Box[] {
  const out = [...WALLS, ...PROPS.filter((p) => p.kind !== 'deconframe').map((p) => p.box)];
  for (const d of DOORS) if (!doorsOpen.includes(d.id)) out.push(d.box);
  return out;
}
/** Static geometry only (no doors): used to build the navigation graph. */
export const STATIC_BOXES: Box[] = collidables(DOORS.map((d) => d.id));

/** True if a point is somewhere a body may legally stand (inside some room). */
export function insidePlayable(p: Vec2): boolean { return roomAt(p) !== null; }

export const PLAYER_START: Vec2 = { x: -46, z: 0 };
export const PLAYER_START_YAW = -Math.PI / 2; // facing east, down the corridor
export const EXIT_X = 30;
export const CREATURE_SPAWNS: Vec2[] = [
  { x: -11, z: -6.25 }, { x: 3, z: -5 }, { x: 15, z: -6.25 }, { x: 6, z: 4.5 }, { x: 21, z: 6 }, { x: 18, z: 0 },
];

export const INTERACTABLES: Interactable[] = [
  { id: 'frontdesk', pos: { x: -38, z: -4.7 }, label: 'Talk to Nadia and check in', room: 'atrium' },
  { id: 'supply-reception', pos: { x: -29.3, z: -8.8 }, label: 'Restock from the equipment cabinet', room: 'atrium' },
  { id: 'lanyard', pos: { x: -16, z: 0.9 }, label: "Pick up the lanyard", room: 'corridor' },
  { id: 'keycard', pos: { x: -23.5, z: -10.3 }, label: 'Take the security keycard', room: 'security' },
  { id: 'tranq', pos: { x: -18.85, z: -8 }, label: 'Take the dart rifle', room: 'security' },
  { id: 'smg', pos: { x: -13.5, z: 9.3 }, label: 'Take the stun SMG', room: 'cold' },
  { id: 'flame', pos: { x: 26.3, z: 5 }, label: 'Take the thermal deterrent', room: 'decon' },
  { id: 'vial', pos: { x: -9, z: -8 }, label: 'Take the sample vial', room: 'wetlab' },
  { id: 'tag', pos: { x: 3, z: -10 }, label: "Take K-6's specimen tag", room: 'holding' },
  { id: 'polaroid', pos: { x: 24.6, z: -9.1 }, label: 'Take the photo', room: 'office' },
  { id: 'clipboard', pos: { x: -7.5, z: 6 }, label: 'Take the maintenance clipboard', room: 'break' },
  { id: 'dictaphone', pos: { x: -9.3, z: 10.4 }, label: 'Take the dictaphone', room: 'cold' },
  { id: 'breaker0', pos: { x: 13.3, z: 3.6 }, label: 'Flip breaker A', room: 'electrical' },
  { id: 'breaker1', pos: { x: 13.3, z: 5 }, label: 'Flip breaker B', room: 'electrical' },
  { id: 'breaker2', pos: { x: 13.3, z: 6.4 }, label: 'Flip breaker C', room: 'electrical' },
  { id: 'supply-electrical', pos: { x: 3.2, z: 3 }, label: 'Restock from the supply cabinet', room: 'electrical' },
  { id: 'tuner', pos: { x: 19, z: -2.9 }, label: 'Tune the containment lock', room: 'server' },
  { id: 'officeDoor', pos: { x: 24, z: -1 }, label: "Unlock the Director's Office", room: 'corridor' },
  { id: 'blastPanel', pos: { x: 27, z: -1.05 }, label: 'Use the blast door panel', room: 'corridor' },
];

export const HIDE_SPOTS: HideSpot[] = [
  { id: 'locker1', kind: 'locker', pos: { x: -27.55, z: 4.5 }, exit: { x: -26.6, z: 4.5 }, yaw: -Math.PI / 2, room: 'lockers' },
  { id: 'locker2', kind: 'locker', pos: { x: -27.55, z: 6.5 }, exit: { x: -26.6, z: 6.5 }, yaw: -Math.PI / 2, room: 'lockers' },
  { id: 'locker3', kind: 'locker', pos: { x: -27.55, z: 8.5 }, exit: { x: -26.6, z: 8.5 }, yaw: -Math.PI / 2, room: 'lockers' },
  { id: 'secdesk', kind: 'desk', pos: { x: -24.6, z: -10.6 }, exit: { x: -24.6, z: -9.4 }, yaw: Math.PI, room: 'security' },
  { id: 'labbench', kind: 'desk', pos: { x: -12, z: -8 }, exit: { x: -12, z: -6.25 }, yaw: Math.PI, room: 'wetlab' },
  { id: 'table', kind: 'desk', pos: { x: -5.2, z: 5.6 }, exit: { x: -5.2, z: 7 }, yaw: Math.PI, room: 'break' },
  { id: 'maintlocker', kind: 'locker', pos: { x: 2.45, z: 10.1 }, exit: { x: 3.4, z: 10.1 }, yaw: -Math.PI / 2, room: 'electrical' },
  { id: 'execdesk', kind: 'desk', pos: { x: 24, z: -9.1 }, exit: { x: 24, z: -7.8 }, yaw: Math.PI, room: 'office' },
];

export const FREQUENCIES = [88.4, 91.7, 96.2, 101.5, 107.9, 112.3];
export const BREAKER_LABELS = ['A', 'B', 'C'];

/** Hand-placed navigation points; the graph links every pair with a clear, body-wide line between them. */
export const NAV_POINTS: Vec2[] = [
  // corridor
  ...Array.from({ length: 19 }, (_, i) => ({ x: -27 + i * 3, z: 0 })),
  ...[-23, -13, -11, -3, 3, 8, 21, 24].map((x) => ({ x, z: 0 })),
  // atrium
  { x: -46, z: 0 }, { x: -42, z: 0 }, { x: -39, z: 0 }, { x: -33, z: 0 }, { x: -30, z: 0 }, { x: -42, z: -6 }, { x: -42, z: 6 },
  { x: -36, z: -3.5 }, { x: -36, z: 3.5 }, { x: -33, z: -6 }, { x: -36.5, z: 8.6 }, { x: -46, z: -5.5 }, { x: -46, z: 5.5 }, { x: -30, z: 4.5 },
  // door approaches (both sides)
  { x: -23, z: -2.7 }, { x: -23, z: 2.7 }, { x: -11, z: -2.7 }, { x: -13, z: 2.7 }, { x: 3, z: -2.7 }, { x: -3, z: 2.7 },
  { x: 15, z: -2.7 }, { x: 8, z: 2.7 }, { x: 24, z: -2.7 }, { x: 21, z: 2.7 },
  // security
  { x: -23, z: -6 }, { x: -25, z: -8.5 }, { x: -20, z: -4 },
  // wet lab
  { x: -16, z: -6.25 }, { x: -11, z: -6.25 }, { x: -6, z: -6.25 }, { x: -16, z: -9.5 }, { x: -11, z: -9.6 }, { x: -5.2, z: -9.2 }, { x: -5, z: -2.8 }, { x: -16, z: -2.8 },
  { x: -5, z: -4.5 }, { x: -2.8, z: -4.5 },
  // holding
  { x: -2.5, z: -5 }, { x: 3, z: -5 }, { x: 8.5, z: -5 }, { x: 3, z: -9.5 }, { x: 7.5, z: -3 },
  // server
  { x: 10.9, z: -3 }, { x: 15, z: -3 }, { x: 10.9, z: -6.25 }, { x: 15, z: -6.25 }, { x: 19.1, z: -6.25 }, { x: 10.9, z: -8.95 }, { x: 15, z: -8.95 }, { x: 19.1, z: -8.95 },
  // office
  { x: 24, z: -5 }, { x: 22, z: -7.5 }, { x: 27.2, z: -8.8 },
  // lockers
  { x: -23, z: 3.5 }, { x: -25.8, z: 3.6 }, { x: -25.8, z: 6.5 }, { x: -21, z: 6.5 }, { x: -21, z: 9.5 }, { x: -25.8, z: 10.5 }, { x: -19.2, z: 7 },
  // cold
  { x: -16.6, z: 7 }, { x: -15, z: 3.6 }, { x: -10, z: 3.6 }, { x: -9.2, z: 6 }, { x: -15, z: 8.5 }, { x: -10.5, z: 8.5 }, { x: -13, z: 10.3 },
  // break
  { x: -3, z: 3.5 }, { x: -6.5, z: 3.5 }, { x: -3, z: 8.5 }, { x: -6.3, z: 10.5 }, { x: 0.8, z: 10.3 }, { x: 1, z: 8 }, { x: -3.2, z: 5.6 },
  // electrical
  { x: 3, z: 8 }, { x: 8, z: 4.5 }, { x: 4, z: 5 }, { x: 12, z: 5 }, { x: 12, z: 10.5 }, { x: 4, z: 10.8 },
  // decon
  { x: 21, z: 4.5 }, { x: 15.5, z: 4.5 }, { x: 15.5, z: 9.5 }, { x: 19.5, z: 5.5 }, { x: 19.5, z: 10 }, { x: 24.5, z: 5.5 }, { x: 24.5, z: 10.5 }, { x: 19.5, z: 2.5 }, { x: 24.5, z: 2.5 },
  // lift
  { x: 30, z: 0 }, { x: 32.5, z: 0 },
];
