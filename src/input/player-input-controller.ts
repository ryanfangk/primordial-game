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
  /** True from Begin until the stage ends, in every mode but the title screen. Keys work whenever this is
   *  true, even if the browser refused pointer lock, so the player can never be stuck unable to move. */
  inGame = false;
  /** Set when the browser refused pointer lock; main shows a "click to capture the mouse" hint. */
  lockFailed = false;
  /** When the browser itself released pointer lock (plain Esc). A keydown Esc right after it is the same press. */
  lastBrowserUnlock = 0;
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
    document.addEventListener('pointerlockchange', () => {
      if (this.testMode) return;
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.lockFailed = false;
      if (was && !this.locked) { this.lastBrowserUnlock = performance.now(); this.releaseAll(); }
    });
    document.addEventListener('pointerlockerror', () => { if (!this.testMode) this.lockFailed = true; });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked || this.paused) return;
      // Some browsers emit a huge one-off delta when the pointer re-locks; drop those spikes.
      if (Math.abs(e.movementX) > 600 || Math.abs(e.movementY) > 600) return;
      const k = Input.BASE_SENS * this.sensitivity;
      this.yaw -= e.movementX * k;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - e.movementY * k * (this.invertY ? -1 : 1)));
      this.clampLook();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousedown', (e) => {
      if (!this.inGame) return;
      if (this.paused) { this.onSkip(); return; }
      // Pointer lock was refused or lost while playing: a click on the game asks for it again.
      if (!this.locked && e.target === this.canvas) this.lockPointer();
      if (e.button === 0) this.push({ type: 'TRIGGER', playerId, down: true });
      if (e.button === 2) this.push({ type: 'USE_TOOL', playerId, tool: 'lure' });
    });
    document.addEventListener('mouseup', (e) => { if (e.button === 0) this.push({ type: 'TRIGGER', playerId, down: false }); });
    document.addEventListener('wheel', (e) => {
      if (!this.inGame || this.paused) return;
      this.push({ type: 'SWITCH_WEAPON', playerId, weapon: e.deltaY > 0 ? 'next' : 'prev' });
    }, { passive: true });
    // While playing, swallow every key so browser shortcuts (Ctrl+R, Ctrl+S, Ctrl+F, Alt combos...)
    // don't fire. Capture phase so nothing else sees them first.
    // Esc and M open or close the menu. In fullscreen, Keyboard Lock hands a short Esc press to the page;
    // outside it, the browser takes Esc to release the mouse and main opens the menu on that release.
    addEventListener('keydown', (e) => {
      if (!this.inGame) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        if (e.repeat || performance.now() - this.lastBrowserUnlock < 400) return;
        this.onMenu();
        return;
      }
      if (e.code === 'KeyM') { e.preventDefault(); if (!e.repeat) this.onMenu(); return; }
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
    addEventListener('keyup', (e) => { if (this.inGame) e.preventDefault(); this.keys.delete(e.code); });
    // Leaving the window drops held keys so the player doesn't keep walking.
    addEventListener('blur', () => this.releaseAll());
  }

  /** Drop held keys and the trigger (focus lost, menu opened). */
  releaseAll() {
    this.keys.clear();
    this.queue.push({ type: 'TRIGGER', playerId: this.playerId, down: false });
  }
  resetLook(yaw = -Math.PI / 2) { this.yaw = yaw; this.pitch = 0; }
  /** While hiding, the view is held to the gap you peek through (centre yaw, half-width in radians). */
  lookCone: { yaw: number; half: number; pitchMin: number; pitchMax: number } | null = null;
  clampLook() {
    const c = this.lookCone;
    if (!c) return;
    let d = this.yaw - c.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw = c.yaw + Math.max(-c.half, Math.min(c.half, d));
    this.pitch = Math.max(c.pitchMin, Math.min(c.pitchMax, this.pitch));
  }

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
    // Some browsers drop a pointer lock taken while the fullscreen switch is still running, so ask once
    // now and once more after fullscreen settles. If both fail, keys still work and a click asks again.
    void goFull.then(() => {
      if (document.fullscreenElement && kb?.lock) kb.lock().catch(() => {});
      setTimeout(() => { if (this.inGame && !this.paused) this.lockPointer(); }, 150);
    });
    this.lockPointer();
  }
  /** Ask for pointer lock with raw (unaccelerated) mouse input where supported, else plain lock. */
  lockPointer() {
    if (this.testMode || this.locked) return;
    const req = (opts?: object) => Promise.resolve((this.canvas.requestPointerLock as (o?: object) => unknown).call(this.canvas, opts));
    void req({ unadjustedMovement: true }).catch(() => req().catch(() => { this.lockFailed = true; }));
  }
  /** Release the mouse for the menu (Keyboard Lock Esc, M, or a menu button). */
  unlockPointer() {
    if (this.testMode) return;
    if (document.pointerLockElement) document.exitPointerLock();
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
