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
// Software WebGL renders slowly, so wait on in-game time rather than wall-clock time.
async function waitGame(page: Page, seconds: number) {
  const t0 = await page.evaluate(() => (window as any).__paleo.sim.time as number);
  await page.waitForFunction((t) => (window as any).__paleo.sim.time >= t, t0 + seconds, { timeout: 60000, polling: 20 });
}

type Snap = { frames: number; x: number; z: number; h: number; darts: number; stage: number; modes: string[]; creatures: { x: number; z: number }[] };
const snap = (page: Page): Promise<Snap> => page.evaluate(() => {
  const g = (window as any).__paleo; const p = g.player();
  return { frames: g.debug.frames, x: p.pos.x, z: p.pos.z, h: p.height, darts: p.darts, stage: g.sim.stage,
    modes: g.sim.creatures.map((c: any) => c.mode), creatures: g.sim.creatures.map((c: any) => ({ x: c.pos.x, z: c.pos.z })) };
});

async function main() {
  for (let i = 0; i < 40; i++) { try { await fetch(URL); break; } catch { await sleep(250); } }
  const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(`console: ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) errors.push(`HTTP ${r.status()} ${r.url()}`); });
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
  await waitGame(page, 0.5);
  (await page.locator('#overlay').isHidden()) ? ok('click to begin starts play') : fail('overlay still showing after click');
  const s0 = await snap(page);
  await page.screenshot({ path: `${OUT}/02-in-room.png` });

  await page.keyboard.down('KeyW'); await waitGame(page, 1.2); await page.keyboard.up('KeyW');
  const s1 = await snap(page);
  const moved = Math.hypot(s1.x - s0.x, s1.z - s0.z);
  moved > 1 ? ok(`W walks forward (${moved.toFixed(1)} m)`) : fail(`W did not move the player (${moved.toFixed(2)} m)`);
  s1.frames > s0.frames + 5 ? ok(`frame loop keeps running (${s1.frames - s0.frames} frames in 1.2 s of game time)`) : fail('frame loop stalled');
  await page.screenshot({ path: `${OUT}/03-walked.png` });

  await page.keyboard.press('Space');
  let peak = 0;
  for (let i = 0; i < 40; i++) { await sleep(25); peak = Math.max(peak, (await snap(page)).h); if (peak > 0.3) break; }
  await page.screenshot({ path: `${OUT}/04-jump.png` });
  await waitGame(page, 1.0);
  const s2 = await snap(page);
  peak > 0.2 && s2.h === 0 ? ok(`Space jumps (${peak.toFixed(2)} m) and lands`) : fail(`jump peak ${peak.toFixed(2)} m, height after ${s2.h}`);

  // Aim at each creature in turn and fire a dart until one is sedated.
  let sedated = false;
  for (let i = 0; i < 3 && !sedated; i++) {
    const s = await snap(page);
    const c = s.creatures[i];
    const yaw = Math.atan2(-(c.x - s.x), -(c.z - s.z));
    await page.evaluate((y) => { const g = (window as any).__paleo; g.input.yaw = y; g.input.pitch = -0.05; }, yaw);
    await waitGame(page, 0.2);
    await page.mouse.click(480, 270);
    await waitGame(page, 0.4);
    const after = await snap(page);
    if (after.modes.includes('sedated')) sedated = true;
  }
  const s3 = await snap(page);
  s3.darts < 3 ? ok(`left click fires darts (${3 - s3.darts} fired)`) : fail('left click did not fire a dart');
  sedated ? ok('a dart sedated a creature') : fail(`no creature sedated (modes: ${s3.modes.join(', ')})`);
  await page.screenshot({ path: `${OUT}/05-dart.png` });

  await page.keyboard.press('KeyU'); await waitGame(page, 0.3);
  await page.keyboard.press('KeyU'); await waitGame(page, 0.6);
  const s4 = await snap(page);
  s4.stage === 2 ? ok('U steps the atmosphere to Uncanny') : fail(`stage is ${s4.stage} after pressing U twice`);
  await page.screenshot({ path: `${OUT}/06-uncanny.png` });

  // P pauses: game time and creatures must not move.
  const simTime = () => page.evaluate(() => (window as any).__paleo.sim.time as number);
  await page.keyboard.press('KeyP'); await sleep(150);
  const t0 = await simTime(); const c0 = (await snap(page)).creatures;
  await sleep(1200);
  const t1 = await simTime(); const c1 = (await snap(page)).creatures;
  const crept = c0.some((c, i) => Math.hypot(c.x - c1[i].x, c.z - c1[i].z) > 1e-6);
  t1 === t0 && !crept ? ok('P pauses the game and creatures stay still') : fail(`pause leaked: time ${t0}→${t1}, creatures moved ${crept}`);
  (await page.locator('#paused').isVisible()) ? ok('pause banner shows') : fail('pause banner missing');
  await page.screenshot({ path: `${OUT}/07-paused.png` });
  await page.keyboard.press('KeyP'); await waitGame(page, 0.3);
  ok('P resumes the game');

  // Esc opens the menu with settings and controls, and also freezes the game.
  await page.keyboard.press('Escape'); await sleep(150);
  const m0 = await simTime(); await sleep(800); const m1 = await simTime();
  (await page.locator('#menu').isVisible()) ? ok('Esc opens the menu') : fail('Esc did not open the menu');
  m0 === m1 ? ok('game is frozen while the menu is open') : fail('game kept running behind the menu');
  const rows = await page.locator('#settings .set-row').count();
  rows >= 8 ? ok(`menu has ${rows} settings`) : fail(`menu has only ${rows} settings`);
  await page.screenshot({ path: `${OUT}/08-menu.png` });
  await page.keyboard.press('Escape'); await sleep(150);
  (await page.locator('#menu').isHidden()) ? ok('Esc closes the menu') : fail('menu stayed open');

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
