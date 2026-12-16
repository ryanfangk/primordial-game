// Entry: fixed-timestep headless sim + Three.js view + Web Audio. Single player ("p1").
import './style.css';

// Show runtime errors on screen so a blank view is never silent.
function showError(msg: string) {
  let el = document.getElementById('fatal');
  if (!el) { el = document.createElement('pre'); el.id = 'fatal'; document.body.appendChild(el); }
  el.textContent = `Something went wrong:\n${msg}`;
}
addEventListener('error', (e) => showError(String(e.error?.stack ?? e.message)));
addEventListener('unhandledrejection', (e) => showError(String((e.reason as Error)?.stack ?? e.reason)));
if (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches) {
  document.getElementById('touch-note')!.classList.remove('hidden');
}
import { createSim, step } from './sim/index.ts';
import type { Command, SimEvent } from './sim/types.ts';
import { GameRenderer } from './render/renderer.ts';
import { Input } from './render/input.ts';
import { Hud } from './render/hud.ts';
import { AudioEngine } from './audio/audio.ts';
import { buildSettingsUI, loadSettings, type Settings } from './ui/settings.ts';

const PLAYER = 'p1';
const DT = 1 / 60;
const seed = Number(new URLSearchParams(location.search).get('seed')) || (Date.now() % 100000);

const sim = createSim(seed);
const view = new GameRenderer(document.getElementById('app')!);
const input = new Input(view.renderer.domElement, PLAYER);
const hud = new Hud();
const audio = new AudioEngine();
view.refreshScreens(sim);

const overlay = document.getElementById('overlay')!;
const menu = document.getElementById('menu')!;
const pauseBanner = document.getElementById('paused')!;

// ---- Settings: applied live to input, renderer and audio.
const settings = loadSettings();
function applySettings(s: Settings) {
  input.sensitivity = s.sensitivity;
  input.invertY = s.invertY;
  input.wantFullscreen = s.fullscreen;
  view.comfort.headBob = s.headBob;
  view.comfort.cameraShake = s.cameraShake;
  view.comfort.fov = s.fov;
  audio.setVolumes(s.musicOn, s.musicVolume, s.sfxVolume);
}
applySettings(settings);
buildSettingsUI(document.getElementById('settings')!, settings, applySettings);

// ---- Game state: the sim only advances while playing, so creatures freeze in the menu and on pause.
type Mode = 'title' | 'playing' | 'menu' | 'paused';
let mode: Mode = 'title';
let started = false;
function setMode(m: Mode) {
  mode = m;
  overlay.classList.toggle('hidden', m !== 'title');
  menu.classList.toggle('hidden', m !== 'menu');
  pauseBanner.classList.toggle('hidden', m !== 'paused');
  input.paused = m !== 'playing';
  audio.setPaused(m === 'paused' || m === 'menu');
}
function startOrResume() { started = true; audio.start(); input.lock(); }

overlay.addEventListener('click', startOrResume);
document.getElementById('resume')!.addEventListener('click', (e) => { e.stopPropagation(); startOrResume(); });
document.getElementById('restart')!.addEventListener('click', (e) => { e.stopPropagation(); pending.push({ type: 'RESET' }); startOrResume(); });
input.onPauseToggle = () => setMode(mode === 'paused' ? 'playing' : 'paused');
input.onMenu = () => setMode(mode === 'menu' ? 'playing' : 'menu'); // test mode only (real Esc releases the pointer)
document.addEventListener('paleo-test-start', () => setMode('playing'));
document.addEventListener('pointerlockchange', () => {
  if (input.testMode) return;
  const locked = document.pointerLockElement === view.renderer.domElement;
  if (locked) setMode('playing');
  else if (started) setMode('menu'); // Esc (or losing focus) opens the menu and freezes the game
});
// Backstop for shortcuts no page can cancel outside fullscreen (Ctrl+W, Ctrl+T): ask before leaving mid-game.
addEventListener('beforeunload', (e) => { if (started) { e.preventDefault(); e.returnValue = ''; } });
setMode('title');

const debug = { frames: 0, mode: () => mode };
let acc = 0;
let pending: Command[] = [];
let last = performance.now();
const prev = { x: sim.players[PLAYER].pos.x, z: sim.players[PLAYER].pos.z };
function loop(now: number) {
  // rAF timestamps can be slightly older than performance.now() on the first frame, so never let dt go negative.
  const frameDt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  const running = mode === 'playing';
  const p = sim.players[PLAYER];
  const events: SimEvent[] = [];
  if (running) {
    acc += frameDt;
    input.stageFromOutside = sim.stage;
    pending.push(...input.drain());
    while (acc >= DT) {
      prev.x = p.pos.x; prev.z = p.pos.z;
      events.push(...step(sim, pending, DT));
      pending = []; // MOVE/LOOK intent persists inside the sim; discrete commands apply once
      acc -= DT;
    }
  } else if (pending.length) {
    // A restart from the menu applies at once, even while frozen.
    events.push(...step(sim, pending, DT)); pending = []; prev.x = p.pos.x; prev.z = p.pos.z;
  }
  for (const e of events) {
    audio.handle(e, e.type === 'footstep' && e.playerId === PLAYER);
    if (e.type === 'blackout' || e.type === 'reset') { input.resetLook(); prev.x = p.pos.x; prev.z = p.pos.z; }
  }
  view.handleEvents(events, sim);
  hud.events(events);
  hud.update(sim, PLAYER);
  audio.setListener(p.pos.x, 1.6, p.pos.z, input.yaw);
  if (running) audio.update(frameDt);
  debug.frames++;
  // Smooth camera: look straight from the mouse this frame, position blended between the last two sim steps.
  const alpha = Math.min(1, acc / DT);
  const cam = { yaw: input.yaw, pitch: input.pitch, x: prev.x + (p.pos.x - prev.x) * alpha, z: prev.z + (p.pos.z - prev.z) * alpha };
  try { view.frame(sim, running ? frameDt : 0, PLAYER, cam); } catch (err) { showError(String((err as Error).stack ?? err)); return; }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Expose for debugging in the console: __paleo.sim
// Also the hook automated play-tests read: frame count, player and creature state.
(window as unknown as { __paleo: unknown }).__paleo = { sim, step, debug, input, settings, player: () => sim.players[PLAYER] };
