// Procedural theropod: a skinned, bone-driven, procedurally animated monster.
//
// Original design: a slender, mid-sized theropod (~3.6 m nose to tail, hip height ~1.25 m)
// with an S-curved neck, a long narrow skull with a hinged lower jaw, small tucked
// three-fingered arms, digitigrade legs (femur < tibia, long metatarsus, three toes),
// a low ridge of quills along the spine and pale, clouded eyes.
//
// Everything is generated in code: a THREE.Bone hierarchy, lofted skinned tubes for the
// skin (body, legs, arms, jaw), small skinned cones for teeth / claws / quills, and canvas
// textures for the scaly, countershaded hide. Units are meters, +Y up, forward is -Z.
import * as THREE from 'three';

export type DinoMode = 'idle' | 'walk' | 'run' | 'listen' | 'sedated' | 'flee' | 'stunned';

export interface DinoRig {
  group: THREE.Group; // add to scene; game sets group.position (x, 0, z) and group.rotation.y
  /** Advance animation. speed = current ground speed m/s. lookAt = optional world-space point the head should turn toward (e.g. the player) when listening/idle. */
  update(dt: number, speed: number, mode: DinoMode, lookAt?: THREE.Vector3): void;
  setUncanny(on: boolean): void; // darker, wetter, slightly sickly skin tint; may stretch the gait/twitch
  roar(): void; // trigger a short jaw-open/head-raise gesture
  dispose(): void;
}

// ---------------------------------------------------------------------------------------
// Small math helpers
// ---------------------------------------------------------------------------------------
const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const clamp01 = (v: number): number => clamp(v, 0, 1);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth01 = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const sstep = (a: number, b: number, x: number): number => smooth01((x - a) / (b - a));
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Deterministic PRNG so a seed always yields the same creature. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform Catmull-Rom interpolation of a scalar track at segment i, fraction f. */
function crScalar(vals: number[], i: number, f: number): number {
  const n = vals.length;
  const p0 = vals[Math.max(0, i - 1)];
  const p1 = vals[i];
  const p2 = vals[Math.min(n - 1, i + 1)];
  const p3 = vals[Math.min(n - 1, i + 2)];
  const f2 = f * f;
  const f3 = f2 * f;
  return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (-p0 + 3 * p1 - 3 * p2 + p3) * f3);
}

// ---------------------------------------------------------------------------------------
// Geometry builder: lofted skinned tubes, spikes and strips
// ---------------------------------------------------------------------------------------

/** Flat list of (boneIndex, weight) pairs. Normalised to the top 4 influences per vertex. */
type Weights = number[];

/** One cross-section ring: centre, lateral axis b, "up" axis n, and elliptical radii. */
interface RingSpec {
  c: THREE.Vector3;
  b: THREE.Vector3;
  n: THREE.Vector3;
  rx: number;
  ryT: number; // radius along +n (top / front)
  ryB: number; // radius along -n (belly / back)
  v: number;
  w: Weights;
}

/** A loft keypoint. s is an optional bone-chain parameter used by chain weight functions. */
interface KP {
  p: THREE.Vector3;
  rx: number;
  ryT: number;
  ryB: number;
  s?: number;
}

/** Centre and radii of a sampled ring, kept for later lookups (teeth, quills, mouth). */
interface RingInfo {
  c: THREE.Vector3;
  rx: number;
  ryT: number;
  ryB: number;
}

interface LoftOpts {
  radial: number;
  step: number; // target ring spacing (m)
  up: THREE.Vector3; // reference vector used to build ring frames
  weight: (c: THREE.Vector3, s: number) => Weights;
  vScale?: number; // meters per texture repeat along the tube
  out?: RingInfo[];
}

class GeoBuilder {
  readonly pos: number[] = [];
  readonly uv: number[] = [];
  readonly idx: number[] = [];
  readonly si: number[] = [];
  readonly sw: number[] = [];
  readonly col: number[] = [];
  readonly seams: number[] = [];
  readonly withColor: boolean;
  readonly color = new THREE.Color(1, 1, 1);

  constructor(withColor: boolean) {
    this.withColor = withColor;
  }

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  vertex(p: THREE.Vector3, u: number, v: number, w: Weights): number {
    const i = this.pos.length / 3;
    this.pos.push(p.x, p.y, p.z);
    this.uv.push(u, v);
    const pairs: [number, number][] = [];
    for (let k = 0; k < w.length; k += 2) {
      const b = w[k];
      const x = w[k + 1];
      if (!(x > 1e-4)) continue;
      const e = pairs.find((q) => q[0] === b);
      if (e) e[1] += x;
      else pairs.push([b, x]);
    }
    if (pairs.length === 0) pairs.push([0, 1]);
    pairs.sort((a, b) => b[1] - a[1]);
    const top = pairs.slice(0, 4);
    const sum = top.reduce((s, q) => s + q[1], 0);
    for (let k = 0; k < 4; k++) {
      if (k < top.length) {
        this.si.push(top[k][0]);
        this.sw.push(top[k][1] / sum);
      } else {
        this.si.push(0);
        this.sw.push(0);
      }
    }
    if (this.withColor) this.col.push(this.color.r, this.color.g, this.color.b);
    return i;
  }

  /** Emit a closed tube through the given rings. u wraps around (seam at -n), v along. */
  rings(rs: RingSpec[], radial: number): void {
    const tmp = new THREE.Vector3();
    const base: number[] = [];
    for (const r of rs) {
      const b0 = this.vertexCount;
      base.push(b0);
      for (let j = 0; j <= radial; j++) {
        const u = j / radial;
        const th = Math.PI + TAU * u; // u = 0 on the belly / back side, 0.5 on top / front
        const s = Math.sin(th);
        const c = Math.cos(th);
        const ry = c >= 0 ? r.ryT : r.ryB;
        tmp.copy(r.c).addScaledVector(r.b, r.rx * s).addScaledVector(r.n, ry * c);
        this.vertex(tmp, u, r.v, r.w);
      }
      this.seams.push(b0, b0 + radial);
    }
    for (let k = 0; k < rs.length - 1; k++) {
      for (let j = 0; j < radial; j++) {
        const a = base[k] + j;
        const b = a + 1;
        const c = base[k + 1] + j;
        const d = c + 1;
        this.idx.push(a, b, d, a, d, c);
      }
    }
  }

  /** Loft a tube along a Catmull-Rom spline through keypoints with interpolated radii. */
  loft(kps: KP[], o: LoftOpts): void {
    const curve = new THREE.CatmullRomCurve3(kps.map((k) => k.p.clone()), false, 'centripetal');
    const N = kps.length;
    const rx = kps.map((k) => k.rx);
    const ryT = kps.map((k) => k.ryT);
    const ryB = kps.map((k) => k.ryB);
    const sv = kps.map((k) => k.s ?? 0);
    const vScale = o.vScale ?? 1.6;
    const rs: RingSpec[] = [];
    let arc = 0;
    let prev: THREE.Vector3 | null = null;

    const sample = (i: number, f: number): void => {
      const t = clamp((i + f) / (N - 1), 0, 1);
      const c = curve.getPoint(t);
      const tan = curve.getTangent(t).normalize();
      if (prev) arc += prev.distanceTo(c);
      prev = c;
      const b = new THREE.Vector3().crossVectors(tan, o.up);
      if (b.lengthSq() < 1e-8) b.set(1, 0, 0);
      b.normalize();
      const n = new THREE.Vector3().crossVectors(b, tan).normalize();
      const r = {
        rx: Math.max(0.002, crScalar(rx, i, f)),
        ryT: Math.max(0.002, crScalar(ryT, i, f)),
        ryB: Math.max(0.002, crScalar(ryB, i, f)),
      };
      const s = lerp(sv[i], sv[Math.min(N - 1, i + 1)], f);
      rs.push({ c, b, n, ...r, v: arc / vScale, w: o.weight(c, s) });
      if (o.out) o.out.push({ c: c.clone(), ...r });
    };

    for (let i = 0; i < N - 1; i++) {
      const len = kps[i].p.distanceTo(kps[i + 1].p);
      const steps = Math.max(1, Math.ceil(len / o.step));
      for (let k = 0; k < steps; k++) sample(i, k / steps);
    }
    sample(N - 2, 1);
    this.rings(rs, o.radial);
  }

  /** A tapered, optionally curved spike (tooth, claw, quill, finger) ending in a point. */
  spike(base: THREE.Vector3, dir: THREE.Vector3, length: number, radius: number, bendDir: THREE.Vector3, bend: number, radial: number, w: Weights, segs = 4): void {
    const d = dir.clone().normalize();
    const rs: RingSpec[] = [];
    for (let k = 0; k <= segs; k++) {
      const f = k / segs;
      const c = base.clone().addScaledVector(d, length * f).addScaledVector(bendDir, bend * length * f * f);
      const tan = d.clone().multiplyScalar(length).addScaledVector(bendDir, 2 * bend * length * f).normalize();
      const up = Math.abs(tan.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
      const b = new THREE.Vector3().crossVectors(tan, up).normalize();
      const n = new THREE.Vector3().crossVectors(b, tan).normalize();
      const r = k === segs ? 0 : radius * Math.pow(1 - f, 0.85);
      rs.push({ c, b, n, rx: r, ryT: r, ryB: r, v: f * 0.05, w });
    }
    this.rings(rs, radial);
  }

  /** A grid of rows (each with the same number of points); used for the mouth linings. */
  grid(rows: { pts: THREE.Vector3[]; v: number; w: Weights }[]): void {
    const base: number[] = [];
    for (const row of rows) {
      base.push(this.vertexCount);
      row.pts.forEach((p, j) => this.vertex(p, j / (row.pts.length - 1), row.v, row.w));
    }
    for (let k = 0; k < rows.length - 1; k++) {
      const cols = rows[k].pts.length;
      for (let j = 0; j < cols - 1; j++) {
        const a = base[k] + j;
        const b = a + 1;
        const c = base[k + 1] + j;
        const d = c + 1;
        this.idx.push(a, b, d, a, d, c);
      }
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    if (this.withColor) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    // Weld the normals across each tube's u seam so it doesn't show a crease.
    const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let k = 0; k < this.seams.length; k += 2) {
      const i = this.seams[k];
      const j = this.seams[k + 1];
      a.fromBufferAttribute(nrm, i);
      b.fromBufferAttribute(nrm, j);
      a.add(b);
      if (a.lengthSq() > 1e-12) a.normalize();
      nrm.setXYZ(i, a.x, a.y, a.z);
      nrm.setXYZ(j, a.x, a.y, a.z);
    }
    nrm.needsUpdate = true;
    g.computeBoundingSphere();
    return g;
  }
}

/** Interpolate a ring list (sorted by ascending z) at a given z. */
function ringAt(list: RingInfo[], z: number): RingInfo {
  if (z <= list[0].c.z) return list[0];
  const last = list[list.length - 1];
  if (z >= last.c.z) return last;
  let lo = 0;
  let hi = list.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (list[mid].c.z <= z) lo = mid;
    else hi = mid;
  }
  const A = list[lo];
  const B = list[hi];
  const f = (z - A.c.z) / Math.max(1e-6, B.c.z - A.c.z);
  return {
    c: A.c.clone().lerp(B.c, f),
    rx: lerp(A.rx, B.rx, f),
    ryT: lerp(A.ryT, B.ryT, f),
    ryB: lerp(A.ryB, B.ryB, f),
  };
}

// ---------------------------------------------------------------------------------------
// Procedural textures (cached per colour variant, ref-counted)
// ---------------------------------------------------------------------------------------
interface TexSet {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  rough: THREE.CanvasTexture;
  eye: THREE.CanvasTexture;
  refs: number;
}
const texCache = new Map<number, TexSet>();

/** Tileable value noise on a gx * gy lattice. */
function periodicNoise(rand: () => number, gx: number, gy: number): (u: number, v: number) => number {
  const g = new Float32Array(gx * gy);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return (u, v) => {
    const x = u * gx;
    const y = v * gy;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    let fx = x - x0;
    let fy = y - y0;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const i0 = ((x0 % gx) + gx) % gx;
    const j0 = ((y0 % gy) + gy) % gy;
    const i1 = (i0 + 1) % gx;
    const j1 = (j0 + 1) % gy;
    const a = lerp(g[j0 * gx + i0], g[j0 * gx + i1], fx);
    const b = lerp(g[j1 * gx + i0], g[j1 * gx + i1], fx);
    return lerp(a, b, fy);
  };
}

function fbm(rand: () => number, gx: number, gy: number, octaves: number): (u: number, v: number) => number {
  const layers: ((u: number, v: number) => number)[] = [];
  for (let o = 0; o < octaves; o++) layers.push(periodicNoise(rand, gx << o, gy << o));
  return (u, v) => {
    let s = 0;
    let amp = 1;
    let norm = 0;
    for (const l of layers) {
      s += l(u, v) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return s / norm;
  };
}

function makeTextures(variant: number): TexSet | null {
  if (typeof document === 'undefined') return null;
  const rand = mulberry32(variant * 7919 + 1013);
  const W = 512; // around the body
  const H = 1024; // along the body (repeats every 1.6 m)
  const mk = (): [HTMLCanvasElement, CanvasRenderingContext2D, ImageData] | null => {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    return [cv, ctx, ctx.createImageData(W, H)];
  };
  const cC = mk();
  const cB = mk();
  const cR = mk();
  if (!cC || !cB || !cR) return null;
  const col = cC[2].data;
  const bmp = cB[2].data;
  const rgh = cR[2].data;

  // Scale cells: jittered grid -> Voronoi (F1, F2) in cell units, tileable.
  const CX = 96;
  const CY = 128;
  const cw = W / CX;
  const ch = H / CY;
  const ox = new Float32Array(CX * CY);
  const oy = new Float32Array(CX * CY);
  const jit = new Float32Array(CX * CY);
  for (let i = 0; i < CX * CY; i++) {
    ox[i] = 0.15 + 0.7 * rand();
    oy[i] = 0.15 + 0.7 * rand();
    jit[i] = rand();
  }
  const blot = fbm(rand, 4, 8, 4);
  const warp = fbm(rand, 3, 6, 3);
  const fleck = fbm(rand, 24, 48, 2);

  // Countershading palette (sRGB 0..255), varied slightly per variant.
  const hueJ = (rand() - 0.5) * 14;
  const back = [56 + hueJ, 53 + hueJ * 0.6, 35];
  const flank = [104 + hueJ, 94 + hueJ * 0.5, 64];
  const belly = [170, 156, 122];

  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    const gy = y / ch;
    const cj = Math.floor(gy);
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const gx = x / cw;
      const ci = Math.floor(gx);
      let f1 = 9;
      let f2 = 9;
      let id = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = (cj + dj + CY) % CY;
        for (let di = -1; di <= 1; di++) {
          const ii = (ci + di + CX) % CX;
          const k = jj * CX + ii;
          const dx = gx - (ci + di + ox[k]);
          const dy = gy - (cj + dj + oy[k]);
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < f1) {
            f2 = f1;
            f1 = d;
            id = k;
          } else if (d < f2) f2 = d;
        }
      }
      const edge = clamp01((f2 - f1) / 0.22);
      const dome = clamp01(1 - f1 * 1.1);

      const dorsal = 0.5 - 0.5 * Math.cos(TAU * u); // 0 belly, 1 spine
      const bl = blot(u, v);
      const wp = warp(u, v);
      const band =
        sstep(0.55, 0.85, 0.5 + 0.5 * Math.sin(TAU * (7 * v + 1.4 * (wp - 0.5)))) * sstep(0.3, 0.75, dorsal) * (0.6 + 0.8 * bl);
      const spots = sstep(0.66, 0.76, fleck(u, v)) * sstep(0.15, 0.45, dorsal) * (1 - sstep(0.75, 0.95, dorsal));

      const tBF = sstep(0.12, 0.55, dorsal);
      const tFB = sstep(0.5, 0.88, dorsal);
      const shade =
        (1 - 0.42 * Math.min(1, band)) * (1 - 0.35 * spots) * (0.82 + 0.36 * bl) * (0.93 + 0.14 * jit[id]) * (0.68 + 0.32 * edge);
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        const base = lerp(lerp(belly[c], flank[c], tBF), back[c], tFB);
        col[o + c] = clamp(base * shade, 0, 255);
      }
      col[o + 3] = 255;
      const bv = 255 * clamp01(0.2 + 0.65 * Math.sqrt(dome) * edge + 0.15 * bl);
      bmp[o] = bmp[o + 1] = bmp[o + 2] = bv;
      bmp[o + 3] = 255;
      const rv = 255 * clamp01(0.86 + 0.12 * (1 - edge) - 0.1 * bl);
      rgh[o] = rgh[o + 1] = rgh[o + 2] = rv;
      rgh[o + 3] = 255;
    }
  }
  cC[1].putImageData(cC[2], 0, 0);
  cB[1].putImageData(cB[2], 0, 0);
  cR[1].putImageData(cR[2], 0, 0);

  const tex = (cv: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };

  // Eye: milky sclera, a clouded grey-green iris and a faint vertical slit.
  // Equirect canvas; the texture centre (u=.5,v=.5) faces +X on a SphereGeometry.
  const ecv = document.createElement('canvas');
  ecv.width = 128;
  ecv.height = 64;
  const ectx = ecv.getContext('2d');
  if (ectx) {
    ectx.fillStyle = '#c9cdbd';
    ectx.fillRect(0, 0, 128, 64);
    const g = ectx.createRadialGradient(64, 32, 1, 64, 32, 15);
    g.addColorStop(0, '#7d8679');
    g.addColorStop(0.55, '#9da596');
    g.addColorStop(1, 'rgba(201,205,189,0)');
    ectx.fillStyle = g;
    ectx.beginPath();
    ectx.arc(64, 32, 15, 0, TAU);
    ectx.fill();
    ectx.fillStyle = 'rgba(38,42,36,0.5)';
    ectx.beginPath();
    ectx.ellipse(64, 32, 1.6, 7.5, 0, 0, TAU);
    ectx.fill();
    // Cataract-like clouding
    for (let i = 0; i < 40; i++) {
      ectx.fillStyle = `rgba(235,238,228,${0.08 + rand() * 0.18})`;
      ectx.beginPath();
      ectx.arc(64 + (rand() - 0.5) * 30, 32 + (rand() - 0.5) * 30, 1 + rand() * 5, 0, TAU);
      ectx.fill();
    }
  }
  const eye = new THREE.CanvasTexture(ecv);
  eye.colorSpace = THREE.SRGBColorSpace;

  return { map: tex(cC[0], true), bump: tex(cB[0], false), rough: tex(cR[0], false), eye, refs: 0 };
}

function acquireTextures(variant: number): TexSet | null {
  let t = texCache.get(variant);
  if (!t) {
    const made = makeTextures(variant);
    if (!made) return null;
    t = made;
    texCache.set(variant, t);
  }
  t.refs++;
  return t;
}

function releaseTextures(variant: number): void {
  const t = texCache.get(variant);
  if (!t) return;
  t.refs--;
  if (t.refs <= 0) {
    t.map.dispose();
    t.bump.dispose();
    t.rough.dispose();
    t.eye.dispose();
    texCache.delete(variant);
  }
}

// ---------------------------------------------------------------------------------------
// The creature
// ---------------------------------------------------------------------------------------

/** Per-leg constants for the planar (Y/Z) IK solver. */
interface LegData {
  offset: number; // gait phase offset
  femur: THREE.Bone;
  tibia: THREE.Bone;
  meta: THREE.Bone;
  toe: THREE.Bone;
  hipLocal: THREE.Vector3; // hip joint in pelvis space
  hipModel: THREE.Vector3;
  ballModel: THREE.Vector3; // rest position of the ball of the foot
  L1: number;
  L2: number;
  Lm: number;
  psiF0: number; // rest angles from straight down (+ = backward)
  psiT0: number;
  psiM0: number;
}

const PELVIS_Y = 1.36;

export function createDinosaur(seed?: number): DinoRig {
  const sd = (seed ?? Math.floor(Math.random() * 1e9)) >>> 0;
  const rand = mulberry32(sd ^ 0x9e3779b9);
  const sizeScale = 0.94 + rand() * 0.12;
  const variant = sd % 3;

  const group = new THREE.Group();
  group.name = 'Dinosaur';
  const scaleGroup = new THREE.Group(); // per-individual size
  scaleGroup.scale.setScalar(sizeScale);
  group.add(scaleGroup);
  const pivot = new THREE.Group(); // rolls the whole animal onto its side when sedated
  scaleGroup.add(pivot);

  // ------------------------------------------------------------------ skeleton
  const bones: THREE.Bone[] = [];
  const modelPos: THREE.Vector3[] = [];
  const mkBone = (name: string, parent: number, x: number, y: number, z: number): number => {
    const b = new THREE.Bone();
    b.name = name;
    const p = V(x, y, z);
    if (parent >= 0) {
      b.position.copy(p).sub(modelPos[parent]);
      bones[parent].add(b);
    } else b.position.copy(p);
    bones.push(b);
    modelPos.push(p);
    return bones.length - 1;
  };

  const ROOT = mkBone('pelvis', -1, 0, PELVIS_Y, 0);
  const SP1 = mkBone('spine1', ROOT, 0, 1.36, -0.25);
  const SP2 = mkBone('spine2', SP1, 0, 1.365, -0.5);
  const SP3 = mkBone('spine3', SP2, 0, 1.37, -0.74);
  const NECK1 = mkBone('neck1', SP3, 0, 1.4, -0.9);
  const NECK2 = mkBone('neck2', NECK1, 0, 1.51, -1.04);
  const NECK3 = mkBone('neck3', NECK2, 0, 1.625, -1.18);
  const HEAD = mkBone('head', NECK3, 0, 1.67, -1.33);
  const JAW = mkBone('jaw', HEAD, 0, 1.615, -1.365);
  const tailZ = [0.15, 0.36, 0.58, 0.8, 1.02, 1.22, 1.4, 1.57];
  const tailY = [1.355, 1.33, 1.3, 1.275, 1.245, 1.22, 1.195, 1.175];
  const TAIL: number[] = [];
  tailZ.forEach((z, k) => TAIL.push(mkBone(`tail${k + 1}`, k === 0 ? ROOT : TAIL[k - 1], 0, tailY[k], z)));

  const legIdx: { side: number; femur: number; tibia: number; meta: number; toe: number }[] = [];
  for (const side of [-1, 1]) {
    const femur = mkBone(`femur${side}`, ROOT, 0.155 * side, 1.25, 0.02);
    const tibia = mkBone(`tibia${side}`, femur, 0.17 * side, 0.83, -0.17);
    const meta = mkBone(`metatarsus${side}`, tibia, 0.155 * side, 0.42, 0.13);
    const toe = mkBone(`toes${side}`, meta, 0.14 * side, 0.05, 0.0);
    legIdx.push({ side, femur, tibia, meta, toe });
  }
  const armIdx: { side: number; hum: number; fore: number; hand: number }[] = [];
  for (const side of [-1, 1]) {
    const hum = mkBone(`humerus${side}`, SP3, 0.1 * side, 1.21, -0.8);
    const fore = mkBone(`forearm${side}`, hum, 0.125 * side, 1.05, -0.77);
    const hand = mkBone(`hand${side}`, fore, 0.122 * side, 1.075, -0.885);
    armIdx.push({ side, hum, fore, hand });
  }
  pivot.add(bones[ROOT]);

  // Body skin weights: piecewise along z with smooth blends around each joint.
  const order = [HEAD, NECK3, NECK2, NECK1, SP3, SP2, SP1, ROOT, ...TAIL];
  const bounds: number[] = [];
  for (let k = 0; k < order.length - 1; k++) {
    const a = order[k];
    const b = order[k + 1];
    bounds.push(bones[a].parent === bones[b] ? modelPos[a].z : modelPos[b].z);
  }
  const widths = bounds.map((bz, k) => {
    if (k === 0) return 0.03; // skull is rigid: very narrow blend behind it
    const left = bz - bounds[k - 1];
    const right = k + 1 < bounds.length ? bounds[k + 1] - bz : Infinity;
    return Math.min(0.12, 0.4 * Math.min(left, right));
  });
  const bodyW = (z: number): Weights => {
    let k = 0;
    while (k < bounds.length && z >= bounds[k]) k++;
    if (k > 0) {
      const b = bounds[k - 1];
      const w = widths[k - 1];
      if (z < b + w) {
        const f = smooth01((z - (b - w)) / (2 * w));
        return [order[k - 1], 1 - f, order[k], f];
      }
    }
    if (k < bounds.length) {
      const b = bounds[k];
      const w = widths[k];
      if (z > b - w) {
        const f = smooth01((z - (b - w)) / (2 * w));
        return [order[k], 1 - f, order[k + 1], f];
      }
    }
    return [order[k], 1];
  };
  const chainW = (chain: number[], s: number): Weights => {
    const i0 = clamp(Math.floor(s), 0, chain.length - 1);
    if (i0 >= chain.length - 1) return [chain[chain.length - 1], 1];
    const f = s - i0;
    return [chain[i0], 1 - f, chain[i0 + 1], f];
  };

  // ------------------------------------------------------------------ skin geometry
  const skin = new GeoBuilder(false);
  const keratin = new GeoBuilder(true);
  const mouth = new GeoBuilder(false);
  const UP = V(0, 1, 0);

  // Body centerline: snout tip -> skull -> S-neck -> deep chest -> hips -> tapering tail.
  // [z, y, rx (half width), ryT (top), ryB (bottom)]
  const bodyKP: [number, number, number, number, number][] = [
    [-1.78, 1.585, 0.012, 0.012, 0.01], // snout tip
    [-1.72, 1.6, 0.034, 0.034, 0.022],
    [-1.62, 1.615, 0.044, 0.05, 0.03],
    [-1.52, 1.64, 0.055, 0.065, 0.035], // antorbital region
    [-1.44, 1.665, 0.074, 0.078, 0.04], // orbits
    [-1.37, 1.67, 0.08, 0.075, 0.05], // jaw muscles / back of skull
    [-1.31, 1.655, 0.06, 0.06, 0.06], // narrow behind skull
    [-1.24, 1.67, 0.06, 0.06, 0.065],
    [-1.15, 1.62, 0.068, 0.065, 0.08],
    [-1.07, 1.53, 0.08, 0.07, 0.095],
    [-0.98, 1.44, 0.1, 0.085, 0.12],
    [-0.86, 1.39, 0.14, 0.11, 0.17], // base of neck / shoulders
    [-0.7, 1.37, 0.17, 0.13, 0.24], // chest
    [-0.5, 1.36, 0.18, 0.14, 0.27], // deepest ribcage
    [-0.3, 1.36, 0.17, 0.14, 0.24],
    [-0.12, 1.36, 0.15, 0.13, 0.18], // waist
    [0.05, 1.36, 0.16, 0.14, 0.17], // hips
    [0.22, 1.35, 0.14, 0.13, 0.15], // tail base (caudofemoralis bulk)
    [0.45, 1.32, 0.11, 0.1, 0.11],
    [0.75, 1.28, 0.08, 0.075, 0.08],
    [1.05, 1.24, 0.06, 0.055, 0.055],
    [1.35, 1.2, 0.04, 0.04, 0.038],
    [1.6, 1.17, 0.025, 0.025, 0.024],
    [1.8, 1.15, 0.006, 0.006, 0.006], // tail tip
  ];
  const bodyRings: RingInfo[] = [];
  skin.loft(
    bodyKP.map(([z, y, rx, ryT, ryB]) => ({ p: V(0, y, z), rx, ryT, ryB })),
    { radial: 28, step: 0.025, up: UP, weight: (c) => bodyW(c.z), out: bodyRings },
  );
  bodyRings.sort((a, b) => a.c.z - b.c.z);

  // Legs: thick thigh -> knee -> calf -> slender shin -> long metatarsus -> ball.
  // [x, y, z, rx (lateral), ryT (front), ryB (back), s] ; chain [pelvis, femur, tibia, meta, toes]
  const legKP: [number, number, number, number, number, number, number][] = [
    [0.11, 1.42, 0.05, 0.08, 0.1, 0.12, 0.3],
    [0.155, 1.25, 0.02, 0.095, 0.12, 0.14, 0.8],
    [0.165, 1.04, -0.075, 0.082, 0.1, 0.11, 1.0],
    [0.168, 0.9, -0.14, 0.06, 0.07, 0.075, 1.15],
    [0.17, 0.83, -0.17, 0.05, 0.055, 0.06, 1.5],
    [0.168, 0.76, -0.12, 0.046, 0.045, 0.07, 1.85],
    [0.162, 0.62, -0.02, 0.04, 0.035, 0.055, 2.0],
    [0.157, 0.48, 0.09, 0.03, 0.028, 0.034, 2.15],
    [0.155, 0.42, 0.13, 0.031, 0.03, 0.036, 2.5],
    [0.152, 0.36, 0.11, 0.026, 0.026, 0.028, 2.85],
    [0.147, 0.23, 0.065, 0.023, 0.022, 0.024, 3.0],
    [0.143, 0.11, 0.02, 0.024, 0.022, 0.026, 3.15],
    [0.14, 0.05, 0.0, 0.03, 0.028, 0.03, 3.5],
  ];
  const clawCol = new THREE.Color(0.16, 0.14, 0.11);
  for (const L of legIdx) {
    const chain = [ROOT, L.femur, L.tibia, L.meta, L.toe];
    const sx = L.side;
    skin.loft(
      legKP.map(([x, y, z, rx, ryT, ryB, s]) => ({ p: V(x * sx, y, z), rx, ryT, ryB, s })),
      { radial: 16, step: 0.03, up: V(0, 0, -1), weight: (_c, s) => chainW(chain, s) },
    );
    // Three forward toes (II, III, IV) with recurved claws.
    const toeA = [-0.36, 0, 0.42];
    const toeLen = [0.15, 0.21, 0.165];
    for (let k = 0; k < 3; k++) {
      const a = toeA[k];
      const dir = V(sx * Math.sin(a), 0, -Math.cos(a));
      const base = V(0.14 * sx, 0.042, 0.0);
      const len = toeLen[k];
      const mid = base.clone().addScaledVector(dir, len * 0.5).setY(0.032);
      const tip = base.clone().addScaledVector(dir, len).setY(0.022);
      skin.loft(
        [
          { p: base.clone().addScaledVector(dir, -0.02), rx: 0.025, ryT: 0.022, ryB: 0.02, s: 3.55 },
          { p: mid, rx: 0.019, ryT: 0.017, ryB: 0.014, s: 3.95 },
          { p: tip, rx: 0.012, ryT: 0.011, ryB: 0.01, s: 4 },
        ],
        { radial: 8, step: 0.035, up: UP, weight: (_c, s) => chainW(chain, s) },
      );
      keratin.color.copy(clawCol);
      keratin.spike(tip.clone().addScaledVector(dir, -0.005), dir.clone().add(V(0, -0.15, 0)), 0.05, 0.011, V(0, -1, 0), 0.45, 6, [L.toe, 1]);
    }
    // Dewclaw (hallux) high on the inner back of the metatarsus.
    keratin.color.copy(clawCol);
    keratin.spike(V(0.13 * sx, 0.15, 0.05), V(-0.3 * sx, -0.5, 0.8), 0.035, 0.008, V(0, -1, 0), 0.4, 5, [L.meta, 1]);
  }

  // Arms: short, held tucked under the chest; three clawed fingers.
  // [x, y, z, rx, ryT, ryB, s] ; chain [spine3, humerus, forearm, hand]
  const armKP: [number, number, number, number, number, number, number][] = [
    [0.07, 1.28, -0.8, 0.045, 0.05, 0.05, 0.3],
    [0.1, 1.21, -0.8, 0.04, 0.045, 0.045, 0.85],
    [0.115, 1.13, -0.785, 0.032, 0.036, 0.036, 1.0],
    [0.125, 1.05, -0.77, 0.026, 0.028, 0.028, 1.5],
    [0.125, 1.06, -0.83, 0.022, 0.022, 0.022, 2.0],
    [0.122, 1.075, -0.885, 0.018, 0.02, 0.02, 2.5],
    [0.118, 1.06, -0.925, 0.016, 0.02, 0.02, 2.9],
  ];
  for (const A of armIdx) {
    const chain = [SP3, A.hum, A.fore, A.hand];
    const sx = A.side;
    skin.loft(
      armKP.map(([x, y, z, rx, ryT, ryB, s]) => ({ p: V(x * sx, y, z), rx, ryT, ryB, s })),
      { radial: 12, step: 0.02, up: V(1, 0, 0), weight: (_c, s) => chainW(chain, s) },
    );
    const lens = [0.045, 0.06, 0.04];
    for (let k = 0; k < 3; k++) {
      const off = (k - 1) * 0.012;
      const base = V((0.118 + off * 0.5) * sx, 1.06, -0.92);
      const dir = V(off * 2 * sx, -0.55, -0.85);
      skin.spike(base, dir, lens[k], 0.008, V(0, 0, 1), 0.35, 6, [A.hand, 1], 3);
      const d = dir.clone().normalize();
      const tip = base.clone().addScaledVector(d, lens[k] * 0.85).add(V(0, 0, 0.35 * lens[k] * 0.72));
      keratin.color.copy(clawCol);
      keratin.spike(tip, V(0, -0.8, -0.4), 0.025, 0.006, V(0, 0, 1), 0.5, 5, [A.hand, 1]);
    }
  }

  // Lower jaw: narrower than the skull so the upper tooth row overlaps it like a reptile.
  // [z, y, rx, ryT, ryB]
  const jawKP: [number, number, number, number, number][] = [
    [-1.32, 1.62, 0.04, 0.012, 0.03],
    [-1.4, 1.615, 0.055, 0.012, 0.05],
    [-1.5, 1.605, 0.046, 0.012, 0.04],
    [-1.6, 1.59, 0.037, 0.01, 0.03],
    [-1.7, 1.575, 0.027, 0.01, 0.022],
    [-1.765, 1.565, 0.012, 0.008, 0.012],
  ];
  const jawRings: RingInfo[] = [];
  skin.loft(
    jawKP.map(([z, y, rx, ryT, ryB]) => ({ p: V(0, y, z), rx, ryT, ryB })),
    { radial: 18, step: 0.02, up: UP, weight: () => [JAW, 1], out: jawRings },
  );
  jawRings.sort((a, b) => a.c.z - b.c.z);

  // Teeth: slightly recurved cones, largest towards the front-middle of the jaws.
  const toothCol = new THREE.Color(0.78, 0.72, 0.56);
  for (let z = -1.44; z >= -1.745; z -= 0.026) {
    const f = (z + 1.44) / -0.305; // 0 at back, 1 at snout
    const size = 0.012 + 0.012 * Math.sin(Math.PI * clamp01(f * 1.2)) + rand() * 0.004;
    const sr = ringAt(bodyRings, z);
    const jr = ringAt(jawRings, z);
    for (const sx of [-1, 1]) {
      keratin.color.copy(toothCol).multiplyScalar(0.9 + rand() * 0.15);
      keratin.spike(V(0.8 * sr.rx * sx, sr.c.y - 0.6 * sr.ryB, z), V(0, -1, 0.15), size, 0.0045, V(0, 0, 1), 0.25, 5, [HEAD, 1], 3);
      keratin.spike(V(0.62 * jr.rx * sx, jr.c.y + 0.8 * jr.ryT, z + 0.012), V(0, 1, 0.12), size * 0.8, 0.004, V(0, 0, 1), 0.2, 5, [JAW, 1], 3);
    }
  }

  // Mouth linings (wet, dark red): the palate under the skull and the floor of the jaw.
  const palateRows: { pts: THREE.Vector3[]; v: number; w: Weights }[] = [];
  const floorRows: { pts: THREE.Vector3[]; v: number; w: Weights }[] = [];
  for (let z = -1.42; z >= -1.745; z -= 0.02) {
    const sr = ringAt(bodyRings, z);
    const jr = ringAt(jawRings, z);
    const pp: THREE.Vector3[] = [];
    const fp: THREE.Vector3[] = [];
    for (let j = 0; j <= 8; j++) {
      const t = lerp(-0.72, 0.72, j / 8);
      pp.push(V(t * sr.rx, sr.c.y - sr.ryB * Math.sqrt(Math.max(0, 1 - t * t)) - 0.003, z));
      fp.push(V(t * jr.rx, jr.c.y + jr.ryT * Math.sqrt(Math.max(0, 1 - t * t)) + 0.003, z));
    }
    palateRows.push({ pts: pp, v: z, w: [HEAD, 1] });
    floorRows.push({ pts: fp, v: z, w: [JAW, 1] });
  }
  mouth.grid(palateRows);
  mouth.grid(floorRows);

  // Dorsal ridge of low, backward-leaning quills (irregular double row).
  const quillCol = new THREE.Color(0.22, 0.2, 0.15);
  let alt = 1;
  for (let z = -1.25; z <= 1.08; z += z < -0.92 ? 0.05 : 0.055) {
    const r = ringAt(bodyRings, z);
    const hump = 0.6 + 0.4 * Math.exp(-(((z + 0.75) / 0.25) ** 2)) + 0.35 * Math.exp(-((z / 0.22) ** 2));
    const taper = z < -0.92 ? 0.45 : z > 0.3 ? lerp(1, 0.35, clamp01((z - 0.3) / 0.78)) : 1;
    const h = 0.045 * hump * taper * (0.75 + rand() * 0.5);
    alt = -alt;
    const x = alt * (0.008 + rand() * 0.006);
    keratin.color.copy(quillCol).multiplyScalar(0.85 + rand() * 0.4);
    keratin.spike(V(x, r.c.y + r.ryT * 0.95, z), V(x * 4, 1, 0.95), h, 0.0075, V(0, 0, 1), 0.2, 5, bodyW(z), 3);
  }

  // ------------------------------------------------------------------ materials & meshes
  const tex = acquireTextures(variant);
  const skinMat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : 0x5a5236,
    map: tex?.map ?? null,
    bumpMap: tex?.bump ?? null,
    bumpScale: 0.9,
    roughnessMap: tex?.rough ?? null,
    roughness: 0.8,
    metalness: 0,
  });
  const keratinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0 });
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x4a1716, roughness: 0.25, metalness: 0, side: THREE.DoubleSide });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : 0xcfd3c4,
    map: tex?.eye ?? null,
    emissive: 0xb8c4b0,
    emissiveMap: tex?.eye ?? null,
    emissiveIntensity: 0.35,
    roughness: 0.12,
    metalness: 0,
  });

  const meshes: THREE.SkinnedMesh[] = [];
  const addSkinned = (b: GeoBuilder, mat: THREE.Material, name: string): void => {
    const m = new THREE.SkinnedMesh(b.geometry(), mat);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    pivot.add(m);
    meshes.push(m);
  };
  addSkinned(skin, skinMat, 'dinoSkin');
  addSkinned(keratin, keratinMat, 'dinoKeratin');
  addSkinned(mouth, mouthMat, 'dinoMouth');

  // Rigid parts parented straight to the head bone: eyes and brow ridges.
  const eyeGeo = new THREE.SphereGeometry(0.017, 20, 14);
  const browGeo = new THREE.SphereGeometry(1, 14, 10);
  const headBone = bones[HEAD];
  const headM = modelPos[HEAD];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(0.062 * sx - headM.x, 1.692 - headM.y, -1.455 - headM.z);
    eye.rotation.y = sx > 0 ? 0.35 : Math.PI - 0.35; // texture centre faces outward & a bit forward
    eye.castShadow = true;
    headBone.add(eye);
    const brow = new THREE.Mesh(browGeo, skinMat);
    brow.position.set(0.058 * sx - headM.x, 1.716 - headM.y, -1.45 - headM.z);
    brow.scale.set(0.016, 0.011, 0.045);
    brow.rotation.x = -0.15;
    brow.castShadow = true;
    headBone.add(brow);
  }

  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  for (const m of meshes) m.bind(skeleton);

  // ------------------------------------------------------------------ IK constants
  const psi = (a: THREE.Vector3, b: THREE.Vector3): number => Math.atan2(b.z - a.z, -(b.y - a.y));
  const len2 = (a: THREE.Vector3, b: THREE.Vector3): number => Math.hypot(b.z - a.z, b.y - a.y);
  const legs: LegData[] = legIdx.map((L, i) => {
    const h = modelPos[L.femur];
    const k = modelPos[L.tibia];
    const a = modelPos[L.meta];
    const b = modelPos[L.toe];
    return {
      offset: i === 0 ? 0 : 0.5,
      femur: bones[L.femur],
      tibia: bones[L.tibia],
      meta: bones[L.meta],
      toe: bones[L.toe],
      hipLocal: bones[L.femur].position.clone(),
      hipModel: h.clone(),
      ballModel: b.clone(),
      L1: len2(h, k),
      L2: len2(k, a),
      Lm: len2(a, b),
      psiF0: psi(h, k),
      psiT0: psi(k, a),
      psiM0: psi(a, b),
    };
  });
  const arms = armIdx.map((A) => ({ hum: bones[A.hum], fore: bones[A.fore], hand: bones[A.hand] }));
  const rootB = bones[ROOT];
  const spineB = [bones[SP1], bones[SP2], bones[SP3]];
  const neckB = [bones[NECK1], bones[NECK2], bones[NECK3]];
  const jawB = bones[JAW];
  const tailB = TAIL.map((i) => bones[i]);
  const headLookOrigin = V(0, 1.66, -1.45);

  // ------------------------------------------------------------------ animation state
  const S = {
    t: 0,
    phase: 0,
    brPhase: rand() * TAU,
    spd: 0,
    wListen: 0,
    wSed: 0,
    wStun: 0,
    wFlee: 0,
    wRun: 0,
    wUnc: 0,
    lookYaw: 0,
    lookPitch: 0,
    roarT: -1,
    twT: 1 + rand() * 2,
    twAge: 99,
    twYaw: 0,
    twRoll: 0,
    twPitch: 0,
    first: true,
  };
  let uncanny = false;

  const _e = new THREE.Euler(0, 0, 0, 'YXZ');
  const _q = new THREE.Quaternion();
  const _m = new THREE.Matrix4();
  const _mi = new THREE.Matrix4();
  const _one = V(1, 1, 1);
  const _ball = new THREE.Vector3();
  const _ank = new THREE.Vector3();
  const _look = new THREE.Vector3();
  const plainSkin = new THREE.Color(0x5a5236);

  function update(dtIn: number, speedIn: number, mode: DinoMode, lookAt?: THREE.Vector3): void {
    const dt = Number.isFinite(dtIn) ? clamp(dtIn, 0, 0.1) : 0;
    const speed = Number.isFinite(speedIn) ? Math.max(0, speedIn) : 0;
    const snap = S.first;
    S.first = false;
    const ease = (rate: number): number => (snap ? 1 : 1 - Math.exp(-rate * dt));
    const pose = (b: THREE.Bone, x: number, y: number, z: number, rate: number): void => {
      _e.set(x, y, z, 'YXZ');
      _q.setFromEuler(_e);
      if (rate <= 0 || snap) b.quaternion.copy(_q);
      else b.quaternion.slerp(_q, ease(rate));
    };

    S.t += dt;
    const t = S.t;

    // ---- mode weights (smoothed so switching never snaps)
    S.spd += (speed / sizeScale - S.spd) * ease(8);
    S.wListen += ((mode === 'listen' ? 1 : 0) - S.wListen) * ease(3);
    S.wSed += ((mode === 'sedated' ? 1 : 0) - S.wSed) * ease(mode === 'sedated' ? 1.6 : 1.2);
    S.wStun += ((mode === 'stunned' ? 1 : 0) - S.wStun) * ease(4);
    S.wFlee += ((mode === 'flee' ? 1 : 0) - S.wFlee) * ease(3);
    const runTarget = Math.max(sstep(2.2, 4.8, S.spd), mode === 'run' || mode === 'flee' ? sstep(0.6, 2.4, S.spd) : 0);
    S.wRun += (runTarget - S.wRun) * ease(4);
    S.wUnc += ((uncanny ? 1 : 0) - S.wUnc) * ease(1.5);
    const { wListen, wSed, wStun, wFlee, wRun, wUnc } = S;

    // ---- roar envelope
    let roarEnv = 0;
    if (S.roarT >= 0) {
      S.roarT += dt;
      const x = S.roarT / 1.4;
      if (x >= 1) S.roarT = -1;
      else roarEnv = x < 0.18 ? sstep(0, 0.18, x) : x < 0.7 ? 1 : 1 - sstep(0.7, 1, x);
    }

    // ---- gait clock (distance driven)
    const amp = sstep(0.04, 0.7, S.spd) * (1 - wSed);
    const strideL = lerp(1.6, 2.4, wRun) * (1 + 0.12 * wUnc);
    const duty = lerp(0.6, 0.38, wRun);
    S.phase = (S.phase + (S.spd * dt) / strideL) % 1;
    const ph = S.phase;
    const gaitC = ph - duty * 0.5;
    S.brPhase = (S.brPhase + dt * TAU * lerp(lerp(0.26, 0.55, wRun), 0.16, wSed)) % TAU;
    const br = Math.sin(S.brPhase);

    // ---- twitches (creepy, sudden head jerks while listening / uncanny)
    S.twAge += dt;
    S.twT -= dt;
    if (S.twT <= 0) {
      S.twT = lerp(lerp(1.0, 3.2, rand()), lerp(0.35, 1.2, rand()), wUnc);
      const chance = Math.max(wListen, wUnc * 0.7, mode === 'idle' ? 0.25 : 0) * (1 - wSed);
      if (rand() < chance) {
        S.twAge = 0;
        S.twYaw = (rand() - 0.5) * 0.7;
        S.twRoll = (rand() - 0.5) * 0.8;
        S.twPitch = (rand() - 0.5) * 0.3;
      }
    }
    const twE = (S.twAge < 0.22 ? 1 : Math.exp(-(S.twAge - 0.22) * 5)) * (1 - wSed);

    // ---- look-at target (group space -> model space)
    let yawT = 0;
    let pitchT = 0;
    let lookW = 0;
    if (lookAt) {
      _look.copy(lookAt);
      scaleGroup.worldToLocal(_look);
      const dx = _look.x - headLookOrigin.x;
      const dy = _look.y - headLookOrigin.y;
      const dz = _look.z - headLookOrigin.z;
      yawT = clamp(Math.atan2(-dx, -dz), -1.25, 1.25);
      pitchT = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.5, 0.5);
      lookW = clamp01(wListen + (mode === 'idle' ? 0.85 : 0) * (1 - amp)) * (1 - wSed) * (1 - wStun);
    }
    const lookRate = lerp(lerp(3, 1.6, wListen), 6, wUnc);
    S.lookYaw += (yawT * lookW - S.lookYaw) * ease(lookRate);
    S.lookPitch += (pitchT * lookW - S.lookPitch) * ease(lookRate);

    // ---- pelvis
    const bob = amp * Math.cos(2 * TAU * gaitC) * lerp(0.02, -0.045, wRun);
    const rootY = PELVIS_Y + bob - 0.05 * wRun * amp - 0.07 * wStun + 0.004 * br * (1 - amp);
    const rootPitch = -0.05 * wRun * amp - 0.03 * wFlee + 0.05 * wListen - 0.06 * wStun + 0.006 * br + 0.04 * roarEnv;
    const rootYaw = amp * 0.05 * Math.sin(TAU * ph) + wStun * 0.1 * Math.sin(t * 1.9);
    const rootRoll = amp * 0.035 * Math.sin(TAU * gaitC) + wStun * 0.12 * Math.sin(t * 2.7);
    rootB.position.set(0, rootY, 0);
    _e.set(rootPitch, rootYaw, rootRoll, 'YXZ');
    rootB.quaternion.setFromEuler(_e);
    _m.compose(rootB.position, rootB.quaternion, _one);
    _mi.copy(_m).invert();

    // ---- legs: foot trajectory in model space + planar 2-bone IK (+ metatarsus tilt)
    for (const L of legs) {
      const lp = (ph + L.offset) % 1;
      const sweep = strideL * duty * amp;
      const front = L.ballModel.z - sweep * 0.55;
      const back = L.ballModel.z + sweep * 0.45;
      let fz: number;
      let fy = 0;
      let extra = 0;
      let curl = 0;
      if (lp < duty) {
        fz = lerp(front, back, lp / duty); // stance: foot planted, slides back with the ground
      } else {
        const s = (lp - duty) / (1 - duty); // swing: lift, fold, reach forward
        const e = 0.5 - 0.5 * Math.cos(Math.PI * s);
        const sn = Math.sin(Math.PI * s);
        fz = lerp(back, front, e);
        fy = lerp(0.11, 0.24, wRun) * (1 + 0.3 * wUnc) * amp * sn;
        extra = 0.75 * sn * amp;
        curl = 0.7 * sn * amp;
      }
      _ball.set(L.ballModel.x, L.ballModel.y + fy, fz);
      const hipY = rootY + (L.hipModel.y - PELVIS_Y);
      const lean = Math.atan2(L.hipModel.z - fz, hipY - _ball.y);
      const theta = 0.3 + 0.6 * lean + extra; // + = ankle behind the ball
      _ank.set(_ball.x, _ball.y + L.Lm * Math.cos(theta), _ball.z + L.Lm * Math.sin(theta));
      _ball.applyMatrix4(_mi);
      _ank.applyMatrix4(_mi);

      const az = _ank.z - L.hipLocal.z;
      const ay = _ank.y - L.hipLocal.y;
      const D = clamp(Math.hypot(az, ay), Math.abs(L.L1 - L.L2) + 1e-3, L.L1 + L.L2 - 1e-3);
      const psiA = Math.atan2(az, -ay);
      const cosA = clamp((L.L1 * L.L1 + D * D - L.L2 * L.L2) / (2 * L.L1 * D), -1, 1);
      const psiF = psiA - Math.acos(cosA); // knee bends forward
      const kz = L.L1 * Math.sin(psiF);
      const ky = -L.L1 * Math.cos(psiF);
      const az2 = Math.sin(psiA) * D;
      const ay2 = -Math.cos(psiA) * D;
      const psiT = Math.atan2(az2 - kz, -(ay2 - ky));
      const bz = _ball.z - L.hipLocal.z;
      const by = _ball.y - L.hipLocal.y;
      const psiM = Math.atan2(bz - az2, -(by - ay2));
      const fR = L.psiF0 - psiF;
      const tR = L.psiT0 - psiT - fR;
      const mR = L.psiM0 - psiM - fR - tR;
      const toeR = -curl - (rootPitch + fR + tR + mR); // toes stay flat on the ground in stance

      // Sedated: relaxed, folded legs.
      pose(L.femur, lerp(fR, 0.75, wSed), 0, 0, 0);
      pose(L.tibia, lerp(tR, -1.3, wSed), 0, 0, 0);
      pose(L.meta, lerp(mR, 1.1, wSed), 0, 0, 0);
      pose(L.toe, lerp(toeR, -0.5, wSed), 0, 0, 0);
    }

    // ---- spine + breathing
    const spP: number[] = [];
    for (let k = 0; k < 3; k++) {
      const p = 0.01 * Math.sin(t * 0.9 + k) * (1 - amp) - 0.015 * wRun + 0.03 * roarEnv;
      spP.push(p);
      pose(spineB[k], p, -rootYaw * 0.35 + wStun * 0.04 * Math.sin(t * 2.1 + k), -rootRoll * 0.3, 10);
    }
    const breathAmp = lerp(0.02, 0.05, clamp01(wSed + wRun * 0.5));
    const bsx = 1 + 0.8 * breathAmp * br;
    const bsy = 1 + breathAmp * br;
    spineB[1].scale.set(bsx, bsy, 1);
    neckB[0].scale.set(1 / bsx, 1 / bsy, 1);
    for (const A of arms) A.hum.scale.set(1 / bsx, 1 / bsy, 1);

    // ---- neck (S-curve raised / lowered by mode) and stabilised head
    const headBob = amp * 0.03 * Math.cos(2 * TAU * gaitC);
    const nP = [
      0.15 * wListen - 0.12 * wFlee - 0.08 * wRun - 0.2 * wStun - 0.1 * wSed + 0.1 * roarEnv + headBob,
      0.1 * wListen - 0.08 * wFlee - 0.04 * wRun - 0.15 * wStun - 0.15 * wSed + 0.08 * roarEnv,
      -0.05 * wListen + 0.05 * wFlee - 0.05 * wStun - 0.1 * wSed + 0.05 * roarEnv,
    ];
    const yawShare = [0.2, 0.25, 0.25];
    const stunSway = wStun * 0.08 * Math.sin(t * 1.7);
    for (let k = 0; k < 3; k++) {
      pose(
        neckB[k],
        nP[k],
        S.lookYaw * yawShare[k] - rootYaw * 0.2 + 0.12 * wSed + stunSway + S.twYaw * twE * 0.15,
        S.twRoll * twE * 0.1,
        lerp(9, 16, wUnc),
      );
    }
    const stab = 0.85 * (1 - wSed);
    const sumP = rootPitch + spP[0] + spP[1] + spP[2] + nP[0] + nP[1] + nP[2];
    const headPitch =
      -sumP * stab + 0.1 * wListen - 0.05 * wFlee - 0.25 * wStun + 0.25 * roarEnv - 0.1 * wSed + S.lookPitch * 0.8 + S.twPitch * twE;
    const stunShake = wStun * 0.2 * Math.sin(t * 11) * (0.6 + 0.4 * Math.sin(t * 1.3));
    const roarShake = 0.06 * Math.sin(t * 38) * roarEnv;
    const headYaw = S.lookYaw * 0.3 + 0.15 * wSed + stunShake + roarShake + S.twYaw * twE;
    const headRoll =
      wListen * (0.22 * Math.sin(t * 0.55) + 0.12 * Math.sin(t * 1.37) + 0.35 * S.lookYaw) +
      wStun * 0.15 * Math.sin(t * 7) +
      S.twRoll * twE +
      wUnc * 0.05 * Math.sin(t * 0.8);
    pose(bones[HEAD], headPitch, headYaw, headRoll, lerp(14, 24, Math.max(wUnc, twE)));

    // ---- jaw
    const open =
      0.035 +
      0.015 * (br * 0.5 + 0.5) +
      0.05 * wListen +
      0.12 * wRun * amp +
      wStun * (0.15 + 0.05 * Math.sin(t * 5)) +
      0.14 * wSed +
      0.75 * roarEnv +
      wUnc * 0.02 * Math.sin(t * 29);
    pose(jawB, -Math.max(0, open), 0, 0, 14);

    // ---- tail: lagged counter-sway down the chain
    for (let k = 0; k < tailB.length; k++) {
      const kk = k / (tailB.length - 1);
      const yaw =
        amp * 0.075 * (0.6 + 0.6 * kk) * Math.sin(TAU * ph + Math.PI - 0.6 * k) +
        (1 - amp) * (1 - wSed) * 0.045 * (1 - 0.8 * wListen) * Math.sin(t * 0.7 - 0.5 * k) +
        wStun * 0.07 * Math.sin(t * 2.3 - 0.45 * k) -
        0.05 * wSed;
      const pitch =
        -0.02 * wRun - 0.055 * wFlee + 0.012 * Math.sin(t * 0.5 - 0.4 * k) * (1 - amp) * (1 - wSed) + amp * 0.015 * Math.cos(2 * TAU * gaitC - 0.5 * k);
      pose(tailB[k], pitch, yaw, 0, 8);
    }

    // ---- arms: tucked, flexing slightly with breath / gait, limp when sedated
    for (const A of arms) {
      const swing = amp * 0.06 * Math.sin(TAU * ph);
      const fingerTwitch = wUnc * 0.15 * Math.max(0, Math.sin(t * 9.3)) ** 8;
      pose(A.hum, lerp(0.12 + 0.04 * br + swing + 0.25 * wFlee + 0.15 * wRun, -0.25, wSed), 0, 0, 10);
      pose(A.fore, lerp(0.1 * wFlee + 0.05 * wListen, -0.35, wSed), 0, 0, 10);
      pose(A.hand, lerp(0.1 * Math.sin(t * 1.1) * wListen + fingerTwitch, -0.3, wSed), 0, 0, 12);
    }

    // ---- sedated: roll the whole animal onto its side so it lies on the floor
    const ls = smooth01(wSed);
    const roll = 1.42 * ls;
    const yc = lerp(PELVIS_Y, 0.27, ls);
    pivot.rotation.set(0, 0, roll);
    pivot.position.set(PELVIS_Y * Math.sin(roll), yc - PELVIS_Y * Math.cos(roll), 0);

    // ---- uncanny look: darker, wetter, slightly sickly
    skinMat.color.setRGB(lerp(1, 0.6, wUnc), lerp(1, 0.66, wUnc), lerp(1, 0.52, wUnc));
    if (!tex) skinMat.color.multiply(plainSkin);
    skinMat.roughness = lerp(0.8, 0.5, wUnc);
    skinMat.emissive.setRGB(0.02 * wUnc, 0.035 * wUnc, 0.01 * wUnc);
    eyeMat.emissiveIntensity = lerp(0.35, 0.8, wUnc);
  }

  return {
    group,
    update,
    setUncanny(on: boolean): void {
      uncanny = on;
    },
    roar(): void {
      if (S.roarT < 0 || S.roarT > 1.0) S.roarT = 0;
    },
    dispose(): void {
      group.removeFromParent();
      for (const m of meshes) m.geometry.dispose();
      eyeGeo.dispose();
      browGeo.dispose();
      skinMat.dispose();
      keratinMat.dispose();
      mouthMat.dispose();
      eyeMat.dispose();
      skeleton.dispose();
      if (tex) releaseTextures(variant);
    },
  };
}
