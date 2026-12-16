// Automated play-test: serves the production build, plays it in headless Chromium with
// software WebGL (SwiftShader), fails on any page error, and saves screenshots to test-results/.
// Run: npm run build && npm run play-test
import { chromium, type Page } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';


const PORT = 4173;
const URL = `http://localhost:${PORT}/primordial-game/?test=1&seed=7`;
const OUT = 'test-results';
mkdirSync(OUT, { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const errors: string[] = [];
const results: string[] = [];
const ok = (msg: string) => { results.push(`PASS ${msg}`); console.log(`PASS ${msg}`); };
const fail = (msg: string) => { results.push(`FAIL ${msg}`); console.error(`FAIL ${msg}`); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Snap = { frames: number; x: number; z: number; h: number; darts: number; stage: number; modes: string[]; creatures: { x: number; z: number }[] };
const snap = (page: Page): Promise<Snap> => page.evaluate(() => {
  const g = (window as any).__paleo; const p = g.player();
  return { frames: g.debug.frames, x: p.pos.x, z: p.pos.z, h: p.height, darts: p.darts, stage: g.sim.stage,
    modes: g.sim.creatures.map((c: any) => c.mode), creatures: g.sim.creatures.map((c: any) => ({ x: c.pos.x, z: c.pos.z })) };
});

async function main() {
  for (let i = 0; i < 40; i++) { try { await fetch(URL); break; } catch { await sleep(250); } }
  const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.goto(URL);

  try {
    await page.waitForFunction(() => (window as any).__paleo?.debug.frames > 30, null, { timeout: 30000 });
  } catch {
    await page.screenshot({ path: `${OUT}/00-load-failed.png` });
    const info = await page.evaluate(() => ({
      fatal: document.getElementById('fatal')?.textContent ?? null,
      frames: (window as any).__paleo?.debug.frames ?? 'no __paleo',
      webgl: !!document.createElement('canvas').getContext('webgl2'),
    }));
    fail(`game did not start: ${JSON.stringify(info)}; errors: ${errors.join(' | ') || 'none'}`);
    await browser.close();
    return;
  }
  const fatal = await page.locator('#fatal').count();
  fatal ? fail('red error box shown on load') : ok('game loads and renders frames');
  await page.screenshot({ path: `${OUT}/01-start-overlay.png` });

  await page.click('#overlay');
  await sleep(500);
  (await page.locator('#overlay').isHidden()) ? ok('click to begin starts play') : fail('overlay still showing after click');
  const s0 = await snap(page);
  await page.screenshot({ path: `${OUT}/02-in-room.png` });

  await page.keyboard.down('KeyW'); await sleep(1200); await page.keyboard.up('KeyW');
  const s1 = await snap(page);
  const moved = Math.hypot(s1.x - s0.x, s1.z - s0.z);
  moved > 1 ? ok(`W walks forward (${moved.toFixed(1)} m)`) : fail(`W did not move the player (${moved.toFixed(2)} m)`);
  s1.frames > s0.frames + 20 ? ok('frame loop keeps running') : fail('frame loop stalled');
  await page.screenshot({ path: `${OUT}/03-walked.png` });

  await page.keyboard.press('Space');
  let peak = 0;
  for (let i = 0; i < 10; i++) { await sleep(40); peak = Math.max(peak, (await snap(page)).h); }
  await page.screenshot({ path: `${OUT}/04-jump.png` });
  await sleep(600);
  const s2 = await snap(page);
  peak > 0.2 && s2.h === 0 ? ok(`Space jumps (${peak.toFixed(2)} m) and lands`) : fail(`jump peak ${peak.toFixed(2)} m, height after ${s2.h}`);

  // Aim at each creature in turn and fire a dart until one is sedated.
  let sedated = false;
  for (let i = 0; i < 3 && !sedated; i++) {
    const s = await snap(page);
    const c = s.creatures[i];
    const yaw = Math.atan2(-(c.x - s.x), -(c.z - s.z));
    await page.evaluate((y) => { const g = (window as any).__paleo; g.input.yaw = y; g.input.pitch = -0.05; }, yaw);
    await sleep(150);
    await page.mouse.click(640, 360);
    await sleep(400);
    const after = await snap(page);
    if (after.modes.includes('sedated')) sedated = true;
  }
  const s3 = await snap(page);
  s3.darts < 3 ? ok(`left click fires darts (${3 - s3.darts} fired)`) : fail('left click did not fire a dart');
  sedated ? ok('a dart sedated a creature') : fail(`no creature sedated (modes: ${s3.modes.join(', ')})`);
  await page.screenshot({ path: `${OUT}/05-dart.png` });

  await page.keyboard.press('KeyU'); await sleep(300);
  await page.keyboard.press('KeyU'); await sleep(600);
  const s4 = await snap(page);
  s4.stage === 2 ? ok('U steps the atmosphere to Uncanny') : fail(`stage is ${s4.stage} after pressing U twice`);
  await page.screenshot({ path: `${OUT}/06-uncanny.png` });

  await page.keyboard.press('KeyH'); await sleep(200);
  await page.screenshot({ path: `${OUT}/07-help.png` });

  errors.length ? fail(`page errors:\n  ${errors.join('\n  ')}`) : ok('no console or page errors');
  await browser.close();
}

main()
  .catch((e) => fail(`test crashed: ${e?.stack ?? e}`))
  .finally(() => {
    server.kill();
    const failed = results.filter((r) => r.startsWith('FAIL')).length;
    console.log(failed ? `\n${failed} check(s) failed` : '\nAll play-test checks passed');
    process.exit(failed ? 1 : 0);
  });
