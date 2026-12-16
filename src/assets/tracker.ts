// Diegetic handheld motion tracker: 3D mesh + live CanvasTexture sweep screen.
import * as THREE from 'three';

export interface TrackerBlip { dx: number; dz: number; kind: 'real' | 'echo' | 'phantom'; } // local: dz<0 = ahead

export class MotionTracker {
  group = new THREE.Group();
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private sweep = 0;
  private trails: { x: number; y: number; a: number; kind: string }[] = [];
  range = 20;

  constructor() {
    this.canvas.width = this.canvas.height = 256;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const shell = new THREE.MeshStandardMaterial({ color: 0x3b4136, roughness: 0.7, metalness: 0.4 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x1a1c19, roughness: 0.5, metalness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.22), shell);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.17), trim);
    bezel.position.set(0, 0.03, -0.015);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15),
      new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false }));
    screen.rotation.x = -Math.PI / 2;
    screen.position.set(0, 0.037, -0.015);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.16), trim);
    handle.position.set(0, -0.02, 0.17);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.08), trim);
    antenna.position.set(0.08, 0.05, -0.1);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.008), new THREE.MeshBasicMaterial({ color: 0x40ff80 }));
    led.position.set(-0.08, 0.03, 0.09);
    this.group.add(body, bezel, screen, handle, antenna, led);
    this.group.userData.led = led;
    this.draw([], 0, 0);
  }

  /** Called every frame. stage changes the screen palette and adds noise at higher stages. */
  draw(blips: TrackerBlip[], dt: number, stage: number) {
    const { ctx } = this;
    const S = 256, cx = S / 2, cy = S * 0.78, R = S * 0.7;
    this.sweep = (((this.sweep + Math.max(0, dt) * 1.6) % 1) + 1) % 1;
    const col = stage === 2 ? [255, 120, 120] : [120, 255, 170];
    const c = (a: number) => `rgba(${col[0]},${col[1]},${col[2]},${a})`;
    ctx.fillStyle = stage === 2 ? '#140405' : '#03100a';
    ctx.fillRect(0, 0, S, S);
    // range rings (5m steps) as forward-facing arcs
    ctx.strokeStyle = c(0.35); ctx.lineWidth = 1.5;
    for (let i = 1; i <= 4; i++) { ctx.beginPath(); ctx.arc(cx, cy, (R * i) / 4, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - R); ctx.stroke();
    // expanding sweep ring
    ctx.strokeStyle = c(0.7 * (1 - this.sweep)); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(0, R * this.sweep), Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    // blips
    for (const b of blips) {
      const x = cx + (b.dx / this.range) * R, y = cy + (b.dz / this.range) * R;
      this.trails.push({ x, y, a: 1, kind: b.kind });
    }
    for (const t of this.trails) {
      t.a -= dt * 1.4;
      const a = Math.max(0, t.a);
      ctx.fillStyle = t.kind === 'phantom' ? `rgba(255,255,255,${a})` : t.kind === 'echo' ? c(a * 0.6) : c(a);
      ctx.beginPath(); ctx.arc(t.x, t.y, t.kind === 'real' ? 7 : 5, 0, 7); ctx.fill();
    }
    this.trails = this.trails.filter((t) => t.a > 0).slice(-200);
    // labels
    ctx.fillStyle = c(0.8); ctx.font = '14px monospace';
    ctx.fillText('5', cx + 4, cy - R / 4 + 4); ctx.fillText('10', cx + 4, cy - R / 2 + 4); ctx.fillText('20m', cx + 4, cy - R + 14);
    ctx.fillText(stage === 2 ? 'C0NTACT?' : 'MOTION', 8, 18);
    if (stage >= 1) { // static noise
      for (let i = 0; i < stage * 60; i++) { ctx.fillStyle = c(Math.random() * 0.25); ctx.fillRect(Math.random() * S, Math.random() * S, 2, 1); }
    }
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i < S; i += 3) ctx.fillRect(0, i, S, 1);
    this.texture.needsUpdate = true;
  }
}
