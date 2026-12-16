// Checks that every small item in the level rests on something: the floor, a furniture top or another
// item. It catches props that float in the air or sink into furniture, which the eye spots at once but
// a code review misses. The level builder records parts while it builds; the play-test fails on any issue.
import * as THREE from 'three';

interface AuditedItem { name: string; box: THREE.Box3; room: string }
const items: AuditedItem[] = [];
const surfaces: THREE.Box3[] = [];
let recording = false;
let room = '';
let depth = 0;
let current: AuditedItem | null = null;

/** Start or stop recording parts (only the level is audited, not the weapon or creature models). */
export function setPlacementRecording(on: boolean, roomId = '') { recording = on; room = roomId; }
export function setPlacementRoom(roomId: string) { room = roomId; }

/** Everything built between beginItem and endItem counts as one item that must rest on a surface. */
export function beginItem(name: string) {
  if (!recording) return;
  if (depth++ === 0) current = { name, box: new THREE.Box3(), room };
}
export function endItem() {
  if (!recording || depth === 0) return;
  if (--depth === 0 && current) { if (!current.box.isEmpty()) items.push(current); current = null; }
}
/** Called by the mesh builder for every part it adds, with the part's world-space bounds. */
export function recordPart(box: THREE.Box3) {
  if (!recording) return;
  if (current) current.box.union(box); else surfaces.push(box);
}

export interface PlacementIssue { item: string; room: string; at: string; problem: 'floating' | 'sunk' | 'in wall' | 'out of reach'; gap: number }

/** How far an item's bottom may sit from the surface under it, in metres. */
const TOUCH = 0.025;

/** Walls (and other solid boxes an item must not poke into), in the sim's box shape. */
export interface SolidBox { minX: number; maxX: number; minZ: number; maxZ: number; height?: number }
/** Where each pickup is drawn and where the player picks it up from; they must be close. */
const pickupSpots: { name: string; drawn: { x: number; z: number }; reach: { x: number; z: number } }[] = [];
export function recordPickupSpot(name: string, drawn: { x: number; z: number }, reach: { x: number; z: number }) {
  if (recording) pickupSpots.push({ name, drawn, reach });
}

export function runPlacementAudit(walls: SolidBox[] = []): PlacementIssue[] {
  const issues: PlacementIssue[] = [];
  const at = (b: THREE.Box3) => `x ${((b.min.x + b.max.x) / 2).toFixed(2)}, y ${b.min.y.toFixed(2)}, z ${((b.min.z + b.max.z) / 2).toFixed(2)}`;
  for (const it of items) {
    const b = it.box, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, bottom = b.min.y;
    const under = (s: THREE.Box3) => cx >= s.min.x - 0.01 && cx <= s.max.x + 0.01 && cz >= s.min.z - 0.01 && cz <= s.max.z + 0.01;
    // Sunk: the item's base is inside a piece of furniture (the furniture's top is well above it).
    const sunkInto = surfaces.find((s) => under(s) && s.min.y < bottom - 0.005 && s.max.y > bottom + TOUCH && s.max.y < b.max.y + 0.5 &&
      (s.max.x - s.min.x) > 0.15 && (s.max.z - s.min.z) > 0.15);
    if (sunkInto) { issues.push({ item: it.name, room: it.room, at: at(b), problem: 'sunk', gap: +(sunkInto.max.y - bottom).toFixed(3) }); continue; }
    if (bottom <= TOUCH) continue; // on the floor
    // Floating: nothing under the item's centre has its top at the item's base.
    const supports = [...surfaces, ...items.filter((o) => o !== it).map((o) => o.box)];
    let best = Infinity;
    for (const s of supports) if (under(s) && s.max.y <= bottom + TOUCH) best = Math.min(best, bottom - s.max.y);
    if (!(best <= TOUCH)) issues.push({ item: it.name, room: it.room, at: at(b), problem: 'floating', gap: +(Number.isFinite(best) ? best : bottom).toFixed(3) });
  }
  // In a wall: an item that pokes more than 3 cm into a wall.
  for (const it of items) {
    const b = it.box;
    for (const w of walls) {
      const ox = Math.min(b.max.x, w.maxX) - Math.max(b.min.x, w.minX), oz = Math.min(b.max.z, w.maxZ) - Math.max(b.min.z, w.minZ);
      if (ox > 0.03 && oz > 0.03 && b.min.y < (w.height ?? 99)) {
        issues.push({ item: it.name, room: it.room, at: at(b), problem: 'in wall', gap: +Math.min(ox, oz).toFixed(3) }); break;
      }
    }
  }
  // Out of reach: a pickup drawn far from the spot where the prompt to take it appears.
  for (const pk of pickupSpots) {
    const d = Math.hypot(pk.drawn.x - pk.reach.x, pk.drawn.z - pk.reach.z);
    if (d > 1.2) issues.push({ item: pk.name, room: '', at: `x ${pk.drawn.x.toFixed(2)}, z ${pk.drawn.z.toFixed(2)}`, problem: 'out of reach', gap: +d.toFixed(2) });
  }
  return issues;
}
export function placementCounts() { return { items: items.length, surfaces: surfaces.length }; }
