// Entry: fixed-timestep headless sim + Three.js view + Web Audio. Single player ("p1").
import './style.css';
import { createSim, step } from './sim/index.ts';
import type { Command, SimEvent } from './sim/types.ts';
import { GameRenderer } from './render/renderer.ts';
import { Input } from './render/input.ts';
import { Hud } from './render/hud.ts';
import { AudioEngine } from './audio/audio.ts';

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
const help = document.getElementById('help')!;
input.onToggleHelp = () => help.classList.toggle('hidden');
overlay.addEventListener('click', () => { audio.start(); input.lock(); });
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === view.renderer.domElement;
  overlay.classList.toggle('hidden', locked);
  document.getElementById('overlay-title')!.textContent = 'Paused';
  document.getElementById('overlay-cta')!.textContent = 'Click to resume';
});

let acc = 0;
let pending: Command[] = [];
let last = performance.now();
function loop(now: number) {
  const frameDt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += frameDt;
  input.stageFromOutside = sim.stage;
  pending.push(...input.drain());
  const events: SimEvent[] = [];
  while (acc >= DT) {
    events.push(...step(sim, pending, DT));
    pending = []; // MOVE/LOOK intent persists inside the sim; discrete commands apply once
    acc -= DT;
  }
  for (const e of events) {
    audio.handle(e, e.type === 'footstep' && e.playerId === PLAYER);
    if (e.type === 'blackout' || e.type === 'reset') input.resetLook();
  }
  view.handleEvents(events, sim);
  hud.events(events);
  hud.update(sim, PLAYER);
  const p = sim.players[PLAYER];
  audio.setListener(p.pos.x, 1.6, p.pos.z, p.yaw);
  audio.update(frameDt);
  view.frame(sim, frameDt, PLAYER);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Expose for debugging in the console: __paleo.sim
(window as unknown as { __paleo: unknown }).__paleo = { sim, step };
