// Detailed procedural furniture. Every prop is written in its own frame: front faces local +z, y = 0 is the floor.
// `cond` decides how it looks: tidy, used, left in a hurry or wrecked.
import * as THREE from 'three';
import { beginItem, endItem } from './prop-placement-audit.ts';
import { Frame, type Palette } from './merged-mesh-builder.ts';

export type Cond = 'pristine' | 'used' | 'disturbed' | 'ravaged';
type R = () => number;
const wreck = (c: Cond) => c === 'ravaged';
const messy = (c: Cond) => c !== 'pristine';

// ---------------------------------------------------------------------------------------------- small items
export function mug(f: Frame, P: Palette, r: R, x: number, y: number, z: number, tipped = false) { beginItem('mug'); try { mugParts(f, P, r, x, y, z, tipped); } finally { endItem(); } }
function mugParts(f: Frame, P: Palette, r: R, x: number, y: number, z: number, tipped = false) {
  const col = [P.mugRed, P.mugBlue, P.ceramic, P.plasticYellow][Math.floor(r() * 4)];
  const m = tipped ? f.sub(x, y + 0.04, z, r() * 6, 0, Math.PI / 2) : f.sub(x, y, z, r() * 6);
  m.cyl(col, 0.042, 0.038, 0.1, 0, 0, 0, 14);
  m.box(col, 0.012, 0.05, 0.03, 0.05, 0.03, 0);
  if (!tipped) m.cyl(P.coffee, 0.037, 0.037, 0.003, 0, 0.085, 0, 12);
}
export function paperStack(f: Frame, P: Palette, r: R, x: number, y: number, z: number, n = 5, scatter = 0) { beginItem('paperStack'); try { paperStackParts(f, P, r, x, y, z, n, scatter); } finally { endItem(); } }
function paperStackParts(f: Frame, P: Palette, r: R, x: number, y: number, z: number, n = 5, scatter = 0) {
  for (let i = 0; i < n; i++) f.box(P.paper, 0.21, 0.004, 0.297, x + (r() - 0.5) * scatter, y + i * 0.004, z + (r() - 0.5) * scatter, (r() - 0.5) * (0.2 + scatter * 3));
}
export function monitor(f: Frame, P: Palette, x: number, y: number, z: number, ry = 0, on = true, broken = false) { beginItem('monitor'); try { monitorParts(f, P, x, y, z, ry, on, broken); } finally { endItem(); } }
function monitorParts(f: Frame, P: Palette, x: number, y: number, z: number, ry = 0, on = true, broken = false) {
  const m = f.sub(x, y, z, ry, broken ? 1.2 : 0, 0);
  m.box(P.darkMetal, 0.2, 0.02, 0.16, 0, 0, 0).box(P.darkMetal, 0.04, 0.22, 0.04, 0, 0.02, -0.03);
  m.box(P.black, 0.56, 0.34, 0.03, 0, 0.18, 0).box(on && !broken ? P.screenOn : P.screenOff, 0.52, 0.3, 0.005, 0, 0.2, 0.017);
}
export function keyboard(f: Frame, P: Palette, x: number, y: number, z: number, ry = 0) { beginItem('keyboard'); try { keyboardParts(f, P, x, y, z, ry); } finally { endItem(); } }
function keyboardParts(f: Frame, P: Palette, x: number, y: number, z: number, ry = 0) {
  f.box(P.black, 0.44, 0.02, 0.14, x, y, z, ry).box(P.plasticGrey, 0.06, 0.02, 0.1, x + 0.32, y, z, ry);
}
export function book(f: Frame, P: Palette, r: R, x: number, y: number, z: number, ry = 0) { beginItem('book'); try { bookParts(f, P, r, x, y, z, ry); } finally { endItem(); } }
function bookParts(f: Frame, P: Palette, r: R, x: number, y: number, z: number, ry = 0) {
  const c = [P.book1, P.book2, P.book3, P.book4][Math.floor(r() * 4)];
  f.box(c, 0.03 + r() * 0.03, 0.22 + r() * 0.06, 0.16 + r() * 0.05, x, y, z, ry);
}
export function plant(f: Frame, P: Palette, r: R, x: number, y: number, z: number, size = 1) { beginItem('plant'); try { plantParts(f, P, r, x, y, z, size); } finally { endItem(); } }
function plantParts(f: Frame, P: Palette, r: R, x: number, y: number, z: number, size = 1) {
  const p = f.sub(x, y, z);
  p.cyl(P.planter, 0.12 * size, 0.09 * size, 0.18 * size, 0, 0, 0, 12).cyl(P.soil, 0.11 * size, 0.11 * size, 0.01, 0, 0.17 * size, 0, 10);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r(), tilt = 0.4 + r() * 0.6;
    p.sub(0, 0.17 * size, 0, a, 0, tilt).box(i % 2 ? P.leaf : P.leafDark, 0.07 * size, 0.004, 0.32 * size, 0, 0, 0.14 * size);
  }
}
export function vialRack(f: Frame, P: Palette, r: R, x: number, y: number, z: number, cond: Cond) { beginItem('vialRack'); try { vialRackParts(f, P, r, x, y, z, cond); } finally { endItem(); } }
function vialRackParts(f: Frame, P: Palette, r: R, x: number, y: number, z: number, cond: Cond) {
  const k = f.sub(x, y, z, (r() - 0.5) * 0.3);
  k.box(P.plasticBlue, 0.3, 0.012, 0.1, 0, 0, 0).box(P.plasticBlue, 0.3, 0.012, 0.1, 0, 0.06, 0);
  k.box(P.plasticBlue, 0.01, 0.07, 0.1, -0.15, 0, 0).box(P.plasticBlue, 0.01, 0.07, 0.1, 0.15, 0, 0);
  for (let i = 0; i < 6; i++) {
    if (wreck(cond) && r() < 0.5) continue;
    const liquid = [P.liquidBlue, P.liquidAmber, P.liquidGreen][Math.floor(r() * 3)];
    k.cyl(P.glass, 0.012, 0.012, 0.11, -0.12 + i * 0.048, 0.005, 0, 8).cyl(liquid, 0.011, 0.011, 0.05 + r() * 0.04, -0.12 + i * 0.048, 0.006, 0, 8);
  }
}
export function beaker(f: Frame, P: Palette, r: R, x: number, y: number, z: number, tipped = false) { beginItem('beaker'); try { beakerParts(f, P, r, x, y, z, tipped); } finally { endItem(); } }
function beakerParts(f: Frame, P: Palette, r: R, x: number, y: number, z: number, tipped = false) {
  const liquid = [P.liquidBlue, P.liquidAmber, P.liquidGreen][Math.floor(r() * 3)];
  const b = tipped ? f.sub(x, y + 0.04, z, r() * 6, 0, Math.PI / 2) : f.sub(x, y, z);
  b.cyl(P.glass, 0.04, 0.04, 0.12, 0, 0, 0, 12);
  if (!tipped) b.cyl(liquid, 0.038, 0.038, 0.05 + r() * 0.05, 0, 0.002, 0, 12);
}
export function flask(f: Frame, P: Palette, r: R, x: number, y: number, z: number) { beginItem('flask'); try { flaskParts(f, P, r, x, y, z); } finally { endItem(); } }
function flaskParts(f: Frame, P: Palette, r: R, x: number, y: number, z: number) {
  const liquid = [P.liquidBlue, P.liquidAmber, P.liquidGreen][Math.floor(r() * 3)];
  f.cyl(P.glass, 0.015, 0.07, 0.12, x, y, z, 12).cyl(P.glass, 0.015, 0.015, 0.07, x, y + 0.12, z, 8).cyl(liquid, 0.035, 0.068, 0.05, x, y + 0.003, z, 12);
}
export function pipette(f: Frame, P: Palette, r: R, x: number, y: number, z: number) { beginItem('pipette'); try { pipetteParts(f, P, r, x, y, z); } finally { endItem(); } }
function pipetteParts(f: Frame, P: Palette, r: R, x: number, y: number, z: number) {
  const p = f.sub(x, y + 0.015, z, r() * 6, 0, Math.PI / 2);
  p.cyl(P.plasticGrey, 0.012, 0.014, 0.14, 0, 0, 0, 8).cyl(P.white, 0.004, 0.008, 0.07, 0, -0.07, 0, 6).cyl(P.plasticBlue, 0.016, 0.016, 0.02, 0, 0.13, 0, 8);
}
export function microscope(f: Frame, P: Palette, x: number, y: number, z: number, ry = 0) { beginItem('microscope'); try { microscopeParts(f, P, x, y, z, ry); } finally { endItem(); } }
function microscopeParts(f: Frame, P: Palette, x: number, y: number, z: number, ry = 0) {
  const m = f.sub(x, y, z, ry);
  m.box(P.white, 0.2, 0.03, 0.26, 0, 0, 0).box(P.white, 0.05, 0.28, 0.06, 0, 0.03, -0.09);
  m.box(P.white, 0.14, 0.015, 0.12, 0, 0.12, 0.02).sub(0, 0.3, -0.04, 0, -0.6, 0).cyl(P.black, 0.025, 0.025, 0.16, 0, 0, 0, 10);
  m.cyl(P.darkMetal, 0.018, 0.018, 0.06, 0, 0.2, 0.02, 8);
}
export function centrifuge(f: Frame, P: Palette, x: number, y: number, z: number) { beginItem('centrifuge'); try { centrifugeParts(f, P, x, y, z); } finally { endItem(); } }
function centrifugeParts(f: Frame, P: Palette, x: number, y: number, z: number) {
  f.box(P.white, 0.34, 0.24, 0.36, x, y, z).cyl(P.plasticGrey, 0.13, 0.13, 0.02, x, y + 0.24, z, 16).box(P.screenBlue, 0.1, 0.03, 0.005, x, y + 0.17, z + 0.18);
}
export function glassShards(f: Frame, P: Palette, r: R, x: number, y: number, z: number, n = 10, spread = 0.6) {
  for (let i = 0; i < n; i++) f.box(P.glass, 0.02 + r() * 0.05, 0.003, 0.02 + r() * 0.04, x + (r() - 0.5) * spread, y, z + (r() - 0.5) * spread, r() * 6);
}
export function bin(f: Frame, P: Palette, r: R, x: number, z: number, tipped = false) { beginItem('bin'); try { binParts(f, P, r, x, z, tipped); } finally { endItem(); } }
function binParts(f: Frame, P: Palette, r: R, x: number, z: number, tipped = false) {
  const b = tipped ? f.sub(x, 0.15, z, r() * 6, 0, Math.PI / 2) : f.sub(x, 0, z);
  b.cyl(P.plasticGrey, 0.15, 0.12, 0.38, 0, tipped ? -0.19 : 0, 0, 14);
  if (tipped) for (let i = 0; i < 4; i++) f.box(P.paper, 0.1, 0.03, 0.08, x + (r() - 0.5) * 0.8, 0, z + (r() - 0.5) * 0.8, r() * 6);
}
export function chair(f: Frame, P: Palette, r: R, x: number, z: number, ry: number, cond: Cond, kind: 'office' | 'plastic' | 'stool' = 'office') { beginItem('chair'); try { chairParts(f, P, r, x, z, ry, cond, kind); } finally { endItem(); } }
function chairParts(f: Frame, P: Palette, r: R, x: number, z: number, ry: number, cond: Cond, kind: 'office' | 'plastic' | 'stool' = 'office') {
  const tipped = cond === 'ravaged' ? r() < 0.6 : cond === 'disturbed' ? r() < 0.35 : false;
  // a tipped chair lies on its side; the pivot height is what puts its widest part on the floor
  const lie = kind === 'stool' ? 0.22 : 0.25;
  const c = tipped ? f.sub(x, lie, z, ry + r(), Math.PI / 2 * (r() < 0.5 ? 1 : -1), 0) : f.sub(x, 0, z, ry + (messy(cond) ? (r() - 0.5) * 0.8 : 0));
  const yo = tipped ? -lie : 0;
  if (kind === 'stool') {
    c.cyl(P.steel, 0.02, 0.02, 0.62, 0, yo, 0, 8).cyl(P.black, 0.2, 0.2, 0.04, 0, yo + 0.62, 0, 14).cyl(P.steel, 0.22, 0.22, 0.02, 0, yo, 0, 14);
    return;
  }
  if (kind === 'office') {
    // five-star base on casters, so the chair stands on the floor
    for (let i = 0; i < 5; i++) c.sub(0, yo, 0, (i / 5) * Math.PI * 2).box(P.black, 0.04, 0.03, 0.3, 0, 0.04, 0.15).cyl(P.black, 0.022, 0.022, 0.04, 0, 0, 0.28, 8);
    c.cyl(P.darkMetal, 0.025, 0.025, 0.4, 0, yo + 0.05, 0, 8).box(P.fabricGrey, 0.48, 0.08, 0.46, 0, yo + 0.44, 0).box(P.fabricGrey, 0.46, 0.5, 0.07, 0, yo + 0.55, -0.22, 0, -0.1, 0);
    c.box(P.black, 0.04, 0.2, 0.3, -0.26, yo + 0.5, 0).box(P.black, 0.04, 0.2, 0.3, 0.26, yo + 0.5, 0);
  } else {
    for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) c.cyl(P.steel, 0.012, 0.012, 0.45, lx, yo, lz, 6);
    c.box(P.plasticBlue, 0.44, 0.03, 0.44, 0, yo + 0.45, 0).box(P.plasticBlue, 0.44, 0.38, 0.03, 0, yo + 0.48, -0.21, 0, -0.12, 0);
  }
}
export function fireExtinguisher(f: Frame, P: Palette, x: number, y: number, z: number, ry: number) {
  const e = f.sub(x, y, z, ry);
  e.box(P.darkMetal, 0.2, 0.04, 0.05, 0, 0.5, -0.04).cyl(P.fireRed, 0.07, 0.07, 0.48, 0, 0.05, 0.04, 14).cyl(P.black, 0.025, 0.035, 0.06, 0, 0.53, 0.04, 8);
  e.box(P.black, 0.12, 0.015, 0.02, 0.04, 0.6, 0.04).rod(P.black, 0.01, 0.2, 0.06, 0.45, 0.1);
}
export function wallClock(f: Frame, P: Palette, x: number, y: number, z: number, ry: number) {
  const c = f.sub(x, y, z, ry, Math.PI / 2, 0);
  c.cyl(P.black, 0.16, 0.16, 0.04, 0, 0, 0, 24).cyl(P.white, 0.145, 0.145, 0.01, 0, 0.04, 0, 24);
  c.box(P.black, 0.008, 0.002, 0.1, 0, 0.05, -0.04).box(P.black, 0.008, 0.002, 0.07, 0.02, 0.051, 0.02, 1.2);
}

// ---------------------------------------------------------------------------------------------- people (remains)
/** What K-6 left of someone. `outfit` picks the clothes. Written to be grim, not gratuitous. */
export function remains(f: Frame, P: Palette, r: R, x: number, z: number, ry: number, outfit: 'labcoat' | 'uniform' | 'scrubs') { beginItem('remains'); try { remainsParts(f, P, r, x, z, ry, outfit); } finally { endItem(); } }
function remainsParts(f: Frame, P: Palette, r: R, x: number, z: number, ry: number, outfit: 'labcoat' | 'uniform' | 'scrubs') {
  const cloth = outfit === 'labcoat' ? P.labcoat : outfit === 'uniform' ? P.uniform : P.scrubs;
  const trousers = outfit === 'uniform' ? P.uniform : P.fabricGrey;
  const b = f.sub(x, 0, z, ry);
  // A limb segment lying on the floor from joint a to joint b (local x/z), with a ball at b to close the joint.
  const limb = (mat: THREE.Material, rad: number, a: [number, number], c: [number, number], joint = true) => {
    const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz);
    b.rod(mat, rad, len, (a[0] + c[0]) / 2, rad, (a[1] + c[1]) / 2, Math.atan2(-dz, dx), 10);
    if (joint) b.ball(mat, rad * 2.1, rad * 2.1, rad * 2.1, c[0], rad, c[1]);
  };
  // Face down, head toward -z, slumped to one side. Every part meets the next at a joint.
  // torso and coat
  b.ball(cloth, 0.4, 0.2, 0.62, 0, 0.1, -0.08).ball(cloth, 0.42, 0.12, 0.34, 0, 0.07, 0.2); // chest, coat over the hips
  b.ball(P.bloodDry, 0.28, 0.06, 0.36, 0.05, 0.17, -0.02).ball(P.flesh, 0.14, 0.05, 0.16, 0.08, 0.19, -0.05); // torn back
  // neck and head, turned to the side and resting on one cheek
  b.ball(P.skinTone, 0.11, 0.1, 0.14, 0.02, 0.09, -0.42);
  b.ball(P.skinTone, 0.17, 0.17, 0.21, 0.05, 0.1, -0.56).ball(P.hair, 0.18, 0.12, 0.18, 0.06, 0.15, -0.58);
  // left arm reaching forward, bent at the elbow
  b.ball(cloth, 0.13, 0.13, 0.13, -0.2, 0.065, -0.3);
  limb(cloth, 0.05, [-0.2, -0.3], [-0.42, -0.5]);
  limb(cloth, 0.045, [-0.42, -0.5], [-0.5, -0.78], false);
  b.ball(P.skinTone, 0.07, 0.04, 0.1, -0.52, 0.03, -0.86); // hand, palm down
  // right arm torn off below the shoulder: a short, bloody stump
  b.ball(cloth, 0.13, 0.13, 0.13, 0.2, 0.065, -0.28);
  limb(cloth, 0.05, [0.2, -0.28], [0.36, -0.18], false);
  b.ball(P.flesh, 0.11, 0.1, 0.11, 0.37, 0.05, -0.17).ball(P.bloodDry, 0.13, 0.03, 0.13, 0.38, 0.015, -0.16);
  // legs: one straight, one drawn up at the knee
  limb(trousers, 0.065, [-0.1, 0.3], [-0.16, 0.72]);
  limb(trousers, 0.055, [-0.16, 0.72], [-0.12, 1.12], false);
  limb(trousers, 0.065, [0.1, 0.3], [0.36, 0.62]);
  limb(trousers, 0.055, [0.36, 0.62], [0.3, 1.02], false);
  b.box(P.black, 0.1, 0.09, 0.25, -0.12, 0, 1.2).box(P.black, 0.1, 0.09, 0.25, 0.29, 0, 1.1, -0.15); // shoes
  // the torn forearm, dragged a short way off, still in its sleeve
  const arm = f.sub(x + Math.cos(ry) * 0.95, 0, z - Math.sin(ry) * 0.95, ry + 1.9);
  arm.rod(cloth, 0.045, 0.34, 0, 0.045, 0, 0, 10).ball(P.flesh, 0.1, 0.09, 0.1, 0.18, 0.045, 0).ball(P.skinTone, 0.07, 0.04, 0.1, -0.22, 0.02, 0);
  // scattered personal things
  f.box(P.white, 0.06, 0.01, 0.09, x + (r() - 0.5) * 2, 0.005, z + (r() - 0.5) * 2, r() * 6);
  if (outfit === 'labcoat') glassShards(f, P, r, x + 0.6, 0.003, z + 0.3, 8, 0.8);
}

// ---------------------------------------------------------------------------------------------- furniture (blocking props)
/** Build a prop that matches a sim PROP box. w/d are in the prop's own frame. */
export function buildProp(f: Frame, P: Palette, r: R, kind: string, w: number, d: number, h: number, cond: Cond) {
  const top = (y: number) => f.sub(0, y, 0);
  switch (kind) {
    case 'frontdesk': {
      // curved-looking reception desk: low inner work top, high front counter with a wood fascia
      f.box(P.woodLight, w, h, 0.12, 0, 0, d / 2 - 0.06).box(P.laminate, w + 0.1, 0.04, 0.42, 0, h, d / 2 - 0.15);
      f.box(P.offWhite, w, 0.75, d - 0.12, 0, 0, -0.06).box(P.laminate, w - 0.1, 0.03, d - 0.2, 0, 0.75, -0.1);
      f.box(P.brass, w - 0.6, 0.05, 0.01, 0, h - 0.25, d / 2 + 0.005);
      const t = top(0.78);
      monitor(t, P, -0.9, 0, -0.25, 0, true); keyboard(t, P, -0.9, 0, 0.05); monitor(t, P, 0.8, 0, -0.25, 0.2, true);
      mug(t, P, r, 0.2, 0, -0.1); paperStack(t, P, r, 0.5, 0, 0, 4, 0.1);
      // the visitor counter is the raised strip at the front (+z) of the desk
      const c = f.sub(0, h + 0.04, d / 2 - 0.15);
      c.box(P.paper, 0.3, 0.01, 0.4, 0.1, 0, -0.02, 0.1).box(P.black, 0.01, 0.01, 0.2, 0.16, 0.01, -0.02, 0.4); // visitor log + pen
      c.box(P.ceramic, 0.1, 0.12, 0.1, 1.4, 0, -0.05).box(P.plasticYellow, 0.08, 0.002, 0.08, -0.4, 0, -0.05); // pen pot, sticky note
      plant(c, P, r, -1.6, 0, -0.1, 0.8); c.box(P.brass, 0.1, 0.06, 0.1, 0.7, 0, -0.1).cyl(P.steel, 0.03, 0.03, 0.03, 0.7, 0.06, -0.1, 10); // bell
      chair(f, P, r, -0.9, -d / 2 - 0.4, Math.PI, cond); chair(f, P, r, 0.8, -d / 2 - 0.4, Math.PI + 0.3, cond); // behind the desk
      break;
    }
    case 'kiosk': {
      f.box(P.woodDark, w, h, d, 0, 0, 0).box(P.laminate, w + 0.1, 0.05, d + 0.1, 0, h, 0);
      const t = top(h + 0.05);
      t.box(P.steel, 0.45, 0.5, 0.4, -1, 0, -0.3).box(P.black, 0.3, 0.06, 0.05, -1, 0.2, -0.08).cyl(P.steel, 0.02, 0.02, 0.05, -1, 0.1, -0.05, 8); // espresso machine
      for (let i = 0; i < 6; i++) mug(t, P, r, -0.5 + (i % 3) * 0.1, Math.floor(i / 3) * 0.1, -0.35);
      t.box(P.glass, 0.8, 0.35, 0.5, 0.6, 0, 0); for (let i = 0; i < 5; i++) t.ball(P.cardboard, 0.12, 0.06, 0.12, 0.35 + i * 0.12, 0.05, 0); // pastry case with muffins
      t.box(P.screenBlue, 0.5, 0.3, 0.02, 0, 0.9, -d / 2 + 0.2).box(P.black, 0.03, 0.9, 0.03, 0, 0, -d / 2 + 0.2);
      f.box(P.plasticGreen, 0.02, 0.4, 0.8, w / 2 + 0.01, 0.3, 0); // menu board
      break;
    }
    case 'cafetable': {
      f.cyl(P.steel, 0.04, 0.04, h, 0, 0, 0, 10).cyl(P.steel, 0.3, 0.3, 0.02, 0, 0, 0, 16).cyl(P.laminate, 0.45, 0.45, 0.03, 0, h - 0.03, 0, 24);
      mug(top(h), P, r, -0.12, 0, 0.05); if (r() < 0.6) mug(top(h), P, r, 0.15, 0, -0.1);
      f.box(P.paper, 0.1, 0.003, 0.15, 0.05, h, 0.15, 0.4);
      for (let i = 0; i < 3; i++) chair(f, P, r, Math.cos(i * 2.1) * 0.75, Math.sin(i * 2.1) * 0.75, -i * 2.1 - Math.PI / 2, cond, 'plastic');
      break;
    }
    case 'planter': {
      f.box(P.planter, w, 0.6, d, 0, 0, 0).box(P.soil, w - 0.1, 0.02, d - 0.1, 0, 0.6, 0);
      // a small tree: trunk and layered canopy
      f.cyl(P.woodDark, 0.05, 0.08, 1.6, 0, 0.6, 0, 8);
      for (let i = 0; i < 14; i++) f.sub(0, 1.5 + r() * 1.0, 0, r() * 6, r() - 0.5, r() - 0.5).ball(i % 2 ? P.leaf : P.leafDark, 0.6, 0.35, 0.6, (r() - 0.5) * 0.8, 0, (r() - 0.5) * 0.8);
      for (let i = 0; i < 8; i++) f.sub(0, 0.62, 0, r() * 6, 0, 0.8).box(P.leaf, 0.05, 0.004, 0.4, 0, 0, 0.25);
      break;
    }
    case 'bench': {
      for (let i = 0; i < 5; i++) f.box(P.woodLight, w, 0.04, 0.1, 0, h - 0.04, -d / 2 + 0.06 + i * 0.12);
      f.box(P.darkMetal, 0.06, h - 0.04, d - 0.05, -w / 2 + 0.2, 0, 0).box(P.darkMetal, 0.06, h - 0.04, d - 0.05, w / 2 - 0.2, 0, 0);
      if (r() < 0.5) f.box(P.paper, 0.2, 0.01, 0.28, (r() - 0.5) * w * 0.6, h, 0, r()); // a newspaper
      break;
    }
    case 'plinth': {
      f.box(P.offWhite, w, h, d, 0, 0, 0).box(P.brass, 0.6, 0.12, 0.01, 0, 0.4, d / 2 + 0.005);
      // a skull cast of an extinct herbivore on the plinth
      const s = top(h);
      s.ball(P.bone, 0.5, 0.35, 0.8, 0, 0.25, 0).ball(P.bone, 0.3, 0.2, 0.4, 0, 0.18, 0.45).ball(P.black, 0.12, 0.12, 0.08, 0.18, 0.3, 0.1).ball(P.black, 0.12, 0.12, 0.08, -0.18, 0.3, 0.1);
      for (let i = 0; i < 6; i++) s.cyl(P.bone, 0.006, 0.015, 0.06, -0.12 + i * 0.05, 0.08, 0.6, 6, Math.PI);
      break;
    }
    case 'brochures': {
      f.box(P.woodDark, w, h, d, 0, 0, 0);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) f.box([P.plasticBlue, P.plasticGreen, P.plasticYellow, P.paper][i], 0.06, 0.25, 0.18, w / 2 + 0.01, 0.5 + i * 0.22, -0.2 + j * 0.4, 0, 0, -0.15);
      break;
    }
    case 'supply': {
      f.box(P.darkMetal, w, h, d, 0, 0, 0).box(P.steel, w - 0.06, h - 0.1, 0.02, 0, 0.05, d / 2);
      f.box(P.plasticGreen, w * 0.3, 0.2, 0.01, 0, 1.5, d / 2 + 0.015).box(P.black, 0.03, 0.2, 0.04, w / 2 - 0.08, 0.9, d / 2 + 0.02);
      f.box(P.white, w * 0.5, 0.06, 0.005, 0, 1.6, d / 2 + 0.02);
      break;
    }
    case 'secdesk': {
      f.box(P.darkMetal, w, 0.04, d, 0, h - 0.04, 0).box(P.darkMetal, 0.05, h - 0.04, d - 0.1, -w / 2 + 0.05, 0, 0).box(P.darkMetal, 0.05, h - 0.04, d - 0.1, w / 2 - 0.05, 0, 0);
      f.box(P.darkMetal, w - 0.1, 0.6, 0.03, 0, 0.15, -d / 2 + 0.05);
      const t = top(h);
      for (let i = 0; i < 4; i++) monitor(t, P, -1.5 + i * 1.0, 0, -0.25, (i - 1.5) * 0.12, true, cond === 'ravaged' && i === 2);
      t.box(P.black, 1.2, 0.6, 0.04, 0, 0.75, -0.48); t.box(P.screenOn, 1.12, 0.52, 0.005, 0, 0.79, -0.455); // camera wall
      keyboard(t, P, -0.5, 0, 0.15); mug(t, P, r, 0.6, 0, 0.2, messy(cond));
      t.box(P.black, 0.08, 0.2, 0.05, 1.2, 0, 0.1).cyl(P.black, 0.006, 0.006, 0.12, 1.22, 0.2, 0.1, 6); // radio with antenna
      paperStack(t, P, r, 0.2, 0, 0.1, 6, messy(cond) ? 0.4 : 0.05);
      chair(f, P, r, -0.5, 0.65, Math.PI, cond); chair(f, P, r, 0.9, 0.7, Math.PI, cond);
      break;
    }
    case 'armory': {
      f.box(P.darkMetal, w, h, d, 0, 0, 0);
      // doors swung open, the rifle rack inside (the rifle itself is a pickup)
      f.box(P.steel, 0.03, h - 0.1, d / 2, -w / 2 - 0.3, 0.05, d / 2 + 0.25, 1.2);
      f.box(P.black, w - 0.1, 0.05, 0.05, 0, 1.2, d / 2 - 0.05).box(P.black, w - 0.1, 0.05, 0.05, 0, 0.5, d / 2 - 0.05);
      for (let i = 0; i < 3; i++) f.box(P.plasticGreen, 0.25, 0.15, 0.12, -0.5 + i * 0.35, 0.05, d / 2 - 0.2); // dart crates
      f.box(P.steel, w - 0.1, 0.03, 0.32, 0, 1.12, d / 2 + 0.16); // pull-out shelf the dart rifle lies on
      f.box(P.hazard, w, 0.05, 0.005, 0, h - 0.2, d / 2 + 0.003);
      break;
    }
    case 'filing': {
      f.box(P.plasticGrey, w, h, d, 0, 0, 0);
      for (let i = 0; i < 4; i++) f.box(P.steel, w - 0.04, 0.02, 0.02, 0, 0.25 + i * 0.3, d / 2 + 0.01);
      if (messy(cond)) { f.box(P.plasticGrey, w - 0.06, 0.28, 0.45, 0, 0.62, d / 2 + 0.2); paperStack(f, P, r, 0, 0.005, d / 2 + 0.7, 8, 0.8); }
      plant(top(h), P, r, 0, 0, 0, 0.7);
      break;
    }
    case 'labbench': {
      f.box(P.offWhite, w, h - 0.04, d, 0, 0, 0).box(P.black, w + 0.04, 0.04, d + 0.04, 0, h - 0.04, 0);
      for (let i = 0; i < Math.floor(w / 0.6); i++) f.box(P.steel, 0.12, 0.015, 0.015, -w / 2 + 0.3 + i * 0.6, h - 0.25, d / 2 + 0.01);
      // centre shelf with reagent bottles
      f.box(P.steel, w - 0.2, 0.02, 0.25, 0, h + 0.45, 0).box(P.steel, 0.03, 0.45, 0.03, -w / 2 + 0.15, h, 0).box(P.steel, 0.03, 0.45, 0.03, w / 2 - 0.15, h, 0);
      const t = top(h);
      for (let i = 0; i < 10; i++) {
        if (wreck(cond) && r() < 0.5) continue;
        t.cyl([P.liquidAmber, P.glass, P.plasticBlue][i % 3], 0.03, 0.03, 0.14, -w / 2 + 0.4 + i * (w - 0.8) / 9, 0.47, 0, 10);
      }
      for (let side = -1; side <= 1; side += 2) {
        const z = side * (d / 2 - 0.2);
        vialRack(t, P, r, -w / 2 + 0.6, 0, z, cond); microscope(t, P, -w / 2 + 1.5, 0, z, side < 0 ? Math.PI : 0);
        centrifuge(t, P, w / 2 - 0.6, 0, z); paperStack(t, P, r, 0.3, 0, z, 3, wreck(cond) ? 0.4 : 0.05);
        for (let i = 0; i < 4; i++) beaker(t, P, r, -0.6 + i * 0.25, 0, z, wreck(cond) && r() < 0.6);
        for (let i = 0; i < 3; i++) pipette(t, P, r, 1 + i * 0.12, 0, z + (r() - 0.5) * 0.1);
        flask(t, P, r, -0.9, 0, z + 0.05);
        if (wreck(cond)) glassShards(t, P, r, 0, 0.001, z, 12, 1.2);
      }
      if (wreck(cond)) { glassShards(f, P, r, 0, 0.002, d / 2 + 0.6, 20, 2.5); for (let i = 0; i < 3; i++) beaker(f, P, r, (r() - 0.5) * 3, 0, d / 2 + 0.5 + r() * 0.5, true); }
      for (let i = 0; i < 3; i++) chair(f, P, r, -w / 3 + i * w / 3, d / 2 + 0.45, Math.PI, cond, 'stool');
      break;
    }
    case 'hood': {
      f.box(P.offWhite, w, 0.9, d, 0, 0, 0).box(P.black, w, 0.03, d, 0, 0.9, 0);
      f.box(P.offWhite, w, 0.5, d, 0, h - 0.5, 0).box(P.offWhite, 0.05, h - 1.4, d, -w / 2 + 0.025, 0.9, 0).box(P.offWhite, 0.05, h - 1.4, d, w / 2 - 0.025, 0.9, 0);
      if (!wreck(cond)) f.box(P.glass, w - 0.1, 0.6, 0.01, 0, 1.2, d / 2 - 0.02);
      else glassShards(f, P, r, 0, 0.002, d / 2 + 0.4, 25, 1.5);
      f.box(P.lampPanel, w - 0.3, 0.02, 0.2, 0, h - 0.52, 0);
      for (let i = 0; i < 4; i++) flask(top(0.93), P, r, -w / 2 + 0.5 + i * 0.7, 0, 0);
      f.box(P.screenBlue, 0.15, 0.08, 0.005, w / 2 - 0.2, h - 0.35, d / 2 + 0.003);
      break;
    }
    case 'penwall': f.box(P.darkMetal, w, h, d, 0, 0, 0); break;
    case 'bars': case 'bentbars': {
      const along = Math.max(w, d), n = Math.floor(along / 0.14);
      const lx = w > d;
      f.box(P.darkMetal, lx ? w : 0.12, 0.1, lx ? 0.12 : d, 0, h - 0.1, 0).box(P.darkMetal, lx ? w : 0.12, 0.1, lx ? 0.12 : d, 0, 0, 0);
      for (let i = 0; i <= n; i++) {
        const o = -along / 2 + (i / n) * along;
        const bend = kind === 'bentbars' ? (r() - 0.2) * 0.9 : 0;
        f.sub(lx ? o : 0, 0.1, lx ? 0 : o, 0, lx ? bend : 0, lx ? 0 : bend).cyl(P.steel, 0.02, 0.02, h - 0.2, 0, 0, 0, 6);
      }
      break;
    }
    case 'console': {
      f.box(P.darkMetal, w, h, d, 0, 0, 0).box(P.black, w - 0.1, 0.02, d - 0.1, 0, h, 0);
      monitor(top(h + 0.02), P, 0, wreck(cond) ? 0.075 : 0, -0.1, 0, true, wreck(cond));
      for (let i = 0; i < 8; i++) f.box([P.ledGreen, P.ledRed, P.ledAmber][i % 3] as THREE.Material, 0.02, 0.01, 0.02, -0.8 + i * 0.2, h + 0.01, 0.2);
      f.box(P.plasticRed, 0.15, 0.04, 0.15, 0.8, h, 0.15); // feeding bell button
      break;
    }
    case 'crate': {
      f.box(P.woodLight, w, h, d, 0, 0, 0);
      for (const y of [0.1, h - 0.15]) f.box(P.woodDark, w + 0.02, 0.08, d + 0.02, 0, y, 0);
      f.box(P.paper, 0.3, 0.2, 0.005, 0, h / 2, d / 2 + 0.012);
      break;
    }
    case 'rack': {
      f.box(P.black, w, h, d, 0, 0, 0);
      const n = Math.floor(w / 0.62);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.31 + i * 0.62;
        for (let u = 0; u < 12; u++) {
          f.box(P.darkMetal, 0.56, 0.12, 0.01, x, 0.15 + u * 0.15, d / 2 + 0.005);
          f.box([P.ledGreen, P.ledGreen, P.ledAmber, P.ledGreen][(i + u) % 4] as THREE.Material, 0.015, 0.015, 0.01, x - 0.2, 0.2 + u * 0.15, d / 2 + 0.012);
          f.box(P.ledGreen as THREE.Material, 0.015, 0.015, 0.01, x - 0.17, 0.2 + u * 0.15, d / 2 + 0.012);
        }
      }
      f.box(P.plasticYellow, w, 0.05, 0.3, 0, h + 0.3, 0); // cable tray
      for (let i = 0; i < 8; i++) f.rod([P.plasticBlue, P.plasticYellow, P.plasticRed][i % 3], 0.008, 0.6, -w / 2 + i * 0.8, h + 0.36, (r() - 0.5) * 0.2, Math.PI / 2);
      break;
    }
    case 'tuner': {
      f.box(P.darkMetal, w, h, d, 0, 0, 0).box(P.black, w - 0.1, 0.5, 0.02, 0, 0.9, d / 2);
      f.cyl(P.steel, 0.06, 0.06, 0.04, 0.25, 0.65, d / 2 + 0.02, 16, Math.PI / 2);
      break;
    }
    case 'execdesk': {
      f.box(P.woodDark, w, 0.05, d, 0, h - 0.05, 0).box(P.woodDark, 0.5, h - 0.05, d - 0.05, -w / 2 + 0.25, 0, 0).box(P.woodDark, 0.05, h - 0.05, d - 0.05, w / 2 - 0.03, 0, 0);
      f.box(P.woodDark, w - 0.5, 0.5, 0.03, 0.25, 0.25, -d / 2 + 0.03);
      const t = top(h);
      monitor(t, P, 0.4, 0, -0.25, -0.2, false); keyboard(t, P, 0.4, 0, 0.1, -0.1);
      t.box(P.leather, 0.6, 0.005, 0.4, -0.3, 0, 0.05); // desk pad
      paperStack(t, P, r, -0.7, 0, -0.1, 7, messy(cond) ? 0.5 : 0.04);
      t.box(P.brass, 0.15, 0.2, 0.02, -1.2, 0, -0.3, 0.3); // photo frame
      mug(t, P, r, 1.1, 0, 0.1); t.cyl(P.brass, 0.09, 0.12, 0.02, -1.2, 0, 0.15, 14).cyl(P.brass, 0.01, 0.01, 0.35, -1.2, 0.02, 0.15, 6); // lamp
      t.ball(P.lampDim, 0.18, 0.12, 0.18, -1.2, 0.4, 0.15);
      chair(f, P, r, 0, -0.75, 0, cond);
      break;
    }
    case 'bookshelf': {
      f.box(P.woodDark, w, h, 0.02, 0, 0, -d / 2 + 0.01) // back
        .box(P.woodDark, 0.03, h, d, -w / 2 + 0.015, 0, 0).box(P.woodDark, 0.03, h, d, w / 2 - 0.015, 0, 0) // sides
        .box(P.woodDark, w, 0.03, d, 0, h - 0.03, 0); // top
      for (let s = 0; s < 5; s++) {
        const y = 0.08 + s * 0.42;
        f.box(P.woodLight, w - 0.06, 0.02, d - 0.04, 0, y, 0.02);
        let x = -w / 2 + 0.06;
        while (x < w / 2 - 0.1) {
          const fall = messy(cond) && r() < 0.06;
          if (fall) { book(f, P, r, (r() - 0.5) * 1.5, 0.02, d / 2 + 0.3 + r() * 0.6, r() * 6); x += 0.08; continue; }
          book(f, P, r, x, y + 0.02, 0.03, 0); x += 0.045 + r() * 0.02;
        }
      }
      break;
    }
    case 'couch': {
      f.box(P.fabricMustard, w, 0.42, d, 0, 0, 0).box(P.fabricMustard, w, 0.45, 0.2, 0, 0.42, -d / 2 + 0.1);
      f.box(P.fabricMustard, 0.18, 0.25, d, -w / 2 + 0.09, 0.42, 0).box(P.fabricMustard, 0.18, 0.25, d, w / 2 - 0.09, 0.42, 0);
      f.box(P.fabricBlue, 0.4, 0.35, 0.12, -w / 4, 0.45, -d / 2 + 0.28, 0.2, -0.3, 0);
      break;
    }
    case 'lockers': {
      const n = Math.floor(w / 0.42);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.21 + i * 0.42;
        f.box(P.plasticBlue, 0.4, h, d, x, 0, 0);
        for (let v = 0; v < 4; v++) f.box(P.darkMetal, 0.25, 0.008, 0.005, x, h - 0.3 + v * 0.03, d / 2 + 0.002);
        f.box(P.steel, 0.03, 0.12, 0.03, x + 0.14, 1.0, d / 2 + 0.02).box(P.white, 0.08, 0.04, 0.003, x, 1.6, d / 2 + 0.003);
        if (messy(cond) && i % 4 === 2) f.box(P.plasticBlue, 0.38, h - 0.05, 0.02, x + 0.3, 0.02, d / 2 + 0.25, -1.0); // a door left open
      }
      break;
    }
    case 'lockerbench': {
      f.box(P.woodLight, w, 0.05, d, 0, h - 0.05, 0).box(P.steel, w - 0.1, h - 0.05, 0.04, 0, 0, 0);
      f.box(P.fabricBlue, 0.5, 0.25, 0.3, 0, h, -1.2, 0.3).box(P.white, 0.4, 0.04, 0.6, 0.1, h, 1.4, 0.1); // gym bag, towel
      break;
    }
    case 'case': {
      f.box(P.darkMetal, w, h, d, 0, 0, 0).box(P.glass, w - 0.1, 0.25, d - 0.1, 0, h, 0);
      f.box(P.fireRed, w * 0.5, 0.04, 0.005, 0, h - 0.2, d / 2 + 0.003);
      break;
    }
    case 'shelf': {
      for (let s = 0; s < 5; s++) {
        f.box(P.steel, w, 0.03, d, 0, 0.1 + s * 0.45, 0);
        for (let i = 0; i < Math.floor(w / 0.22); i++) {
          if (wreck(cond) && r() < 0.35) { f.box(P.white, 0.18, 0.12, 0.14, (r() - 0.5) * w, 0, d / 2 + 0.3 + r() * 0.9, r() * 6); continue; }
          f.box(r() < 0.7 ? P.white : P.cardboard, 0.18, 0.12, 0.14, -w / 2 + 0.12 + i * 0.22, 0.13 + s * 0.45, (r() - 0.5) * 0.1);
        }
      }
      for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) for (const z of [-d / 2 + 0.02, d / 2 - 0.02]) f.box(P.steel, 0.03, h, 0.03, x, 0, z);
      break;
    }
    case 'freezer': {
      f.box(P.white, w, h, d, 0, 0, 0).box(P.steel, w - 0.1, 0.03, 0.04, 0, h - 0.15, d / 2 + 0.01);
      f.box(P.screenBlue, 0.15, 0.06, 0.005, -w / 2 + 0.3, h - 0.3, d / 2 + 0.003);
      if (wreck(cond)) f.box(P.white, w - 0.04, 0.05, d - 0.04, 0, h + 0.2, -0.1, 0, -0.8, 0); // lid torn up
      break;
    }
    case 'table': {
      f.box(P.laminate, w, 0.035, d, 0, h - 0.035, 0);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.cyl(P.steel, 0.025, 0.025, h - 0.035, x * (w / 2 - 0.08), 0, z * (d / 2 - 0.08), 8);
      const t = top(h);
      for (let i = 0; i < 3; i++) mug(t, P, r, (r() - 0.5) * w * 0.7, 0, (r() - 0.5) * d * 0.6, messy(cond) && r() < 0.3);
      if (r() < 0.6) { t.cyl(P.ceramic, 0.16, 0.16, 0.015, 0.2, 0, 0, 20).cyl(P.cardboard, 0.1, 0.1, 0.08, 0.2, 0.015, 0, 16); } // half a cake
      paperStack(t, P, r, -0.4, 0, 0.2, 2, 0.1);
      for (let i = 0; i < 4; i++) chair(f, P, r, (i < 2 ? -1 : 1) * (w / 2 + 0.35), (i % 2 ? -0.3 : 0.3), i < 2 ? Math.PI / 2 : -Math.PI / 2, cond, 'plastic');
      break;
    }
    case 'kitchen': {
      f.box(P.offWhite, w, h - 0.04, d, 0, 0, 0).box(P.laminate, w + 0.04, 0.04, d + 0.04, 0, h - 0.04, 0);
      f.box(P.offWhite, w, 0.7, d - 0.25, 0, 1.6, -0.12); // wall cupboards
      const t = top(h);
      // the counter runs along local x; its back (-z) is against the wall
      t.box(P.steel, 0.5, 0.02, 0.4, -1.5, -0.02, 0).cyl(P.chrome, 0.015, 0.015, 0.3, -1.5, 0, -0.24, 8); // sink, tap
      t.box(P.black, 0.25, 0.32, 0.2, 1.6, 0, -0.1).box(P.steel, 0.15, 0.02, 0.15, 1.6, 0.32, -0.1); // coffee maker
      t.cyl(P.glass, 0.07, 0.07, 0.14, 1.85, 0, 0.05, 12).cyl(P.coffee, 0.068, 0.068, 0.06, 1.85, 0.002, 0.05, 12);
      t.box(P.steel, 0.5, 0.3, 0.35, 0.6, 0, -0.08); // microwave
      for (let i = 0; i < 4; i++) mug(t, P, r, -0.6 + i * 0.12, 0, 0.1);
      f.box(P.steel, 0.02, 0.02, 0.3, d / 2, 0.85, 0);
      break;
    }
    case 'vending': {
      f.box(P.plasticRed, w, h, d, 0, 0, 0).box(P.glass, w - 0.2, h - 0.6, 0.01, -0.08, 0.5, d / 2);
      for (let s = 0; s < 5; s++) for (let i = 0; i < 4; i++) f.box([P.plasticYellow, P.plasticBlue, P.plasticGreen, P.paper][(s + i) % 4], 0.12, 0.14, 0.1, -w / 2 + 0.15 + i * 0.16, 0.6 + s * 0.24, 0.1);
      f.box(P.lampPanel, w - 0.3, 0.02, 0.05, -0.08, h - 0.08, d / 2 - 0.05);
      break;
    }
    case 'generator': {
      f.box(P.plasticYellow, w, h - 0.4, d, 0, 0.1, 0).box(P.darkMetal, w + 0.1, 0.1, d + 0.1, 0, 0, 0);
      for (let i = 0; i < 6; i++) f.box(P.darkMetal, 0.04, h - 0.8, 0.02, -w / 2 + 0.6 + i * 0.5, 0.3, d / 2 + 0.01);
      f.cyl(P.darkMetal, 0.15, 0.15, 0.8, w / 2 - 0.4, h - 0.3, -d / 2 + 0.4, 12);
      f.box(P.hazard, w, 0.08, 0.01, 0, h - 0.4, d / 2 + 0.005);
      break;
    }
    case 'breakerpanel': {
      f.box(P.plasticGrey, w, h, d, 0, 0, 0).box(P.hazard, w, 0.06, 0.01, 0, h - 0.1, d / 2 + 0.005);
      for (let i = 0; i < 10; i++) f.rod(P.plasticGrey, 0.03, w - 0.2, 0, 0.1 + i * 0.2, d / 2 + 0.03); // conduits
      break;
    }
    case 'maintlocker': {
      f.box(P.plasticGrey, w, h, d, 0, 0, 0);
      for (let v = 0; v < 5; v++) f.box(P.darkMetal, 0.6, 0.008, 0.005, 0, h - 0.4 + v * 0.04, d / 2 + 0.003);
      f.box(P.steel, 0.03, 0.15, 0.03, 0.4, 1.0, d / 2 + 0.02);
      break;
    }
    case 'deconframe': {
      f.box(P.steel, w, 0.15, d, 0, h - 0.15, 0).box(P.steel, w, h, 0.12, 0, 0, -d / 2 + 0.06).box(P.steel, w, h, 0.12, 0, 0, d / 2 - 0.06);
      for (let i = 0; i < 6; i++) f.cyl(P.chrome, 0.03, 0.03, 0.04, 0, h - 0.19, -d / 2 + 0.6 + i * (d - 1.2) / 5, 8);
      f.box(P.hazard, 0.02, 0.08, d, 0, h - 0.25, 0);
      break;
    }
    case 'gurney': {
      f.box(P.steel, w, 0.05, d, 0, h - 0.1, 0).box(P.white, w - 0.1, 0.08, d - 0.1, 0, h - 0.05, 0);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.cyl(P.steel, 0.02, 0.02, h - 0.15, x * (w / 2 - 0.1), 0.05, z * (d / 2 - 0.1), 6).ball(P.black, 0.08, 0.08, 0.08, x * (w / 2 - 0.1), 0.04, z * (d / 2 - 0.1));
      if (wreck(cond) || cond === 'disturbed') f.box(P.bloodDry, w * 0.4, 0.005, d * 0.5, 0.2, h + 0.035, 0);
      break;
    }
    case 'cabinet': {
      f.box(P.white, w, h, d, 0, 0, 0).box(P.glass, w - 0.1, h - 0.3, 0.01, 0, 0.15, d / 2);
      for (let s = 0; s < 4; s++) for (let i = 0; i < 6; i++) f.box([P.paper, P.plasticBlue, P.white][i % 3], 0.12, 0.18, 0.12, -w / 2 + 0.3 + i * 0.25, 0.2 + s * 0.42, 0);
      break;
    }
    case 'cart': {
      for (const y of [0.2, 0.6, h - 0.03]) f.box(P.steel, w, 0.03, d, 0, y, 0);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.cyl(P.steel, 0.015, 0.015, h, x * (w / 2 - 0.03), 0, z * (d / 2 - 0.03), 6);
      for (let i = 0; i < 4; i++) f.box(P.cardboard, 0.25, 0.2, 0.3, -0.35 + i * 0.25, 0.62, 0, r() * 0.3);
      if (messy(cond)) bin(f, P, r, 0.3, -0.6, true); // knocked off, on the open side
      break;
    }
    default: f.box(P.plasticGrey, w, h, d, 0, 0, 0);
  }
}
