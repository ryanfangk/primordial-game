// Three.js view of the sim: level, K-6, the phantom, first-person camera and hands, light and post effects.
// Reads sim state only; never changes it.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { CreatureMode, SimEvent, SimState, WeaponId } from '../../simulation/state/simulation-state-types.ts';
import { HIDE_SPOTS, roomAt, roomLit } from '../../simulation/index.ts';
import { LevelView } from './stage1-level-builder.ts';
import { createDinosaur, type DinoMode, type DinoRig } from '../entity/creature/dinosaur-rig.ts';
import { K6ModelCreature, loadK6Model } from '../entity/creature/k6-model-creature.ts';
import { createPhantom } from '../entity/phantom/phantom-mesh.ts';
import { AssistantNpcFigure } from '../entity/npc/assistant-npc-figure.ts';
import { AmbientLifeEffects, type AmbientSoundCue } from '../ambient/ambient-life-effects.ts';
import { MergedMeshBuilder, createPalette } from '../prop/merged-mesh-builder.ts';

const GRADE = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vignette: { value: 0.35 }, grain: { value: 0.04 }, warmth: { value: 0.0 }, desat: { value: 0.0 }, hurt: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, vignette, grain, warmth, desat, hurt; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299,0.587,0.114));
      c.rgb = mix(c.rgb, vec3(l), desat);
      c.rgb *= mix(vec3(1.0), vec3(1.08,1.0,0.9), warmth);
      c.rgb = mix(c.rgb, c.rgb * vec3(1.25,0.6,0.55), hurt);
      vec2 d = vUv - 0.5; c.rgb *= 1.0 - vignette * dot(d,d) * 2.2;
      c.rgb += (h(vUv * 800.0 + time) - 0.5) * grain;
      gl_FragColor = c;
    }`,
};

const DINO_MODE: Record<CreatureMode, DinoMode> = {
  wander: 'walk', investigate: 'walk', lured: 'walk', recover: 'walk', search: 'walk',
  stalk: 'run', hesitate: 'listen', listen: 'listen', sedated: 'sedated', flee: 'flee', stunned: 'stunned', scripted: 'walk',
};

export interface CamPose { x: number; z: number; yaw: number; pitch: number }

export class GameRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 140);
  level: LevelView;
  comfort = { headBob: 0.2, cameraShake: false, fov: 75 };
  private composer: EffectComposer;
  private bloom: UnrealBloomPass | null = null;
  private grade: ShaderPass;
  private dinos = new Map<string, DinoRig>();
  private lastMode = new Map<string, CreatureMode>();
  private phantom = createPhantom();
  private torch: THREE.SpotLight;
  private hemi: THREE.HemisphereLight;
  private hands = new THREE.Group();
  private guns: Record<WeaponId, THREE.Object3D>;
  private phone: THREE.Object3D;
  private phoneScreen: THREE.Mesh;
  private muzzle = new THREE.PointLight(0xffc070, 0, 8, 2);
  private flameParts: THREE.Points;
  private flameVel: Float32Array;
  private flameLife: Float32Array;
  private tracers: THREE.LineSegments;
  private tracerLife = new Float32Array(16);
  private tracerN = 0;
  private bob = 0; private shake = 0; private recoil = 0; private eye = 1.62; private hurt = 0;
  private swap = 0; private shownWeapon: WeaponId | 'none' = 'none';
  private time = 0;
  /** While set (cutscenes), the camera follows this instead of the player. */
  override: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  quality: 'high' | 'low';

  private assistant = new AssistantNpcFigure();
  private ambient = new AmbientLifeEffects();
  /** Environment sound cues from the last frame, for the audio engine. */
  takeAmbientSoundCues(): AmbientSoundCue[] { return this.ambient.takeSoundCues(); }

  constructor(host: HTMLElement, quality: 'high' | 'low' = 'high') {
    void loadK6Model().catch(() => undefined); // start the K-6 download while the level builds
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: quality === 'high', powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 1.5 : 1));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = quality === 'high';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x0b0d0e);
    this.scene.fog = new THREE.FogExp2(0x0c0f10, 0.035);

    this.level = new LevelView(quality);
    this.scene.add(this.level.group);
    this.scene.add(this.assistant.group, this.assistant.marks, this.ambient.group);
    this.hemi = new THREE.HemisphereLight(0xdfe8ff, 0x2a2620, 0.25);
    this.scene.add(this.hemi);

    // phone torch: a cone from the camera, slightly to the left like a phone held in the off hand
    this.torch = new THREE.SpotLight(0xf4f7ff, 0, 22, 0.55, 0.45, 1.4);
    this.torch.castShadow = quality === 'high';
    this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.bias = -0.0008; this.torch.shadow.camera.near = 0.2;
    this.camera.add(this.torch, this.torch.target);
    this.torch.position.set(-0.18, -0.1, 0); this.torch.target.position.set(-0.05, -0.15, -5);
    this.camera.add(this.hands);
    this.scene.add(this.camera);

    // viewmodels
    const P = createPalette();
    const build = (f: (k: MergedMeshBuilder) => void) => { const k = new MergedMeshBuilder(); f(k); const g = k.build(false); g.traverse((o) => { o.frustumCulled = false; }); return g; };
    this.guns = {
      tranq: build((k) => k.root(0, 0, 0).box(P.darkMetal, 0.05, 0.06, 0.7, 0, -0.03, -0.25).box(P.woodDark, 0.06, 0.1, 0.28, 0, -0.08, 0.15)
        .cyl(P.black, 0.025, 0.025, 0.22, 0, 0.04, -0.15, 10, Math.PI / 2).box(P.plasticGreen, 0.03, 0.03, 0.05, 0, -0.01, -0.62)),
      smg: build((k) => k.root(0, 0, 0).box(P.black, 0.06, 0.09, 0.42, 0, -0.04, -0.15).box(P.black, 0.04, 0.18, 0.05, 0, -0.2, -0.12)
        .box(P.darkMetal, 0.03, 0.03, 0.18, 0, 0, -0.45).box(P.black, 0.05, 0.12, 0.06, 0, -0.16, 0.04).box(P.steel, 0.02, 0.02, 0.06, 0, 0.03, -0.05)),
      flame: build((k) => k.root(0, 0, 0).cyl(P.fireRed, 0.07, 0.07, 0.32, 0, -0.2, -0.05, 12, Math.PI / 2).box(P.darkMetal, 0.04, 0.04, 0.6, 0, -0.04, -0.3)
        .cyl(P.steel, 0.03, 0.035, 0.1, 0, -0.04, -0.62, 10, Math.PI / 2).box(P.hazard, 0.075, 0.03, 0.12, 0, -0.12, -0.05)),
    };
    for (const g of Object.values(this.guns)) { g.position.set(0.24, -0.22, -0.42); g.visible = false; this.hands.add(g); }
    this.phone = build((k) => k.root(0, 0, 0).box(P.darkMetal, 0.07, 0.14, 0.008, 0, 0, 0).box(P.chrome, 0.072, 0.142, 0.004, 0, 0, 0.004).box(P.black, 0.02, 0.02, 0.004, -0.02, 0.05, 0.007));
    this.phoneScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.062, 0.128), new THREE.MeshBasicMaterial({ color: 0x223040 }));
    this.phoneScreen.position.set(0, 0.07, -0.0045); this.phoneScreen.rotation.y = Math.PI;
    this.phone.add(this.phoneScreen);
    this.phone.position.set(-0.3, -0.27, -0.42); this.phone.rotation.set(-0.5, 0.35, 0.15); this.phone.scale.setScalar(0.75);
    this.hands.add(this.phone);
    this.muzzle.position.set(0.24, -0.2, -0.95); this.hands.add(this.muzzle);

    // flame stream particles (world space)
    const N = 260;
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3).fill(-999), 3));
    this.flameParts = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xff8a30, size: 0.35, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flameParts.frustumCulled = false;
    this.flameVel = new Float32Array(N * 3); this.flameLife = new Float32Array(N);
    this.scene.add(this.flameParts);
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 6), 3));
    this.tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending }));
    this.tracers.frustumCulled = false; this.scene.add(this.tracers);

    this.phantom.visible = false; this.scene.add(this.phantom);

    // post
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (quality === 'high') { this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.6, 0.82); this.composer.addPass(this.bloom); }
    this.grade = new ShaderPass(GRADE); this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    addEventListener('resize', () => this.resize());
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight); this.composer.setSize(innerWidth, innerHeight);
  }

  /** World point → screen pixels, for HUD markers. */
  project = (x: number, y: number, z: number) => {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const behind = v.z > 1;
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, behind };
  };

  handleEvents(evs: SimEvent[], s: SimState) {
    for (const e of evs) {
      switch (e.type) {
        case 'shot': {
          this.recoil = e.weapon === 'tranq' ? 1 : 0.35;
          this.muzzle.intensity = e.weapon === 'tranq' ? 2 : 6;
          if (e.weapon === 'smg') this.addTracer(e.hx, e.hz);
          break;
        }
        case 'startle': case 'found': this.shake = 1; this.hurt = 1; break;
        case 'blackout': this.shake = 2; this.hurt = 1; break;
        case 'weapon': this.swap = 1; break;
        case 'reset': for (const d of this.dinos.values()) this.scene.remove(d.group); this.dinos.clear(); break;
      }
    }
    void s;
  }

  private addTracer(hx: number, hz: number) {
    const pos = this.tracers.geometry.attributes.position as THREE.BufferAttribute;
    const i = this.tracerN++ % 16;
    const from = new THREE.Vector3(0.24, -0.18, -0.7).applyMatrix4(this.camera.matrixWorld);
    pos.setXYZ(i * 2, from.x, from.y, from.z); pos.setXYZ(i * 2 + 1, hx, 1.2 + (Math.random() - 0.5) * 0.3, hz);
    pos.needsUpdate = true; this.tracerLife[i] = 0.06;
  }

  frame(s: SimState, dt: number, playerId: string, cam: CamPose) {
    this.time += dt;
    const p = s.players[playerId];
    // ---- camera: eye height eases with stance; gentle vertical bob only, scaled by the setting.
    // Under a desk you crouch below the desktop and look out through the kneehole; in a locker
    // you stand and look out through the vents in the door.
    const spot = p.hidden ? HIDE_SPOTS.find((h) => h.id === p.hidden) : null;
    const targetEye = spot ? (spot.kind === 'locker' ? 1.5 : 0.45) : p.stance === 'crouch' ? 1.05 : 1.62;
    this.eye += (targetEye - this.eye) * Math.min(1, dt * 8);
    this.bob += dt * p.speed * 2.4;
    const bobY = Math.sin(this.bob * 2) * 0.03 * this.comfort.headBob * Math.min(1, p.speed / 3);
    this.shake = Math.max(0, this.shake - dt * 2);
    const sh = this.comfort.cameraShake ? this.shake * 0.05 : 0;
    if (this.override) {
      this.camera.position.copy(this.override.pos); this.camera.lookAt(this.override.look);
    } else {
      this.camera.position.set(cam.x + (Math.random() - 0.5) * sh, this.eye + p.height + bobY + (Math.random() - 0.5) * sh, cam.z);
      this.camera.rotation.set(cam.pitch, cam.yaw, 0, 'YXZ');
    }
    if (this.camera.fov !== this.comfort.fov) { this.camera.fov = this.comfort.fov; this.camera.updateProjectionMatrix(); }
    this.camera.updateMatrixWorld();

    // ---- atmosphere: warm sunlit atrium, darker labs, colder when the power is out
    const room = roomAt({ x: cam.x, z: cam.z });
    const atrium = room?.id === 'atrium';
    const lit = room ? roomLit(room, s.power) : true;
    const fog = this.scene.fog as THREE.FogExp2;
    const fogCol = atrium ? 0xd8c8a8 : lit ? (s.stage === 2 ? 0x1a0e0d : 0x161a1b) : 0x050607;
    fog.color.lerp(new THREE.Color(fogCol), Math.min(1, dt * 2));
    fog.density += ((atrium ? 0.006 : lit ? 0.03 : 0.06) + s.stage * 0.01 - fog.density) * Math.min(1, dt * 2);
    (this.scene.background as THREE.Color).copy(fog.color);
    // The sky light is global, so it stays low everywhere: the atrium gets its brightness from the sun and its own fill.
    this.hemi.intensity = atrium ? 0.3 : lit ? 0.22 : 0.05;
    this.renderer.toneMappingExposure += ((atrium ? 0.95 : lit ? 1.1 : 1.2) - this.renderer.toneMappingExposure) * Math.min(1, dt * 1.5);
    this.level.update(s, this.camera.position, dt, s.stage, this.time);
    this.assistant.update(s.assistant, dt, this.time);
    if (dt > 0) this.ambient.update(dt, this.time, this.camera.position);

    // ---- torch
    this.torch.intensity = p.flashlight ? (p.hidden ? 2.5 : 9) * (s.stage === 2 && Math.sin(this.time * 31) > 0.96 ? 0.2 : 1) : 0;

    // ---- creatures
    const look = new THREE.Vector3(cam.x, 1.5, cam.z);
    for (const c of s.creatures) {
      let rig = this.dinos.get(c.id);
      if (!rig) { rig = new K6ModelCreature(createDinosaur(s.seed + c.id.length)); this.dinos.set(c.id, rig); this.scene.add(rig.group); }
      rig.group.position.set(c.pos.x, 0, c.pos.z);
      // smooth heading so turns don't snap
      let dh = c.heading - rig.group.rotation.y; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      rig.group.rotation.y += dh * Math.min(1, dt * 6);
      const prevMode = this.lastMode.get(c.id);
      if (prevMode !== c.mode) { if (c.mode === 'hesitate' || c.mode === 'stalk') rig.roar(); this.lastMode.set(c.id, c.mode); }
      let m = DINO_MODE[c.mode];
      if (c.mode === 'scripted') m = c.speed > 4 ? 'run' : c.speed > 0.2 ? 'walk' : 'listen';
      else if (m === 'walk' && c.speed < 0.2) m = 'idle';
      rig.setUncanny(s.stage === 2);
      rig.update(dt, c.speed, m, look);
      // cheap culling: the rig is heavy, skip it when far away
      rig.group.visible = Math.hypot(c.pos.x - cam.x, c.pos.z - cam.z) < 45;
    }
    this.phantom.visible = s.phantom.active && s.phantom.visible;
    if (this.phantom.visible) { this.phantom.position.set(s.phantom.pos.x, 0, s.phantom.pos.z); this.phantom.lookAt(cam.x, 0, cam.z); }

    // ---- hands: phone always in the off hand, weapon in the other once you have one
    const armed = p.weapons.includes(p.weapon);
    const want: WeaponId | 'none' = armed ? p.weapon : 'none';
    this.swap = Math.max(0, this.swap - dt * 3);
    if (want !== this.shownWeapon && this.swap < 0.5) this.shownWeapon = want;
    for (const [id, g] of Object.entries(this.guns)) g.visible = id === this.shownWeapon && !p.hidden && !this.override;
    this.phone.visible = !this.override && p.flashlight && !p.hidden;
    (this.phoneScreen.material as THREE.MeshBasicMaterial).color.setHex(p.flashlight ? 0xffffff : 0x223040);
    this.recoil = Math.max(0, this.recoil - dt * 6);
    const reload = p.reloadTime > 0 ? Math.sin(Math.min(1, p.reloadTime) * Math.PI) : 0;
    const swayX = Math.sin(this.bob) * 0.006 * this.comfort.headBob;
    for (const g of Object.values(this.guns)) {
      g.position.set(0.24 + swayX, -0.22 + bobY * 0.5 - this.swap * 0.3 - reload * 0.12, -0.42 + this.recoil * 0.07);
      g.rotation.set(this.recoil * 0.12 + reload * 0.5, 0, reload * 0.3);
    }
    this.phone.position.y = -0.27 + bobY * 0.4;
    this.muzzle.intensity = Math.max(p.firing ? 4 + Math.random() * 3 : 0, this.muzzle.intensity - dt * 60);
    this.muzzle.color.setHex(p.weapon === 'flame' ? 0xff7020 : 0xffd090);

    // ---- flame stream
    const fp = this.flameParts.geometry.attributes.position as THREE.BufferAttribute;
    const N = this.flameLife.length;
    if (p.firing && p.weapon === 'flame') {
      const o = new THREE.Vector3(0.24, -0.2, -0.95).applyMatrix4(this.camera.matrixWorld);
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      for (let n = 0; n < 8; n++) {
        let i = 0; while (i < N && this.flameLife[i] > 0) i++;
        if (i >= N) break;
        this.flameLife[i] = 0.4 + Math.random() * 0.25;
        fp.setXYZ(i, o.x, o.y, o.z);
        const sp = 9 + Math.random() * 3;
        this.flameVel[i * 3] = dir.x * sp + (Math.random() - 0.5) * 1.6; this.flameVel[i * 3 + 1] = dir.y * sp + (Math.random() - 0.3) * 1.2; this.flameVel[i * 3 + 2] = dir.z * sp + (Math.random() - 0.5) * 1.6;
      }
    }
    for (let i = 0; i < N; i++) {
      if (this.flameLife[i] <= 0) continue;
      this.flameLife[i] -= dt;
      if (this.flameLife[i] <= 0) { fp.setXYZ(i, 0, -999, 0); continue; }
      fp.setXYZ(i, fp.getX(i) + this.flameVel[i * 3] * dt, fp.getY(i) + this.flameVel[i * 3 + 1] * dt + dt * 0.8, fp.getZ(i) + this.flameVel[i * 3 + 2] * dt);
      this.flameVel[i * 3] *= 0.93; this.flameVel[i * 3 + 1] *= 0.93; this.flameVel[i * 3 + 2] *= 0.93;
    }
    fp.needsUpdate = true;
    const tp = this.tracers.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < 16; i++) if (this.tracerLife[i] > 0 && (this.tracerLife[i] -= dt) <= 0) { tp.setXYZ(i * 2, 0, -999, 0); tp.setXYZ(i * 2 + 1, 0, -999, 0); tp.needsUpdate = true; }

    // ---- grade
    this.hurt = Math.max(0, this.hurt - dt * 0.8);
    const u = this.grade.uniforms as typeof GRADE.uniforms;
    u.time.value = this.time;
    u.warmth.value = atrium ? 0.7 : 0.1;
    u.desat.value = s.stage === 2 ? 0.35 : s.stage === 1 ? 0.12 : 0;
    u.vignette.value = 0.3 + (p.hidden ? 0.4 : 0) + (100 - p.composure) / 250;
    u.grain.value = 0.03 + s.stage * 0.02;
    u.hurt.value = this.hurt * 0.5;
    if (this.bloom) this.bloom.strength = atrium ? 0.45 : 0.6;
    this.composer.render(dt);
  }
}
