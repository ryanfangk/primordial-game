// Builds the Kessler Annex from the sim layout: rooms, walls with windows and door frames, lights, furniture,
// decals and the pickups. Static geometry is merged per room (see MergedMeshBuilder) so the whole level is a few hundred draw calls.
import * as THREE from 'three';
import type { SimState, Stage } from '../../simulation/state/simulation-state-types.ts';
import {
  BREAKER_LABELS, DOORS, FREQUENCIES, H, HIDE_SPOTS, INTERACTABLES, PROPS, ROOMS, WALLS, WINDOWS, roomAt, roomLit, type Room,
} from '../../simulation/world/stage1-layout.ts';
import { interactableAvailable } from '../../simulation/interaction/interaction-focus.ts';
import { MergedMeshBuilder, createPalette, decalTexture, doorSignTexture, rng, surface, type DecalKind, type Palette, type Surface, type Frame } from '../prop/merged-mesh-builder.ts';
import { bin, buildProp, chair, fireExtinguisher, glassShards, mug, paperStack, plant, remains, wallClock, type Cond } from '../prop/prop-builders.ts';
import { beginItem, endItem, setPlacementRecording, setPlacementRoom, recordPickupSpot } from '../prop/prop-placement-audit.ts';
import { TextPanel } from '../texture/text-panel-texture.ts';

export const ATRIUM_H = 8.5;
const FLOOR: Record<string, Surface> = {
  atrium: 'terrazzo', corridor: 'vinyl', security: 'vinyl', wetlab: 'vinyl', holding: 'concrete', server: 'steelPlate', office: 'carpet',
  lockers: 'tileWhite', cold: 'concrete', break: 'vinyl', electrical: 'concrete', decon: 'tileWhite', lift: 'steelPlate',
};
const WEAR: Record<Cond, number> = { pristine: 0, used: 0.3, disturbed: 0.5, ravaged: 0.9 };

interface RoomLight { room: Room; light: THREE.PointLight; panels: THREE.Mesh[]; base: number; broken: number; flicker: boolean }

export class LevelView {
  group = new THREE.Group();
  P: Palette;
  sun: THREE.DirectionalLight;
  atriumFill: THREE.PointLight;
  private lights: RoomLight[] = [];
  private pickups = new Map<string, THREE.Object3D>();
  private breakerLevers: THREE.Object3D[] = [];
  private doors = new Map<string, { obj: THREE.Object3D; open: number; axis: 'x' | 'z' }>();
  private tunerPanel = new TextPanel(512, 256);
  private blastPanel = new TextPanel(256, 256);
  private shafts: THREE.Mesh[] = [];
  private dust: THREE.Points;
  private emergency: THREE.Mesh[] = [];
  private lastTuner = '';
  private uncanny: THREE.Object3D[] = [];

  constructor(quality: 'low' | 'high') {
    this.P = createPalette();
    const P = this.P;
    this.group.name = 'level';
    setPlacementRecording(true);
    for (const room of ROOMS) { setPlacementRoom(room.id); this.buildRoom(room, quality); }
    setPlacementRoom('');
    this.buildWalls();
    this.buildAtrium();
    this.buildOutside();
    this.buildDoorsAndPanels();
    this.buildPickups();
    setPlacementRecording(false);

    this.sun = new THREE.DirectionalLight(0xffe2b0, 3.2);
    // The sun only comes in through the atrium's glass roof and windows. Its shadow map covers the whole
    // building, because anything outside the shadow map is treated as sunlit, and the corridor was lit
    // that way even though its lights are off.
    this.sun.target.position.set(-10, 0, 0);
    this.sun.position.set(-10 - 12 * 2.4, 22 * 2.4, 18 * 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -46; sc.right = 46; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 150;
    this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.03;
    this.group.add(this.sun, this.sun.target);
    // Soft daylight bounce that stays in the atrium (a global sky light also brightened the dark corridor).
    this.atriumFill = new THREE.PointLight(0xffe9cc, 5, 22, 1);
    this.atriumFill.position.set(-38, 6, 0);
    this.group.add(this.atriumFill);

    // Dust in the sunbeams.
    const n = quality === 'high' ? 900 : 300, pos = new Float32Array(n * 3), r = rng(5);
    for (let i = 0; i < n; i++) { pos[i * 3] = -47 + r() * 18; pos[i * 3 + 1] = 0.3 + r() * 7; pos[i * 3 + 2] = -9 + r() * 18; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xfff0cc, size: 0.025, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.group.add(this.dust);
    void P;
  }

  // ------------------------------------------------------------------------------------------ rooms
  private buildRoom(room: Room, quality: 'low' | 'high') {
    const P = this.P, kit = new MergedMeshBuilder(), r = rng(room.minX * 7 + room.minZ * 13);
    const w = room.maxX - room.minX, d = room.maxZ - room.minZ, cx = (room.minX + room.maxX) / 2, cz = (room.minZ + room.maxZ) / 2;
    const cond = room.condition as Cond;
    // floor
    const fs = surface(FLOOR[room.id] ?? 'vinyl', WEAR[cond] * 0.6);
    const floorMat = new THREE.MeshStandardMaterial({ map: fs.map.clone(), bumpMap: fs.bump, bumpScale: 0.6, roughness: fs.rough });
    floorMat.map!.repeat.set(w / 2, d / 2); floorMat.map!.needsUpdate = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0, cz); floor.receiveShadow = true;
    this.group.add(floor);
    // ceiling (the atrium has a glass roof instead)
    if (room.id !== 'atrium') {
      const dark = room.id === 'holding' || room.id === 'cold' || room.id === 'electrical';
      const cs = surface(dark ? 'concrete' : 'ceilingTile', WEAR[cond] * 0.5);
      const cm = new THREE.MeshStandardMaterial({ map: cs.map.clone(), roughness: 0.95, color: dark ? 0x777777 : 0xffffff });
      cm.map!.repeat.set(w / 1.2, d / 1.2); cm.map!.needsUpdate = true;
      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(w, d), cm);
      ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, H, cz);
      ceil.castShadow = true; // the roof keeps the sun out of the rooms and the corridor
      this.group.add(ceil);
    }
    // ceiling fixtures and the room's light
    const panels: THREE.Mesh[] = [];
    let broken = 0;
    if (room.id !== 'atrium') {
      const nx = Math.max(1, Math.round(w / 4)), nz = Math.max(1, Math.round(d / 4));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = room.minX + (i + 0.5) * (w / nx), z = room.minZ + (j + 0.5) * (d / nz);
        const dead = cond === 'ravaged' ? r() < 0.5 : cond === 'disturbed' ? r() < 0.15 : false;
        if (dead) broken++;
        const panel = new THREE.Mesh(new THREE.BoxGeometry(room.id === 'corridor' ? 1.2 : 1.2, 0.04, 0.3), dead ? P.lampDead : P.lampPanel.clone());
        panel.position.set(x, H - 0.03, z);
        if (dead && r() < 0.6) { panel.rotation.z = 0.6; panel.position.y -= 0.3; } // hanging off one wire
        panel.userData.dead = dead;
        this.group.add(panel); panels.push(panel);
        kit.root(x, H - 0.06, z).box(P.steel, 1.3, 0.03, 0.4, 0, 0, 0);
      }
      const light = new THREE.PointLight(room.id === 'holding' ? 0xcfe8ff : 0xfff1dc, 0, Math.max(w, d) * 1.1, 1.6);
      light.position.set(cx, H - 0.4, cz);
      this.group.add(light);
      const base = (room.id === 'corridor' ? 9 : 14) * (1 - broken / Math.max(1, panels.length) * 0.7);
      this.lights.push({ room, light, panels, base, broken, flicker: cond !== 'pristine' && cond !== 'used' });
    }
    // furniture
    for (const p of PROPS) {
      const pc = { x: (p.box.minX + p.box.maxX) / 2, z: (p.box.minZ + p.box.maxZ) / 2 };
      if (roomAt(pc)?.id !== room.id) continue;
      const rot = p.rot ?? 0;
      const side = Math.abs(Math.sin(rot)) > 0.5;
      const bw = side ? p.box.maxZ - p.box.minZ : p.box.maxX - p.box.minX, bd = side ? p.box.maxX - p.box.minX : p.box.maxZ - p.box.minZ;
      buildProp(kit.root(pc.x, 0, pc.z, rot), P, r, p.kind, bw, bd, p.box.height ?? 1, cond);
    }
    this.decorate(room, kit, r);
    const built = kit.build(quality === 'high');
    built.name = `room:${room.id}`;
    this.group.add(built);
    this.decals(room, r);
  }

  /** Non-blocking detail: chairs, bins, signs, clocks, extinguishers, and what K-6 left behind. */
  private decorate(room: Room, kit: MergedMeshBuilder, r: () => number) {
    const P = this.P, cond = room.condition as Cond, k = (x: number, z: number, ry = 0) => kit.root(x, 0, z, ry);
    switch (room.id) {
      case 'atrium':
        for (const z of [-6, 6]) chair(k(0, 0), P, r, -44.8, z, z < 0 ? 0 : Math.PI, cond, 'plastic');
        bin(k(0, 0), P, r, -46.5, -2.2); bin(k(0, 0), P, r, -30.6, 2.2);
        wallClock(k(0, 0), P, -39, 3.2, -9.82, 0); fireExtinguisher(k(0, 0), P, -28.3, 0.4, 5, -Math.PI / 2);
        for (let i = 0; i < 5; i++) plant(k(0, 0), P, r, -47.3, 0, -8.6 + i * 4.3, 1.6);
        break;
      case 'corridor':
        for (const x of [-20, -6, 10, 26]) fireExtinguisher(k(0, 0), P, x, 0.4, -1.32, 0);
        for (const x of [-25, 0, 18]) bin(k(0, 0), P, r, x, 1.05, x === 0);
        break;
      case 'security':
        chair(k(0, 0), P, r, -20.5, -4, 2.4, cond); bin(k(0, 0), P, r, -27.4, -10.9, true);
        wallClock(k(0, 0), P, -23, 2.6, -11.32, 0); paperStack(k(0, 0), P, r, -22.5, 0.002, -7.5, 10, 1.4);
        mug(k(0, 0), P, r, -21.4, 0, -8, true);
        break;
      case 'wetlab':
        remains(k(0, 0), P, r, -10.5, -6.3, 0.6, 'labcoat');
        for (let i = 0; i < 4; i++) chair(k(0, 0), P, r, -16 + i * 3, -2.6, Math.PI, cond, 'stool');
        glassShards(k(0, 0), P, r, -6, 0.002, -6, 30, 3);
        fireExtinguisher(k(0, 0), P, -4.3, 0.4, -9, -Math.PI / 2);
        break;
      case 'holding':
        for (let i = 0; i < 8; i++) kit.root(2 + (r() - 0.5) * 3, 0, -6 + (r() - 0.5) * 3, r() * 6).box(P.steel, 0.03, 0.03, 0.6 + r() * 0.8, 0, 0, 0); // snapped bars
        kit.root(-2, 0, -9.5).box(P.plasticGrey, 0.5, 0.35, 0.4, 0, 0, 0).box(P.flesh, 0.3, 0.1, 0.25, 0, 0.35, 0); // feed bucket
        bin(k(0, 0), P, r, 9.3, -6, true);
        break;
      case 'server':
        chair(k(0, 0), P, r, 18.6, -2.5, 0.5, cond); wallClock(k(0, 0), P, 15, 2.6, -11.32, 0);
        for (let i = 0; i < 6; i++) kit.root(11 + i * 1.4, 0.02, -3.6).box(P.plasticGrey, 0.6, 0.02, 0.6, 0, 0, 0); // floor tiles lifted
        break;
      case 'office':
        plant(k(0, 0), P, r, 27.3, 0, -10.8, 1.8); bin(k(0, 0), P, r, 21, -2.2, true);
        chair(k(0, 0), P, r, 22.4, -6.8, 0.8, cond); chair(k(0, 0), P, r, 25.6, -6.8, -0.8, cond);
        paperStack(k(0, 0), P, r, 24, 0.002, -6.5, 12, 2);
        break;
      case 'lockers':
        bin(k(0, 0), P, r, -18.6, 2.2); fireExtinguisher(k(0, 0), P, -18.3, 0.4, 4, -Math.PI / 2);
        kit.root(-20.5, 0, 6).box(P.white, 0.6, 0.02, 0.4, 0, 0, 0, 0.3); // towel on the floor
        break;
      case 'cold':
        remains(k(0, 0), P, r, -13.8, 8.3, 2.2, 'uniform');
        kit.root(-12.6, 0, 9.2).box(P.black, 0.2, 0.05, 0.05, 0, 0, 0); // a torch, still on
        for (let i = 0; i < 6; i++) kit.root(-13 + (r() - 0.5) * 3, 0, 4 + r() * 4, r() * 6).box(P.white, 0.18, 0.12, 0.14, 0, 0, 0);
        break;
      case 'break':
        wallClock(k(0, 0), P, -3, 2.4, 11.32, Math.PI); bin(k(0, 0), P, r, 1.5, 10.8);
        kit.root(-1, 1.4, 11.38, Math.PI).box(P.offWhite, 1.6, 1.0, 0.02, 0, 0, 0); // notice board
        for (let i = 0; i < 6; i++) kit.root(-1.6 + (i % 3) * 0.5, 1.6 + Math.floor(i / 3) * 0.4, 11.36, Math.PI).box([P.paper, P.plasticYellow, P.paper][i % 3], 0.3, 0.25, 0.005, 0, 0, 0, 0, 0, (r() - 0.5) * 0.2);
        break;
      case 'electrical':
        for (let i = 0; i < 4; i++) kit.root(3.5 + i * 2.5, 0, 2).box(P.hazard, 1, 0.005, 0.12, 0, 0, 0, 0.6);
        kit.root(11, 0, 9.7).cyl(P.plasticYellow, 0.3, 0.3, 0.9, 0, 0, 0, 14); // cable drum
        fireExtinguisher(k(0, 0), P, 13.7, 0.4, 9.5, -Math.PI / 2);
        break;
      case 'decon':
        kit.root(19.5, 0, 10.9).box(P.hazard, 2, 1.2, 0.05, 0, 0.8, 0);
        for (let i = 0; i < 3; i++) kit.root(15.5 + i * 0.7, 0, 10.7).cyl(P.plasticYellow, 0.18, 0.18, 0.5, 0, 0, 0, 12);
        break;
    }
  }

  private decal(kind: DecalKind, x: number, z: number, w: number, d: number, rot = 0, y = 0.004, seed = 1, text = '', wall?: { ry: number }) {
    const m = new THREE.MeshStandardMaterial({ map: decalTexture(kind, seed, text), transparent: true, depthWrite: false, roughness: kind.startsWith('blood') ? 0.2 : 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
    if (wall) { mesh.rotation.y = wall.ry; mesh.position.set(x, y, z); }
    else { mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = rot; mesh.position.set(x, y, z); }
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  /** A wall-mounted door sign: a thin backing plate and a face that stays readable in the dark. */
  private doorSign(text: string, x: number, z: number, ry: number) {
    const map = doorSignTexture(text);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.225), new THREE.MeshStandardMaterial({
      map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.22, roughness: 0.5,
    }));
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.265, 0.015), new THREE.MeshStandardMaterial({ color: 0x0e2230, roughness: 0.6 }));
    const g = new THREE.Group();
    back.position.z = 0.0075; face.position.z = 0.0155;
    g.add(back, face); g.rotation.y = ry; g.position.set(x, 1.75, z);
    this.group.add(g);
  }

  private decals(room: Room, r: () => number) {
    const cond = room.condition as Cond;
    // general wear
    const stains = cond === 'pristine' ? 0 : cond === 'used' ? 2 : 4;
    for (let i = 0; i < stains; i++) this.decal('stain', room.minX + 1 + r() * (room.maxX - room.minX - 2), room.minZ + 1 + r() * (room.maxZ - room.minZ - 2), 1.5 + r() * 2, 1.5 + r() * 2, r() * 6, 0.003, i + 3);
    switch (room.id) {
      case 'wetlab':
        this.decal('bloodPool', -10.4, -6.3, 2.6, 2.6, 0.4, 0.005, 1);
        this.decal('bloodSplat', -12, -4.2, 1.6, 1.6, 1, 0.006, 2);
        this.decal('drag', -7.3, -5.9, 5, 1.2, 0.2, 0.005, 3);
        this.decal('bloodSplat', -9, 1.6, 2, 2, 0, -6.0, 4, '', { ry: 0 }); // spatter up the wall by the door
        this.decal('claw', -4.16, 1.4, 1.2, 1.2, 0, -7, 5, '', { ry: -Math.PI / 2 });
        this.decal('footprints', -4.5, -4.5, 2.2, 0.8, 0, 0.006, 6);
        break;
      case 'holding':
        this.decal('bloodPool', 3, -6.5, 2, 2, 0, 0.005, 7);
        this.decal('claw', 3, 1.6, 1.6, 1.6, 0, -1.68, 8, '', { ry: Math.PI });
        this.decal('claw', 9.84, 1.3, 1.4, 1.4, 0, -6, 9, '', { ry: -Math.PI / 2 });
        this.decal('footprints', 6, -3, 3, 1, 0.3, 0.006, 10);
        break;
      case 'cold':
        this.decal('bloodPool', -13.6, 8.4, 3, 3, 1.2, 0.005, 11);
        this.decal('bloodSplat', -15.5, 1.5, 2.2, 2.2, 0, 11.32, 12, '', { ry: Math.PI });
        this.decal('drag', -12.5, 6.8, 3, 0.9, -1.1, 0.005, 13);
        break;
      case 'corridor':
        this.decal('drag', -9, 0.3, 4, 0.7, 0.05, 0.005, 14);
        this.decal('footprints', -4, -0.2, 3, 0.8, 0, 0.006, 15);
        this.decal('footprints', 1, 0.3, 3, 0.8, 0.1, 0.006, 16);
        // Door signs sit on the wall beside each doorway at eye height. (The doorways run the full
        // wall height, so a sign above one used to hang in mid-air in the opening.)
        for (const [x, w, t] of [[-23, 1.6, 'SECURITY'], [-11, 1.8, 'WET LAB A'], [3, 1.8, 'HOLDING'], [15, 1.6, 'SERVERS'], [24, 1.6, 'DIRECTOR']] as const)
          this.doorSign(t, x + w / 2 + 0.65, -1.34, 0);
        for (const [x, w, t] of [[-23, 1.6, 'LOCKERS'], [-13, 1.6, 'COLD STORAGE'], [-3, 2.4, 'BREAK ROOM'], [8, 1.8, 'ELECTRICAL'], [21, 1.8, 'DECON']] as const)
          this.doorSign(t, x - w / 2 - 0.65, 1.34, Math.PI);
        this.decal('poster', -18.5, 1.6, 1, 1.3, 0, -1.33, 30, 'SAFETY|FIRST|DAY 212', { ry: 0 });
        this.decal('poster', 12, 1.6, 1, 1.3, 0, 1.33, 31, 'WASH|YOUR|HANDS', { ry: Math.PI });
        break;
      case 'decon':
        this.decal('bloodSmear', 25.5, 1.2, 2, 1, 0, 11.32, 17, '', { ry: Math.PI });
        break;
      case 'atrium':
        this.decal('poster', -47.83, 2.2, 2, 2.6, 0, -6, 32, 'CORVANE|INSTITUTE|Healing|the past', { ry: Math.PI / 2 });
        this.decal('poster', -47.83, 2.2, 2, 2.6, 0, 6, 33, 'KESSLER|ANNEX|Open day|June 13', { ry: Math.PI / 2 });
        break;
    }
  }

  // ------------------------------------------------------------------------------------------ walls
  private buildWalls() {
    const P = this.P, kit = new MergedMeshBuilder();
    const paint = surface('paint', 0.3), warm = surface('paintWarm', 0);
    const mPaint = new THREE.MeshStandardMaterial({ map: paint.map.clone(), bumpMap: paint.bump, bumpScale: 0.3, roughness: 0.85 });
    mPaint.map!.repeat.set(1 / 3, 1 / H); mPaint.map!.needsUpdate = true;
    const mWarm = new THREE.MeshStandardMaterial({ map: warm.map.clone(), roughness: 0.85 });
    mWarm.map!.repeat.set(1 / 4, 1 / ATRIUM_H); mWarm.map!.needsUpdate = true;
    const atriumWall = (id?: string) => !!id && (id.startsWith('airlock') || id.startsWith('atriumN') || id.startsWith('receptionS'));
    // planar UVs in world metres so textures never stretch
    const boxGeo = (w: number, h: number, d: number) => {
      const g = new THREE.BoxGeometry(w, h, d);
      const uv = g.attributes.uv as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute, p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        const ax = Math.abs(n.getX(i)), az = Math.abs(n.getZ(i));
        const u = ax > 0.5 ? p.getZ(i) + d / 2 : az > 0.5 ? p.getX(i) + w / 2 : p.getX(i);
        uv.setXY(i, u, p.getY(i) + h / 2);
      }
      return g;
    };
    const place = (minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(boxGeo(maxX - minX, maxY - minY, maxZ - minZ), mat);
      m.position.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
      m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
      this.group.add(m);
    };
    for (const w of WALLS) {
      const tall = atriumWall(w.id);
      const top = tall ? ATRIUM_H : H, mat = tall ? mWarm : mPaint;
      const wins = WINDOWS.filter((win) => Math.abs((w.minZ + w.maxZ) / 2 - win.z) < 0.3 && win.maxX > w.minX && win.minX < w.maxX && w.maxX - w.minX > w.maxZ - w.minZ);
      if (!wins.length) { place(w.minX, w.maxX, 0, top, w.minZ, w.maxZ, mat); continue; }
      let x = w.minX;
      for (const win of wins.sort((a, b) => a.minX - b.minX)) {
        if (win.minX > x) place(x, win.minX, 0, top, w.minZ, w.maxZ, mat);
        const head = tall ? ATRIUM_H - 0.6 : win.head;
        place(win.minX, win.maxX, 0, win.sill, w.minZ, w.maxZ, mat);
        place(win.minX, win.maxX, head, top, w.minZ, w.maxZ, mat);
        // glass, frame and mullions
        const f = kit.root((win.minX + win.maxX) / 2, 0, (w.minZ + w.maxZ) / 2);
        const ww = win.maxX - win.minX, hh = head - win.sill;
        f.box(P.glass, ww, hh, 0.02, 0, win.sill, 0);
        f.box(P.darkMetal, ww, 0.06, 0.12, 0, win.sill, 0).box(P.darkMetal, ww, 0.06, 0.12, 0, head - 0.06, 0);
        for (let i = 0; i <= Math.round(ww / 1.2); i++) f.box(P.darkMetal, 0.06, hh, 0.1, -ww / 2 + (i / Math.round(ww / 1.2)) * ww, win.sill, 0);
        if (tall) for (let i = 1; i < 4; i++) f.box(P.darkMetal, ww, 0.05, 0.08, 0, win.sill + (hh * i) / 4, 0);
        x = win.maxX;
      }
      if (x < w.maxX) place(x, w.maxX, 0, top, w.minZ, w.maxZ, mat);
    }
    // the atrium's east face above the corridor and room walls, up to the roof
    place(-28.15, -27.85, H, ATRIUM_H, -10.15, 10.15, mWarm);
    // door frames: find gaps between collinear wall pieces
    const frames = (horiz: boolean) => {
      const list = WALLS.filter((w) => (horiz ? w.maxX - w.minX > w.maxZ - w.minZ : w.maxZ - w.minZ > w.maxX - w.minX));
      for (const a of list) for (const b of list) {
        if (a === b) continue;
        const sameLine = horiz ? Math.abs(a.minZ - b.minZ) < 0.01 : Math.abs(a.minX - b.minX) < 0.01;
        if (!sameLine) continue;
        const gap = horiz ? b.minX - a.maxX : b.minZ - a.maxZ;
        if (gap < 0.8 || gap > 3) continue;
        const c = horiz ? (a.maxX + b.minX) / 2 : (a.maxZ + b.minZ) / 2;
        const line = horiz ? (a.minZ + a.maxZ) / 2 : (a.minX + a.maxX) / 2;
        const f = horiz ? kit.root(c, 0, line) : kit.root(line, 0, c, Math.PI / 2);
        f.box(P.darkMetal, 0.08, 2.4, 0.34, -gap / 2 + 0.04, 0, 0).box(P.darkMetal, 0.08, 2.4, 0.34, gap / 2 - 0.04, 0, 0).box(P.darkMetal, gap, 0.1, 0.34, 0, 2.4, 0);
        if (H > 2.5) { const m = horiz ? [c - gap / 2, c + gap / 2, 2.5, H, a.minZ, a.maxZ] : [a.minX, a.maxX, 2.5, H, c - gap / 2, c + gap / 2]; place(m[0], m[1], m[2], m[3], m[4], m[5], mPaint); }
        // A card reader beside each doorway, on both faces, mounted flat on the wall (it used to
        // hover 3 cm off the wall as a bare green tile).
        const half = (horiz ? a.maxZ - a.minZ : a.maxX - a.minX) / 2;
        for (const side of [1, -1]) {
          const z = side * (half + 0.012);
          f.box(P.darkMetal, 0.09, 0.14, 0.024, gap / 2 + 0.16, 1.2, z).box(P.ledGreen as THREE.Material, 0.05, 0.012, 0.03, gap / 2 + 0.16, 1.3, z);
        }
      }
    };
    frames(true); frames(false);
    this.group.add(kit.build());
  }

  // ------------------------------------------------------------------------------------------ atrium
  private buildAtrium() {
    const P = this.P, kit = new MergedMeshBuilder(), r = rng(99);
    const R = kit.root(-38, 0, 0);
    // glass roof with steel beams
    R.box(P.glass, 20, 0.03, 20, 0, ATRIUM_H, 0);
    for (let i = 0; i <= 10; i++) { R.box(P.steel, 0.12, 0.25, 20, -10 + i * 2, ATRIUM_H - 0.25, 0); R.box(P.steel, 20, 0.12, 0.1, 0, ATRIUM_H - 0.12, -10 + i * 2); }
    // mezzanine balcony along the north wall with a glass rail
    R.box(P.offWhite, 20, 0.3, 2.4, 0, 4.2, -8.8).box(P.glass, 20, 1.0, 0.03, 0, 4.5, -7.6).rod(P.chrome, 0.03, 20, 0, 5.5, -7.6);
    for (let i = 0; i < 5; i++) R.cyl(P.offWhite, 0.18, 0.18, 4.2, -8 + i * 4, 0, -7.8, 16);
    // a sauropod cast hanging from the roof: vertebrae chain, ribs, legs, long neck and tail
    const S = kit.root(-37, 3.6, 2, -0.4);
    const spine = (t: number) => ({ x: -4.5 + t * 9, y: 1.2 + Math.sin(t * Math.PI) * 0.4 + (t < 0.25 ? (0.25 - t) * 6 : 0) - (t > 0.75 ? (t - 0.75) * 2.5 : 0) });
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, p = spine(t), s = 0.06 + Math.sin(t * Math.PI) * 0.12;
      S.ball(P.bone, s * 1.4, s * 1.8, s * 1.4, p.x, p.y, 0);
      if (t > 0.35 && t < 0.65 && i % 2 === 0) for (const side of [-1, 1]) S.sub(p.x, p.y, 0, 0, side * 0.25, 0).rod(P.bone, 0.025, 1.4, 0, -0.5, side * 0.4, Math.PI / 2 - side * 0.5);
    }
    S.ball(P.bone, 0.35, 0.25, 0.22, -4.75, 2.85, 0).ball(P.bone, 0.2, 0.12, 0.14, -5.05, 2.78, 0); // skull
    for (const [x, z] of [[-1.2, -0.45], [-1.2, 0.45], [1.6, -0.45], [1.6, 0.45]]) S.sub(x, 1.1, z).rod(P.bone, 0.07, 1.6, 0, -0.75, 0, 0).ball(P.bone, 0.22, 0.12, 0.22, 0, -1.55, 0);
    for (let i = 0; i < 4; i++) kit.root(-37 - 3 + i * 2, 0, 2).rod(P.chrome, 0.006, ATRIUM_H - 4.6, 0, 4.8 + (ATRIUM_H - 4.6) / 2, 0, 0, 4); // cables
    // entrance: glass doors and canopy on the west wall
    const E = kit.root(-47.86, 0, 0, Math.PI / 2);
    E.box(P.glass, 4.2, 2.8, 0.04, 0, 0, 0).box(P.darkMetal, 4.4, 0.12, 0.16, 0, 2.8, 0).box(P.darkMetal, 0.08, 2.8, 0.16, 0, 0, 0);
    E.box(P.steel, 0.04, 0.6, 0.06, -0.2, 0.9, 0.08).box(P.steel, 0.04, 0.6, 0.06, 0.2, 0.9, 0.08);
    E.box(P.rubber, 3, 0.01, 1.6, 0, 0, 1);
    // name lettering on the north mezzanine fascia
    const letters = new TextPanel(1024, 128);
    letters.draw(['CORVANE INSTITUTE  ·  KESSLER ANNEX'], { bg: '#e6dccb', fg: '#3b4a52', size: 64, scan: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 1.5), new THREE.MeshStandardMaterial({ map: letters.texture, roughness: 0.7 }));
    sign.position.set(-38, 4.35, -7.59); this.group.add(sign);
    void r;
    this.group.add(kit.build());

    // light shafts from the roof and the south glass (additive, soft-edged)
    const shaftTex = (() => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 256;
      const x = c.getContext('2d')!;
      const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(255,236,190,0.0)'); g.addColorStop(0.15, 'rgba(255,236,190,0.5)'); g.addColorStop(1, 'rgba(255,236,190,0)');
      x.fillStyle = g; x.fillRect(0, 0, 64, 256);
      const e = x.createLinearGradient(0, 0, 64, 0); e.addColorStop(0, 'rgba(0,0,0,1)'); e.addColorStop(0.3, 'rgba(0,0,0,0)'); e.addColorStop(0.7, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(0,0,0,1)');
      x.globalCompositeOperation = 'destination-out'; x.fillStyle = e; x.fillRect(0, 0, 64, 256);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const shaftMat = new THREE.MeshBasicMaterial({ map: shaftTex, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6 + (i % 3) * 0.6, 11), shaftMat);
      m.position.set(-45 + i * 2.6, 4.2, -3 + (i % 2) * 5);
      m.rotation.set(0, 0.5, 0.55);
      this.group.add(m); this.shafts.push(m);
      const m2 = m.clone(); m2.rotation.y += Math.PI / 2; this.group.add(m2); this.shafts.push(m2);
    }
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4), shaftMat);
      m.position.set(-44.7 + i * 5.4, 1.4, 8.4); m.rotation.set(-Math.PI / 2 + 0.75, 0, 0);
      this.group.add(m); this.shafts.push(m);
    }
  }

  /** What you see through windows: a planted light well and sky. */
  private buildOutside() {
    const P = this.P, kit = new MergedMeshBuilder(), r = rng(3);
    const ground = kit.root(-28, -0.02, 14);
    ground.box(P.soil, 60, 0.02, 6, 0, 0, 0);
    for (let i = 0; i < 40; i++) plant(kit.root(0, 0), P, r, -50 + r() * 54, 0, 13 + r() * 2.8, 2 + r() * 3);
    kit.root(-28, 0, 17).box(P.offWhite, 64, 6, 0.3, 0, 0, 0);
    this.group.add(kit.build(false));
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(80, 30), new THREE.MeshBasicMaterial({ color: 0xbfe0ff, fog: false }));
    sky.position.set(-28, 12, 16.8); sky.rotation.y = Math.PI; this.group.add(sky);
  }

  // ------------------------------------------------------------------------------------------ doors, panels
  private buildDoorsAndPanels() {
    const P = this.P;
    for (const d of DOORS) {
      const kit = new MergedMeshBuilder(), b = d.box;
      const w = d.axis === 'x' ? b.maxX - b.minX : b.maxZ - b.minZ;
      const f = kit.root(0, 0, 0, d.axis === 'x' ? 0 : Math.PI / 2);
      if (d.id === 'blast') {
        f.box(P.darkMetal, w, H, 0.3, 0, 0, 0);
        for (let i = 0; i < 6; i++) f.box(P.hazard, w, 0.12, 0.32, 0, 0.3 + i * 0.5, 0, 0, 0, i % 2 ? 0.3 : -0.3);
      } else {
        f.box(P.woodLight, w, 2.3, 0.06, 0, 0, 0).box(P.brass, 0.15, 0.03, 0.05, w / 2 - 0.15, 1.0, 0.05).box(P.glass, 0.3, 0.8, 0.07, 0, 1.3, 0);
      }
      const obj = kit.build();
      obj.position.set((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2);
      this.group.add(obj);
      this.doors.set(d.id, { obj, open: 0, axis: d.axis });
    }
    // breaker levers
    for (let i = 0; i < 3; i++) {
      const it = INTERACTABLES.find((x) => x.id === `breaker${i}`)!;
      const box = new THREE.Group();
      box.position.set(13.55, 1.3, it.pos.z);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.45), P.plasticGrey); box.add(plate);
      const label = new TextPanel(128, 128); label.draw([BREAKER_LABELS[i]], { bg: '#e3b62c', fg: '#111', size: 90, scan: false });
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ map: label.texture }));
      lab.position.set(-0.035, 0.36, 0); lab.rotation.y = -Math.PI / 2; box.add(lab);
      const lever = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.06), P.plasticRed); handle.position.y = 0.16; lever.add(handle);
      lever.position.set(-0.06, 0, 0); lever.rotation.z = -0.6; box.add(lever);
      this.breakerLevers.push(lever);
      this.group.add(box);
    }
    // tuner screen and blast door panel
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.42), new THREE.MeshBasicMaterial({ map: this.tunerPanel.texture }));
    t.position.set(19.27, 1.15, -2.9); t.rotation.y = -Math.PI / 2; this.group.add(t);
    const bp = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: this.blastPanel.texture }));
    bp.position.set(27, 1.35, -1.33); this.group.add(bp);
    // emergency lights along the corridor (shown before power is back)
    for (let x = -26; x <= 26; x += 6) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
      m.position.set(x, 2.9, -1.3); this.group.add(m); this.emergency.push(m);
    }
    // hide spot hints: a faint mark on lockers / desks you can use
    for (const h of HIDE_SPOTS) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.16, 24), new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.35, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(h.exit.x, 0.01, h.exit.z); m.name = 'hidehint';
      this.group.add(m);
    }
  }

  // ------------------------------------------------------------------------------------------ pickups
  private buildPickups() {
    const P = this.P;
    // `rest` is where the item sits when it isn't at the interact point itself (an item on a counter
    // is picked up from in front of the counter). The placement audit checks the item rests there.
    const make = (id: string, build: (f: Frame) => void, y: number, rest?: { x: number; z: number; ry?: number }) => {
      const it = INTERACTABLES.find((x) => x.id === id);
      if (!it) return;
      const px = rest?.x ?? it.pos.x, pz = rest?.z ?? it.pos.z;
      const kit = new MergedMeshBuilder();
      beginItem(`pickup:${id}`); build(kit.root(px, y, pz, rest?.ry ?? 0)); endItem();
      recordPickupSpot(`pickup:${id}`, { x: px, z: pz }, it.pos);
      const g = kit.build(false);
      // a soft glint so pickups read in the dark
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff4c0, transparent: true, opacity: 0.7 }));
      glow.position.set(px, y + 0.12, pz); glow.name = 'glint'; g.add(glow);
      this.group.add(g); this.pickups.set(id, g);
    };
    make('frontdesk', (f) => f.box(P.white, 0.09, 0.005, 0.06, 0, 0, 0).box(P.plasticYellow, 0.07, 0.002, 0.07, 0.05, 0.005, 0.02).sub(-0.2, 0, 0).cyl(P.mugRed, 0.042, 0.038, 0.1, 0, 0, 0, 12), 1.14, { x: -37.75, z: -5.35 }); // on the front counter, picked up from in front of it
    make('lanyard', (f) => f.box(P.plasticBlue, 0.5, 0.004, 0.02, 0, 0, 0, 0.6).box(P.white, 0.06, 0.004, 0.09, 0.22, 0.004, 0.14).box(P.blood, 0.12, 0.002, 0.03, -0.1, 0.005, -0.05), 0.005);
    make('keycard', (f) => f.box(P.white, 0.09, 0.005, 0.055, 0, 0, 0, 0.3), 0.81);
    make('tranq', (f) => f.box(P.darkMetal, 0.9, 0.06, 0.05, 0, 0.04, 0).box(P.woodDark, 0.3, 0.12, 0.05, 0.4, 0, 0).cyl(P.black, 0.03, 0.03, 0.2, -0.1, 0.1, 0, 8, 0, Math.PI / 2), 1.15, { x: -19.0, z: -8, ry: Math.PI / 2 }); // on the armory's pull-out shelf
    make('smg', (f) => f.box(P.black, 0.45, 0.1, 0.06, 0, 0.02, 0, 0.7).box(P.black, 0.05, 0.2, 0.04, 0.05, -0.02, 0.06, 0.7), 0.04);
    make('flame', (f) => f.cyl(P.fireRed, 0.08, 0.08, 0.5, 0, 0, 0, 12).box(P.darkMetal, 0.7, 0.07, 0.07, 0, 0.3, 0.12), 0); // stands on the floor
    make('vial', (f) => f.cyl(P.glass, 0.015, 0.015, 0.08, 0, 0, 0, 8).cyl(P.liquidGreen, 0.013, 0.013, 0.05, 0, 0.002, 0, 8), 0.96);
    make('tag', (f) => f.box(P.plasticYellow, 0.08, 0.004, 0.06, 0, 0, 0, 0.4), 0.01);
    make('polaroid', (f) => f.box(P.white, 0.09, 0.003, 0.11, 0, 0, 0, -0.3).box(P.darkMetal, 0.075, 0.002, 0.075, 0, 0.002, -0.01, -0.3), 0.79);
    make('clipboard', (f) => f.box(P.woodLight, 0.23, 0.01, 0.32, 0, 0, 0, 0.5).box(P.paper, 0.21, 0.004, 0.28, 0, 0.01, 0.01, 0.5).box(P.steel, 0.08, 0.02, 0.03, 0, 0.012, -0.13, 0.5), 0.95);
    make('dictaphone', (f) => f.box(P.black, 0.05, 0.02, 0.12, 0, 0, 0, 1).box(P.ledRed as THREE.Material, 0.01, 0.005, 0.01, 0.0, 0.02, -0.04, 1), 1.01);
  }

  // ------------------------------------------------------------------------------------------ per frame
  update(s: SimState, eye: THREE.Vector3, dt: number, stage: Stage, time: number) {
    // pickups
    for (const [id, obj] of this.pickups) {
      // The check-in items stay on the counter until check-in completes; everything else follows
      // the same story gates as its prompt, so nothing shows before the story puts it there.
      obj.visible = id === 'frontdesk' ? !s.objectives.checkin : interactableAvailable(s, id);
      const glint = obj.getObjectByName('glint');
      if (glint) glint.scale.setScalar(0.7 + 0.3 * Math.sin(time * 3 + glint.position.x));
    }
    // lights: power, condition, stage, distance culling (intensity only: the light count never changes)
    for (const L of this.lights) {
      const lit = roomLit(L.room, s.power);
      const cx = (L.room.minX + L.room.maxX) / 2, cz = (L.room.minZ + L.room.maxZ) / 2;
      const far = Math.hypot(eye.x - cx, eye.z - cz) > 30;
      let k = lit ? 1 : 0;
      if (lit && L.flicker) k *= Math.sin(time * 23 + cx) > 0.85 || Math.sin(time * 1.3 + cz) > 0.97 ? 0.2 : 1;
      if (lit && stage > 0) k *= 1 - s.flicker * 0.6;
      const tint = stage === 2 ? 0xff9a8a : stage === 1 ? 0xe8fff0 : 0xfff1dc;
      L.light.color.setHex(tint);
      L.light.intensity = far ? 0 : L.base * k;
      for (const p of L.panels) {
        if (p.userData.dead) continue;
        const m = p.material as THREE.MeshStandardMaterial;
        m.emissiveIntensity = 2.2 * k; m.emissive.setHex(tint);
      }
    }
    for (const m of this.emergency) m.visible = !s.power && Math.sin(time * 2) > -0.3;
    // breakers and doors
    for (let i = 0; i < 3; i++) {
      const on = s.power || s.breakerInput.includes(i);
      this.breakerLevers[i].rotation.z += ((on ? 0.6 : -0.6) - this.breakerLevers[i].rotation.z) * Math.min(1, dt * 10);
    }
    for (const [id, d] of this.doors) {
      const open = s.doorsOpen.includes(id) ? 1 : 0;
      d.open += (open - d.open) * Math.min(1, dt * 2);
      d.obj.position.y = id === 'blast' ? d.open * (H - 0.2) : 0;
      if (id === 'office') d.obj.visible = d.open < 0.95, d.obj.position.x = 24 + d.open * 1.5;
    }
    // screens
    const tun = s.power ? `${FREQUENCIES[s.freqIndex].toFixed(1)}|${s.objectives.frequency}` : 'off';
    if (tun !== this.lastTuner) {
      this.lastTuner = tun;
      if (!s.power) this.tunerPanel.draw(['', '   NO POWER'], { bg: '#050505', fg: '#333' });
      else this.tunerPanel.draw([`LOCK FREQ  ${FREQUENCIES[s.freqIndex].toFixed(1)} MHz`, s.objectives.frequency ? 'STATUS  MATCHED' : 'STATUS  MISMATCH', '[E] step'], { title: 'CONTAINMENT LOCK', fg: s.objectives.frequency ? '#7dffb0' : '#ffb07d' });
      this.blastPanel.draw([s.doorsOpen.includes('blast') ? 'OPEN' : s.power ? 'SEALED' : 'NO POWER'], { bg: '#100', fg: s.doorsOpen.includes('blast') ? '#7dffb0' : '#ff5040', size: 48 });
    }
    // sunbeams and dust
    const inAtrium = eye.x < -27;
    for (const m of this.shafts) m.visible = inAtrium;
    this.dust.visible = inAtrium;
    const pos = this.dust.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 7) pos.setY(i, ((pos.getY(i) + dt * 0.05 - 0.3) % 7) + 0.3);
    pos.needsUpdate = true;
    this.sun.intensity = stage === 2 ? 1.2 : 3.2;
    void this.uncanny;
  }
}
