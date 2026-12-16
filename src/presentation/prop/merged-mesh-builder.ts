// A small "prop kit": many little meshes (cups, vials, books...) are collected per material and merged into
// one mesh per material when a room is finished. A room of 400 parts becomes ~15 draw calls.
import * as THREE from 'three';
import { recordPart } from './prop-placement-audit.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------------------------- textures
type Ctx = CanvasRenderingContext2D;
export function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function cv(w: number, h = w): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}
function tex(c: HTMLCanvasElement, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function speckle(ctx: Ctx, w: number, h: number, r: () => number, n: number, col: (v: number) => string, size = 2) {
  for (let i = 0; i < n; i++) { ctx.fillStyle = col(r()); ctx.fillRect(r() * w, r() * h, 1 + r() * size, 1 + r() * size); }
}
/** Grime that gathers along the bottom of a wall texture and in random water stains. */
function grime(ctx: Ctx, w: number, h: number, r: () => number, amount: number) {
  if (amount <= 0) return;
  const g = ctx.createLinearGradient(0, h, 0, h * 0.7);
  g.addColorStop(0, `rgba(40,32,20,${0.35 * amount})`); g.addColorStop(1, 'rgba(40,32,20,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 6 * amount; i++) {
    const x = r() * w, y = r() * h * 0.6, len = h * (0.15 + r() * 0.4);
    const s = ctx.createLinearGradient(0, y, 0, y + len);
    s.addColorStop(0, `rgba(60,48,30,${0.18 * amount})`); s.addColorStop(1, 'rgba(60,48,30,0)');
    ctx.fillStyle = s; ctx.fillRect(x, y, 3 + r() * 10, len);
  }
}

export type Surface = 'paint' | 'paintWarm' | 'tileWhite' | 'terrazzo' | 'vinyl' | 'concrete' | 'carpet' | 'wood' | 'ceilingTile' | 'steelPlate';
const surfCache = new Map<string, { map: THREE.Texture; bump: THREE.Texture; rough: number }>();
/** Wall, floor and ceiling surfaces. `wear` 0..1 adds scuffs and stains. */
export function surface(kind: Surface, wear = 0): { map: THREE.Texture; bump: THREE.Texture; rough: number } {
  const key = `${kind}:${wear.toFixed(1)}`;
  const hit = surfCache.get(key);
  if (hit) return hit;
  const S = 512, r = rng(kind.length * 977 + Math.round(wear * 10));
  const [c, x] = cv(S), [b, bx] = cv(S);
  bx.fillStyle = '#808080'; bx.fillRect(0, 0, S, S);
  let rough = 0.8;
  switch (kind) {
    case 'paint': case 'paintWarm': {
      x.fillStyle = kind === 'paint' ? '#d9dcd8' : '#e6dccb'; x.fillRect(0, 0, S, S);
      speckle(x, S, S, r, 4000, (v) => `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},0.04)`);
      // skirting band and a chair rail
      x.fillStyle = kind === 'paint' ? '#5d6668' : '#7a6a55'; x.fillRect(0, S - 22, S, 22);
      bx.fillStyle = '#a0a0a0'; bx.fillRect(0, S - 22, S, 22);
      speckle(bx, S, S, r, 6000, (v) => `rgba(${v * 255},${v * 255},${v * 255},0.15)`);
      rough = 0.85; break;
    }
    case 'tileWhite': {
      x.fillStyle = '#e9ecea'; x.fillRect(0, 0, S, S);
      for (let i = 0; i <= 8; i++) {
        x.fillStyle = '#b9c0bf'; x.fillRect(0, i * 64 - 1, S, 2); x.fillRect(i * 64 - 1, 0, 2, S);
        bx.fillStyle = '#404040'; bx.fillRect(0, i * 64 - 1, S, 3); bx.fillRect(i * 64 - 1, 0, 3, S);
      }
      rough = 0.35; break;
    }
    case 'terrazzo': {
      x.fillStyle = '#e3ddd2'; x.fillRect(0, 0, S, S);
      speckle(x, S, S, r, 9000, (v) => ['#9c8f7d', '#5d5a55', '#c8b89c', '#f4efe6', '#7b8a86'][Math.floor(v * 5)], 5);
      x.fillStyle = 'rgba(160,150,130,0.6)'; x.fillRect(0, 0, S, 3); x.fillRect(0, 0, 3, S);
      rough = 0.25; break;
    }
    case 'vinyl': {
      x.fillStyle = '#b9bfb8'; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const v = 180 + Math.floor(r() * 16); x.fillStyle = `rgb(${v},${v + 4},${v})`; x.fillRect(i * 128 + 1, j * 128 + 1, 126, 126);
      }
      speckle(x, S, S, r, 5000, () => 'rgba(70,80,75,0.15)');
      rough = 0.45; break;
    }
    case 'concrete': {
      x.fillStyle = '#8d8b86'; x.fillRect(0, 0, S, S);
      speckle(x, S, S, r, 14000, (v) => `rgba(${v * 255},${v * 255},${v * 250},0.08)`, 3);
      speckle(bx, S, S, r, 14000, (v) => `rgba(${v * 255},${v * 255},${v * 255},0.2)`, 3);
      x.strokeStyle = 'rgba(40,40,40,0.4)'; x.lineWidth = 2; x.strokeRect(1, 1, S - 2, S - 2);
      rough = 0.9; break;
    }
    case 'carpet': {
      x.fillStyle = '#3f4a5a'; x.fillRect(0, 0, S, S);
      speckle(x, S, S, r, 30000, (v) => `rgba(${90 + v * 60},${100 + v * 60},${120 + v * 60},0.2)`, 1.5);
      speckle(bx, S, S, r, 30000, (v) => `rgba(${v * 255},${v * 255},${v * 255},0.3)`, 1.5);
      rough = 1; break;
    }
    case 'wood': {
      for (let i = 0; i < 8; i++) {
        const v = 110 + r() * 40; x.fillStyle = `rgb(${v + 40},${v + 10},${v - 30})`; x.fillRect(0, i * 64, S, 64);
        for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(60,35,15,${0.1 + r() * 0.15})`; x.fillRect(0, i * 64 + r() * 64, S, 1); }
        x.fillStyle = 'rgba(40,20,10,0.6)'; x.fillRect(0, i * 64, S, 2); x.fillRect(r() * S, i * 64, 2, 64);
      }
      rough = 0.55; break;
    }
    case 'ceilingTile': {
      x.fillStyle = '#e4e4df'; x.fillRect(0, 0, S, S);
      speckle(x, S, S, r, 8000, () => 'rgba(120,120,110,0.18)', 1.5);
      x.fillStyle = '#a8aaa6'; x.fillRect(0, 0, S, 6); x.fillRect(0, 0, 6, S);
      bx.fillStyle = '#ffffff'; bx.fillRect(0, 0, S, 6); bx.fillRect(0, 0, 6, S);
      rough = 0.95; break;
    }
    case 'steelPlate': {
      x.fillStyle = '#6f777b'; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(30,30,30,${0.2 + r() * 0.2})`; x.beginPath(); const px = r() * S, py = r() * S; x.moveTo(px, py); x.lineTo(px + 6, py + 2); x.stroke(); }
      x.strokeStyle = '#3d4346'; x.lineWidth = 3; x.strokeRect(2, 2, S - 4, S - 4);
      rough = 0.5; break;
    }
  }
  grime(x, S, S, r, wear);
  if (wear > 0.5) {
    // scratch marks and cracks on worn surfaces
    for (let i = 0; i < 20 * wear; i++) {
      x.strokeStyle = `rgba(30,25,20,${0.2 + r() * 0.3})`; x.lineWidth = 1 + r();
      x.beginPath(); let px = r() * S, py = r() * S; x.moveTo(px, py);
      for (let k = 0; k < 4; k++) { px += (r() - 0.5) * 60; py += (r() - 0.5) * 60; x.lineTo(px, py); }
      x.stroke();
    }
  }
  const out = { map: tex(c), bump: tex(b, false), rough };
  surfCache.set(key, out);
  return out;
}

/** Decals drawn on transparent canvases: blood pools, smears, drag trails, claw marks, stains, posters. */
export type DecalKind = 'bloodPool' | 'bloodSplat' | 'bloodSmear' | 'drag' | 'claw' | 'stain' | 'footprints' | 'sign' | 'poster' | 'leaves';
const decalCache = new Map<string, THREE.Texture>();
export function decalTexture(kind: DecalKind, seed = 1, text = ''): THREE.Texture {
  const key = `${kind}:${seed}:${text}`;
  const hit = decalCache.get(key);
  if (hit) return hit;
  const S = 256, r = rng(seed * 131 + kind.length);
  const [c, x] = cv(S);
  const blood = (a: number) => `rgba(${70 + r() * 40},${4 + r() * 8},${6 + r() * 6},${a})`;
  switch (kind) {
    case 'bloodPool': {
      for (let i = 0; i < 26; i++) {
        x.fillStyle = blood(0.5 + r() * 0.4);
        x.beginPath(); x.ellipse(S / 2 + (r() - 0.5) * 70, S / 2 + (r() - 0.5) * 70, 20 + r() * 60, 14 + r() * 50, r() * 3, 0, Math.PI * 2); x.fill();
      }
      for (let i = 0; i < 60; i++) { x.fillStyle = blood(0.7); x.beginPath(); const a = r() * 6.28, d = 70 + r() * 50; x.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 1 + r() * 4, 0, 6.28); x.fill(); }
      x.fillStyle = 'rgba(255,255,255,0.08)'; x.beginPath(); x.ellipse(S / 2 - 20, S / 2 - 25, 30, 12, -0.4, 0, 6.28); x.fill();
      break;
    }
    case 'bloodSplat': {
      for (let i = 0; i < 90; i++) {
        const a = r() * 6.28, d = r() * r() * 120, rad = (1 - d / 130) * (2 + r() * 10);
        x.fillStyle = blood(0.6 + r() * 0.3); x.beginPath(); x.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, Math.max(0.5, rad), 0, 6.28); x.fill();
      }
      for (let i = 0; i < 6; i++) { x.fillStyle = blood(0.5); x.fillRect(S / 2 + (r() - 0.5) * 120, S / 2, 2 + r() * 3, 40 + r() * 80); }
      break;
    }
    case 'bloodSmear': case 'drag': {
      for (let k = 0; k < (kind === 'drag' ? 3 : 7); k++) {
        const y0 = S * (0.3 + r() * 0.4);
        const g = x.createLinearGradient(0, 0, S, 0);
        g.addColorStop(0, blood(0.85)); g.addColorStop(0.7, blood(0.4)); g.addColorStop(1, 'rgba(60,5,5,0)');
        x.fillStyle = g; x.fillRect(0, y0, S, kind === 'drag' ? 10 + r() * 30 : 4 + r() * 10);
      }
      break;
    }
    case 'claw': {
      for (let i = 0; i < 4; i++) {
        x.strokeStyle = 'rgba(20,15,10,0.85)'; x.lineWidth = 5 - i * 0.6;
        x.beginPath(); x.moveTo(40 + i * 40, 30); x.bezierCurveTo(70 + i * 40, 100, 60 + i * 40, 160, 90 + i * 42, 230); x.stroke();
        x.strokeStyle = 'rgba(230,220,200,0.35)'; x.lineWidth = 1.5; x.stroke();
      }
      break;
    }
    case 'stain': {
      for (let i = 0; i < 12; i++) {
        x.fillStyle = `rgba(${70 + r() * 30},${60 + r() * 20},${40},${0.05 + r() * 0.12})`;
        x.beginPath(); x.ellipse(S / 2 + (r() - 0.5) * 100, S / 2 + (r() - 0.5) * 100, 30 + r() * 70, 20 + r() * 60, r() * 3, 0, 6.28); x.fill();
      }
      break;
    }
    case 'footprints': {
      for (let i = 0; i < 6; i++) {
        x.save(); x.translate(30 + i * 40, S / 2 + (i % 2 ? 22 : -22)); x.rotate(Math.PI / 2);
        x.fillStyle = blood(0.55 - i * 0.06);
        x.beginPath(); x.ellipse(0, 0, 9, 18, 0, 0, 6.28); x.fill();
        x.beginPath(); x.ellipse(0, 24, 7, 9, 0, 0, 6.28); x.fill(); x.restore();
      }
      break;
    }
    case 'sign': {
      x.fillStyle = '#1c3d4f'; x.fillRect(0, 64, S, 128);
      x.fillStyle = '#ffffff'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center';
      x.fillText(text, S / 2, 140, S - 20);
      break;
    }
    case 'poster': {
      const hue = Math.floor(r() * 360);
      x.fillStyle = `hsl(${hue},45%,55%)`; x.fillRect(16, 0, S - 32, S);
      x.fillStyle = 'rgba(255,255,255,0.9)'; x.font = 'bold 26px sans-serif'; x.textAlign = 'center';
      const lines = text.split('|');
      lines.forEach((l, i) => x.fillText(l, S / 2, 70 + i * 34, S - 50));
      x.fillStyle = 'rgba(255,255,255,0.5)'; x.beginPath(); x.arc(S / 2, 190, 34, 0, 6.28); x.fill();
      break;
    }
    case 'leaves': {
      for (let i = 0; i < 60; i++) {
        x.fillStyle = `rgba(${40 + r() * 40},${90 + r() * 70},${30 + r() * 30},0.9)`;
        x.save(); x.translate(r() * S, r() * S); x.rotate(r() * 6.28); x.beginPath(); x.ellipse(0, 0, 6 + r() * 14, 3 + r() * 5, 0, 0, 6.28); x.fill(); x.restore();
      }
      break;
    }
  }
  const t = tex(c, true, false);
  decalCache.set(key, t);
  return t;
}

// ---------------------------------------------------------------------------------------------- materials
const std = (color: number, roughness = 0.7, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

export function createPalette() {
  return {
    white: std(0xeeeeea, 0.5), offWhite: std(0xd8d6cf, 0.6), laminate: std(0xe8e6df, 0.35),
    woodLight: std(0xb98c5e, 0.55), woodDark: std(0x5e3d24, 0.5), steel: std(0xa9b0b4, 0.3, 0.9), darkMetal: std(0x2d3236, 0.5, 0.7),
    chrome: std(0xdfe4e6, 0.15, 1), black: std(0x18191b, 0.6), rubber: std(0x111111, 0.9), plasticGrey: std(0x8a8f92, 0.5),
    plasticBlue: std(0x2f6fae, 0.45), plasticRed: std(0xb53a2e, 0.45), plasticYellow: std(0xe3b62c, 0.45), plasticGreen: std(0x3f8f55, 0.5),
    fabricBlue: std(0x34507a, 0.95), fabricGrey: std(0x6c6f72, 0.95), fabricMustard: std(0xc29a3a, 0.95), leather: std(0x3b2418, 0.6),
    ceramic: std(0xf4f1ea, 0.25), mugRed: std(0xa83228, 0.3), mugBlue: std(0x2a5c8c, 0.3), coffee: std(0x2a160b, 0.15),
    paper: std(0xf2efe6, 0.9), cardboard: std(0xa07a4e, 0.95), book1: std(0x7b2b2b, 0.8), book2: std(0x2b4d7b, 0.8), book3: std(0x355c32, 0.8), book4: std(0xc4a35a, 0.8),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xdff2f6, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false }),
    liquidBlue: std(0x3aa0d8, 0.1, 0, { transparent: true, opacity: 0.75 }), liquidAmber: std(0xd89a3a, 0.1, 0, { transparent: true, opacity: 0.8 }),
    liquidGreen: std(0x6fd86a, 0.1, 0, { transparent: true, opacity: 0.75, emissive: 0x1a4a10, emissiveIntensity: 0.4 }),
    leaf: std(0x3f7a3a, 0.7, 0, { side: THREE.DoubleSide }), leafDark: std(0x2a5229, 0.7, 0, { side: THREE.DoubleSide }), soil: std(0x3a2a1c, 1),
    planter: std(0xcfc7b8, 0.8), bone: std(0xd8ccb0, 0.7), brass: std(0xb08d4a, 0.35, 0.9),
    screenOn: new THREE.MeshStandardMaterial({ color: 0x0a1a14, emissive: 0x58d6a0, emissiveIntensity: 0.9, roughness: 0.3 }),
    screenBlue: new THREE.MeshStandardMaterial({ color: 0x0a1020, emissive: 0x4a8ad8, emissiveIntensity: 0.9, roughness: 0.3 }),
    screenOff: std(0x0b0c0d, 0.2, 0.3), ledGreen: new THREE.MeshBasicMaterial({ color: 0x40ff80 }), ledRed: new THREE.MeshBasicMaterial({ color: 0xff3020 }),
    ledAmber: new THREE.MeshBasicMaterial({ color: 0xffb020 }),
    lampPanel: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 2.2 }),
    lampDim: new THREE.MeshStandardMaterial({ color: 0xbdbdb5, emissive: 0xffe6b0, emissiveIntensity: 0.6 }),
    lampDead: std(0x9a9a94, 0.5),
    blood: std(0x4a0405, 0.25, 0, { emissive: 0x100000 }), bloodDry: std(0x2e0a08, 0.7), flesh: std(0x8a3c32, 0.5),
    labcoat: std(0xe8e8e2, 0.85), uniform: std(0x1f2a3a, 0.85), scrubs: std(0x4b8a8a, 0.85), skinTone: std(0xb48a6a, 0.6), hair: std(0x1a120c, 0.9),
    hazard: std(0xe0b020, 0.6), fireRed: std(0xc0201a, 0.4),
  };
}
export type Palette = ReturnType<typeof createPalette>;

// ---------------------------------------------------------------------------------------------- kit
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const cylCache = new Map<string, THREE.CylinderGeometry>();
const cyl = (rt: number, rb: number, seg: number) => {
  const k = `${rt}:${rb}:${seg}`;
  let g = cylCache.get(k);
  if (!g) { g = new THREE.CylinderGeometry(rt, rb, 1, seg); cylCache.set(k, g); }
  return g;
};
const sphere = new THREE.SphereGeometry(0.5, 12, 8);

/** A local coordinate frame inside a kit (position + yaw), so props can be written in their own space. */
export class Frame {
  kit: MergedMeshBuilder; m: THREE.Matrix4;
  constructor(kit: MergedMeshBuilder, m: THREE.Matrix4) { this.kit = kit; this.m = m; }
  sub(x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): Frame {
    const local = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
    return new Frame(this.kit, this.m.clone().multiply(local));
  }
  /** Box sitting on y (y is the bottom), centred on x/z. */
  box(mat: THREE.Material, w: number, h: number, d: number, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    this.kit.add(unitBox, mat, this.sub(x, y + h / 2, z, ry, rx, rz).m, w, h, d);
    return this;
  }
  /** Cylinder standing on y. */
  cyl(mat: THREE.Material, rTop: number, rBot: number, h: number, x = 0, y = 0, z = 0, seg = 12, rx = 0, rz = 0) {
    this.kit.add(cyl(rTop, rBot, seg), mat, this.sub(x, y + h / 2, z, 0, rx, rz).m, 1, h, 1);
    return this;
  }
  /** Cylinder lying along x (rods, pipes, rails). */
  rod(mat: THREE.Material, r: number, len: number, x = 0, y = 0, z = 0, ry = 0, seg = 8) {
    this.kit.add(cyl(r, r, seg), mat, this.sub(x, y, z, ry, 0, Math.PI / 2).m, 1, len, 1);
    return this;
  }
  ball(mat: THREE.Material, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0, ry = 0) {
    this.kit.add(sphere, mat, this.sub(x, y, z, ry).m, sx, sy, sz);
    return this;
  }
  geo(g: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, ry = 0, s = 1) {
    this.kit.add(g, mat, this.sub(x, y, z, ry).m, s, s, s);
    return this;
  }
}

export class MergedMeshBuilder {
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  parts = 0;
  root(x = 0, y = 0, z = 0, ry = 0): Frame {
    return new Frame(this, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1)));
  }
  add(g: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4, sx: number, sy: number, sz: number) {
    const geo = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
    geo.applyMatrix4(new THREE.Matrix4().makeScale(sx, sy, sz));
    geo.applyMatrix4(m);
    geo.computeBoundingBox(); if (geo.boundingBox) recordPart(geo.boundingBox.clone());
    let list = this.buckets.get(mat);
    if (!list) { list = []; this.buckets.set(mat, list); }
    list.push(geo);
    this.parts++;
  }
  /** Merge everything into one mesh per material. */
  build(shadows = true): THREE.Group {
    const g = new THREE.Group();
    for (const [mat, list] of this.buckets) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      const transparent = (mat as THREE.Material).transparent;
      mesh.castShadow = shadows && !transparent;
      mesh.receiveShadow = !transparent;
      mesh.matrixAutoUpdate = false;
      g.add(mesh);
    }
    this.buckets.clear();
    return g;
  }
}

/** A door sign plate: white lettering on a dark blue plate with a thin border, sized 4:1. */
export function doorSignTexture(text: string): THREE.Texture {
  const key = `doorsign:${text}`;
  const hit = decalCache.get(key);
  if (hit) return hit;
  const [c, x] = cv(512, 128);
  x.fillStyle = '#1d4a63'; x.fillRect(0, 0, 512, 128);
  x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 5; x.strokeRect(9, 9, 494, 110);
  x.fillStyle = '#ffffff'; x.font = 'bold 54px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 256, 66, 470);
  const t = tex(c, true, false);
  decalCache.set(key, t);
  return t;
}
