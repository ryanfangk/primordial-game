// Entry: fixed-timestep headless sim + Three.js view + Web Audio. Single player ("p1").
import './style.css';
import { placementCounts, runPlacementAudit } from './presentation/prop/prop-placement-audit.ts';
import * as THREE from 'three';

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
import { createSim, step, ringContacts, roomAt, DIFFICULTY, HIDE_SPOTS } from './simulation/index.ts';
import type { Command, CutsceneId, Difficulty, SimEvent, SimState } from './simulation/state/simulation-state-types.ts';
import { GameRenderer } from './presentation/scene/game-scene-renderer.ts';
import { Input } from './input/player-input-controller.ts';
import { Hud } from './presentation/hud/hud-overlay.ts';
import { Notebook } from './ui/notebook/notebook-panel.ts';
import { AudioEngine } from './audio/game-audio-engine.ts';
import { buildSettingsUI, loadSettings, saveSettings, type Settings } from './ui/settings/settings-menu.ts';

const PLAYER = 'p1';
const DT = 1 / 60;
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || (Date.now() % 100000);
const $ = (id: string) => document.getElementById(id)!;

const settings = loadSettings();
let difficulty: Difficulty = (params.get('difficulty') as Difficulty) || (localStorage.getItem('paleo-difficulty') as Difficulty) || 'normal';
if (!DIFFICULTY[difficulty]) difficulty = 'normal';
let sim: SimState = createSim(seed, difficulty);
const view = new GameRenderer($('app'), settings.highQuality ? 'high' : 'low');
const input = new Input(view.renderer.domElement, PLAYER);
const hud = new Hud();
const notebook = new Notebook();
const audio = new AudioEngine();

// ---- Settings: applied live to input, renderer, HUD and audio.
function applySettings(s: Settings) {
  input.sensitivity = s.sensitivity;
  input.invertY = s.invertY;
  input.wantFullscreen = s.fullscreen;
  view.comfort.headBob = s.headBob;
  view.comfort.cameraShake = s.cameraShake;
  view.comfort.fov = s.fov;
  audio.setVolumes(s.musicOn, s.musicVolume, s.sfxVolume);
  hud.applySettings(s, difficulty === 'realism');
  notebook.showHints = difficulty !== 'realism';
  notebook.showTarget = s.showMarkers && difficulty !== 'realism';
}
applySettings(settings);
buildSettingsUI($('settings'), settings, applySettings);

// ---- Title screen: difficulty and how much help.
const diffHost = $('difficulty');
const helpHost = $('help');
const HELP: [keyof Settings, string, boolean][] = [
  ['showMarkers', 'Objective marker', true], ['showRing', 'Creature direction ring', true], ['showComposure', 'Composure bar', true],
  ['showPrompts', 'Interaction prompts', false], ['flashlightHint', 'Torch reminder in the dark', false], ['cutscenes', 'Cutscenes', false],
];
function renderTitle() {
  diffHost.innerHTML = '';
  for (const id of Object.keys(DIFFICULTY) as Difficulty[]) {
    const b = document.createElement('button');
    b.className = id === difficulty ? 'on' : '';
    b.innerHTML = `<b>${DIFFICULTY[id].label}</b><small>${DIFFICULTY[id].desc}</small>`;
    b.onclick = (e) => {
      e.stopPropagation(); difficulty = id; localStorage.setItem('paleo-difficulty', id);
      if (id === 'story') for (const [k] of HELP) (settings as unknown as Record<string, boolean>)[k as string] = true;
      saveSettings(settings); applySettings(settings); renderTitle();
    };
    diffHost.appendChild(b);
  }
  helpHost.innerHTML = '';
  for (const [k, label, realismOff] of HELP) {
    const l = document.createElement('label');
    const locked = realismOff && difficulty === 'realism';
    l.className = locked ? 'off' : '';
    const cb = document.createElement('input'); cb.type = 'checkbox';
    cb.checked = !locked && Boolean(settings[k]); cb.disabled = locked;
    cb.onchange = () => { (settings as unknown as Record<string, boolean>)[k as string] = cb.checked; saveSettings(settings); applySettings(settings); };
    l.append(cb, document.createTextNode(` ${label}${locked ? ' (off in Realism)' : ''}`));
    l.onclick = (e) => e.stopPropagation();
    helpHost.appendChild(l);
  }
}
renderTitle();

// ---- Cutscenes: short camera moves with captions. They hide room changes and mark the key moments.
type Shot = { from: [number, number, number]; to: [number, number, number]; look: [number, number, number]; look2?: [number, number, number]; dur: number; title?: string; caption: string };
const CUTS: Record<CutsceneId | 'wetlab' | 'holding' | 'cold', Shot[]> = {
  intro: [
    { from: [-30, 6.5, 8], to: [-34, 5, 4], look: [-42, 3, -2], look2: [-40, 2.5, -4], dur: 4.5, title: 'The Kessler Annex', caption: 'Saturday, 9:58 AM. Sun through the glass roof, a cafe that smells of coffee.' },
    { from: [-44, 1.8, -1], to: [-41, 1.7, -2.5], look: [-38, 1.45, -6.8], dur: 4, caption: 'Nadia, the assistant, waves from the front desk. Her coffee is still steaming.' },
    { from: [-31, 1.7, 0], to: [-27, 1.7, 0], look: [-10, 1.5, 0], dur: 3.5, caption: 'Past the security doors, the corridor lights are off.' },
  ],
  power: [
    { from: [8, 2.4, 9], to: [8, 2.2, 4], look: [13, 1.6, 5], dur: 2.6, title: 'Power restored', caption: 'The breakers catch. Light rolls down the corridor, room by room.' },
    { from: [-20, 2.4, 0], to: [10, 2.4, 0], look: [20, 1.6, 0], dur: 3.2, caption: 'Somewhere ahead, something stops moving to listen.' },
  ],
  office: [
    { from: [24, 1.7, -2.5], to: [24, 1.7, -6], look: [24.6, 1, -9.1], dur: 4, title: "Rostova's office", caption: 'Her coffee is cold. A photo is pinned under the lamp, a number written on the back.' },
  ],
  ending: [
    { from: [30, 1.7, 0], to: [32.5, 1.7, 0], look: [20, 1.5, 0], dur: 4, title: 'Goods Lift', caption: 'The doors close. Far away, the atrium music is still playing.' },
  ],
  wetlab: [{ from: [-11, 2.2, -2.2], to: [-11, 2, -4], look: [-10.5, 0.2, -6.3], dur: 3, title: 'Wet Lab A', caption: 'This is where Priya was preparing the sedative.' }],
  holding: [{ from: [3, 2.2, -2.2], to: [3, 2, -4], look: [3, 1, -10], dur: 3, title: 'Specimen Holding', caption: 'Pen 2. The bars are bent outward.' }],
  cold: [{ from: [-13, 2, 2.2], to: [-13, 1.8, 4.5], look: [-13.8, 0.3, 8.3], dur: 3, title: 'Cold Storage', caption: 'Tomas made his stand here.' }],
};
let cut: { shots: Shot[]; i: number; t: number } | null = null;
const seenCut = new Set<string>();
function playCut(id: keyof typeof CUTS) {
  if (seenCut.has(id)) return; seenCut.add(id);
  if (!settings.cutscenes || input.testMode) return;
  cut = { shots: CUTS[id], i: 0, t: 0 };
  input.releaseAll();
  setMode('cutscene');
  if (id !== 'ending') audio.sting();
}
function endCut() {
  cut = null; view.override = null;
  setMode(sim.complete ? 'complete' : 'playing');
}
const V = (a: [number, number, number]) => new THREE.Vector3(...a);
function runCut(dt: number) {
  if (!cut) return;
  const sh = cut.shots[cut.i];
  cut.t += dt;
  const k = Math.min(1, cut.t / sh.dur); const e = k * k * (3 - 2 * k);
  view.override = { pos: V(sh.from).lerp(V(sh.to), e), look: V(sh.look).lerp(V(sh.look2 ?? sh.look), e) };
  $('cut-title').textContent = sh.title ?? ''; $('cut-caption').textContent = sh.caption;
  if (cut.t >= sh.dur) { cut.i++; cut.t = 0; if (cut.i >= cut.shots.length) endCut(); }
}
input.onSkip = () => { if (mode === 'cutscene') endCut(); };

// ---- Modes: the sim only advances while playing, so creatures freeze in every other mode.
type Mode = 'title' | 'playing' | 'menu' | 'paused' | 'notebook' | 'cutscene' | 'complete';
let mode: Mode = 'title';
let started = false;
function setMode(m: Mode) {
  mode = m;
  $('overlay').classList.toggle('hidden', m !== 'title');
  $('menu').classList.toggle('hidden', m !== 'menu');
  $('paused').classList.toggle('hidden', m !== 'paused');
  $('cutscene').classList.toggle('hidden', m !== 'cutscene');
  $('complete').classList.toggle('show', m === 'complete');
  if (m !== 'notebook') notebook.close();
  hud.show(m === 'playing' || m === 'notebook' || m === 'paused');
  input.paused = m !== 'playing';
  input.inGame = started && m !== 'title' && m !== 'complete';
  // Any panel you click on gives the mouse back; going back to play takes it again.
  if (m === 'menu' || m === 'notebook' || m === 'complete') input.unlockPointer();
  audio.setPaused(m === 'paused' || m === 'menu' || m === 'notebook');
}
function begin() {
  if (!started) {
    started = true; input.inGame = true;
    sim = createSim(seed, difficulty); g.sim = sim; seenCut.clear();
    applySettings(settings);
    input.resetLook();
    audio.start();
    playCut('intro');
  }
  input.lock();
  if (mode === 'title' || mode === 'menu') setMode(cut ? 'cutscene' : 'playing');
}
$('start').addEventListener('click', (e) => { e.stopPropagation(); begin(); });
$('resume').addEventListener('click', (e) => { e.stopPropagation(); input.lock(); setMode(cut ? 'cutscene' : 'playing'); });
$('restart').addEventListener('click', (e) => {
  e.stopPropagation(); started = false; endCutQuiet(); begin();
});
function endCutQuiet() { cut = null; view.override = null; }
$('cutscene').addEventListener('click', () => { if (mode === 'cutscene') endCut(); });
input.onPauseToggle = () => { if (mode === 'paused') setMode('playing'); else if (mode === 'playing') setMode('paused'); };
// Esc (when the page receives it) and M toggle the menu. Closing it asks for the mouse again.
input.onMenu = () => {
  if (mode === 'menu') { input.lock(); setMode(cut ? 'cutscene' : 'playing'); }
  else if (mode === 'playing' || mode === 'paused' || mode === 'notebook' || mode === 'cutscene') setMode('menu');
};
input.onNotebook = () => {
  if (mode === 'playing') { setMode('notebook'); notebook.toggle(sim); }
  else if (mode === 'notebook') { input.lock(); setMode('playing'); }
};
addEventListener('keydown', (e) => {
  if (mode !== 'notebook') return;
  const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
  if (n >= 0) notebook.selectTab(n);
  else if (e.code === 'KeyQ') notebook.stepTab(-1);
  else if (e.code === 'KeyE') notebook.stepTab(1);
}, { capture: true }); // capture, like the input controller, whose stopPropagation would otherwise hide the key
$('complete-replay').addEventListener('click', (e) => { e.stopPropagation(); started = false; endCutQuiet(); begin(); });
$('complete-title').addEventListener('click', (e) => { e.stopPropagation(); started = false; endCutQuiet(); setMode('title'); });
document.addEventListener('paleo-test-start', () => { if (mode === 'title' || mode === 'menu') setMode('playing'); });
document.addEventListener('pointerlockchange', () => {
  if (input.testMode) return;
  const locked = document.pointerLockElement === view.renderer.domElement;
  if (!locked && started && mode !== 'complete' && mode !== 'notebook') setMode('menu'); // Esc or losing focus opens the menu and freezes the game
});
// Backstop for shortcuts no page can cancel outside fullscreen (Ctrl+W, Ctrl+T): ask before leaving mid-game.
addEventListener('beforeunload', (e) => { if (started && !sim.complete) { e.preventDefault(); e.returnValue = ''; } });
setMode('title');

// ---- Loop
const debug = { frames: 0, mode: () => mode };
let acc = 0;
let pending: Command[] = [];
let last = performance.now();
const prev = { x: sim.players[PLAYER].pos.x, z: sim.players[PLAYER].pos.z };
let lastRoom = '';
function loop(now: number) {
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
      pending = [];
      acc -= DT;
    }
  } else input.drain();
  for (const e of events) {
    audio.handle(e, e.type === 'footstep' && e.playerId === PLAYER);
    if (e.type === 'blackout' || e.type === 'reset') { input.resetLook(); prev.x = p.pos.x; prev.z = p.pos.z; }
    if (e.type === 'cutscene') playCut(e.id);
  }
  // first entry into the worst rooms gets a short title card, unless K-6 is already on you
  const room = roomAt(p.pos)?.id ?? '';
  if (running && room !== lastRoom) {
    lastRoom = room;
    const chased = sim.creatures.some((c) => c.mode === 'stalk');
    if ((room === 'wetlab' || room === 'holding' || room === 'cold') && !chased) playCut(room);
  }
  if (mode === 'cutscene') runCut(frameDt);
  if (sim.complete && mode === 'playing') {
    $('complete-sub').textContent = `${DIFFICULTY[sim.difficulty].label} · ${Math.floor(sim.time / 60)}m ${Math.floor(sim.time % 60)}s · bonus ${Object.values(sim.bonus).filter(Boolean).length}/4`;
    setMode('complete');
  }
  for (const e of events) if (e.type === 'hide' && e.playerId === PLAYER) {
    const spot = HIDE_SPOTS.find((h) => h.id === e.spot);
    if (e.on && spot) {
      // face out of the hiding place, and keep the view to the gap you are peeking through
      input.resetLook(spot.yaw);
      input.lookCone = spot.kind === 'locker'
        ? { yaw: spot.yaw, half: 0.5, pitchMin: -0.25, pitchMax: 0.15 }
        : { yaw: spot.yaw, half: 0.85, pitchMin: -0.2, pitchMax: 0.3 };
    } else input.lookCone = null;
    audio.setHiding(e.on);
  }
  if (!p.hidden && input.lookCone) { input.lookCone = null; audio.setHiding(false); } // pulled out of hiding
  view.handleEvents(events, sim);
  hud.events(events);
  const contacts = ringContacts(sim, PLAYER);
  // you always hear your own heart while hiding; it speeds up as K-6 comes closer
  audio.setThreat(Math.max(p.hidden ? 0.3 : 0, ...contacts.filter((c) => c.kind === 'real').map((c) => c.strength)));
  audio.setListener(p.pos.x, 1.6, p.pos.z, input.yaw);
  if (running) audio.update(frameDt);
  debug.frames++;
  // Smooth camera: look straight from the mouse this frame, position blended between the last two sim steps.
  const alpha = Math.min(1, acc / DT);
  const cam = { yaw: input.yaw, pitch: input.pitch, x: prev.x + (p.pos.x - prev.x) * alpha, z: prev.z + (p.pos.z - prev.z) * alpha };
  try {
    view.frame(sim, mode === 'playing' || mode === 'cutscene' || mode === 'title' ? frameDt : 0, PLAYER, cam);
    for (const c of view.takeAmbientSoundCues()) audio.ambientCue(c.kind, c.x, c.y, c.z);
    if (mode !== 'title') hud.update(sim, PLAYER, input.yaw, view.project, frameDt);
    $('mouse-hint').classList.toggle('hidden', !(mode === 'playing' && !input.locked && !input.testMode));
  } catch (err) { showError(String((err as Error).stack ?? err)); return; }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Debug and play-test hook: frame count, player and creature state.
const g = { sim, step, debug, input, settings, player: () => sim.players[PLAYER], notebook, placementIssues: runPlacementAudit, placementCounts };
(window as unknown as { __paleo: unknown }).__paleo = g;
if (input.testMode) begin();
