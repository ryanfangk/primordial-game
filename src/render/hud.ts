// DOM overlay: tasks, prompt, composure, ammo, stage, toasts, controls guide.
import type { SimEvent, SimState, TaskId } from '../sim/types.ts';
import { STAGE_NAMES } from '../sim/types.ts';
import { getFocus } from '../sim/index.ts';

const TASKS: { id: TaskId; text: string }[] = [
  { id: 'keycard', text: 'Find the access keycard (desk, southwest corner)' },
  { id: 'power', text: 'Restore power: flip breakers in the order on the wiring diagram (east wall)' },
  { id: 'frequency', text: 'Tune the west terminal to the target shown on the door panel' },
  { id: 'door', text: 'Open the security door (north wall)' },
  { id: 'exit', text: 'Step through the door' },
];

const $ = (id: string) => document.getElementById(id)!;

export class Hud {
  private toasts = $('toasts');
  private last = '';

  update(s: SimState, playerId: string) {
    const p = s.players[playerId];
    if (!p) return;
    const firstOpen = TASKS.find((t) => !s.tasks[t.id])?.id;
    const tasksHtml = TASKS.map((t) => `<li class="${s.tasks[t.id] ? 'done' : t.id === firstOpen ? 'current' : ''}">${s.tasks[t.id] ? '✔' : '○'} ${t.text}</li>`).join('');
    const focus = getFocus(s, playerId);
    const key = [tasksHtml, focus?.label, Math.round(p.composure), p.darts, p.lures, s.stage, p.flashlight, p.trackerUp, p.stance].join('|');
    if (key === this.last) return;
    this.last = key;
    $('tasks').innerHTML = tasksHtml;
    $('prompt').textContent = focus ? `[E] ${focus.label}` : '';
    $('prompt').style.opacity = focus ? '1' : '0';
    ($('composure-fill') as HTMLElement).style.width = `${p.composure}%`;
    ($('composure-fill') as HTMLElement).style.background = p.composure < 40 ? '#ff6050' : '#7dffb0';
    $('ammo').textContent = `Darts ${p.darts}/3   Lures ${p.lures}/2   ${p.flashlight ? 'Light ON' : 'Light off'}   ${p.stance === 'crouch' ? 'Crouched' : p.stance === 'sprint' ? 'Sprinting' : ''}`;
    $('stage').textContent = `Atmosphere: ${STAGE_NAMES[s.stage]}  [U]`;
    $('stage').className = `stage s${s.stage}`;
  }

  events(evs: SimEvent[]) {
    for (const e of evs) {
      if (e.type === 'message') this.toast(e.text, e.tone);
      if (e.type === 'startle' || e.type === 'blackout') {
        const v = $('vignette');
        v.classList.remove('hit'); void v.offsetWidth; v.classList.add('hit');
      }
      if (e.type === 'task_complete' && e.taskId === 'exit') $('complete').classList.add('show');
      if (e.type === 'reset') $('complete').classList.remove('show');
    }
  }

  toast(text: string, tone: string) {
    const el = document.createElement('div');
    el.className = `toast ${tone}`;
    el.textContent = text;
    this.toasts.prepend(el);
    setTimeout(() => el.classList.add('fade'), 3200);
    setTimeout(() => el.remove(), 4000);
    while (this.toasts.children.length > 4) this.toasts.lastChild!.remove();
  }
}
