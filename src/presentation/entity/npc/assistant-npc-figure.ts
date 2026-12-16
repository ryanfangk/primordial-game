// Nadia Okafor's figure: a simple jointed person with a walk cycle. No lights, a handful of meshes.
import * as THREE from 'three';
import type { AssistantNpcState } from '../../../simulation/state/simulation-state-types.ts';

const mat = (color: number, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });

export class AssistantNpcFigure {
  group = new THREE.Group();
  /** Floor marks left by the attack (added to the scene by the renderer). */
  marks = new THREE.Group();
  private legL = new THREE.Group(); private legR = new THREE.Group();
  private armL = new THREE.Group(); private armR = new THREE.Group();
  private head = new THREE.Group(); private torso = new THREE.Group();
  /** Her phone light. Always in the scene so the light count never changes; dark until she turns it on. */
  phoneLight = new THREE.SpotLight(0xe8f0ff, 0, 18, 0.5, 0.6, 1.2);
  private phone: THREE.Mesh;
  private blood: THREE.Mesh; private trail: THREE.Mesh;
  private stride = 0; private shown = new THREE.Vector3(); private first = true;

  constructor() {
    const skin = mat(0x6b4128, 0.6), cardigan = mat(0x2f6f73), blouse = mat(0xe9e2d6), trousers = mat(0x23252b), shoe = mat(0x15110e, 0.5), hair = mat(0x120d0a, 0.9);
    const lanyard = mat(0xc0392b, 0.7);
    const limb = (len: number, r: number, m: THREE.Material) => { const g = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.85, len, 10), m); g.position.y = -len / 2; g.castShadow = true; return g; };
    for (const [leg, x] of [[this.legL, -0.09], [this.legR, 0.09]] as const) {
      leg.position.set(x, 0.9, 0); leg.add(limb(0.84, 0.065, trousers));
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.25), shoe); s.position.set(0, -0.86, -0.05); leg.add(s);
      this.group.add(leg);
    }
    this.torso.position.y = 0.9; this.group.add(this.torso);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.36, 6, 12), cardigan); body.scale.set(1.1, 1, 0.65); body.position.y = 0.32; body.castShadow = true; this.torso.add(body);
    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.32, 0.02), blouse); shirt.position.set(0, 0.42, -0.11); this.torso.add(shirt);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.3, 0.01), lanyard); strap.position.set(0.03, 0.4, -0.125); strap.rotation.z = 0.12; this.torso.add(strap);
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.085, 0.01), blouse); card.position.set(0.05, 0.24, -0.13); this.torso.add(card);
    for (const [arm, x] of [[this.armL, -0.22], [this.armR, 0.22]] as const) {
      arm.position.set(x, 0.56, 0); arm.add(limb(0.58, 0.045, cardigan));
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), skin); hand.position.y = -0.62; arm.add(hand);
      this.torso.add(arm);
    }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 8), skin); neck.position.y = 0.66; this.torso.add(neck);
    this.head.position.y = 0.78; this.torso.add(this.head);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), skin); face.scale.set(0.9, 1.1, 0.95); face.castShadow = true; this.head.add(face);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), hair); cap.position.set(0, 0.02, 0.01); this.head.add(cap);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), hair); bun.position.set(0, 0.07, 0.1); this.head.add(bun);
    const eyeMat = mat(0x0b0b0b, 0.3);
    this.phone = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.01), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xdde8ff, emissiveIntensity: 0 }));
    this.phone.position.set(0, -0.62, -0.06); this.armR.add(this.phone);
    this.phoneLight.position.set(0, -0.62, -0.08); this.armR.add(this.phoneLight); this.armR.add(this.phoneLight.target);
    this.phoneLight.target.position.set(0, -1.2, -3);
    const bloodMat = new THREE.MeshStandardMaterial({ color: 0x3a0503, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92, polygonOffset: true, polygonOffsetFactor: -2 });
    this.blood = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20), bloodMat); this.blood.rotation.x = -Math.PI / 2; this.blood.visible = false;
    this.trail = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.55), bloodMat); this.trail.rotation.x = -Math.PI / 2; this.trail.visible = false;
    /** Blood stays on the floor after she is gone, so it lives outside her group. */
    this.marks.add(this.blood, this.trail);
    for (const x of [-0.035, 0.035]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), eyeMat); e.position.set(x, 0.015, -0.095); this.head.add(e); }
  }

  update(n: AssistantNpcState, dt: number, time: number) {
    // blood pool where she fell and the trail where she was dragged east
    if (n.killPos) {
      this.blood.visible = true; this.blood.position.set(n.killPos.x, 0.012, n.killPos.z);
      const len = Math.max(0.01, n.dragX - n.killPos.x);
      this.trail.visible = len > 0.2; this.trail.scale.set(len, 1, 1); this.trail.position.set(n.killPos.x + len / 2, 0.011, n.killPos.z);
    }
    const lit = n.lightOn && n.phase !== 'done';
    this.phoneLight.intensity = lit ? 7 : 0;
    (this.phone.material as THREE.MeshStandardMaterial).emissiveIntensity = lit ? 2.5 : 0;
    this.group.visible = n.phase !== 'done';
    if (!this.group.visible) return;
    const target = new THREE.Vector3(n.pos.x, 0, n.pos.z);
    if (this.first) { this.shown.copy(target); this.first = false; }
    this.shown.lerp(target, Math.min(1, dt * 12));
    this.group.position.copy(this.shown);
    this.group.rotation.y = n.yaw;
    const down = n.phase === 'attacked' || n.phase === 'dragged';
    this.group.rotation.x = down ? -Math.PI / 2 : 0; this.group.position.y = down ? 0.14 : 0;
    if (down) { // limp, arms flung out, the phone light still on and pointing at the ceiling
      this.legL.rotation.x = 0.2; this.legR.rotation.x = -0.1; this.armL.rotation.set(-2.4, 0, -0.4); this.armR.rotation.set(-2.8, 0, 0.5);
      this.head.rotation.set(0.3, 0.6, 0); return;
    }
    this.armL.rotation.z = 0; this.armR.rotation.z = 0;
    if (n.lightOn) this.armR.rotation.set(-1.25, 0, 0); // holding the phone out in front
    if (n.walking) {
      this.stride += dt * 6.2;
      const sw = Math.sin(this.stride) * 0.45;
      this.legL.rotation.x = sw; this.legR.rotation.x = -sw;
      this.armL.rotation.x = -sw * 0.7; if (!n.lightOn) this.armR.rotation.x = sw * 0.7;
      this.torso.position.y = 0.9 + Math.abs(Math.cos(this.stride)) * 0.03;
      this.head.rotation.set(0, 0, 0);
    } else {
      // idle: breathing, a small sway, and gestures while she talks
      const talking = n.phase === 'talking';
      this.legL.rotation.x = this.legR.rotation.x = 0;
      this.torso.position.y = 0.9 + Math.sin(time * 1.6) * 0.006;
      if (!n.lightOn) { this.armR.rotation.x = talking ? -0.5 + Math.sin(time * 3.1) * 0.25 : 0.05; this.armR.rotation.z = talking ? 0.15 : 0; }
      this.armL.rotation.x = talking ? Math.sin(time * 2.3 + 1) * 0.12 : 0.05;
      this.head.rotation.y = Math.sin(time * 0.5) * 0.12;
      this.head.rotation.x = talking ? Math.sin(time * 4) * 0.04 : 0;
    }
  }
}
