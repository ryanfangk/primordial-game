// DOM overlay: objective + marker, creature ring, composure, stamina, weapon, prompts, hints, toasts.
import type { SimEvent, SimState } from '../../simulation/state/simulation-state-types.ts';
import { getFocus, ringContacts, WEAPONS, INTERACTABLES, HIDE_SPOTS, OBJECTIVES, roomAt, roomLit } from '../../simulation/index.ts';
import type { Settings } from '../../ui/settings/settings-menu.ts';

const $ = (id: string) => document.getElementById(id)!;
export interface Projector { (x: number, y: number, z: number): { x: number; y: number; behind: boolean } }

export class Hud {
  private toasts = $('toasts');
  private ring = $('ring') as HTMLCanvasElement;
  private rctx = this.ring.getContext('2d')!;
  private last = '';
  private darkTime = 0;
  private lastRoom = '';
  private roomTimer = 0;
  help = { markers: true, ring: true, composure: true, prompts: true, torch: true };

  applySettings(s: Settings, realism: boolean) {
    this.help = {
      markers: s.showMarkers && !realism, ring: s.showRing && !realism, composure: s.showComposure && !realism,
      prompts: s.showPrompts, torch: s.flashlightHint,
    };
    $('composure-wrap').style.display = this.help.composure ? '' : 'none';
    this.ring.style.display = this.help.ring ? '' : 'none';
    this.last = '';
  }

  show(on: boolean) { $('hud').classList.toggle('hidden', !on); }

  update(s: SimState, playerId: string, yaw: number, project: Projector, dt: number) {
    const p = s.players[playerId];
    if (!p) return;
    // ---- objective and marker
    const obj = OBJECTIVES.find((o) => !s.objectives[o.id]);
    const target = obj ? INTERACTABLES.find((i) => i.id === obj.target) : null;
    const marker = $('marker');
    if (this.help.markers && target && !p.hidden) {
      const sp = project(target.pos.x, 1.2, target.pos.z);
      const d = Math.hypot(target.pos.x - p.pos.x, target.pos.z - p.pos.z);
      const W = innerWidth, H = innerHeight, m = 40;
      let x = sp.x, y = sp.y;
      if (sp.behind) { x = W - x; y = H * 0.55; }
      x = Math.max(m, Math.min(W - m, x)); y = Math.max(m + 40, Math.min(H - 130, y)); // stay clear of the bottom panels
      marker.style.display = 'flex';
      marker.style.left = `${x}px`; marker.style.top = `${y}px`;
      marker.style.opacity = d < 2.5 ? '0.25' : '1';
      $('marker-dist').textContent = `${Math.round(d)} m`;
    } else marker.style.display = 'none';
    // ---- room title when you walk in
    const room = roomAt(p.pos);
    if (room && room.id !== this.lastRoom) { this.lastRoom = room.id; this.roomTimer = 3; $('room-name').textContent = room.name.toUpperCase(); }
    this.roomTimer -= dt;
    $('room-name').style.opacity = String(Math.max(0, Math.min(0.75, this.roomTimer)));
    // ---- dark room torch reminder (after a moment in the dark)
    const dark = room ? !roomLit(room, s.power) : false;
    this.darkTime = dark && !p.flashlight && !p.hidden ? this.darkTime + dt : 0;
    const hint = $('hint');
    const hintText = this.help.torch && this.darkTime > 1.2 ? 'It\'s dark. [F] phone torch. Light can draw K-6.' :
      p.hidden && p.flashlight ? 'Your torch is on. It can see the glow. [F]' : '';
    hint.textContent = hintText; hint.classList.toggle('show', !!hintText);
    // ---- ring
    this.drawRing(s, playerId, yaw);
    // ---- bars + text (only touch the DOM when something changed)
    const focus = getFocus(s, playerId);
    const w = WEAPONS[p.weapon], a = p.ammo[p.weapon], armed = p.weapons.includes(p.weapon);
    const key = [obj?.id, focus?.label, Math.round(p.composure), Math.round(p.stamina), p.exhausted, p.weapon, armed, a.mag, a.reserve, p.reloadTime > 0, p.lures, p.flashlight, p.hidden, p.weapons.length].join('|');
    const veil = $('hidden-veil');
    veil.classList.toggle('on', !!p.hidden);
    veil.classList.toggle('locker', !!p.hidden && HIDE_SPOTS.find((h) => h.id === p.hidden)?.kind === 'locker');
    if (key === this.last) return;
    this.last = key;
    $('objective').textContent = obj ? objectiveLine(s, obj.id, obj.text) : 'Stage complete';
    $('prompt').textContent = focus && this.help.prompts ? `[E] ${focus.label}` : '';
    $('prompt').style.opacity = focus && this.help.prompts ? '1' : '0';
    ($('composure-fill') as HTMLElement).style.width = `${p.composure}%`;
    ($('composure-fill') as HTMLElement).style.background = p.composure < 40 ? '#ff6050' : '#7dffb0';
    const st = $('stamina-fill');
    st.style.width = `${p.stamina}%`; st.classList.toggle('out', p.exhausted);
    if (!p.weapons.length) { $('weapon').textContent = 'Unarmed'; $('ammo').textContent = '—'; }
    else if (!armed) { $('weapon').textContent = 'Unarmed'; $('ammo').textContent = '—'; }
    else {
      $('weapon').textContent = `${w.name}${p.reloadTime > 0 ? ' · reloading' : ''}`;
      $('ammo').textContent = p.weapon === 'flame' ? `${Math.round(a.mag)}% fuel` : `${a.mag} / ${a.reserve}`;
    }
    $('tools').textContent = `Torch ${p.flashlight ? 'on' : 'off'} [F]${p.lures ? `   Lures ${p.lures} [G]` : ''}`;
  }

  private drawRing(s: SimState, playerId: string, yaw: number) {
    const c = this.rctx, W = 320, R = 128;
    c.clearRect(0, 0, W, W);
    if (!this.help.ring) return;
    const p = s.players[playerId];
    const contacts = ringContacts(s, playerId);
    if (!contacts.length) return;
    c.save(); c.translate(W / 2, W / 2);
    c.strokeStyle = 'rgba(255,255,255,0.08)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.stroke();
    for (const k of contacts) {
      const dx = k.x - p.pos.x, dz = k.z - p.pos.z;
      // bearing relative to view: forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw)
      const fwd = -Math.sin(yaw) * dx - Math.cos(yaw) * dz, right = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
      const ang = Math.atan2(right, fwd); // 0 = straight ahead (top of the ring)
      const alert = k.mode === 'stalk' || k.mode === 'hesitate' || k.mode === 'search';
      const col = k.kind === 'real' ? (alert ? '255,80,60' : '255,200,90') : '170,220,255';
      const spread = 0.22 + (1 - k.strength) * 0.25;
      const a0 = ang - Math.PI / 2 - spread, a1 = ang - Math.PI / 2 + spread;
      // a dark halo keeps the arc readable against bright walls and dark rooms alike
      c.shadowColor = 'rgba(0,0,0,0.85)'; c.shadowBlur = 6;
      c.strokeStyle = `rgba(${col},${0.5 + k.strength * 0.5})`;
      c.lineWidth = 4 + k.strength * 8; c.lineCap = 'round';
      c.beginPath(); c.arc(0, 0, R, a0, a1); c.stroke();
    }
    c.restore();
  }

  events(evs: SimEvent[]) {
    for (const e of evs) {
      if (e.type === 'message') this.toast(e.text, e.tone);
      if (e.type === 'pickup') this.toast('Added to your notebook [Tab]', 'good');
      if (e.type === 'bonus') this.toast('Bonus task found', 'good');
      if (e.type === 'catalog') this.toast('New catalog entry [Tab]', 'info');
      if (e.type === 'startle' || e.type === 'blackout' || e.type === 'found') {
        const v = $('vignette');
        v.classList.remove('hit'); void v.offsetWidth; v.classList.add('hit');
      }
      if (e.type === 'objective' && e.id === 'exit') $('complete').classList.add('show');
      if (e.type === 'reset') $('complete').classList.remove('show');
      this.last = '';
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

/** The check-in objective follows the story: once Nadia has your name it says what you're waiting for. */
function objectiveLine(s: SimState, id: string, text: string): string {
  if (id !== 'checkin') return text;
  switch (s.assistant.phase) {
    case 'desk': return text;
    case 'talking': return 'Talk to Nadia at the front desk';
    case 'walking': case 'waiting': return 'Wait in the atrium while Nadia fetches Dr. Rostova';
    default: return 'Something has happened to Nadia in the corridor';
  }
}
