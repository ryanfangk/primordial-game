// Player-adjustable settings, saved in localStorage. Comfort defaults lean gentle (low bob, no shake).
export interface Settings {
  sensitivity: number;  // multiplier on raw mouse counts
  invertY: boolean;
  fov: number;          // vertical degrees
  headBob: number;      // 0..1
  cameraShake: boolean;
  musicOn: boolean;
  musicVolume: number;  // 0..1
  sfxVolume: number;    // 0..1
  fullscreen: boolean;  // go fullscreen when play starts
  // help (the realism difficulty turns the first three off whatever is set here)
  showMarkers: boolean; // objective marker on screen
  showRing: boolean;    // directional creature ring
  showComposure: boolean;
  showPrompts: boolean; // [E] prompts and hints
  flashlightHint: boolean;
  cutscenes: boolean;
  highQuality: boolean; // shadows, bloom, more dust
}

export const DEFAULTS: Settings = {
  sensitivity: 1, invertY: false, fov: 75, headBob: 0.2, cameraShake: false,
  musicOn: true, musicVolume: 0.6, sfxVolume: 0.9, fullscreen: true,
  showMarkers: true, showRing: true, showComposure: true, showPrompts: true, flashlightHint: true, cutscenes: true, highQuality: true,
};

const KEY = 'paleo-settings-v2';

export function loadSettings(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

type Field =
  | { key: keyof Settings; label: string; kind: 'range'; min: number; max: number; step: number; fmt: (v: number) => string }
  | { key: keyof Settings; label: string; kind: 'toggle' };

const FIELDS: Field[] = [
  { key: 'sensitivity', label: 'Mouse sensitivity', kind: 'range', min: 0.1, max: 3, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: 'invertY', label: 'Invert mouse Y', kind: 'toggle' },
  { key: 'fov', label: 'Field of view', kind: 'range', min: 60, max: 105, step: 1, fmt: (v) => `${v}°` },
  { key: 'headBob', label: 'Head bob when moving', kind: 'range', min: 0, max: 1, step: 0.05, fmt: (v) => (v === 0 ? 'Off' : `${Math.round(v * 100)}%`) },
  { key: 'cameraShake', label: 'Camera shake on scares', kind: 'toggle' },
  { key: 'musicOn', label: 'Music and ambience', kind: 'toggle' },
  { key: 'musicVolume', label: 'Music volume', kind: 'range', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'fullscreen', label: 'Play in fullscreen', kind: 'toggle' },
  { key: 'sfxVolume', label: 'Sound effects volume', kind: 'range', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'highQuality', label: 'High quality (shadows, glow)', kind: 'toggle' },
  { key: 'cutscenes', label: 'Play cutscenes', kind: 'toggle' },
  { key: 'showMarkers', label: 'Help: objective marker', kind: 'toggle' },
  { key: 'showRing', label: 'Help: creature direction ring', kind: 'toggle' },
  { key: 'showComposure', label: 'Help: composure bar', kind: 'toggle' },
  { key: 'showPrompts', label: 'Help: button prompts', kind: 'toggle' },
  { key: 'flashlightHint', label: 'Help: dark-room torch reminder', kind: 'toggle' },
];

/** Builds the settings rows into `root` and calls onChange after every edit. */
export function buildSettingsUI(root: HTMLElement, s: Settings, onChange: (s: Settings) => void) {
  root.innerHTML = '';
  for (const f of FIELDS) {
    const row = document.createElement('label');
    row.className = 'set-row';
    const name = document.createElement('span'); name.textContent = f.label; row.appendChild(name);
    if (f.kind === 'range') {
      const val = document.createElement('span'); val.className = 'set-val';
      const inp = document.createElement('input');
      inp.type = 'range'; inp.min = String(f.min); inp.max = String(f.max); inp.step = String(f.step);
      inp.value = String(s[f.key]);
      val.textContent = f.fmt(s[f.key] as number);
      inp.addEventListener('input', () => { (s[f.key] as number) = Number(inp.value); val.textContent = f.fmt(Number(inp.value)); saveSettings(s); onChange(s); });
      row.append(inp, val);
    } else {
      const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = Boolean(s[f.key]);
      inp.addEventListener('change', () => { (s[f.key] as boolean) = inp.checked; saveSettings(s); onChange(s); });
      row.appendChild(inp);
    }
    root.appendChild(row);
  }
  const reset = document.createElement('button');
  reset.className = 'btn ghost'; reset.textContent = 'Reset to defaults';
  reset.addEventListener('click', (e) => { e.stopPropagation(); Object.assign(s, DEFAULTS); saveSettings(s); buildSettingsUI(root, s, onChange); onChange(s); });
  // Leave fullscreen with one click instead of holding Esc (Keyboard Lock makes Esc a long press).
  const exitFs = document.createElement('button');
  exitFs.className = 'btn ghost'; exitFs.id = 'exit-fullscreen';
  const label = () => { exitFs.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Not in fullscreen'; exitFs.disabled = !document.fullscreenElement; };
  label();
  document.addEventListener('fullscreenchange', label);
  exitFs.addEventListener('click', (e) => {
    e.stopPropagation();
    const kb = (navigator as Navigator & { keyboard?: { unlock?: () => void } }).keyboard;
    kb?.unlock?.();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  });
  root.append(exitFs, reset);
}
