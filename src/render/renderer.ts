// Three.js view of the sim. Reads SimState + events; never mutates the sim.
import * as THREE from 'three';
import type { SimEvent, SimState, Stage } from '../sim/types.ts';
import { DOOR, FREQUENCIES, INTERACTABLES, ROOM, VESTIBULE, WALLS, breakerSequenceText, trackerContacts } from '../sim/index.ts';
import {
  boxMesh, breaker, ceilingLamp, createMaterials, createPhantom, createWader, desk, dispenser, floorPlane, keycard,
  lureMesh, securityDoor, terminal, type Materials, type WaderRig,
} from '../assets/meshes.ts';
import { TextPanel } from '../assets/textures.ts';
import { MotionTracker } from '../assets/tracker.ts';

const EYE = { walk: 1.65, sprint: 1.62, crouch: 1.05 };
const STAGE_LOOK = [
  { lamp: 0xfff2d8, power: 26, hemi: 0.35, hemiSky: 0xbfd4e0, fog: 0x0b0d0e, density: 0.018, exposure: 1.0 },
  { lamp: 0xd8ffe6, power: 20, hemi: 0.22, hemiSky: 0x9fc0b0, fog: 0x070a08, density: 0.032, exposure: 0.95 },
  { lamp: 0xff5a48, power: 14, hemi: 0.1, hemiSky: 0x6040a0, fog: 0x120507, density: 0.055, exposure: 0.9 },
];
const TOMAS_LOG = [
  ['WORK ORDER #4471  BILGE PUMP 3', 'Status: CLOSED   Tech: T. OKAFOR', 'Replaced impeller. Cycles every 40s.', 'PLEASE close the hatch, the', 'Waders hate the draft.', 'Also who took my mug.'],
  ['WORK ORDER #4471  BILGE PUMP 3', 'Timestamp 03:12:07 (edited 03:08:55)', 'Pump 3 is OFF. Breaker is OFF.', 'I can hear it cycling.', 'Found my mug. In the tank room.', 'Upside down. Dry.'],
  ['Notes: Notes: Notes: please close', 'the hatch they hate the draft', 'please close the hatch', '', '            it is closed now', '            thank you, Tomas'],
];

export class GameRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(72, 1, 0.05, 80);
  private mats: Materials;
  private lamps: { light: THREE.PointLight; tube: THREE.Mesh }[] = [];
  private hemi: THREE.HemisphereLight;
  private flashlight: THREE.SpotLight;
  private fog: THREE.FogExp2;
  private wallMeshes: THREE.Mesh[] = [];
  private waders: WaderRig[] = [];
  private phantom: THREE.Group;
  private lure: THREE.Mesh;
  private door: THREE.Group;
  private breakers: THREE.Group[] = [];
  private keycardMesh: THREE.Mesh;
  private freqPanel = new TextPanel();
  private doorPanel = new TextPanel(512, 320);
  private diagram = new TextPanel(512, 256);
  private logBoard = new TextPanel(640, 320);
  private ghostSign: THREE.Mesh;
  tracker = new MotionTracker();
  private gun = new THREE.Group();
  private trackerRaise = 0;
  private recoil = 0;
  private bob = 0;
  private eye = EYE.walk;
  private doorAnim = 0;
  private tracers: { line: THREE.Line; life: number }[] = [];
  private stage: Stage = 0;
  private shake = 0;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.mats = createMaterials();
    this.fog = new THREE.FogExp2(0x0b0d0e, 0.02);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x050606);
    this.hemi = new THREE.HemisphereLight(0xbfd4e0, 0x202020, 0.35);
    this.scene.add(this.hemi);

    this.flashlight = new THREE.SpotLight(0xfff6e0, 0, 22, 0.42, 0.45, 1.6);
    this.flashlight.castShadow = true;
    this.flashlight.shadow.mapSize.set(1024, 1024);
    this.flashlight.position.set(0.15, -0.1, 0);
    this.camera.add(this.flashlight, this.flashlight.target);
    this.flashlight.target.position.set(0, -0.1, -5);

    this.buildWorld();
    this.door = securityDoor(this.mats);
    this.door.position.set(0, 0, (DOOR.minZ + DOOR.maxZ) / 2);
    this.scene.add(this.door);

    for (let i = 0; i < 3; i++) {
      const w = createWader(this.mats);
      this.scene.add(w.root);
      this.waders.push(w);
    }
    this.phantom = createPhantom();
    this.phantom.visible = false;
    this.scene.add(this.phantom);
    this.lure = lureMesh();
    this.lure.visible = false;
    this.scene.add(this.lure);
    this.keycardMesh = keycard();
    this.keycardMesh.position.set(-8.2, 0.92, 7.8);
    this.scene.add(this.keycardMesh);

    // Ghost exit sign: appears on the wrong wall at Stage 2 (impossible symmetry).
    const sign = new TextPanel(256, 96);
    sign.draw(['  EXIT'], { bg: '#0a2a10', fg: '#3dff7a', size: 46, scan: false });
    const signMat = new THREE.MeshBasicMaterial({ map: sign.texture, toneMapped: false });
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.38), signMat);
    exitSign.position.set(0, 3.45, -ROOM.half + 0.02);
    this.scene.add(exitSign);
    this.ghostSign = exitSign.clone();
    this.ghostSign.position.set(0, 3.45, ROOM.half - 0.02);
    this.ghostSign.rotation.y = Math.PI;
    this.ghostSign.visible = false;
    this.scene.add(this.ghostSign);

    // Held items: tracker (left hand) and tranquilizer pistol (right hand).
    this.tracker.group.scale.setScalar(1.25);
    this.camera.add(this.tracker.group);
    const gm = new THREE.MeshStandardMaterial({ color: 0x2a2f33, roughness: 0.5, metalness: 0.7 });
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.32, 10), gm);
    barrel.rotation.x = Math.PI / 2;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.06), gm);
    grip.position.set(0, -0.07, 0.11); grip.rotation.x = -0.25;
    const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: 0x40c0ff, emissive: 0x1060a0, emissiveIntensity: 1, transparent: true, opacity: 0.8 }));
    vial.position.set(0, 0.04, 0.04); vial.rotation.x = Math.PI / 2;
    this.gun.add(barrel, grip, vial);
    this.camera.add(this.gun);

    addEventListener('resize', () => this.resize());
    this.resize();
  }

  private resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private buildWorld() {
    const m = this.mats;
    const H = ROOM.height;
    for (const b of WALLS) {
      if (b.id?.startsWith('crate')) { this.scene.add(boxMesh(b, m.trim, 1.2)); continue; }
      if (b.id === 'desk' || b.id === 'terminal' || b.id === 'dispenserBox') continue; // have their own meshes
      const mesh = boxMesh(b, m.wall, 2);
      if (b.id === 'lintel') mesh.position.y = 3 + b.height / 2;
      this.wallMeshes.push(mesh);
      this.scene.add(mesh);
    }
    const floor = floorPlane(ROOM.half * 2, ROOM.half * 2, m.floor);
    this.scene.add(floor);
    const vw = VESTIBULE.maxX - VESTIBULE.minX, vd = VESTIBULE.maxZ - VESTIBULE.minZ;
    const vf = floorPlane(vw, vd, m.floor);
    vf.position.set(0, 0.001, (VESTIBULE.minZ + VESTIBULE.maxZ) / 2);
    this.scene.add(vf);
    const ceil = floorPlane(ROOM.half * 2, ROOM.half * 2, m.ceiling);
    ceil.rotation.x = Math.PI / 2; ceil.position.y = H;
    this.scene.add(ceil);
    const vc = floorPlane(vw, vd, m.ceiling);
    vc.rotation.x = Math.PI / 2; vc.position.set(0, 3.2, (VESTIBULE.minZ + VESTIBULE.maxZ) / 2);
    this.scene.add(vc);
    // hazard floor strip at the door threshold
    const strip = floorPlane(3.4, 0.5, m.trim, 1);
    strip.position.set(0, 0.003, -9.6);
    this.scene.add(strip);

    // Lamps: four point lights around the loop + one in the vestibule.
    for (const [x, z, y] of [[-6, -6, H], [6, -6, H], [6, 6, H], [-6, 6, H], [0, -12, 3.2]]) {
      const fixture = ceilingLamp(m);
      fixture.position.set(x, y - 0.07, z);
      this.scene.add(fixture);
      const light = new THREE.PointLight(0xfff2d8, 26, 16, 1.6);
      light.position.set(x, y - 0.4, z);
      this.scene.add(light);
      this.lamps.push({ light, tube: fixture.userData.tube });
    }

    const d = desk(m);
    d.position.set(-8.2, 0, 7.8);
    this.scene.add(d);

    // Breakers on the east wall, wiring diagram above them.
    for (let i = 0; i < 3; i++) {
      const it = INTERACTABLES.find((x) => x.id === `breaker${i}`)!;
      const b = breaker(m);
      b.position.set(ROOM.half - 0.12, 1.4, it.pos.z);
      b.rotation.y = -Math.PI / 2;
      this.scene.add(b);
      this.breakers.push(b);
      const label = new TextPanel(128, 128);
      label.draw([' ' + 'ABC'[i]], { bg: '#e0b020', fg: '#111', size: 80, scan: false });
      const lm = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.25), new THREE.MeshStandardMaterial({ map: label.texture }));
      lm.position.set(ROOM.half - 0.02, 2.0, it.pos.z);
      lm.rotation.y = -Math.PI / 2;
      this.scene.add(lm);
    }
    const dm = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshBasicMaterial({ map: this.diagram.texture, toneMapped: false }));
    dm.position.set(ROOM.half - 0.02, 2.9, 0);
    dm.rotation.y = -Math.PI / 2;
    this.scene.add(dm);

    // Frequency terminal on the west wall.
    const ft = terminal(m, new THREE.MeshBasicMaterial({ map: this.freqPanel.texture, toneMapped: false }));
    ft.position.set(-ROOM.half + 0.45, 0, 0);
    ft.rotation.y = Math.PI / 2;
    this.scene.add(ft);

    // Door panel beside the door.
    const dp = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), new THREE.MeshBasicMaterial({ map: this.doorPanel.texture, toneMapped: false }));
    dp.position.set(2.4, 1.45, -ROOM.half + 0.02);
    this.scene.add(dp);
    const dpBox = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.05), m.dark);
    dpBox.position.set(2.4, 1.45, -ROOM.half + 0.0);
    this.scene.add(dpBox);

    const disp = dispenser(m);
    disp.position.set(ROOM.half - 0.3, 0, 8);
    disp.rotation.y = -Math.PI / 2;
    this.scene.add(disp);

    // Maintenance log board on the south wall (text shifts with the uncanny stage).
    const lb = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshBasicMaterial({ map: this.logBoard.texture, toneMapped: false }));
    lb.position.set(-4.5, 2.0, ROOM.half - 0.02);
    lb.rotation.y = Math.PI;
    this.scene.add(lb);
  }

  /** Redraw the diegetic screens from sim state. */
  refreshScreens(s: SimState) {
    const powered = s.tasks.power;
    this.diagram.draw(['Restore sequence:', `   ${breakerSequenceText(s)}`, `Progress: ${s.tasks.power ? 'ONLINE' : `${s.breakerInput.length}/3`}`],
      { title: 'BAY POWER — WIRING', bg: '#0b0f14', fg: '#ffd040', size: 32 });
    if (!powered) this.freqPanel.draw(['', '   NO POWER'], { bg: '#020202', fg: '#303030', size: 40 });
    else this.freqPanel.draw([
      `TUNED:  ${FREQUENCIES[s.freqIndex].toFixed(1)} MHz`,
      s.tasks.frequency ? 'LOCK MATCHED ✓' : 'Press E to step frequency',
      'Match the door lock target.',
    ], { title: 'CONTAINMENT LOCK TUNER', size: 30, fg: s.tasks.frequency ? '#7dffb0' : '#a8f0ff', bg: '#041018' });
    const ok = (b: boolean) => (b ? 'OK ' : '-- ');
    this.doorPanel.draw([
      `${ok(s.players.p1?.hasKeycard ?? false)}KEYCARD`,
      `${ok(powered)}POWER`,
      `${ok(s.tasks.frequency)}LOCK FREQ`,
      powered ? `TARGET ${FREQUENCIES[s.freqTarget].toFixed(1)} MHz` : 'TARGET ---.- MHz',
      s.doorOpen ? 'STATUS: OPEN' : 'STATUS: SEALED',
    ], { title: 'SECURITY DOOR 01', size: 30, fg: s.doorOpen ? '#7dffb0' : '#ff8060', bg: '#140606' });
    this.logBoard.draw(TOMAS_LOG[s.stage], { title: 'MAINTENANCE TERMINAL', size: 30, fg: '#c8d8c0', bg: '#0c100c' });
    this.breakers.forEach((b, i) => {
      const on = s.tasks.power || s.breakerInput.includes(i);
      (b.userData.pivot as THREE.Group).rotation.x = on ? -0.9 : 0.9;
      const lamp = b.userData.lamp as THREE.Mesh;
      (lamp.material as THREE.MeshStandardMaterial).emissive.setHex(on ? 0x20ff60 : 0xff2020);
    });
    this.keycardMesh.visible = !(s.players.p1?.hasKeycard ?? false);
  }

  private applyStage(stage: Stage) {
    this.stage = stage;
    const L = STAGE_LOOK[stage];
    this.fog.color.setHex(L.fog);
    (this.scene.background as THREE.Color).setHex(L.fog);
    this.fog.density = L.density;
    this.hemi.intensity = L.hemi;
    this.hemi.color.setHex(L.hemiSky);
    this.renderer.toneMappingExposure = L.exposure;
    for (const w of this.wallMeshes) w.material = stage === 2 ? this.mats.wallUncanny : this.mats.wall;
    for (const w of this.waders) for (const m of w.skinMeshes) m.material = stage === 2 ? this.mats.skinUncanny : this.mats.skin;
    this.ghostSign.visible = stage === 2;
  }

  handleEvents(events: SimEvent[], s: SimState) {
    let screens = false;
    for (const e of events) {
      switch (e.type) {
        case 'stage_change': this.applyStage(e.stage); screens = true; break;
        case 'puzzle_progress': case 'puzzle_fail': case 'puzzle_solved': case 'task_complete': case 'interact': case 'door_open': case 'reset':
          screens = true; break;
        case 'dart_fire': this.recoil = 1; break;
        case 'dart_hit': case 'dart_miss': this.addTracer(e.x, e.z, e.type === 'dart_hit'); break;
        case 'startle': this.shake = 1; break;
        case 'blackout': this.shake = 2; break;
      }
      if (e.type === 'reset') this.applyStage(0);
    }
    if (screens) this.refreshScreens(s);
  }

  private addTracer(x: number, z: number, hit: boolean) {
    const from = new THREE.Vector3(0.22, -0.18, -0.6).applyMatrix4(this.camera.matrixWorld);
    const geo = new THREE.BufferGeometry().setFromPoints([from, new THREE.Vector3(x, this.eye - 0.3, z)]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: hit ? 0x60d0ff : 0xffffff, transparent: true, opacity: 0.9 }));
    this.scene.add(line);
    this.tracers.push({ line, life: 0.25 });
  }

  /** Comfort/feel options the renderer reads every frame. */
  comfort = { headBob: 0.2, cameraShake: false, fov: 75 };

  /**
   * Per-frame visual sync. `view` carries the camera pose for this display frame: look angles come
   * straight from the mouse (never quantised to sim ticks) and position is interpolated between sim steps.
   */
  frame(s: SimState, dt: number, playerId: string, view?: { yaw: number; pitch: number; x: number; z: number }) {
    const p = s.players[playerId];
    if (!p) return;
    if (this.stage !== s.stage) this.applyStage(s.stage);

    // Camera: eye height eases with stance, head bob from movement speed, shake on startle.
    this.eye += (EYE[p.stance] - this.eye) * Math.min(1, dt * 10);
    this.bob += dt * p.speed * 2.4;
    // Gentle vertical-only bob, scaled by the setting and capped so sprinting doesn't sway more.
    const bobY = Math.sin(this.bob * 2) * 0.03 * this.comfort.headBob * Math.min(1, p.speed / 3);
    this.shake = Math.max(0, this.shake - dt * 2);
    const sh = this.comfort.cameraShake ? this.shake * 0.05 : 0;
    const vx = view?.x ?? p.pos.x, vz = view?.z ?? p.pos.z;
    this.camera.position.set(vx + (Math.random() - 0.5) * sh, this.eye + p.height + bobY + (Math.random() - 0.5) * sh, vz);
    this.camera.rotation.set(view?.pitch ?? p.pitch, view?.yaw ?? p.yaw, 0);
    if (this.camera.fov !== this.comfort.fov) { this.camera.fov = this.comfort.fov; this.camera.updateProjectionMatrix(); }

    // Lights per stage with deterministic flicker from the sim.
    const L = STAGE_LOOK[s.stage];
    this.lamps.forEach((l, i) => {
      let k = 1;
      if (s.stage === 1) k = i === 2 ? (Math.sin(s.time * 31) > 0.6 ? 0.4 : 0.02) : 1 - s.flicker;
      if (s.stage === 2) k = 0.45 + s.flicker * (i % 2 ? 1 : 0.7);
      if (i === 4 && !s.doorOpen) k *= 0.35;
      l.light.color.setHex(L.lamp);
      l.light.intensity = L.power * k;
      const tm = l.tube.material as THREE.MeshStandardMaterial;
      tm.emissiveIntensity = 2 * k;
      tm.emissive.setHex(L.lamp);
    });
    this.flashlight.intensity = p.flashlight ? 60 : 0;

    // Creatures.
    s.creatures.forEach((c, i) => {
      const w = this.waders[i];
      if (!w) return;
      w.root.position.set(c.pos.x, 0, c.pos.z);
      w.root.rotation.y = c.heading;
      const t = s.time + i * 1.3;
      const gait = c.speed * 3.2;
      w.legs.forEach((leg, li) => { leg.rotation.x = Math.sin(t * gait + (li % 2 === (li < 2 ? 0 : 1) ? 0 : Math.PI)) * Math.min(0.6, c.speed * 0.25); });
      w.tail.rotation.y = Math.sin(t * 1.7) * 0.25;
      const sedated = c.mode === 'sedated';
      const listening = c.mode === 'listen' || c.mode === 'hesitate' || (s.stage === 2 && c.speed < 0.1 && !sedated);
      // Posture: low and natural at stage 0, more upright and still at stage 2.
      const upright = s.stage === 2 && listening ? 0.55 : s.stage === 1 && listening ? 0.25 : 0;
      w.body.rotation.x = Math.PI / 2 - upright * 0.6;
      w.neck.rotation.x = sedated ? 0.9 : -upright * 0.8 + Math.sin(t * 0.8) * 0.05;
      w.head.rotation.z = listening ? (s.stage === 2 ? 0.55 : 0.3) : 0;
      w.head.rotation.x = sedated ? 0.6 : 0;
      w.root.position.y = sedated ? -0.35 : 0;
      w.root.rotation.z = sedated ? 0.25 : 0;
      w.frill.rotation.z = Math.sin(t * (c.mode === 'stalk' ? 9 : 2)) * 0.08;
      w.frill.scale.y = c.mode === 'stalk' || c.mode === 'hesitate' ? 1.35 : 1;
      for (const e of w.eyes) (e.material as THREE.MeshStandardMaterial).emissiveIntensity = sedated ? 0.05 : c.mode === 'stalk' ? 2 : 0.9;
    });

    // Phantom (stage 2).
    this.phantom.visible = s.phantom.active && s.phantom.visible;
    if (this.phantom.visible) {
      this.phantom.position.set(s.phantom.pos.x, 0, s.phantom.pos.z);
      this.phantom.lookAt(p.pos.x, 0, p.pos.z);
    }

    this.lure.visible = s.lure.active;
    if (s.lure.active) {
      this.lure.position.set(s.lure.pos.x, 0.12, s.lure.pos.z);
      (this.lure.material as THREE.MeshStandardMaterial).emissiveIntensity = Math.sin(s.time * 12) > 0 ? 2.5 : 0.3;
    }

    // Door slide.
    this.doorAnim += ((s.doorOpen ? 1 : 0) - this.doorAnim) * Math.min(1, dt * 2);
    (this.door.userData.left as THREE.Group).position.x = -this.doorAnim * 1.45;
    (this.door.userData.right as THREE.Group).position.x = this.doorAnim * 1.45;

    // Held items.
    this.trackerRaise += ((p.trackerUp ? 1 : 0) - this.trackerRaise) * Math.min(1, dt * 9);
    const r = this.trackerRaise;
    this.tracker.group.position.set(-0.2 + r * 0.06, -0.55 + r * 0.33 + bobY * 0.5, -0.45);
    this.tracker.group.rotation.set(0.25 + r * 0.95, 0.15 - r * 0.1, 0);
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.gun.position.set(0.22, -0.2 + bobY * 0.6, -0.45 + this.recoil * 0.06);
    this.gun.rotation.set(this.recoil * 0.25, 0, 0);

    const contacts = p.trackerUp || r > 0.05 ? trackerContacts(s, playerId) : [];
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    const blips = contacts.map((k) => {
      const dx = k.x - p.pos.x, dz = k.z - p.pos.z;
      // rotate world offset into player-local (forward = -z)
      return { dx: dx * cy - dz * sy, dz: dx * sy + dz * cy, kind: k.kind };
    });
    // A bad 2D draw on the tracker screen should never stop the game loop.
    try { this.tracker.draw(blips, dt, s.stage); } catch (err) { console.warn("tracker draw failed", err); }

    for (const t of this.tracers) {
      t.life -= dt;
      (t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.life * 4);
      if (t.life <= 0) { this.scene.remove(t.line); t.line.geometry.dispose(); }
    }
    this.tracers = this.tracers.filter((t) => t.life > 0);

    this.renderer.render(this.scene, this.camera);
  }
}
