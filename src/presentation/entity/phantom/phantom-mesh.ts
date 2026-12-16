// Procedural / modular meshes: room kit, interactables, specimen and phantom models.
import * as THREE from 'three';
import type { Box } from '../../../simulation/state/simulation-state-types.ts';
import { concreteTiles, hazardStripes, metalPanels, specimenSkin, type PBRSet } from '../../texture/text-panel-texture.ts';

const std = (set: PBRSet, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ ...set, bumpScale: 1.5, metalness: 0.3, roughness: 1, ...extra });

export function createMaterials() {
  const wallSet = metalPanels(false), wallOdd = metalPanels(true);
  return {
    wall: std(wallSet, { metalness: 0.45 }),
    wallUncanny: std(wallOdd, { metalness: 0.45 }),
    floor: std(concreteTiles(), { metalness: 0.05 }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0x2a2e31, roughness: 0.9, metalness: 0.2 }),
    trim: std(hazardStripes(), { metalness: 0.1 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x23282b, roughness: 0.55, metalness: 0.7 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8f989e, roughness: 0.35, metalness: 0.9 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x9fc7d6, roughness: 0.05, transmission: 0.6, transparent: true, opacity: 0.35, metalness: 0 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d8, emissiveIntensity: 2 }),
    red: new THREE.MeshStandardMaterial({ color: 0x401010, emissive: 0xff2020, emissiveIntensity: 1.2 }),
    green: new THREE.MeshStandardMaterial({ color: 0x103010, emissive: 0x20ff60, emissiveIntensity: 1.2 }),
    skin: std(specimenSkin(false), { metalness: 0, roughness: 0.8 }),
    skinUncanny: std(specimenSkin(true), { metalness: 0, roughness: 0.6 }),
  };
}
export type Materials = ReturnType<typeof createMaterials>;

/** Box geometry whose UVs tile in world units (texture repeats every `tile` meters). */
export function worldBox(w: number, h: number, d: number, tile = 2): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // Box faces: +x,-x,+y,-y,+z,-z ; 4 verts each
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v;
    uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile);
  }
  uv.needsUpdate = true;
  return g;
}

export function boxMesh(b: Box, mat: THREE.Material, tile = 2): THREE.Mesh {
  const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
  const m = new THREE.Mesh(worldBox(w, b.height, d, tile), mat);
  m.position.set((b.minX + b.maxX) / 2, b.height / 2, (b.minZ + b.maxZ) / 2);
  m.castShadow = m.receiveShadow = true;
  return m;
}

export function floorPlane(w: number, d: number, mat: THREE.Material, tile = 4): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * d / tile);
  const m = new THREE.Mesh(g, mat);
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

export function ceilingLamp(mats: Materials): THREE.Group {
  const g = new THREE.Group();
  const housing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.4), mats.dark);
  const tube = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.22), mats.lamp.clone());
  tube.position.y = -0.07;
  g.add(housing, tube);
  g.userData.tube = tube;
  return g;
}

/** Sliding security door: two panels with hazard trim, plus a status light. */
export function securityDoor(mats: Materials): THREE.Group {
  const g = new THREE.Group();
  const mk = (side: number) => {
    const p = new THREE.Group();
    const slab = new THREE.Mesh(worldBox(1.5, 3, 0.25, 1.5), mats.wall);
    slab.position.set(side * 0.75, 1.5, 0);
    const trim = new THREE.Mesh(worldBox(1.5, 0.3, 0.27, 1), mats.trim);
    trim.position.set(side * 0.75, 0.4, 0);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.28), mats.glass);
    pane.position.set(side * 0.6, 2.1, 0);
    p.add(slab, trim, pane);
    slab.castShadow = true;
    return p;
  };
  const left = mk(-1), right = mk(1);
  g.add(left, right);
  const frame = new THREE.Mesh(worldBox(3.4, 0.25, 0.5, 1), mats.trim);
  frame.position.y = 3.1;
  g.add(frame);
  g.userData = { left, right };
  return g;
}

/** Floor-standing terminal with an angled screen. Returns the screen mesh for texture swaps. */
export function terminal(mats: Materials, screenMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(worldBox(1.0, 1.0, 0.6, 1), mats.dark);
  base.position.y = 0.5;
  const head = new THREE.Mesh(worldBox(1.0, 0.7, 0.25, 1), mats.dark);
  head.position.set(0, 1.35, -0.1);
  head.rotation.x = -0.35;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.56), screenMat);
  screen.position.set(0, 1.37, 0.03);
  screen.rotation.x = -0.35;
  const stripe = new THREE.Mesh(worldBox(1.02, 0.08, 0.62, 1), mats.trim);
  stripe.position.y = 0.05;
  g.add(base, head, screen, stripe);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  g.userData.screen = screen;
  return g;
}

/** Wall-mounted breaker with a lever that rotates (userData.lever) and a status lamp. */
export function breaker(mats: Materials): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(worldBox(0.5, 0.8, 0.2, 1), mats.dark);
  const pivot = new THREE.Group();
  pivot.position.set(0, 0, 0.12);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.08), mats.steel);
  lever.position.y = 0.17;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), mats.red);
  knob.position.y = 0.36;
  pivot.add(lever, knob);
  pivot.rotation.x = 0.9; // down = off
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), mats.red.clone());
  lamp.position.set(0.17, 0.32, 0.11);
  g.add(box, pivot, lamp);
  g.userData = { pivot, lamp };
  return g;
}

export function desk(mats: Materials): THREE.Group {
  const g = new THREE.Group();
  const top = new THREE.Mesh(worldBox(2.8, 0.08, 1.0, 1), mats.steel);
  top.position.y = 0.86;
  g.add(top);
  for (const [x, z] of [[-1.3, -0.4], [1.3, -0.4], [-1.3, 0.4], [1.3, 0.4]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.86, 0.06), mats.dark);
    leg.position.set(x, 0.43, z);
    g.add(leg);
  }
  const clutter = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.3), mats.dark);
  clutter.position.set(-0.9, 1.05, 0);
  g.add(clutter);
  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

export function keycard(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.01, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0x2288ff, emissiveIntensity: 0.6, roughness: 0.4 }));
  return m;
}

export function crate(mats: Materials, b: Box): THREE.Mesh {
  return boxMesh(b, mats.trim, 1.2);
}

export function dispenser(mats: Materials): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(worldBox(0.9, 1.9, 0.5, 1), mats.dark);
  body.position.y = 0.95;
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.05), mats.glass);
  panel.position.set(0, 1.2, 0.27);
  const light = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.06), mats.green);
  light.position.set(0, 1.75, 0.27);
  g.add(body, panel, light);
  return g;
}

export function lureMesh(): THREE.Mesh {
  return new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 12),
    new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xff8800, emissiveIntensity: 1.5 }));
}

// --------------------------------------------------------------------------------------------
// Specimen "Wader" (Lineage K): long-necked, low-slung, four legs, dorsal sensory frill.

export interface WaderRig {
  root: THREE.Group;
  body: THREE.Mesh;
  neck: THREE.Group;
  head: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
  frill: THREE.Group;
  eyes: THREE.Mesh[];
  skinMeshes: THREE.Mesh[];
}

export function createWader(mats: Materials): WaderRig {
  const root = new THREE.Group();
  const skinMeshes: THREE.Mesh[] = [];
  const skin = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, mats.skin); m.castShadow = true; skinMeshes.push(m); return m; };

  const body = skin(new THREE.CapsuleGeometry(0.42, 1.1, 6, 14));
  body.rotation.x = Math.PI / 2;
  body.position.y = 1.0;
  body.scale.set(1, 1, 0.85);
  root.add(body);

  // Neck chain (three segments) rising forward (-z is forward).
  const neck = new THREE.Group();
  neck.position.set(0, 1.15, -0.75);
  let parent: THREE.Object3D = neck;
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? 0 : 0.18, i === 0 ? 0 : -0.3);
    const m = skin(new THREE.CapsuleGeometry(0.16 - i * 0.025, 0.32, 4, 10));
    m.rotation.x = Math.PI / 2 - 0.5;
    m.position.set(0, 0.08, -0.15);
    seg.add(m);
    seg.rotation.x = -0.25;
    parent.add(seg);
    parent = seg;
  }
  const head = new THREE.Group();
  head.position.set(0, 0.22, -0.32);
  const skull = skin(new THREE.SphereGeometry(0.17, 14, 10));
  skull.scale.set(1, 0.8, 1.2);
  const snout = skin(new THREE.ConeGeometry(0.1, 0.5, 10));
  snout.rotation.x = -Math.PI / 2;
  snout.position.set(0, -0.04, -0.33);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111100, emissive: 0xc8ff40, emissiveIntensity: 0.9 });
  const eyes = [-1, 1].map((sx) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), eyeMat);
    e.position.set(sx * 0.12, 0.04, -0.1);
    return e;
  });
  head.add(skull, snout, ...eyes);
  parent.add(head);
  root.add(neck);

  // Legs: hip pivot groups so they can swing.
  const legs: THREE.Group[] = [];
  for (const [x, z] of [[-0.32, -0.45], [0.32, -0.45], [-0.32, 0.5], [0.32, 0.5]]) {
    const hip = new THREE.Group();
    hip.position.set(x, 0.95, z);
    const thigh = skin(new THREE.CapsuleGeometry(0.1, 0.42, 4, 8));
    thigh.position.y = -0.3;
    const shin = skin(new THREE.CapsuleGeometry(0.06, 0.4, 4, 8));
    shin.position.set(0, -0.72, 0.06);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.24), mats.dark);
    foot.position.set(0, -0.93, -0.04);
    hip.add(thigh, shin, foot);
    root.add(hip);
    legs.push(hip);
  }

  // Tail: tapering chain.
  const tail = new THREE.Group();
  tail.position.set(0, 1.0, 0.85);
  let tp: THREE.Object3D = tail;
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group();
    seg.position.z = i === 0 ? 0 : 0.32;
    const m = skin(new THREE.CapsuleGeometry(0.15 - i * 0.03, 0.26, 4, 8));
    m.rotation.x = Math.PI / 2;
    m.position.z = 0.16;
    seg.add(m);
    seg.rotation.x = 0.12;
    tp.add(seg);
    tp = seg;
  }
  root.add(tail);

  // Dorsal frill of sensory quills.
  const frill = new THREE.Group();
  frill.position.set(0, 1.38, 0);
  const quillMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, emissive: 0x220a00, roughness: 0.6 });
  for (let i = 0; i < 11; i++) {
    const q = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.35 + Math.sin(i / 10 * Math.PI) * 0.3, 5), quillMat);
    q.position.set(0, 0.15, -0.6 + i * 0.12);
    q.rotation.x = 0.35;
    frill.add(q);
  }
  root.add(frill);

  return { root, body, neck, head, legs, tail, frill, eyes, skinMeshes };
}

/** Stage-2 phantom: tall, thin, pale figure suggesting Subject-09. */
export function createPhantom(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.5, transparent: true, opacity: 0.82, emissive: 0x161210 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.95, 4, 10), mat);
  torso.position.y = 1.55;
  torso.scale.set(1, 1, 0.6);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), mat);
  head.position.set(0, 2.3, 0.02);
  head.rotation.z = 0.35; // the listening tilt
  g.add(torso, head);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 1.15, 4, 8), mat);
    arm.position.set(sx * 0.25, 1.35, 0);
    arm.rotation.z = sx * 0.06;
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 1.0, 4, 8), mat);
    leg.position.set(sx * 0.1, 0.55, 0);
    g.add(arm, leg);
  }
  g.userData.head = head;
  return g;
}
