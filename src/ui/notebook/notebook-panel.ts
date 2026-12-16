// Tab notebook: checklist (with blanked bonus tasks), items you can turn over, catalog, floor plan.
import type { SimState } from '../../simulation/state/simulation-state-types.ts';
import { BONUSES, CATALOG, ITEMS, OBJECTIVES, ROOMS, WALLS, INTERACTABLES, itemText } from '../../simulation/index.ts';

type Tab = 'checklist' | 'items' | 'catalog' | 'map';
const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

export class Notebook {
  open = false;
  private root = document.getElementById('notebook')!;
  private body = document.getElementById('nb-body')!;
  private tab: Tab = 'checklist';
  private sel: string | null = null;
  private s: SimState | null = null;
  showHints = true;
  showTarget = true;

  constructor() {
    this.root.querySelectorAll<HTMLButtonElement>('.nb-tabs button').forEach((b) =>
      b.addEventListener('click', (e) => { e.stopPropagation(); this.setTab(b.dataset.tab as Tab); }));
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
  }
  toggle(s: SimState) { this.open = !this.open; this.s = s; this.root.classList.toggle('hidden', !this.open); if (this.open) this.render(); }
  close() { this.open = false; this.root.classList.add('hidden'); }
  /** Keyboard switching: 1 to 4, or Q and E to step left and right. */
  selectTab(i: number) { const tabs: Tab[] = ['checklist', 'items', 'catalog', 'map']; this.setTab(tabs[(i + 4) % 4]); }
  stepTab(d: number) { const tabs: Tab[] = ['checklist', 'items', 'catalog', 'map']; this.selectTab(tabs.indexOf(this.tab) + d); }
  private setTab(t: Tab) {
    this.tab = t;
    this.root.querySelectorAll<HTMLButtonElement>('.nb-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    this.render();
  }

  private render() {
    const s = this.s!; const p = s.players.p1;
    if (this.tab === 'checklist') {
      const first = OBJECTIVES.find((o) => !s.objectives[o.id])?.id;
      this.body.innerHTML = `<h3>THINGS TO DO</h3>${OBJECTIVES.map((o) =>
        `<div class="check ${s.objectives[o.id] ? 'done' : ''}">${s.objectives[o.id] ? '☑' : o.id === first ? '➤' : '☐'} ${esc(o.text)} <small style="opacity:.55">· ${esc(o.room)}</small></div>`).join('')}
        <h3 style="margin-top:22px">BONUS</h3>${BONUSES.map((b) => s.bonus[b.id]
          ? `<div class="check bonus done">☑ ${esc(b.text)}</div>`
          : `<div class="check unknown">☐ ? ? ? ? ? ?${this.showHints ? ` <small style="letter-spacing:0">(${esc(b.hint)})</small>` : ''}</div>`).join('')}`;
    } else if (this.tab === 'items') {
      const items = p.items;
      if (!this.sel || !items.includes(this.sel as never)) this.sel = items[0] ?? null;
      const d = this.sel ? ITEMS[this.sel as keyof typeof ITEMS] : null;
      this.body.innerHTML = `<div class="items"><div class="item-list">${items.map((i) => `<div data-i="${i}" class="${i === this.sel ? 'on' : ''}">${esc(ITEMS[i].name)}</div>`).join('')}</div>
        <div class="inspect">${d ? `<div class="inspect-card" id="ic"><div class="face front">${d.front.map((l) => esc(itemText(s, l))).join('<br>')}</div>
        <div class="face back">${d.back.map((l) => esc(itemText(s, l))).join('<br>') || '<i>nothing on the back</i>'}</div></div>
        <p style="text-align:center;opacity:.6;font-size:12px">Click the item to turn it over</p><p>${esc(itemText(s, d.desc))}</p>` : '<p>Nothing yet.</p>'}</div></div>`;
      this.body.querySelectorAll<HTMLElement>('.item-list div').forEach((el) => el.addEventListener('click', () => { this.sel = el.dataset.i!; this.render(); }));
      this.body.querySelector('#ic')?.addEventListener('click', (e) => (e.currentTarget as HTMLElement).classList.toggle('flip'));
    } else if (this.tab === 'catalog') {
      this.body.innerHTML = `<h3>CATALOG</h3><div class="cat">${CATALOG.map((c) => s.catalog.includes(c.id)
        ? `<div><b>${esc(c.name)}</b>${esc(c.desc)}${c.traits ? `<small>${c.traits.map(esc).join('<br>')}</small>` : ''}</div>`
        : `<div class="locked"><b>? ? ?</b>${c.kind === 'creature' ? 'Something you have not seen yet.' : 'Not found yet.'}</div>`).join('')}</div>`;
    } else this.drawMap(s);
  }

  private drawMap(s: SimState) {
    this.body.innerHTML = '<canvas id="nb-map"></canvas>';
    const cv = this.body.querySelector('canvas')!;
    const W = (cv.width = this.body.clientWidth - 48), H = (cv.height = this.body.clientHeight - 36);
    const c = cv.getContext('2d')!;
    const minX = -49, maxX = 31, minZ = -12, maxZ = 12;
    const k = Math.min(W / (maxX - minX), H / (maxZ - minZ));
    const X = (x: number) => (x - minX) * k + (W - (maxX - minX) * k) / 2, Z = (z: number) => (z - minZ) * k + (H - (maxZ - minZ) * k) / 2;
    const p = s.players.p1;
    c.fillStyle = '#f1ead9'; c.fillRect(0, 0, W, H);
    for (const r of ROOMS) {
      const here = p.room === r.id;
      c.fillStyle = here ? '#e5d6ae' : r.condition === 'ravaged' ? '#e7d0c4' : '#e9e1cc';
      c.fillRect(X(r.minX), Z(r.minZ), (r.maxX - r.minX) * k, (r.maxZ - r.minZ) * k);
      c.fillStyle = '#5a5240'; c.font = `${Math.max(10, k * 0.55)}px Georgia`; c.textAlign = 'center';
      c.fillText(r.name, X((r.minX + r.maxX) / 2), Z((r.minZ + r.maxZ) / 2) + 4);
    }
    c.fillStyle = '#3a352a';
    for (const w of WALLS) c.fillRect(X(w.minX), Z(w.minZ), Math.max(1.5, (w.maxX - w.minX) * k), Math.max(1.5, (w.maxZ - w.minZ) * k));
    if (this.showTarget) {
      const o = OBJECTIVES.find((q) => !s.objectives[q.id]);
      const t = o && INTERACTABLES.find((i) => i.id === o.target);
      if (t) { c.strokeStyle = '#c08a1e'; c.lineWidth = 2; c.beginPath(); c.arc(X(t.pos.x), Z(t.pos.z), 7, 0, Math.PI * 2); c.stroke(); }
    }
    // you
    c.save(); c.translate(X(p.pos.x), Z(p.pos.z)); c.rotate(-p.yaw);
    c.fillStyle = '#b3261e'; c.beginPath(); c.moveTo(0, -9); c.lineTo(6, 6); c.lineTo(-6, 6); c.closePath(); c.fill();
    c.restore();
  }
}
