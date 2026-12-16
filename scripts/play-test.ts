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
  await page.waitForFunction((t) => (window as any).__paleo.sim.time >= t, t0 + seconds, { timeout: 240000, polling: 20 });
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
  await page.screenshot({ path: `${OUT}/01-start.png` });

  await waitGame(page, 0.5);
  (await page.locator('#overlay').isHidden()) ? ok('test start skips the title screen') : fail('title still showing in test mode');
  const s0 = await snap(page);
  await page.screenshot({ path: `${OUT}/02-atrium.png` });
  const misplaced = await page.evaluate(() => (window as any).__paleo.placementIssues() as string[]);
  misplaced.length === 0 ? ok('every small item rests on a surface, none float, sink or sit in a wall') : fail(`misplaced items:\n  ${misplaced.slice(0, 12).join('\n  ')}`);
  const unarmed = await page.evaluate(() => (window as any).__paleo.player().weapons.length);
  unarmed === 0 ? ok('player starts unarmed') : fail(`player starts with ${unarmed} weapon(s)`);
  try {
    await page.waitForFunction(() => (window as any).__k6ModelReady === true || !!(window as any).__k6ModelError, null, { timeout: 90000 });
    const k6err = await page.evaluate(() => (window as any).__k6ModelError as string | undefined);
    k6err ? fail(`K-6 Blender model failed to load: ${k6err}`) : ok('K-6 Blender model loads in the game');
  } catch { fail('K-6 Blender model did not finish loading in 90 s'); }

  await page.keyboard.down('KeyW'); await waitGame(page, 1.2); await page.keyboard.up('KeyW');
  const s1 = await snap(page);
  const moved = Math.hypot(s1.x - s0.x, s1.z - s0.z);
  moved > 1 ? ok(`W walks forward (${moved.toFixed(1)} m)`) : fail(`W did not move the player (${moved.toFixed(2)} m)`);
  s1.frames > s0.frames + 5 ? ok(`frame loop keeps running (${s1.frames - s0.frames} frames in 1.2 s of game time)`) : fail('frame loop stalled');

  await page.keyboard.press('Space');
  let peak = 0;
  for (let i = 0; i < 40; i++) { await sleep(25); peak = Math.max(peak, (await snap(page)).h); if (peak > 0.3) break; }
  await waitGame(page, 1.0);
  const s2 = await snap(page);
  peak > 0.2 && s2.h === 0 ? ok(`Space jumps (${peak.toFixed(2)} m) and lands`) : fail(`jump peak ${peak.toFixed(2)} m, height after ${s2.h}`);

  // Teleport next to a point, face it, press E.
  const useAt = async (x: number, z: number, tx: number, tz: number) => {
    await page.evaluate(([x, z, tx, tz]) => {
      const g = (window as any).__paleo; const p = g.player();
      p.pos.x = x; p.pos.z = z; g.input.yaw = Math.atan2(-(tx - x), -(tz - z)); g.input.pitch = -0.25;
      for (const c of g.sim.creatures) { c.pos.x = 20; c.pos.z = 8; c.mode = 'wander'; } // keep K-6 out of the way
    }, [x, z, tx, tz]);
    await waitGame(page, 0.3); await page.keyboard.press('KeyE'); await waitGame(page, 0.4);
  };
  await useAt(-38, -3.3, -38, -4.7);
  const gotPass = await page.evaluate(() => (window as any).__paleo.player().items.includes('badge'));
  gotPass ? ok('E at the front desk gets the visitor pass') : fail('front desk check-in did not happen');
  await page.screenshot({ path: `${OUT}/03-checked-in.png` });

  // Nadia greets Julian, then walks off down the corridor to fetch Dr. Rostova.
  const talking = await page.evaluate(() => (window as any).__paleo.sim.assistant.phase);
  talking === 'talking' ? ok('Nadia talks to Julian at check-in') : fail(`Nadia is not talking after check-in (${talking})`);
  await waitGame(page, 13);
  await page.evaluate(() => { const g = (window as any).__paleo; const p = g.player(); p.pos.x = -42; p.pos.z = 1; g.input.yaw = -Math.PI / 2 - 0.15; g.input.pitch = -0.05; });
  await waitGame(page, 0.4);
  const walking = await page.evaluate(() => { const n = (window as any).__paleo.sim.assistant; return { phase: n.phase, x: n.pos.x }; });
  walking.phase === 'walking' && walking.x > -36 ? ok(`Nadia walks away toward the corridor (x ${walking.x.toFixed(1)})`) : fail(`Nadia did not walk away (${walking.phase}, x ${walking.x.toFixed(1)})`);
  await page.screenshot({ path: `${OUT}/03b-nadia-leaves.png` });
  await page.evaluate(() => { const g = (window as any).__paleo; const p = g.player(); p.pos.x = -33; p.pos.z = 0; g.input.yaw = -Math.PI / 2; g.input.pitch = -0.02; });
  await waitGame(page, 0.3);
  await page.screenshot({ path: `${OUT}/03a-dark-corridor.png` });

  // Julian watches from the corridor mouth: K-6 comes out of the dark for her light and kills her.
  await page.evaluate(() => { const g = (window as any).__paleo; const p = g.player(); p.pos.x = -31; p.pos.z = 0.6; g.input.yaw = -Math.PI / 2; g.input.pitch = -0.08; });
  await page.waitForFunction(() => (window as any).__paleo.sim.assistant.phase === 'attacked', undefined, { timeout: 300000, polling: 50 });
  await waitGame(page, 0.6);
  await page.screenshot({ path: `${OUT}/03c-k6-kills-nadia.png` });
  ok('K-6 attacks Nadia in front of Julian');
  await page.waitForFunction(() => (window as any).__paleo.sim.assistant.phase === 'done', undefined, { timeout: 300000, polling: 50 });
  const after = await page.evaluate(() => { const g = (window as any).__paleo; return { checkin: g.sim.objectives.checkin, mode: g.sim.creatures[0].mode, blood: !!g.sim.assistant.killPos }; });
  after.checkin && after.blood && after.mode !== 'scripted' ? ok('after the attack: blood trail stays, check-in completes, K-6 hunts on its own') : fail(`scene end state wrong (${JSON.stringify(after)})`);
  await page.evaluate(() => { const g = (window as any).__paleo; const p = g.player(); p.pos.x = -26; p.pos.z = 0.4; g.input.yaw = -Math.PI / 2; g.input.pitch = -0.45; });
  await page.keyboard.press('KeyF'); await waitGame(page, 0.5);
  await page.screenshot({ path: `${OUT}/03d-blood-trail.png` });
  // After Nadia's death nothing may still offer to talk to her or check in.
  await page.evaluate(() => { const g = (window as any).__paleo; const p = g.player(); p.pos.x = -38; p.pos.z = -3.3; g.input.yaw = 0; g.input.pitch = -0.25; });
  await waitGame(page, 0.3);
  const deskPrompt = (await page.locator('#prompt').textContent()) ?? '';
  /nadia|check in/i.test(deskPrompt) ? fail(`front desk still offers "${deskPrompt}" after Nadia died`) : ok('front desk no longer offers to talk to Nadia after her death');
  await page.evaluate(() => { const g = (window as any).__paleo; const p = g.player(); p.pos.x = -16.5; p.pos.z = 0.4; g.input.yaw = -Math.PI / 2 + 0.6; g.input.pitch = 0.05; });
  await waitGame(page, 0.3);
  await page.screenshot({ path: `${OUT}/03e-door-signs.png` });
  await page.keyboard.press('KeyF');

  await useAt(-20, -8, -18.85, -8);
  const armed = await page.evaluate(() => (window as any).__paleo.player().weapons as string[]);
  armed.includes('tranq') ? ok('dart rifle can be picked up in Security') : fail(`no dart rifle after pickup (${armed.join(',')})`);
  await page.screenshot({ path: `${OUT}/04-security.png` });

  // K-6 placed 7 m ahead in the corridor; one dart should sedate it.
  await page.evaluate(() => {
    const g = (window as any).__paleo; const p = g.player();
    p.pos.x = -20; p.pos.z = 0; g.input.yaw = -Math.PI / 2; g.input.pitch = -0.05;
    const c = g.sim.creatures[0]; c.pos.x = -13; c.pos.z = 0; c.mode = 'wander'; c.path = [];
  });
  await waitGame(page, 0.3);
  const d0 = await page.evaluate(() => (window as any).__paleo.player().ammo.tranq.mag);
  await page.mouse.click(480, 270);
  await waitGame(page, 0.6);
  const s3 = await snap(page);
  const d1 = await page.evaluate(() => (window as any).__paleo.player().ammo.tranq.mag);
  d1 < d0 ? ok('left click fires a dart') : fail('left click did not fire a dart');
  s3.modes.includes('sedated') ? ok('a dart sedated K-6') : fail(`K-6 not sedated (modes: ${s3.modes.join(', ')})`);
  await page.screenshot({ path: `${OUT}/05-dart.png` });

  // Stamina drains while sprinting.
  const st0 = await page.evaluate(() => (window as any).__paleo.player().stamina);
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await waitGame(page, 2);
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
  const st1 = await page.evaluate(() => (window as any).__paleo.player().stamina);
  st1 < st0 - 10 ? ok(`sprinting uses stamina (${st0.toFixed(0)} → ${st1.toFixed(0)})`) : fail(`stamina did not drain (${st0} → ${st1})`);

  // Tab opens the notebook.
  await page.keyboard.press('Tab'); await sleep(200);
  (await page.locator('#notebook').isVisible()) ? ok('Tab opens the notebook') : fail('notebook did not open');
  await page.screenshot({ path: `${OUT}/06-notebook.png` });
  for (const tab of ['items', 'catalog', 'map', 'checklist']) {
    const b = page.locator(`#notebook [data-tab=${tab}]`);
    await b.click({ timeout: 3000 }).catch(() => {});
    (await b.getAttribute('class'))?.includes('on') ? ok(`notebook tab ${tab} can be clicked`) : fail(`notebook tab ${tab} could not be selected`);
  }
  await page.keyboard.press('Digit2'); await sleep(100);
  ((await page.locator('#notebook [data-tab=items]').getAttribute('class')) ?? '').includes('on') ? ok('key 2 switches the notebook to items') : fail('number keys do not switch notebook tabs');
  await page.locator('#notebook [data-tab=items]').click(); await sleep(150);
  await page.screenshot({ path: `${OUT}/06b-items.png` });
  await page.keyboard.press('Tab'); await sleep(200);
  (await page.locator('#notebook').isHidden()) ? ok('Tab closes the notebook') : fail('notebook stayed open');

  // Hide in a locker.
  await useAt(-26.6, 4.5, -27.55, 4.5);
  const hid = await page.evaluate(() => (window as any).__paleo.player().hidden);
  hid ? ok(`E hides in a locker (${hid})`) : fail('could not hide in the locker');
  await page.screenshot({ path: `${OUT}/07-hidden.png` });
  await page.keyboard.press('KeyE'); await waitGame(page, 0.3);
  await useAt(-24.6, -9.4, -24.6, -10.6);
  const hidDesk = await page.evaluate(() => (window as any).__paleo.player().hidden);
  hidDesk ? ok(`E hides under the security desk (${hidDesk})`) : fail('could not hide under the security desk');
  await waitGame(page, 0.4);
  await page.screenshot({ path: `${OUT}/07b-hidden-desk.png` });
  await page.keyboard.press('KeyE'); await waitGame(page, 0.3);

  // A look at the ravaged wet lab with the torch on.
  await page.evaluate(() => { const g = (window as any).__paleo; const p = g.player(); p.pos.x = -12; p.pos.z = -3; g.input.yaw = Math.PI * 0.85; g.input.pitch = -0.35; });
  await page.keyboard.press('KeyF'); await waitGame(page, 0.5);
  await page.screenshot({ path: `${OUT}/08-wetlab.png` });
  // The leaking pipe and its puddle, between the benches.
  await page.evaluate(() => { const g = (window as any).__paleo; const p = g.player(); p.pos.x = -9.6; p.pos.z = -6.2; g.input.yaw = Math.PI / 2; g.input.pitch = -0.05; });
  await waitGame(page, 1.2);
  await page.screenshot({ path: `${OUT}/08b-leaking-pipe.png` });

  await page.keyboard.press('KeyU'); await waitGame(page, 0.3);
  await page.keyboard.press('KeyU'); await waitGame(page, 0.6);
  const s4 = await snap(page);
  s4.stage === 2 ? ok('U steps the atmosphere to Uncanny') : fail(`stage is ${s4.stage} after pressing U twice`);
  await page.screenshot({ path: `${OUT}/09-uncanny.png` });

  // P pauses: game time and creatures must not move.
  const simTime = () => page.evaluate(() => (window as any).__paleo.sim.time as number);
  await page.keyboard.press('KeyP'); await sleep(150);
  const t0 = await simTime(); const c0 = (await snap(page)).creatures;
  await sleep(1200);
  const t1 = await simTime(); const c1 = (await snap(page)).creatures;
  const crept = c0.some((c, i) => Math.hypot(c.x - c1[i].x, c.z - c1[i].z) > 1e-6);
  t1 === t0 && !crept ? ok('P pauses the game and creatures stay still') : fail(`pause leaked: time ${t0}→${t1}, creatures moved ${crept}`);
  (await page.locator('#paused').isVisible()) ? ok('pause banner shows') : fail('pause banner missing');
  await page.screenshot({ path: `${OUT}/10-paused.png` });
  await page.keyboard.press('KeyP'); await waitGame(page, 0.3);
  ok('P resumes the game');

  // Esc opens the menu with settings and controls, and also freezes the game.
  await page.keyboard.press('Escape'); await sleep(150);
  const m0 = await simTime(); await sleep(800); const m1 = await simTime();
  (await page.locator('#menu').isVisible()) ? ok('Esc opens the menu') : fail('Esc did not open the menu');
  m0 === m1 ? ok('game is frozen while the menu is open') : fail('game kept running behind the menu');
  const rows = await page.locator('#settings .set-row').count();
  rows >= 8 ? ok(`menu has ${rows} settings`) : fail(`menu has only ${rows} settings`);
  await page.screenshot({ path: `${OUT}/11-menu.png` });
  await page.keyboard.press('Escape'); await sleep(150);
  (await page.locator('#menu').isHidden()) ? ok('Esc closes the menu') : fail('menu stayed open');

  // Real start, the way a player starts: no test flag, so pointer lock and fullscreen are real requests
  // that a headless browser may refuse. The player must still be able to walk and open the menu.
  await page.close(); // a background tab gets no animation frames, so give the real start the only tab
  const real = await browser.newPage({ viewport: { width: 960, height: 540 } });
  real.on('pageerror', (e) => errors.push(`[real start] ${e.message}`));
  await real.goto(URL.replace('test=1&', ''));
  await real.waitForFunction(() => !!(window as any).__paleo, null, { timeout: 120000, polling: 500 });
  await real.locator('#start').waitFor({ state: 'visible', timeout: 120000 });
  await real.locator('#start').click();
  await sleep(500);
  if (await real.locator('#cutscene').isVisible()) { await real.mouse.click(480, 270); await sleep(300); } // a click anywhere skips the intro
  const rmode = () => real.evaluate(() => (window as any).__paleo.debug.mode() as string);
  const rpos = () => real.evaluate(() => { const p = (window as any).__paleo.player(); return { x: p.pos.x as number, z: p.pos.z as number }; });
  (await rmode()) === 'playing' ? ok('real start reaches live play after the intro') : fail(`real start is in mode ${await rmode()}`);
  const r0 = await rpos();
  await real.keyboard.down('KeyW'); await sleep(2500); await real.keyboard.up('KeyW');
  const r1 = await rpos();
  const walked = Math.hypot(r1.x - r0.x, r1.z - r0.z);
  walked > 0.3 ? ok(`player can walk from the spawn point on a real start (${walked.toFixed(2)} m)`) : fail(`player stuck at spawn on a real start (moved ${walked.toFixed(2)} m)`);
  await real.keyboard.press('Escape'); await sleep(300);
  (await real.locator('#menu').isVisible()) ? ok('Esc opens the menu on a real start') : fail('Esc did not open the menu on a real start');
  (await real.locator('#exit-fullscreen').count()) === 1 ? ok('menu has an Exit fullscreen button') : fail('Exit fullscreen button missing');
  await real.screenshot({ path: `${OUT}/12-real-start-menu.png` });
  await real.locator('#resume').click(); await sleep(300);
  (await rmode()) === 'playing' ? ok('Resume returns to play') : fail(`Resume left mode ${await rmode()}`);
  await real.keyboard.press('KeyM'); await sleep(300);
  (await real.locator('#menu').isVisible()) ? ok('M opens the menu') : fail('M did not open the menu');
  await real.keyboard.press('KeyM'); await sleep(300);
  (await real.locator('#menu').isHidden()) ? ok('M closes the menu') : fail('M did not close the menu');

  // Finishing Stage 1 always leads somewhere: an end card with buttons you can press.
  await real.evaluate(() => { const g = (window as any).__paleo; for (const k of Object.keys(g.sim.objectives)) g.sim.objectives[k] = true; g.sim.complete = true; });
  await sleep(3200);
  (await real.locator('#complete-replay').isVisible()) ? ok('finishing Stage 1 shows the end card') : fail('no end card after Stage 1');
  await real.screenshot({ path: `${OUT}/13-stage-complete.png` });
  await real.locator('#complete-title').click({ timeout: 3000 }).catch(() => {});
  await sleep(300);
  (await real.locator('#overlay').isVisible()) ? ok('the end card can take you back to the title screen') : fail('end card button did not work');

  // K-6 on its own in the asset viewer, under studio, lab and torch light, for a look at it in the game's renderer
  const viewer = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  viewer.on('pageerror', (e) => errors.push(`viewer pageerror: ${e.message}`));
  for (const [light, view] of [['studio', ''], ['studio', 'side'], ['studio', 'head'], ['lab', ''], ['torch', '']]) {
    try {
      await viewer.goto(`http://localhost:${PORT}/primordial-game/asset-viewer.html?light=${light}&view=${view}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await viewer.waitForFunction(() => (window as any).__viewerReady === true, null, { timeout: 120000 });
      await sleep(1500);
      await viewer.screenshot({ path: `${OUT}/viewer_k6_${light}${view ? '_' + view : ''}.png` });
    } catch (e) { console.log(`NOTE asset viewer shot ${light} ${view} skipped: ${e}`); } // pictures only, never blocks a deploy
  }
  await viewer.close();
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
