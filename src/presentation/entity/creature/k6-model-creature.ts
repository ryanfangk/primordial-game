// K-6 built in Blender (tools/blender/k6) and loaded from a .glb. Implements the same DinoRig
// interface as the older code-built rig, so the scene renderer can swap one for the other.
// The file carries one posed clip ("Stalk"); walking, tail sway, head turns, the jaw and the
// sedated slump are added on top of that pose in code each frame.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { DinoMode, DinoRig } from './dinosaur-rig.ts';

const MODEL_URL = `${import.meta.env.BASE_URL}assets/creature/k6-raptor/k6-raptor.glb`;
let modelPromise: Promise<GLTF> | null = null;

/** Starts the download once; later calls reuse it. */
export function loadK6Model(): Promise<GLTF> {
  if (!modelPromise) modelPromise = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(MODEL_URL);
  return modelPromise;
}

// In the file the head points along +X and the creature's left side is -Z (Blender +Y).
const SIDE_AXIS = new THREE.Vector3(0, 0, -1); // +angle swings a limb backward
const UP_AXIS = new THREE.Vector3(0, 1, 0);

interface DrivenBone { bone: THREE.Bone; base: THREE.Quaternion; side: THREE.Vector3; up: THREE.Vector3 }

const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export class K6ModelCreature implements DinoRig {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group(); // turned so the head faces -Z, the game's forward
  private readonly fallback: DinoRig;
  private bones = new Map<string, DrivenBone>();
  private tinted: THREE.MeshStandardMaterial[] = [];
  private baseColors: THREE.Color[] = [];
  private ready = false;
  private phase = 0;
  private time = 0;
  private roarT = 0;
  private slump = 0;
  private headYaw = 0;
  private uncanny = false;
  private disposed = false;

  constructor(fallback: DinoRig) {
    this.fallback = fallback;
    this.group.add(fallback.group);
    this.body.rotation.y = Math.PI / 2;
    loadK6Model().then((g) => { if (!this.disposed) this.attach(g); }).catch((e) => { (window as unknown as { __k6ModelError?: string }).__k6ModelError = String(e); console.warn('K-6 model failed to load, keeping the simple rig', e); });
  }

  private attach(g: GLTF): void {
    const root = cloneSkinned(g.scene);
    if (g.animations[0]) {
      const mixer = new THREE.AnimationMixer(root);
      mixer.clipAction(g.animations[0]).play();
      mixer.update(0);
      mixer.stopAllAction();
    }
    root.updateMatrixWorld(true);
    const rootInv = root.matrixWorld.clone().invert();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.frustumCulled = false; // skinned bounds follow the rest pose, not the posed body
        fixK6Mesh(mesh);
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const mat = m as THREE.MeshStandardMaterial;
          if (mat.color && !this.tinted.includes(mat)) { this.tinted.push(mat); this.baseColors.push(mat.color.clone()); }
        }
      }
      const bone = o as THREE.Bone;
      if (bone.isBone && bone.parent) {
        // the parent's orientation in model space, so a model-space axis can be expressed in the bone's parent space
        const pq = new THREE.Quaternion();
        new THREE.Matrix4().multiplyMatrices(rootInv, bone.parent.matrixWorld).decompose(new THREE.Vector3(), pq, new THREE.Vector3());
        pq.invert();
        this.bones.set(bone.name.replace(/[^a-zA-Z0-9]/g, ''), {
          bone, base: bone.quaternion.clone(), side: SIDE_AXIS.clone().applyQuaternion(pq).normalize(), up: UP_AXIS.clone().applyQuaternion(pq).normalize(),
        });
      }
    });
    this.body.add(root);
    this.group.remove(this.fallback.group);
    this.group.add(this.body);
    this.ready = true;
    this.setUncanny(this.uncanny);
    (window as unknown as { __k6ModelReady?: boolean }).__k6ModelReady = true; // read by the play-test
  }

  /** Base pose, then a rotation of `pitch` about the side axis and `yaw` about the up axis (model space). */
  private drive(name: string, pitch: number, yaw = 0): void {
    const b = this.bones.get(name);
    if (!b) return;
    q.setFromAxisAngle(b.side, pitch);
    q2.setFromAxisAngle(b.up, yaw);
    b.bone.quaternion.copy(q2).multiply(q).multiply(b.base);
  }

  update(dt: number, speed: number, mode: DinoMode, lookAt?: THREE.Vector3): void {
    if (!this.ready) { this.fallback.update(dt, speed, mode, lookAt); return; }
    this.time += dt;
    const down = mode === 'sedated' || mode === 'stunned';
    this.slump += ((down ? 1 : 0) - this.slump) * Math.min(1, dt * 2.5);
    const moving = !down && speed > 0.15;
    const stride = mode === 'run' || mode === 'flee' ? 2.4 : 1.6; // metres per full cycle
    if (moving) this.phase += (dt * speed / stride) * Math.PI * 2;
    const amp = moving ? clamp(speed / 7, 0.12, 0.42) : 0;

    for (const [tag, off] of [['L', 0], ['R', Math.PI]] as const) {
      const ph = this.phase + off;
      const swing = Math.sin(ph);
      const lift = moving ? Math.max(0, Math.cos(ph)) : 0; // foot travels forward while cos > 0
      this.drive(`thigh${tag}`, -amp * swing - lift * amp * 0.35 + this.slump * 0.5);
      this.drive(`shin${tag}`, lift * amp * 1.3 + this.slump * 0.4);
      this.drive(`meta${tag}`, -lift * amp * 1.4 - this.slump * 0.6);
      this.drive(`toe${tag}`, lift * amp * 0.9);
    }

    // head turns toward what it is listening to; neck sways a little when it walks
    let wantYaw = 0;
    if (lookAt && (mode === 'idle' || mode === 'listen')) {
      const local = this.group.worldToLocal(lookAt.clone());
      wantYaw = clamp(Math.atan2(-local.x, -local.z), -0.7, 0.7);
    }
    this.headYaw += (wantYaw - this.headYaw) * Math.min(1, dt * 3);
    const bob = moving ? Math.sin(this.phase * 2) * 0.03 : Math.sin(this.time * 1.7) * 0.012;
    this.roarT = Math.max(0, this.roarT - dt);
    const roar = this.roarT > 0 ? Math.sin((1 - this.roarT / 0.9) * Math.PI) : 0;
    this.drive('neck1', -bob - roar * 0.25, this.headYaw * 0.3);
    this.drive('neck2', 0, this.headYaw * 0.35);
    this.drive('neck3', roar * 0.15, this.headYaw * 0.35);
    this.drive('head', bob * 0.5 + roar * 0.2 + this.slump * 0.3);
    this.drive('jaw', -(roar * 0.55 + (mode === 'run' ? 0.12 : 0.03) + Math.max(0, Math.sin(this.time * 0.9)) * 0.02));
    const sway = Math.sin(this.phase * 0.5 + this.time * 0.6) * (moving ? 0.1 : 0.05);
    for (let i = 1; i <= 5; i++) this.drive(`tail${i}`, this.slump * 0.08, sway * (0.5 + i * 0.2));
    this.drive('chest', Math.sin(this.time * 2.1) * 0.015);

    // body bobs with the steps; when sedated it sinks and rolls onto its side
    this.body.position.y = (moving ? -Math.abs(Math.sin(this.phase)) * 0.035 : 0) - this.slump * 0.42;
    this.body.rotation.x = this.slump * 1.15;
  }

  setUncanny(on: boolean): void {
    this.uncanny = on;
    this.fallback.setUncanny(on);
    this.tinted.forEach((m, i) => m.color.copy(this.baseColors[i]).multiplyScalar(on ? 0.72 : 1));
  }

  roar(): void { this.roarT = 0.9; this.fallback.roar(); }

  dispose(): void {
    this.disposed = true;
    this.fallback.dispose();
    this.body.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.geometry.dispose();
    });
  }
}

/** Repairs what the Blender glTF export gets wrong for three: the feather tint sits in the second
 *  colour set, the white sheen washes the feathers pale, and the eye needs a stronger red glow. */
export function fixK6Mesh(mesh: THREE.Mesh): void {
  const geo = mesh.geometry;
  if (geo.getAttribute('color_1')) { geo.setAttribute('color', geo.getAttribute('color_1')); geo.deleteAttribute('color_1'); }
  for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    const mat = m as THREE.MeshPhysicalMaterial;
    if (mat.alphaTest > 0 || mat.transparent) {
      mat.transparent = false; mat.alphaTest = 0.3; mat.side = THREE.DoubleSide;
      if (mat.sheen !== undefined) mat.sheen = 0;
      mat.color.setRGB(0.8, 0.55, 0.36); // warm the feathers: three's tone mapping greys them out
      mat.vertexColors = !!geo.getAttribute('color');
    }
    // the baked skin is the pale hide under the feathers; tint it to the feather brown the Blender renders show
    if (mat.name === 'K6BodyGame') mat.color.setRGB(0.62, 0.44, 0.3);
    if (mat.name === 'eye') { mat.emissive.setRGB(1, 0, 0); mat.emissiveIntensity = 1.6; mat.color.setRGB(0.4, 0, 0); }
    mat.needsUpdate = true;
  }
}
