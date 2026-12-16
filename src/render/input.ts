// Keyboard + mouse → sim commands. Owns pointer lock and look angles.
import type { Command, Stage } from '../sim/types.ts';

export class Input {
  yaw = 0;
  pitch = 0;
  locked = false;
  /** ?test=1: automated play-tests drive input without real pointer lock or fullscreen. */
  testMode = new URLSearchParams(location.search).has('test');
  private keys = new Set<string>();
  private queue: Command[] = [];
  private trackerHeld = false;
  private trackerToggled = false;
  sensitivity = 0.0022;
  onToggleHelp: () => void = () => {};
  private stage: Stage = 0;
  private canvas: HTMLElement;
  private playerId: string;

  constructor(canvas: HTMLElement, playerId: string) {
    this.canvas = canvas;
    this.playerId = playerId;
    document.addEventListener('pointerlockchange', () => { if (this.testMode) return; this.locked = document.pointerLockElement === canvas; if (!this.locked) this.keys.clear(); });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.yaw -= e.movementX * this.sensitivity;
      this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - e.movementY * this.sensitivity));
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) this.push({ type: 'USE_TOOL', playerId, tool: 'dart' });
      if (e.button === 2) { this.trackerHeld = true; this.syncTracker(); }
    });
    document.addEventListener('mouseup', (e) => { if (e.button === 2) { this.trackerHeld = false; this.syncTracker(); } });
    // While playing, swallow every key so browser shortcuts (Ctrl+R, Ctrl+S, Ctrl+F, Alt combos...)
    // don't fire. Capture phase so nothing else sees them first. Escape still pauses.
    addEventListener('keydown', (e) => {
      if (!this.locked) return;
      if (e.code === 'Escape') { document.exitPointerLock(); return; }
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      this.keys.add(e.code);
      switch (e.code) {
        case 'Space': this.push({ type: 'JUMP', playerId }); break;
        case 'KeyE': this.push({ type: 'INTERACT', playerId }); break;
        case 'KeyF': this.push({ type: 'USE_TOOL', playerId, tool: 'flashlight' }); break;
        case 'KeyQ': this.push({ type: 'USE_TOOL', playerId, tool: 'lure' }); break;
        case 'Tab': this.trackerToggled = !this.trackerToggled; this.syncTracker(); break;
        case 'KeyU': this.stage = ((this.stageFromOutside + 1) % 3) as Stage; this.push({ type: 'SET_STAGE', stage: this.stage }); break;
        case 'KeyR': this.push({ type: 'RESET' }); break;
        case 'KeyH': this.onToggleHelp(); break;
      }
    }, { capture: true });
    addEventListener('keyup', (e) => { if (this.locked) e.preventDefault(); this.keys.delete(e.code); });
  }

  /** Current sim stage, set by main each frame so U always steps from the real value. */
  stageFromOutside: Stage = 0;

  private syncTracker() {
    this.push({ type: 'USE_TOOL', playerId: this.playerId, tool: 'tracker', active: this.trackerHeld || this.trackerToggled });
  }
  resetLook() { this.yaw = 0; this.pitch = 0; this.trackerToggled = false; }
  /**
   * Start or resume play: fullscreen + Keyboard Lock (Chromium) so even Ctrl+W / Ctrl+T / Ctrl+N reach
   * the game instead of the browser, then pointer lock. Each step is best-effort.
   */
  lock() {
    if (this.testMode) { this.locked = true; document.dispatchEvent(new Event('paleo-test-start')); return; }
    const kb = (navigator as Navigator & { keyboard?: { lock?: (codes?: string[]) => Promise<void> } }).keyboard;
    const goFull = !document.fullscreenElement && document.documentElement.requestFullscreen
      ? document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})
      : Promise.resolve();
    void goFull.then(() => { if (document.fullscreenElement && kb?.lock) kb.lock().catch(() => {}); });
    void Promise.resolve(this.canvas.requestPointerLock()).catch(() => {});
  }
  private push(c: Command) { this.queue.push(c); }

  /** Drain commands for this frame (continuous MOVE + LOOK first, then discrete actions). */
  drain(): Command[] {
    const k = (c: string) => this.keys.has(c);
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
