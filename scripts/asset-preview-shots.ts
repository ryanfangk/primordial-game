// Renders the asset viewer in headless Chromium and saves screenshots, so a model can be judged
// in the game's own renderer. Usage: node scripts/asset-preview-shots.ts OUTDIR [asset]
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const OUT = process.argv[2] ?? '/tmp/viewer';
const ASSET = process.argv[3] ?? 'creature/k6-raptor/k6-raptor.glb';
mkdirSync(OUT, { recursive: true });
const PORT = 4174;
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { await fetch(`http://localhost:${PORT}/primordial-game/`); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  for (const [light, view] of [['studio', ''], ['studio', 'side'], ['studio', 'head'], ['lab', ''], ['torch', '']]) {
    await page.goto(`http://localhost:${PORT}/primordial-game/asset-viewer.html?asset=${ASSET}&light=${light}&view=${view}`);
    await page.waitForFunction(() => (window as unknown as { __viewerReady?: boolean }).__viewerReady === true, null, { timeout: 120000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/viewer_${light}${view ? '_' + view : ''}.png` });
    console.log('shot', light, view, await page.locator('#stats').textContent());
  }
} finally { await browser.close(); server.kill(); }
