// Fully synthesized Web Audio: footsteps, interactions, tools, tracker pings, creature voices
// and an ambience bed that morphs from Normal → Slightly Off → Uncanny.
import type { SimEvent, Stage, Stance } from '../sim/types.ts';

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private vol = { musicOn: true, music: 0.6, sfx: 0.9 };
  private noiseBuf!: AudioBuffer;
  private amb: { stage: GainNode[]; hum: OscillatorNode[] } = { stage: [], hum: [] };
  private stage: Stage = 0;
  private knockTimer = 4;

  /** Must be called from a user gesture. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain(); this.master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.connect(this.master);
    this.applyVolumes();
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.5 + last * 3; }
    this.buildAmbience();
  }

  /** Music/ambience on-off and volume, effects volume. Safe to call before start(). */
  setVolumes(musicOn: boolean, music: number, sfx: number) {
    this.vol = { musicOn, music, sfx };
    this.applyVolumes();
  }
  private applyVolumes() {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    this.music.gain.setTargetAtTime(this.vol.musicOn ? this.vol.music : 0, t, 0.1);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
  }
  /** Suspend all sound while paused. */
  setPaused(paused: boolean) {
    if (!this.ctx) return;
    void (paused ? this.ctx.suspend() : this.ctx.resume());
  }

  setListener(x: number, y: number, z: number, yaw: number) {
    const ctx = this.ctx; if (!ctx) return;
    const L = ctx.listener, t = ctx.currentTime;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    if (L.positionX) {
      L.positionX.setTargetAtTime(x, t, 0.02); L.positionY.setTargetAtTime(y, t, 0.02); L.positionZ.setTargetAtTime(z, t, 0.02);
      L.forwardX.setTargetAtTime(fx, t, 0.02); L.forwardY.setTargetAtTime(0, t, 0.02); L.forwardZ.setTargetAtTime(fz, t, 0.02);
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else {
      L.setPosition(x, y, z); L.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  // ---------------------------------------------------------------- primitives
  private out(x?: number, z?: number, y = 1): AudioNode {
    const ctx = this.ctx!;
    if (x === undefined || z === undefined) return this.sfx;
    const p = ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2; p.rolloffFactor = 1.3;
    p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
    p.connect(this.sfx);
    return p;
  }

  private noise(dest: AudioNode, dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass', delay = 0) {
    const ctx = this.ctx!, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  private tone(dest: AudioNode, freq: number, dur: number, gain: number, type: OscillatorType = 'sine', delay = 0, slideTo?: number) {
    const ctx = this.ctx!, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  // ---------------------------------------------------------------- sounds
  footstep(stance: Stance) {
    const d = this.sfx;
    const g = stance === 'sprint' ? 0.5 : stance === 'crouch' ? 0.08 : 0.25;
    this.noise(d, stance === 'sprint' ? 0.12 : 0.09, stance === 'crouch' ? 900 : 1400, 1.2, g);
    this.tone(d, stance === 'sprint' ? 70 : 85, 0.08, g * 0.8, 'sine', 0, 45);
    if (stance === 'crouch') this.noise(d, 0.25, 600, 0.8, 0.03, 'lowpass', 0.05); // fabric rustle
  }
  breaker(ok: boolean) { this.noise(this.sfx, 0.06, 2500, 2, 0.6, 'highpass'); this.tone(this.sfx, 120, 0.15, 0.4, 'square', 0, 60); if (!ok) this.buzz(); }
  buzz() { this.tone(this.sfx, 110, 0.45, 0.18, 'sawtooth'); this.tone(this.sfx, 116, 0.45, 0.18, 'sawtooth'); }
  chime(up = true) { [523, 659, 784].forEach((f, i) => this.tone(this.sfx, up ? f : f / 1.5, 0.5, 0.15, 'triangle', i * 0.09)); }
  beep() { this.tone(this.sfx, 1320, 0.07, 0.12, 'square'); }
  door() {
    this.tone(this.sfx, 70, 1.6, 0.5, 'sawtooth', 0, 40);
    this.noise(this.sfx, 1.4, 500, 0.7, 0.4, 'lowpass');
    this.noise(this.sfx, 0.5, 4000, 1, 0.25, 'highpass', 1.3); // pneumatic hiss
  }
  dart() { this.noise(this.sfx, 0.12, 3000, 0.7, 0.7, 'highpass'); this.tone(this.sfx, 400, 0.08, 0.2, 'triangle', 0, 120); }
  dartHit(x: number, z: number) { const o = this.out(x, z); this.noise(o, 0.05, 1800, 3, 0.8); this.tone(o, 900, 0.04, 0.2, 'square'); }
  thunk(x: number, z: number) { const o = this.out(x, z); this.noise(o, 0.08, 700, 2, 0.6); }
  lure(x: number, z: number, dur: number) {
    const o = this.out(x, z, 0.2);
    this.noise(o, 0.1, 1200, 2, 0.7); this.noise(o, 0.08, 1500, 2, 0.5, 'bandpass', 0.18);
    for (let t = 0.5; t < dur; t += 0.5) this.tone(o, 1800 + (t * 10 % 3) * 200, 0.12, 0.35, 'square', t);
  }
  ping(dist: number) {
    if (dist < 0) { this.tone(this.sfx, 880, 0.12, 0.05, 'sine'); return; }
    const near = Math.max(0, 1 - dist / 20);
    const f = 900 + near * 700;
    this.tone(this.sfx, f, 0.18, 0.12 + near * 0.12, 'sine');
    this.tone(this.sfx, f * 2, 0.08, 0.04, 'sine');
  }
  mimicPing(x: number, z: number) { const o = this.out(x, z); this.tone(o, 1180, 0.2, 0.25, 'sine'); this.tone(o, 1150, 0.25, 0.15, 'sine', 0.03); }
  creature(kind: string, x: number, z: number) {
    const o = this.out(x, z, 1.4);
    if (kind === 'chuff') { this.noise(o, 0.25, 300, 1, 0.8, 'lowpass'); this.noise(o, 0.2, 280, 1, 0.6, 'lowpass', 0.3); }
    else if (kind === 'click') { for (let i = 0; i < 5; i++) this.noise(o, 0.02, 2400 + i * 100, 8, 0.9, 'bandpass', i * 0.07); }
    else if (kind === 'hiss') { this.noise(o, 0.7, 3500, 0.5, 0.7, 'highpass'); this.tone(o, 180, 0.5, 0.3, 'sawtooth', 0, 120); }
    else if (kind === 'sigh') { this.noise(o, 1.4, 500, 0.8, 0.6, 'lowpass'); this.tone(o, 140, 1.4, 0.2, 'sine', 0, 70); }
  }
  /** Three-note whistle (rising, falling, rising): Subject-09's phrase. */
  whistle(x: number, z: number) {
    const o = this.out(x, z, 2);
    [[1046, 1175], [1175, 932], [932, 1318]].forEach(([a, b], i) => this.tone(o, a, 0.45, 0.12, 'sine', i * 0.55, b));
  }
  startle() { this.tone(this.sfx, 55, 0.8, 0.8, 'sawtooth', 0, 30); this.noise(this.sfx, 0.6, 2000, 0.5, 0.6, 'highpass'); }
  blackout() { this.tone(this.sfx, 200, 2.5, 0.4, 'sine', 0, 40); }

  // ---------------------------------------------------------------- ambience
  private buildAmbience() {
    const ctx = this.ctx!;
    const layer = () => { const g = ctx.createGain(); g.gain.value = 0; g.connect(this.music); return g; };
    // Stage 0: HVAC (filtered noise) + 60Hz mains hum
    const s0 = layer();
    const hvac = ctx.createBufferSource(); hvac.buffer = this.noiseBuf; hvac.loop = true;
    const hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 380;
    const hg = ctx.createGain(); hg.gain.value = 0.12;
    hvac.connect(hf).connect(hg).connect(s0); hvac.start();
    for (const [f, a] of [[60, 0.05], [120, 0.025], [180, 0.01]]) {
      const o = ctx.createOscillator(); o.frequency.value = f; const g = ctx.createGain(); g.gain.value = a;
      o.connect(g).connect(s0); o.start(); this.amb.hum.push(o);
    }
    // Stage 1: detuned beating drone + slow tremolo
    const s1 = layer();
    for (const f of [98, 98.7, 146.3]) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = 0.035; o.connect(g).connect(s1); o.start();
    }
    // Stage 2: formant "voice" drone — sawtooth through vowel bandpasses with slow vibrato
    const s2 = layer();
    const v = ctx.createOscillator(); v.type = 'sawtooth'; v.frequency.value = 87;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13; const lg = ctx.createGain(); lg.gain.value = 6;
    lfo.connect(lg).connect(v.frequency); lfo.start();
    for (const [f, q, a] of [[700, 8, 0.05], [1150, 10, 0.03], [2600, 12, 0.012]]) {
      const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
      const g = ctx.createGain(); g.gain.value = a; v.connect(b).connect(g).connect(s2);
    }
    v.start();
    const sub = ctx.createOscillator(); sub.frequency.value = 31; const sg = ctx.createGain(); sg.gain.value = 0.08;
    sub.connect(sg).connect(s2); sub.start();
    this.amb.stage = [s0, s1, s2];
    this.setStage(0);
  }

  setStage(stage: Stage) {
    this.stage = stage;
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    // Stage 2 is *quieter*: the HVAC drops away and the voice drone takes over.
    const levels = [[1, 0, 0], [0.8, 1, 0], [0.25, 0.4, 1]][stage];
    this.amb.stage.forEach((g, i) => g.gain.setTargetAtTime(levels[i], t, 1.5));
    this.amb.hum.forEach((o, i) => o.detune.setTargetAtTime(stage === 2 ? -40 * (i + 1) : 0, t, 2));
  }

  /** Per-frame: occasional distant knocks / late echoes in stage 1+. */
  update(dt: number) {
    if (!this.ctx || this.stage === 0) return;
    this.knockTimer -= dt;
    if (this.knockTimer <= 0) {
      this.knockTimer = 6 + Math.random() * 10;
      const a = Math.random() * Math.PI * 2;
      const o = this.out(Math.cos(a) * 12, Math.sin(a) * 12, 3);
      const n = this.stage === 2 ? 2 : 3;
      for (let i = 0; i < n; i++) { this.noise(o, 0.15, 180, 1, 0.5, 'lowpass', i * 0.35); this.tone(o, 60, 0.15, 0.3, 'sine', i * 0.35, 40); }
    }
  }

  handle(e: SimEvent, playerFootstep: boolean) {
    if (!this.ctx) return;
    switch (e.type) {
      case 'footstep':
        if (playerFootstep) {
          this.footstep(e.stance);
          if (this.stage >= 1 && Math.random() < (this.stage === 2 ? 0.25 : 0.08)) {
            // a late echo of your own step
            const d = this.out(e.x + (Math.random() - 0.5) * 8, e.z + (Math.random() - 0.5) * 8);
            this.noise(d, 0.09, 1200, 1.2, 0.18, 'bandpass', 0.32);
          }
        }
        break;
      case 'puzzle_progress': e.puzzleId === 'breakers' ? this.breaker(true) : this.beep(); break;
      case 'puzzle_fail': e.puzzleId === 'breakers' ? this.breaker(false) : this.buzz(); break;
      case 'puzzle_solved': this.chime(); break;
      case 'task_complete': if (e.taskId === 'keycard' || e.taskId === 'exit') this.chime(); break;
      case 'interact': if (!e.ok) this.buzz(); else this.beep(); break;
      case 'door_open': this.door(); break;
      case 'dart_fire': this.dart(); break;
      case 'dart_hit': this.dartHit(e.x, e.z); break;
      case 'dart_miss': this.thunk(e.x, e.z); break;
      case 'lure_land': this.lure(e.x, e.z, 8); break;
      case 'creature_vocal': this.creature(e.kind, e.x, e.z); break;
      case 'mimic': this.mimicPing(e.x, e.z); break;
      case 'tracker_ping': this.ping(e.dist); break;
      case 'phantom_whistle': this.whistle(e.x, e.z); break;
      case 'phantom_vanish': this.noise(this.out(e.x, e.z), 1.2, 6000, 0.5, 0.15, 'highpass'); break;
      case 'startle': this.startle(); break;
      case 'blackout': this.blackout(); break;
      case 'stage_change': this.setStage(e.stage); break;
      case 'refill': this.chime(false); break;
      case 'tool_toggle': this.noise(this.sfx, 0.03, 3000, 2, 0.4); break;
    }
  }
}
