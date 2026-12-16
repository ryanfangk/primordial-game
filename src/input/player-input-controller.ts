// Keyboard + mouse → sim commands. Owns pointer lock, fullscreen and look angles.
import type { Command, Stage } from '../simulation/state/simulation-state-types.ts';

export class Input {
  yaw = -Math.PI / 2;
  pitch = 0;
  locked = false;
  /** ?test=1: automated play-tests drive input without real pointer lock or fullscreen. */
  testMode = new URLSearchParams(location.search).has('test');
  private keys = new Set<string>();
  private queue: Command[] = [];
  /** Radians per raw mouse count at sensitivity 1 (about 0.1° per count, a typical shooter default). */
  static readonly BASE_SENS = 0.0018;
  sensitivity = 1;
  invertY = false;
  /** Set from settings: whether starting play goes fullscreen. */
  wantFullscreen = true;
  /** True while the game is not in live play (menu, pause, notebook, cutscene). */
  paused = false;
  onPauseToggle: () => void = () => {};
  onMenu: () => void = () => {};
  onNotebook: () => void = () => {};
  onSkip: () => void = () => {};
  /** Set by main each frame so U always steps from the real stage. */
  stageFromOutside: Stage = 0;
  private canvas: HTMLElement;
  private playerId: string;

  constructor(canvas: HTMLElement, playerId: string) {
    this.canvas = canvas;
    this.playerId = playerId;
    document.addEventListener('pointerlockchange', () => { if (this.testMode) return; this.locked = document.pointerLockElement === canvas; if (!this.locked) this.releaseAll(); });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked || this.paused) return;
      // Some browsers emit a huge one-off delta when the pointer re-locks; drop those spikes.
      if (Math.abs(e.movementX) > 600 || Math.abs(e.movementY) > 600) return;
      const k = Input.BASE_SENS * this.sensitivity;
      this.yaw -= e.movementX * k;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - e.movementY * k * (this.invertY ? -1 : 1)));
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (this.paused) { this.onSkip(); return; }
      if (e.button === 0) this.push({ type: 'TRIGGER', playerId, down: true });
      if (e.button === 2) this.push({ type: 'USE_TOOL', playerId, tool: 'lure' });
    });
    document.addEventListener('mouseup', (e) => { if (e.button === 0) this.push({ type: 'TRIGGER', playerId, down: false }); });
    document.addEventListener('wheel', (e) => {
      if (!this.locked || this.paused) return;
      this.push({ type: 'SWITCH_WEAPON', playerId, weapon: e.deltaY > 0 ? 'next' : 'prev' });
    }, { passive: true });
    // While playing, swallow every key so browser shortcuts (Ctrl+R, Ctrl+S, Ctrl+F, Alt combos...)
    // don't fire. Capture phase so nothing else sees them first. Escape opens the menu.
    addEventListener('keydown', (e) => {
      if (!this.locked) return;
      if (e.code === 'Escape') { if (this.testMode) this.onMenu(); else document.exitPointerLock(); return; }
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (e.code === 'KeyP') { this.onPauseToggle(); return; }
      if (e.code === 'Tab') { this.onNotebook(); return; }
      if (this.paused) { if (e.code === 'Space' || e.code === 'Enter') this.onSkip(); return; }
      this.keys.add(e.code);
      switch (e.code) {
        case 'Space': this.push({ type: 'JUMP', playerId }); break;
        case 'KeyE': this.push({ type: 'INTERACT', playerId }); break;
        case 'KeyF': this.push({ type: 'USE_TOOL', playerId, tool: 'flashlight' }); break;
        case 'KeyG': this.push({ type: 'USE_TOOL', playerId, tool: 'lure' }); break;
        case 'KeyR': this.push({ type: 'RELOAD', playerId }); break;
        case 'Digit1': this.push({ type: 'SWITCH_WEAPON', playerId, weapon: 'tranq' }); break;
        case 'Digit2': this.push({ type: 'SWITCH_WEAPON', playerId, weapon: 'smg' }); break;
        case 'Digit3': this.push({ type: 'SWITCH_WEAPON', playerId, weapon: 'flame' }); break;
        case 'KeyU': this.push({ type: 'SET_STAGE', stage: ((this.stageFromOutside + 1) % 3) as Stage }); break;
      }
    }, { capture: true });
    addEventListener('keyup', (e) => { if (this.locked) e.preventDefault(); this.keys.delete(e.code); });
  }

  /** Drop held keys and the trigger (focus lost, menu opened). */
  releaseAll() {
    this.keys.clear();
    this.queue.push({ type: 'TRIGGER', playerId: this.playerId, down: false });
  }
  resetLook(yaw = -Math.PI / 2) { this.yaw = yaw; this.pitch = 0; }

  /**
   * Start or resume play: fullscreen + Keyboard Lock (Chromium) so even Ctrl+W / Ctrl+T / Ctrl+N reach
   * the game instead of the browser, then pointer lock. Each step is best-effort.
   */
  lock() {
    if (this.testMode) { this.locked = true; document.dispatchEvent(new Event('paleo-test-start')); return; }
    const kb = (navigator as Navigator & { keyboard?: { lock?: (codes?: string[]) => Promise<void> } }).keyboard;
    const goFull = this.wantFullscreen && !document.fullscreenElement && document.documentElement.requestFullscreen
      ? document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})
      : Promise.resolve();
    void goFull.then(() => { if (document.fullscreenElement && kb?.lock) kb.lock().catch(() => {}); });
    // Raw (unaccelerated) mouse input where the browser supports it, like a desktop shooter.
    const req = (opts?: object) => Promise.resolve((this.canvas.requestPointerLock as (o?: object) => unknown).call(this.canvas, opts));
    void req({ unadjustedMovement: true }).catch(() => req().catch(() => {}));
  }
  private push(c: Command) { this.queue.push(c); }

  /** Drain commands for this frame (continuous MOVE + LOOK first, then discrete actions). */
  drain(): Command[] {
    const k = (c: string) => !this.paused && this.keys.has(c);
    const forward = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    const strafe = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    const out: Command[] = [
      { type: 'LOOK', playerId: this.playerId, yaw: this.yaw, pitch: this.pitch },
      { type: 'MOVE', playerId: this.playerId, forward, strafe, sprint: k('ShiftLeft') || k('ShiftRight'), crouch: k('KeyC') || k('ControlLeft') || k('ControlRight') },
      ...this.queue,
    ];
    this.queue = [];
    return out;
  }
}
