// Small motions that make Stage 1 feel alive: a leaking pipe, a dripping tap, a sparking cable,
// blinking server lights and decontamination mist. No extra lights: glow comes from emissive
// materials and bloom, so the light count stays constant.
import * as THREE from 'three';
import { H } from '../../simulation/world/stage1-layout.ts';

export type AmbientSoundCue = { kind: 'drip' | 'tapDrip' | 'spark' | 'steam'; x: number; y: number; z: number };
/** Sources that hum all the time, started once by the audio engine. */
export const AMBIENT_SOUND_LOOPS: { kind: 'serverFans'; x: number; z: number }[] = [{ kind: 'serverFans', x: 15, z: -7.5 }];

interface DripEmitter {
  from: THREE.Vector3; floorY: number; every: [number, number]; cue: 'drip' | 'tapDrip';
  drop: THREE.Mesh; ripples: THREE.Mesh[]; ripT: number[]; next: number; falling: boolean; vy: number; rip: number;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class AmbientLifeEffects {
  group = new THREE.Group();
  private drips: DripEmitter[] = [];
  private cable: THREE.Group; private cableTip: THREE.Mesh; private sparkPts: THREE.Points;
  private sparkVel: Float32Array; private sparkLife: Float32Array; private nextSpark = 2;
  private leds: THREE.Points; private ledBase: Float32Array; private ledTimer = 0;
  private mist: THREE.Points; private mistLife: Float32Array; private nextMist = 3; private mistOn = 0;
  private cues: AmbientSoundCue[] = [];

  constructor() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x6d6f6c, metalness: 0.7, roughness: 0.45 });
    const rust = new THREE.MeshStandardMaterial({ color: 0x5a3a24, metalness: 0.4, roughness: 0.8 });
    const water = new THREE.MeshStandardMaterial({ color: 0x9fb6c2, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.75 });
    const puddle = new THREE.MeshStandardMaterial({ color: 0x1b2226, metalness: 0.4, roughness: 0.04, transparent: true, opacity: 0.82 });

    // ---- Wet lab: a cracked water pipe along the ceiling, leaking into a puddle between the benches
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 12, 12), metal);
    pipe.rotation.z = Math.PI / 2; pipe.position.set(-11, H - 0.2, -6.2); this.group.add(pipe);
    const crack = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 6, 12), rust);
    crack.rotation.y = Math.PI / 2; crack.position.set(-12.5, H - 0.2, -6.2); this.group.add(crack);
    for (const x of [-16.5, -11, -5.5]) { // ceiling brackets
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.16), metal); b.position.set(x, H - 0.1, -6.2); this.group.add(b);
    }
    this.addDrip(new THREE.Vector3(-12.5, H - 0.27, -6.2), 0.005, [0.6, 1.5], 'drip', water, puddle, 0.55);
    // ---- Break room: the kitchen tap never quite shut
    this.addDrip(new THREE.Vector3(-7.52, 1.12, 6), 0.83, [1.8, 3.2], 'tapDrip', water, null, 0.12);

    // ---- Specimen holding: a torn cable hanging from the ceiling, swaying and spitting sparks
    this.cable = new THREE.Group(); this.cable.position.set(3, H, -5);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.95, 6), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 }));
    wire.position.y = -0.475; this.cable.add(wire);
    this.cableTip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0x9fd0ff, emissiveIntensity: 0 }));
    this.cableTip.position.y = -0.97; this.cable.add(this.cableTip);
    this.group.add(this.cable);
    const SN = 60;
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SN * 3).fill(-999), 3));
    this.sparkPts = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffd27a, size: 0.045, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.sparkPts.frustumCulled = false; this.group.add(this.sparkPts);
    this.sparkVel = new Float32Array(SN * 3); this.sparkLife = new Float32Array(SN);

    // ---- Server room: status lights on the rack fronts
    const pos: number[] = [], col: number[] = [];
    for (const z of [-9.98, -7.28, -4.58]) for (let x = 11.9; x < 18.2; x += 0.55) for (const y of [0.5, 0.95, 1.4, 1.85]) {
      pos.push(x + Math.random() * 0.08, y, z + 0.005); const green = Math.random() < 0.8;
      col.push(green ? 0.2 : 1, green ? 1 : 0.55, green ? 0.35 : 0.1);
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.ledBase = new Float32Array(col);
    this.leds = new THREE.Points(lg, new THREE.PointsMaterial({ size: 0.03, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.group.add(this.leds);

    // ---- Decontamination: mist bursts from the ceiling nozzle above the shower arch
    const MN = 70;
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MN * 3).fill(-999), 3));
    this.mist = new THREE.Points(mg, new THREE.PointsMaterial({ color: 0xdfe8ec, size: 0.5, transparent: true, opacity: 0.16, depthWrite: false }));
    this.mist.frustumCulled = false; this.group.add(this.mist); this.mistLife = new Float32Array(MN);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.12, 10), metal); nozzle.position.set(19.6, H - 0.06, 5.5); this.group.add(nozzle);
  }

  private addDrip(from: THREE.Vector3, floorY: number, every: [number, number], cue: 'drip' | 'tapDrip', water: THREE.Material, puddle: THREE.Material | null, size: number) {
    if (puddle) {
      const p = new THREE.Mesh(new THREE.CircleGeometry(size, 24), puddle); p.rotation.x = -Math.PI / 2; p.scale.set(1.3, 1, 1);
      p.position.set(from.x, floorY + 0.002, from.z); p.receiveShadow = true; this.group.add(p);
    }
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), water); drop.scale.y = 1.6; drop.visible = false; this.group.add(drop);
    const ringMat = () => new THREE.MeshBasicMaterial({ color: 0xc8d8e0, transparent: true, opacity: 0, depthWrite: false });
    const ripples = [0, 1].map(() => { const r = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 24), ringMat()); r.rotation.x = -Math.PI / 2; r.position.set(from.x, floorY + 0.006, from.z); this.group.add(r); return r; });
    this.drips.push({ from, floorY, every, cue, drop, ripples, ripT: [9, 9], next: rnd(0.2, 1), falling: false, vy: 0, rip: 0 });
  }

  /** Sound cues produced since the last call. */
  takeSoundCues(): AmbientSoundCue[] { const c = this.cues; this.cues = []; return c; }

  update(dt: number, time: number, eye: THREE.Vector3) {
    // Effects far from the player don't need to run.
    const near = (x: number, z: number, r = 22) => Math.hypot(eye.x - x, eye.z - z) < r;
    for (const d of this.drips) {
      const active = near(d.from.x, d.from.z);
      d.next -= dt;
      if (!d.falling && d.next <= 0 && active) { d.falling = true; d.vy = 0; d.drop.position.copy(d.from); d.drop.visible = true; }
      if (d.falling) {
        d.vy -= 9.8 * dt; d.drop.position.y += d.vy * dt;
        if (d.drop.position.y <= d.floorY) {
          d.falling = false; d.drop.visible = false; d.next = rnd(d.every[0], d.every[1]);
          d.ripT[d.rip] = 0; d.rip = (d.rip + 1) % d.ripples.length;
          this.cues.push({ kind: d.cue, x: d.from.x, y: d.floorY, z: d.from.z });
        }
      }
      d.ripples.forEach((r, i) => {
        d.ripT[i] += dt; const t = d.ripT[i];
        const m = r.material as THREE.MeshBasicMaterial;
        if (t > 1.1) { m.opacity = 0; return; }
        const s = 0.02 + t * (d.cue === 'drip' ? 0.35 : 0.08); r.scale.set(s, s, s); m.opacity = 0.45 * (1 - t / 1.1);
      });
    }

    // sparking cable
    this.cable.rotation.z = Math.sin(time * 0.9) * 0.08; this.cable.rotation.x = Math.sin(time * 0.63 + 1) * 0.06;
    const tipMat = this.cableTip.material as THREE.MeshStandardMaterial;
    tipMat.emissiveIntensity = Math.max(0, tipMat.emissiveIntensity - dt * 30);
    this.nextSpark -= dt;
    const tip = this.cableTip.getWorldPosition(new THREE.Vector3());
    if (this.nextSpark <= 0) {
      this.nextSpark = rnd(1.2, 4.5);
      if (near(3, -5)) {
        tipMat.emissiveIntensity = 8;
        let made = 0;
        for (let i = 0; i < this.sparkLife.length && made < 18; i++) if (this.sparkLife[i] <= 0) {
          this.sparkLife[i] = rnd(0.35, 0.8); made++;
          const a = Math.random() * Math.PI * 2, sp = rnd(0.6, 2.2);
          this.sparkVel.set([Math.cos(a) * sp, rnd(-0.5, 1.5), Math.sin(a) * sp], i * 3);
          (this.sparkPts.geometry.attributes.position as THREE.BufferAttribute).setXYZ(i, tip.x, tip.y, tip.z);
        }
        this.cues.push({ kind: 'spark', x: tip.x, y: tip.y, z: tip.z });
      }
    }
    const sp = this.sparkPts.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.sparkLife.length; i++) {
      if (this.sparkLife[i] <= 0) continue;
      this.sparkLife[i] -= dt; this.sparkVel[i * 3 + 1] -= 9.8 * dt;
      let y = sp.getY(i) + this.sparkVel[i * 3 + 1] * dt;
      if (y < 0.02) { y = 0.02; this.sparkVel[i * 3 + 1] *= -0.3; }
      sp.setXYZ(i, sp.getX(i) + this.sparkVel[i * 3] * dt, y, sp.getZ(i) + this.sparkVel[i * 3 + 2] * dt);
      if (this.sparkLife[i] <= 0) sp.setXYZ(i, 0, -999, 0);
    }
    sp.needsUpdate = true;

    // server lights: a few blink at a time
    this.ledTimer -= dt;
    if (this.ledTimer <= 0 && near(15, -7.5)) {
      this.ledTimer = 0.09;
      const c = this.leds.geometry.attributes.color as THREE.BufferAttribute;
      for (let k = 0; k < 10; k++) {
        const i = Math.floor(Math.random() * c.count);
        const on = Math.random() < 0.6 ? 1 : 0.08;
        c.setXYZ(i, this.ledBase[i * 3] * on, this.ledBase[i * 3 + 1] * on, this.ledBase[i * 3 + 2] * on);
      }
      c.needsUpdate = true;
    }

    // decontamination mist
    this.nextMist -= dt;
    if (this.nextMist <= 0) {
      this.nextMist = rnd(6, 10);
      if (near(19.6, 5.5)) { this.mistOn = 1.8; this.cues.push({ kind: 'steam', x: 19.6, y: H - 0.1, z: 5.5 }); }
    }
    const mp = this.mist.geometry.attributes.position as THREE.BufferAttribute;
    if (this.mistOn > 0) {
      this.mistOn -= dt;
      for (let i = 0; i < this.mistLife.length; i++) if (this.mistLife[i] <= 0 && Math.random() < 0.15) {
        this.mistLife[i] = rnd(2, 3.5); mp.setXYZ(i, 19.6 + rnd(-0.1, 0.1), H - 0.15, 5.5 + rnd(-0.1, 0.1));
      }
    }
    for (let i = 0; i < this.mistLife.length; i++) {
      if (this.mistLife[i] <= 0) continue;
      this.mistLife[i] -= dt;
      const k = i * 0.37;
      mp.setXYZ(i, mp.getX(i) + Math.sin(time + k) * 0.4 * dt, Math.max(0.3, mp.getY(i) - 0.55 * dt), mp.getZ(i) + Math.cos(time * 0.8 + k) * 0.4 * dt);
      if (this.mistLife[i] <= 0) mp.setXYZ(i, 0, -999, 0);
    }
    mp.needsUpdate = true;
  }
}
