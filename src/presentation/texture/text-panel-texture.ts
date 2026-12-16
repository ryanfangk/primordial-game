// Procedural CanvasTexture PBR-ish maps (color + roughness + bump). No image files needed.
import * as THREE from 'three';

type Ctx = CanvasRenderingContext2D;

function seeded(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(size: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!];
}

function noise(ctx: Ctx, size: number, r: () => number, amount: number, alpha = 0.08) {
  for (let i = 0; i < amount; i++) {
    const v = Math.floor(r() * 255);
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    ctx.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2);
  }
}

export interface PBRSet { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; }

function toSet(color: HTMLCanvasElement, rough: HTMLCanvasElement, bump: HTMLCanvasElement): PBRSet {
  const mk = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(color, true), roughnessMap: mk(rough, false), bumpMap: mk(bump, false) };
}

/** Brushed/painted metal wall panels with seams and rivets. `uncanny` adds smears and tally marks. */
export function metalPanels(uncanny = false, size = 512): PBRSet {
  const r = seeded(uncanny ? 99 : 11);
  const [c, x] = canvas(size), [rc, rx] = canvas(size), [bc, bx] = canvas(size);
  x.fillStyle = '#7d858a'; x.fillRect(0, 0, size, size);
  rx.fillStyle = '#8a8a8a'; rx.fillRect(0, 0, size, size);
  bx.fillStyle = '#808080'; bx.fillRect(0, 0, size, size);
  // brushed streaks
  for (let i = 0; i < 900; i++) {
    const y = r() * size, v = 110 + r() * 40;
    x.strokeStyle = `rgba(${v},${v + 4},${v + 8},0.08)`;
    x.beginPath(); x.moveTo(0, y); x.lineTo(size, y + (r() - 0.5) * 4); x.stroke();
    rx.strokeStyle = `rgba(${90 + r() * 60},0,0,0.05)`;
  }
  noise(x, size, r, 6000);
  const half = size / 2;
  for (let py = 0; py < 2; py++) for (let px = 0; px < 2; px++) {
    const ox = px * half, oy = py * half;
    // seams
    x.strokeStyle = '#3a3f42'; x.lineWidth = 4; x.strokeRect(ox + 2, oy + 2, half - 4, half - 4);
    bx.strokeStyle = '#202020'; bx.lineWidth = 5; bx.strokeRect(ox + 2, oy + 2, half - 4, half - 4);
    rx.strokeStyle = '#d0d0d0'; rx.lineWidth = 5; rx.strokeRect(ox + 2, oy + 2, half - 4, half - 4);
    // rivets
    for (const [a, b] of [[14, 14], [half - 14, 14], [14, half - 14], [half - 14, half - 14]]) {
      x.fillStyle = '#9aa2a7'; x.beginPath(); x.arc(ox + a, oy + b, 4, 0, 7); x.fill();
      bx.fillStyle = '#e0e0e0'; bx.beginPath(); bx.arc(ox + a, oy + b, 4, 0, 7); bx.fill();
    }
  }
  // grime at the bottom
  const g = x.createLinearGradient(0, size * 0.7, 0, size);
  g.addColorStop(0, 'rgba(40,35,25,0)'); g.addColorStop(1, 'rgba(40,35,25,0.35)');
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  if (uncanny) {
    // faint handprints dragged downward
    for (let k = 0; k < 6; k++) {
      const hx = r() * size, hy = r() * size * 0.6;
      x.fillStyle = 'rgba(60,20,20,0.16)';
      for (let f = 0; f < 5; f++) {
        x.beginPath(); x.ellipse(hx + (f - 2) * 11, hy - Math.abs(f - 2) * 6, 4, 13, (f - 2) * 0.15, 0, 7); x.fill();
      }
      x.beginPath(); x.ellipse(hx, hy + 24, 17, 20, 0, 0, 7); x.fill();
      x.fillRect(hx - 12, hy + 30, 24, 40 + r() * 60);
    }
    // tally marks, too neat
    x.strokeStyle = 'rgba(20,20,20,0.5)'; x.lineWidth = 2;
    for (let row = 0; row < 3; row++) for (let i = 0; i < 17; i++) {
      const tx = 40 + i * 9 + Math.floor(i / 5) * 8, ty = 300 + row * 34;
      if (i % 5 === 4) { x.beginPath(); x.moveTo(tx - 38, ty + 4); x.lineTo(tx + 2, ty + 20); x.stroke(); }
      else { x.beginPath(); x.moveTo(tx, ty); x.lineTo(tx, ty + 24); x.stroke(); }
    }
  }
  return toSet(c, rc, bc);
}

export function concreteTiles(size = 512): PBRSet {
  const r = seeded(23);
  const [c, x] = canvas(size), [rc, rx] = canvas(size), [bc, bx] = canvas(size);
  x.fillStyle = '#56585a'; x.fillRect(0, 0, size, size);
  rx.fillStyle = '#d8d8d8'; rx.fillRect(0, 0, size, size);
  bx.fillStyle = '#909090'; bx.fillRect(0, 0, size, size);
  noise(x, size, r, 14000, 0.1);
  noise(bx, size, r, 8000, 0.2);
  for (let i = 0; i < 40; i++) { // stains
    const sx = r() * size, sy = r() * size, rad = 10 + r() * 50;
    const g = x.createRadialGradient(sx, sy, 0, sx, sy, rad);
    g.addColorStop(0, 'rgba(30,28,22,0.25)'); g.addColorStop(1, 'rgba(30,28,22,0)');
    x.fillStyle = g; x.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
    rx.fillStyle = 'rgba(120,120,120,0.3)'; rx.beginPath(); rx.arc(sx, sy, rad * 0.5, 0, 7); rx.fill();
  }
  const n = 4, step = size / n;
  for (let i = 0; i <= n; i++) {
    for (const ctx of [x, bx]) {
      ctx.strokeStyle = ctx === x ? '#333' : '#303030'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(i * step, 0); ctx.lineTo(i * step, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * step); ctx.lineTo(size, i * step); ctx.stroke();
    }
  }
  return toSet(c, rc, bc);
}

export function hazardStripes(size = 256): PBRSet {
  const [c, x] = canvas(size), [rc, rx] = canvas(size), [bc, bx] = canvas(size);
  x.fillStyle = '#e0b020'; x.fillRect(0, 0, size, size);
  x.fillStyle = '#1b1b1b';
  for (let i = -size; i < size * 2; i += 64) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 32, 0); x.lineTo(i + 32 - size, size); x.lineTo(i - size, size); x.fill();
  }
  noise(x, size, seeded(5), 3000, 0.12);
  rx.fillStyle = '#909090'; rx.fillRect(0, 0, size, size);
  bx.fillStyle = '#808080'; bx.fillRect(0, 0, size, size);
  return toSet(c, rc, bc);
}

/** Mottled specimen hide; the uncanny variant is paler with vein-like lines. */
export function specimenSkin(uncanny = false, size = 256): PBRSet {
  const r = seeded(uncanny ? 71 : 41);
  const [c, x] = canvas(size), [rc, rx] = canvas(size), [bc, bx] = canvas(size);
  x.fillStyle = uncanny ? '#9a9486' : '#5d6a45'; x.fillRect(0, 0, size, size);
  bx.fillStyle = '#808080'; bx.fillRect(0, 0, size, size);
  rx.fillStyle = '#a0a0a0'; rx.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    const sx = r() * size, sy = r() * size, rad = 2 + r() * 9;
    x.fillStyle = uncanny ? `rgba(120,90,90,${0.2 + r() * 0.2})` : `rgba(35,40,22,${0.3 + r() * 0.3})`;
    x.beginPath(); x.ellipse(sx, sy, rad, rad * 0.7, r() * 3, 0, 7); x.fill();
    bx.fillStyle = 'rgba(200,200,200,0.5)'; bx.beginPath(); bx.arc(sx, sy, rad * 0.6, 0, 7); bx.fill();
  }
  if (uncanny) {
    x.strokeStyle = 'rgba(110,40,60,0.35)'; x.lineWidth = 1.2;
    for (let i = 0; i < 30; i++) {
      let vx = r() * size, vy = r() * size;
      x.beginPath(); x.moveTo(vx, vy);
      for (let k = 0; k < 8; k++) { vx += (r() - 0.5) * 30; vy += r() * 18; x.lineTo(vx, vy); }
      x.stroke();
    }
  }
  noise(x, size, r, 3000, 0.1);
  return toSet(c, rc, bc);
}

/** A re-drawable text panel (terminal screens, wiring diagram, signage). */
export class TextPanel {
  canvas: HTMLCanvasElement;
  ctx: Ctx;
  texture: THREE.CanvasTexture;
  constructor(w = 512, h = 256) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w; this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }
  draw(lines: string[], opts: { bg?: string; fg?: string; size?: number; title?: string; scan?: boolean } = {}) {
    const { ctx, canvas } = this;
    const fg = opts.fg ?? '#7dffb0', size = opts.size ?? 30;
    ctx.fillStyle = opts.bg ?? '#03140c'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    let y = 18;
    if (opts.title) {
      ctx.fillStyle = fg; ctx.fillRect(0, 0, canvas.width, size + 16);
      ctx.fillStyle = opts.bg ?? '#03140c'; ctx.font = `bold ${size * 0.8}px monospace`;
      ctx.fillText(opts.title, 14, size * 0.95); y = size + 34;
    }
    ctx.fillStyle = fg; ctx.font = `${size}px monospace`;
    for (const l of lines) { ctx.fillText(l, 14, y + size * 0.8); y += size * 1.25; }
    if (opts.scan !== false) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = 0; i < canvas.height; i += 4) ctx.fillRect(0, i, canvas.width, 2);
    }
    this.texture.needsUpdate = true;
  }
}
