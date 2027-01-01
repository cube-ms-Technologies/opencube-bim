// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The fingers of the viewer on phones and tablets (src/ui/mobile/touch.ts), and what its views do for it: node tests/mobile_touch.mjs
//
//   fingers     one turns a model about the point it is put on and moves a plan; two move and zoom about the point between
//               them; a tap is told from a drag, and two taps from one. A second finger put down, one of two lifted, a
//               finger the phone takes away and one that leaves the view: the view does not jump, and nothing is left on
//   the tool's  a finger that the tool in use takes leaves the view as it is
//   the editor  none of its own pointer handling runs: nothing is picked, moved or stretched, and no menu opens. A mouse
//               works the views as well (?viewer on a computer), and afterwards the editor's handling is back
//   the views   a cut that is not the project's, snaps that reach further, two device pixels at most, a model whole on a
//               screen higher than it is wide, a walk with a pad, and the picture kept while the graphics are away
//   speed       frames that come late make a phone draw lighter ones; how much a phone is taken to have room for
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped, all but the last.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import './harness.mjs';
import { pageCoverage } from './support.mjs';

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const is = (got, want, m) => ok(JSON.stringify(got) === JSON.stringify(want), `${m} (${JSON.stringify(got)}${JSON.stringify(got) === JSON.stringify(want) ? '' : `, not ${JSON.stringify(want)}`})`);
const near = (a, b, by, m) => ok(Math.abs(a - b) <= by, `${m} (${Math.round(a * 1000) / 1000}, ${Math.round(b * 1000) / 1000})`);

// ---------------------------------------------------------------- speed, and room
const { NavQuality, BUDGET } = await import('../src/views/navQuality.js');
const { fitOf } = await import('../src/io/openProject.js');
{
  // a full frame takes the page 12 ms; the next one comes `late` ms after it was asked for
  const turn = (nav, t, late, n = 6) => { nav.drag(true); for (let i = 0; i < n; i++, t += 40) { const p = nav.plan(t); nav.record(12, p.light, late); } const p = nav.plan(t); nav.drag(false); return p; };
  const slow = new NavQuality(), quick = new NavQuality(), away = new NavQuality(), computer = new NavQuality();
  const p = turn(slow, 0, 110);
  ok(p.light && p.scale < 0.6 && !p.edges, `a phone whose frames come 110 ms late draws lighter ones while the view turns (${JSON.stringify(p)})`);
  ok(!slow.plan(5000).light, 'and a full one when it has stopped');
  is([turn(quick, 0, 14).light, turn(away, 0, 4000).light, turn(computer, 0, 0).light], [false, false, false], 'one that keeps up does not, nor one that was put away for a while, and a computer is asked nothing');
  let turns = 0;
  while (turns++ < 40 && turn(slow, turns * 9000, 10, 2).light) { /* it is let try */ }
  ok(turns > 2 && turns < 20, `one that was slow for a moment is tried in full again (after ${turns} turns)`);
  ok(slow.lateMs <= BUDGET, 'as what it remembers of it fades');
}
{
  const MB = 1048576, on = (mb, gb, what, heap = null) => fitOf(mb * MB, heap, gb, what).level;
  is([on(300, undefined, 'phone'), on(450, undefined, 'phone'), on(900, undefined, 'phone')], ['ok', 'tight', 'too-big'], 'a phone that does not say what memory it has is taken to have little');
  is([fitOf(900 * MB, null, undefined, 'phone').free, fitOf(900 * MB, null, undefined, 'computer').free].map((n) => n && Math.round(n / MB)), [461, null], 'and that is what the person is told it has room for');
  is([on(900, 8, 'phone'), on(900, 8, 'tablet'), on(1100, 8, 'phone'), on(2500, 8, 'phone')], ['ok', 'ok', 'tight', 'too-big'], 'one that says it has a lot takes more');
  is([on(900, undefined, 'computer'), on(900, 8, 'computer')], ['ok', 'ok'], 'and a computer takes what it took before');
  is(on(300, 8, 'phone', { used: 100 * MB, limit: 400 * MB }), 'too-big', "a phone's browser with less room than that is believed");
}

// ---------------------------------------------------------------- in the browser
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { /* said below */ }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!chromium || !python) {
  console.log(`SKIP the fingers in a browser: ${chromium ? 'Python 3' : 'Playwright'} is not installed`);
  process.exit(fails ? 1 : 0);
}
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());
const wrong = [];

/**
 * The editor on a screen of this kind, with its sample project's 3D view alone, and the fingers listened to in place of its own handling.
 * `wide`: laid out for a screen so many pixels wide and shown smaller, as a phone does it that is asked for the desktop site.
 */
async function device(kind, wide = 0) {
  const context = await browser.newContext(kind);
  await context.route((url) => !url.href.startsWith(base), (route) => route.abort());
  if (wide) {
    await context.route('**/index.html*', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(/(<meta name="viewport" content=")[^"]*/, `$1width=${wide}`) });
    });
  }
  const page = await context.newPage();
  page.on('pageerror', (e) => wrong.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await page.evaluate(async () => {
    const app = window.opencubeApp;
    while (document.querySelector('.modal-back')) app.dialogs.closeTop();
    const { listen } = await import('/src/ui/mobile/touch.js');
    window.calls = [];
    window.takes = false; // (whether the tool takes a finger that is drawn)
    window.listenIn = () => listen(document.getElementById('view-host'), {
      view: () => app.ui.activeView,
      tap: (x, y) => window.calls.push(['tap', Math.round(x), Math.round(y)]),
      twice: (x, y) => window.calls.push(['twice', Math.round(x), Math.round(y)]),
      drag: (dx, dy) => { if (window.takes) window.calls.push(['drag', dx, dy]); return window.takes; },
    });
    window.stop = window.listenIn();
    /** The project, but for where its views were last looked at from, which the editor keeps in it and is no change to it. */
    window.text = () => JSON.stringify(app.doc.toJSON(), (k, v) => (k === 'cam' ? undefined : v));
    /** Where the view is. */
    window.at = () => { const v = app.ui.activeView; return v.kind === '3d' ? { pos: v.camPos.toArray(), target: v.target.toArray(), size: v.size } : { cx: v.cx, cy: v.cy, k: v.k }; };
  });
  const cdp = await context.newCDPSession(page);
  const frames = (n = 3) => page.evaluate((k) => new Promise((r) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : r()); f(); }), n);
  /** The fingers now on the screen, by number: { 0: [x, y] }; those that are gone are lifted. */
  let down = {};
  const fingers = async (now, cancel = false) => {
    const pts = (ids, from) => ids.map((id) => ({ id: +id, x: from[id][0], y: from[id][1] }));
    const fresh = Object.keys(now).filter((id) => !down[id]), gone = Object.keys(down).filter((id) => !now[id]);
    if (gone.length) await cdp.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: Object.keys(now).length ? pts(gone, down) : [] });
    if (Object.keys(now).length && (fresh.length || !gone.length)) await cdp.send('Input.dispatchTouchEvent', { type: fresh.length ? 'touchStart' : 'touchMove', touchPoints: pts(Object.keys(now), now) });
    down = now;
    await frames(2);
  };
  /** Draw fingers from where they are to there, in steps, slowly enough that nothing glides on. */
  const draw = async (to, steps = 6) => {
    const from = down;
    for (let i = 1; i <= steps; i++) await fingers(Object.fromEntries(Object.keys(to).map((id) => [id, [0, 1].map((c) => from[id][c] + ((to[id][c] - from[id][c]) * i) / steps)])));
    await page.waitForTimeout(80);
  };
  /** The first view of a kind, open alone and drawn. */
  const open = (what) => page.evaluate(async (k) => {
    const app = window.opencubeApp;
    app.ui.openView([...app.doc.c.views.values()].find((v) => v.kind === k).id);
    app.ui.closeInactive();
    const v = app.ui.activeView, until = performance.now() + 30000;
    while (performance.now() < until && (k === '3d' ? !v.cam || v.building : !v.dl)) await new Promise((r) => setTimeout(r, 30));
    const r = v.el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }, what);
  return { context, page, frames, fingers, draw, open, at: () => page.evaluate(() => window.at()), calls: () => page.evaluate(() => window.calls.splice(0)) };
}
const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const PHONE = { viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3, reducedMotion: 'reduce' };

try {
  const phone = await device(PHONE);
  const { page, fingers, draw } = phone;
  const text = () => page.evaluate(() => window.text());
  let r = await phone.open('3d');
  is(await page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return [v.dpr, v.over.width / v.W]; }), [2, 2], 'a view on a phone with three device pixels to one is drawn with two');

  // ---------------------------------------------------------------- one finger
  // (a spot with something of the model under it, away from the middle)
  const spot = await page.evaluate(() => {
    const v = window.opencubeApp.ui.activeView;
    for (const [fx, fy] of [[0.4, 0.45], [0.6, 0.55], [0.45, 0.6], [0.55, 0.45], [0.5, 0.5]]) { const h = v.pick(v.W * fx, v.H * fy); if (h) return { x: v.W * fx, y: v.H * fy, P: h.point.toArray().map((n) => n * 1000) }; }
    return null;
  });
  ok(!!spot, 'the sample has something of its model in sight');
  const on = [r.x + spot.x, r.y + spot.y];
  const project = (P) => page.evaluate((p) => [...window.opencubeApp.ui.activeView.project(p)], P);
  let was = await phone.at();
  await fingers({ 0: on });
  await draw({ 0: [on[0] + 5, on[1] + 5] });
  is(await phone.at(), was, 'a finger that has moved a few pixels has not turned the view yet');
  await draw({ 0: [on[0] + 90, on[1] + 30] });
  let now = await phone.at();
  ok(far(was.pos, now.pos) > 1 && now.size === was.size, 'one drawn across the view turns it');
  let P = await project(spot.P);
  near(Math.hypot(P[0] - spot.x, P[1] - spot.y), 0, 0.5, 'about the point it was put on, which stays where it was on the screen');
  await fingers({});
  is([await phone.calls(), await page.evaluate(() => window.opencubeApp.ui.activeView.nav.dragging)], [[], false], 'that was no tap, and once it is lifted the view is at rest');

  // ---------------------------------------------------------------- taps
  await fingers({ 0: on });
  await draw({ 0: [on[0] + 4, on[1] - 3] }, 1);
  await fingers({});
  is(await phone.calls(), [['tap', Math.round(spot.x) + 4, Math.round(spot.y) - 3]], 'a finger that hardly moved was a tap, in pixels from the corner of the view');
  await page.waitForTimeout(350);
  for (let i = 0; i < 2; i++) { await fingers({ 0: on }); await fingers({}); }
  is((await phone.calls()).map((c) => c[0]), ['tap', 'twice'], 'a second one at once is told as one');
  await fingers({ 0: on }); await fingers({});
  is((await phone.calls()).map((c) => c[0]), ['tap'], 'and a third is a first one again');
  await page.waitForTimeout(350);
  await page.evaluate(([x, y]) => {
    const host = document.getElementById('view-host'), kind = (type) => new PointerEvent(type, { pointerId: 9, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true });
    const all = ['pointerdown', 'pointerup', 'pointerdown', 'pointerup'].map(kind), to = host.querySelector('canvas');
    for (const [i, e] of all.entries()) {
      if (i === 2) for (const t = performance.now(); performance.now() - t < 400;) { /* the page is busy with the first */ }
      to.dispatchEvent(e);
    }
  }, on);
  is((await phone.calls()).map((c) => c[0]), ['tap', 'twice'], 'two at once are one double tap however late a busy page hears of the second');
  await page.waitForTimeout(350);
  await fingers({ 0: on }); await fingers({}); await fingers({ 0: [on[0] + 60, on[1]] }); await fingers({});
  is((await phone.calls()).map((c) => c[0]), ['tap', 'tap'], 'two at different spots are two');
  is(await page.evaluate(() => [window.opencubeApp.selection.size, document.querySelectorAll('.menu, .modal-back').length]), [0, 0], "and the editor's own handling picked nothing and opened nothing");

  // ---------------------------------------------------------------- two fingers
  was = await phone.at();
  const mid = [spot.x, spot.y], pair = (gap, dx = 0) => ({ 0: [on[0] - gap / 2 + dx, on[1]], 1: [on[0] + gap / 2 + dx, on[1]] });
  const under = await page.evaluate(([x, y]) => { const h = window.opencubeApp.ui.activeView.pick(x, y); return h ? h.point.toArray().map((n) => n * 1000) : null; }, mid);
  await fingers(pair(60));
  await draw(pair(120));
  now = await phone.at();
  near(now.size, was.size / 2, was.size * 0.01, 'two fingers drawn to twice as far apart zoom to twice as large');
  if (under) { P = await project(under); ok(Math.hypot(P[0] - mid[0], P[1] - mid[1]) < 1.5, 'about the point between them, which stays there'); }
  await draw(pair(120, 40));
  P = under ? await project(under) : [mid[0] + 40, mid[1]];
  ok(Math.hypot(P[0] - mid[0] - 40, P[1] - mid[1]) < 1.5 && Math.abs((await phone.at()).size - now.size) < 1e-6, 'and drawn along together they move it with them');
  // one of them is lifted
  now = await phone.at();
  await fingers({ 1: pair(120, 40)[1] });
  is(await phone.at(), now, 'one of them lifted: the view does not jump');
  await draw({ 1: [pair(120, 40)[1][0] + 6, on[1]] }, 1);
  is(await phone.at(), now, 'nor as the one that is left trembles');
  await fingers({});
  is([await phone.calls(), await page.evaluate(() => window.opencubeApp.ui.activeView.nav.dragging)], [[], false], 'and lifted as well it was no tap');
  // a third
  await fingers(pair(100));
  await fingers({ ...pair(100), 2: [on[0], on[1] + 80] });
  await draw({ ...pair(100), 2: [on[0] + 30, on[1] + 120] });
  near((await phone.at()).size, now.size, 1e-6, 'a third finger changes nothing');
  await fingers({});
  await phone.calls();
  // a finger that is drawn, and then a second one
  await fingers({ 0: on });
  await draw({ 0: [on[0] + 50, on[1]] });
  now = await phone.at();
  await fingers({ 0: [on[0] + 50, on[1]], 1: [on[0] - 40, on[1] + 60] });
  is(await phone.at(), now, 'a second finger put down while one turns the view does not make it jump');
  await fingers({});
  // out no further than makes sense
  await fingers(pair(300));
  for (let i = 0; i < 4; i++) { await draw(pair(20), 3); await fingers({}); await fingers(pair(300)); }
  await fingers({});
  ok(await page.evaluate(() => { const v = window.opencubeApp.ui.activeView, b = v.modelBox(); return v.size <= Math.max(10, Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) * 2) + 1e-6; }), 'a model is not lost by zooming out: it stops at a few times its size');
  await phone.calls();

  // ---------------------------------------------------------------- fingers that go astray
  await page.evaluate(() => window.opencubeApp.ui.activeView.homeView());
  await fingers({ 0: on });
  await draw({ 0: [on[0] + 40, on[1]] });
  now = await phone.at();
  await fingers({}, true);
  is([await phone.at(), await page.evaluate(() => window.opencubeApp.ui.activeView.nav.dragging), await phone.calls()], [now, false, []], 'a finger that the phone takes away leaves the view where it was, at rest');
  await fingers({ 0: on });
  await draw({ 0: [on[0], 1] });
  await fingers({});
  is(await page.evaluate(() => window.opencubeApp.ui.activeView.nav.dragging), false, 'and so does one lifted outside the view');
  await fingers({ 0: on }); await fingers({});
  is((await phone.calls()).map((c) => c[0]), ['tap'], 'the next one is heard as ever');

  // ---------------------------------------------------------------- a finger that is the tool's
  await page.evaluate(() => { window.takes = true; });
  was = await phone.at();
  await fingers({ 0: on });
  await draw({ 0: [on[0] + 80, on[1] - 20] });
  await fingers({});
  const drags = await phone.calls(), sum = [1, 2].map((i) => Math.round(drags.reduce((s, c) => s + c[i], 0)));
  is([drags.every((c) => c[0] === 'drag'), sum, await phone.at()], [true, [80, -20], was], 'a finger that the tool takes is its own, all the way, and the view stays');
  await page.evaluate(() => { window.takes = false; });

  // ---------------------------------------------------------------- the project
  const before = await text();
  await page.evaluate(() => { const app = window.opencubeApp, v = app.ui.activeView; const h = [...app.doc.elements()].find((e) => e.cat === 'wall'); app.ui.setSelection([h.id]); v.schedule(); });
  await fingers({ 0: on });
  await draw({ 0: [on[0] - 60, on[1] + 40] });
  await fingers({});
  is([await text() === before, await page.evaluate(() => window.opencubeApp.selection.size)], [true, 1], 'with a wall selected and its handles in the view, a finger moves the view and never the wall');
  await page.evaluate(() => window.opencubeApp.selection.clear());

  // ---------------------------------------------------------------- a plan
  r = await phone.open('plan');
  const pm = [r.x + r.w / 2, r.y + r.h / 2];
  is(await page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return [v.kind, v.dpr]; }), ['plan', 2], 'a plan is drawn with two device pixels as well');
  await fingers({ 0: pm });
  await draw({ 0: [pm[0] + 20, pm[1]] });
  was = await phone.at();
  await draw({ 0: [pm[0] + 80, pm[1] + 30] });
  now = await phone.at();
  near((was.cx - now.cx) * now.k, 60, 0.5, 'one finger moves a plan, by as much as it goes');
  near((now.cy - was.cy) * now.k, 30, 0.5, 'up and down as well');
  await fingers({});
  was = await phone.at();
  const pp = (gap) => ({ 0: [pm[0] - gap / 2 + 30, pm[1]], 1: [pm[0] + gap / 2 + 30, pm[1]] });
  await fingers(pp(80));
  await draw(pp(160));
  await fingers({});
  now = await phone.at();
  near(now.k / was.k, 2, 0.02, 'two zoom it');
  near(was.cx + 30 / was.k, now.cx + 30 / now.k, 1 / now.k, 'about the point between them');
  for (let i = 0; i < 4; i++) { await fingers(pp(260)); await draw(pp(50)); await fingers({}); }
  now = await phone.at();
  const whole = await page.evaluate(() => { const v = window.opencubeApp.ui.activeView, b = v.displayList().bounds; return Math.min(v.W / (b.maxX - b.minX), v.H / (b.maxY - b.minY)); });
  near(now.k / whole, 1 / 3, 0.01, 'and out until it takes a third of the screen, so that it is not lost');
  is([await text() === before, await page.evaluate(() => window.opencubeApp.selection.size)], [true, 0], 'and nothing of the project is another for it');
  await phone.calls();

  // ---------------------------------------------------------------- the desktop site, on a phone
  {
    const desk = await device(PHONE, 980), k = await desk.page.evaluate(() => window.visualViewport.scale), at = await desk.open('3d');
    const told = [], from = [at.x + at.w / 2, at.y + at.h / 2];
    for (const px of [12, 60]) {
      await desk.page.waitForTimeout(350);
      for (const to of [from, [from[0] + px / k, from[1]]]) { await desk.fingers({ 0: to }); await desk.fingers({}); }
      told.push((await desk.calls()).map((c) => c[0]));
    }
    is([k < 0.5, told], [true, [['tap', 'twice'], ['tap', 'tap']]], `where the page is shown ${k.toFixed(2)} times its size, a finger is as large as ever: two taps 12 px of the glass apart are one double tap, 60 px apart they are two`);
    await desk.context.close();
  }

  // ---------------------------------------------------------------- what the views do for it
  await phone.open('3d');
  for (const persp of [false, true]) {
    is(await page.evaluate((p) => {
      const v = window.opencubeApp.ui.activeView, had = v.view.persp;
      v.view.persp = p; v.homeView(false); v.camera();
      const b = v.modelBox(), at = [];
      v.cam = v.camera(); v.cam.updateMatrixWorld();
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) at.push(v.project([x * 1000, y * 1000, z * 1000]));
      v.view.persp = had;
      const wide = Math.max(...at.map((q) => q[0])) - Math.min(...at.map((q) => q[0]));
      return [at.every(([x, y]) => x >= 0 && x <= v.W && y >= 0 && y <= v.H), wide > v.W * 0.6];
    }, persp), [true, true], `a model is shown whole on a screen higher than it is wide, and as large as goes (${persp ? 'in perspective' : 'in parallel'})`);
  }
  is(await page.evaluate(() => {
    const app = window.opencubeApp, v = app.ui.activeView, had = JSON.stringify(v.view.sectionBox ?? null), b = v.modelBox();
    v.homeView(false); v.cam = v.camera();
    const all = v.pick(v.W / 2, v.H / 2)?.point.z;
    v.cut = { min: [b.min.x, b.min.y, b.min.z].map((n) => n * 1000), max: [b.max.x * 1000, b.max.y * 1000, (b.min.z + (b.max.z - b.min.z) * 0.3) * 1000] };
    const planes = v.clipPlanes().length, low = v.pick(v.W / 2, v.H / 2)?.point.z, top = b.min.z + (b.max.z - b.min.z) * 0.3;
    v.cut = null;
    return [planes, all > top, low === undefined || low <= top + 1e-3, v.clipPlanes().length, JSON.stringify(v.view.sectionBox ?? null) === had];
  }), [6, true, true, 0, true], 'a cut of the viewer opens the model, and what is above it is not picked; the view in the project keeps none');
  const reach = await page.evaluate(async () => {
    const app = window.opencubeApp, v = app.ui.activeView;
    const { modelSnap } = await import('/src/views/modelSnap.js');
    v.homeView(false); v.cam = v.camera();
    // corners of the model that a pointer snaps to, each tried from further off than a pointer reaches
    let tried = 0, pointer = 0, finger = 0;
    for (let y = 40; y < v.H - 40 && tried < 12; y += 9) for (let x = 20; x < v.W - 20 && tried < 12; x += 9) {
      const s = modelSnap(v, x, y);
      if (s?.kind !== 'end') continue;
      const [sx, sy] = v.project(s.P);
      for (const [dx, dy] of [[17, 0], [-17, 0], [0, 17], [0, -17]]) {
        const same = (t) => !!t && Math.hypot(t.P[0] - s.P[0], t.P[1] - s.P[1], t.P[2] - s.P[2]) < 1;
        if (same(modelSnap(v, sx + dx, sy + dy, { reach: 2.4 }))) { tried++; finger++; if (same(modelSnap(v, sx + dx, sy + dy))) pointer++; break; }
      }
    }
    return [finger, pointer];
  });
  ok(reach[0] >= 6 && reach[1] === 0, `a finger's snap reaches corners 17 pixels away that a pointer's does not (${reach})`);

  // ---------------------------------------------------------------- only looked at
  is(await page.evaluate(async () => {
    const app = window.opencubeApp, v = app.ui.activeView;
    const { setViewing } = await import('/src/ui/device.js');
    const { bareViews, overlaysShown } = await import('/src/views/grips3d.js');
    const { Walk } = await import('/src/views/walk.js');
    const cam = JSON.stringify(v.view.cam ?? null);
    setViewing(true); bareViews(true);
    const bare = [v.el.classList.contains('bare'), overlaysShown()];
    v.orbit(80, 10); v.saveCamera();
    const kept = [JSON.stringify(v.view.cam ?? null) === cam, app.cams.has(v.id)];
    const walk = new Walk(v);
    walk.start();
    const from = walk.walker.pos.clone();
    let input = null, went = 0;
    // (one way or the other: there may be a wall ahead)
    for (const push of [{ f: 1.7, s: 0 }, { f: 0, s: 1.7 }, { f: -1.7, s: 0 }, { f: 0, s: -1.7 }]) {
      walk.stick = push;
      input ??= walk.input();
      for (let i = 0; i < 30 && went < 0.3; i++) { await new Promise((res) => setTimeout(res, 50)); went = Math.hypot(walk.walker.pos.x - from.x, walk.walker.pos.y - from.y); }
    }
    const hud = v.el.querySelectorAll('.walk-hud, .walk-map, .walk-bar, .walk-keys').length;
    walk.stick = null;
    walk.stop();
    setViewing(false); bareViews(false);
    return [bare, kept, input.f, went >= 0.3, hud, v.el.classList.contains('bare'), !!v.walk];
  }), [[true, false], [true, true], 1, true, 0, false, false], 'while a project is only looked at, its 3D views have no controls of the editor, keep no camera in it, and are walked with a pad');

  // ---------------------------------------------------------------- the graphics go away
  const lose = (back) => page.evaluate(async (again) => {
    const app = window.opencubeApp, v = app.ui.activeView, wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const drawn = () => { const d = v.glc.getContext('2d').getImageData(0, 0, v.glc.width, v.glc.height).data; let n = 0; for (let i = 3; i < d.length; i += 400) if (d[i]) n++; return n; };
    v.homeView(false); v.schedule();
    await wait(500);
    const r = app.scene3d.renderer, ext = r.getContext().getExtension('WEBGL_lose_context'), n = drawn();
    ext.loseContext();
    await wait(50);
    v.orbit(30, 0);
    await wait(450);
    const kept = drawn(), said = v.el.querySelector('.v3d-lost')?.textContent ?? '';
    if (again) ext.restoreContext();
    const until = performance.now() + 12000;
    while (performance.now() < until && v.el.querySelector('.v3d-lost')) await wait(50);
    await wait(500);
    return { had: n > 50, kept: kept === n, said, gone: !v.el.querySelector('.v3d-lost'), drawn: drawn() > 50, same: app.scene3d.renderer === r, lost: app.scene3d.renderer.getContext().isContextLost() };
  }, back);
  is(await lose(true), { had: true, kept: true, said: 'Drawing the model again', gone: true, drawn: true, same: true, lost: false }, 'a phone takes the graphics away: the view keeps its picture, says so, and draws again when they are back');
  is(await lose(false), { had: true, kept: true, said: 'Drawing the model again', gone: true, drawn: true, same: false, lost: false }, 'where they do not come back it takes others');
  is(await text() === before, true, 'the project is the same after all of it');
  await phone.context.close();

  // ---------------------------------------------------------------- let go of quickly
  for (const [reducedMotion, glides] of [['no-preference', true], ['reduce', false]]) {
    const d = await device({ ...PHONE, reducedMotion });
    const q = await d.open('plan'), c = [q.x + q.w / 2, q.y + q.h / 2];
    const moved = await d.page.evaluate(async ([x, y]) => {
      // (one finger drawn 12 pixels a frame: sent from the page itself, so that no time is lost between its events)
      const over = document.elementFromPoint(x, y), next = () => new Promise(requestAnimationFrame);
      const send = (type, dx) => over.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'touch', isPrimary: true, clientX: x + dx, clientY: y, button: type === 'pointermove' ? -1 : 0 }));
      send('pointerdown', 0);
      for (let i = 1; i <= 8; i++) { await next(); send('pointermove', i * 12); }
      send('pointerup', 96);
      const from = window.at().cx;
      await new Promise((res) => setTimeout(res, 1500));
      const to = window.at().cx;
      await new Promise((res) => setTimeout(res, 200));
      return [Math.abs(to - from) > 0, window.at().cx === to];
    }, c);
    is(moved, [glides, true], glides ? 'a plan drawn quickly and let go glides on, and stops' : 'and does not where less motion is asked for');
    await d.context.close();
  }

  // ---------------------------------------------------------------- a mouse
  const desk = await device({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 3 });
  const d3 = await desk.open('3d'), dm = [d3.x + d3.w / 2, d3.y + d3.h / 2], mouse = desk.page.mouse;
  is(await desk.page.evaluate(() => window.opencubeApp.ui.activeView.dpr), 3, 'a computer draws with every pixel it has');
  is(await desk.page.evaluate(() => {
    const v = window.opencubeApp.ui.activeView, had = v.view.persp, out = [];
    for (const p of [false, true]) { v.view.persp = p; v.homeView(false); const b = v.modelBox(), rad = Math.max(3, Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 2); out.push(Math.round((v.camPos.distanceTo(v.target) / rad) * 100) / 100, Math.round((v.size / rad) * 100) / 100); }
    v.view.persp = had; v.homeView(false);
    return out;
  }), [3, 0.75, 3, 0.75], 'and its views show a model from as far away as before');
  const first = await desk.page.evaluate(() => window.text());
  was = await desk.at();
  await mouse.move(...dm); await mouse.down(); await mouse.move(dm[0] + 80, dm[1] + 20, { steps: 6 }); await desk.frames(); await mouse.up();
  now = await desk.at();
  ok(far(was.pos, now.pos) > 1 && now.size === was.size, 'a mouse turns the view with its left button');
  await desk.page.waitForTimeout(900); // (it glides)
  was = await desk.at();
  await mouse.move(...dm); await mouse.down({ button: 'right' }); await mouse.move(dm[0] + 80, dm[1], { steps: 6 }); await desk.frames(); await mouse.up({ button: 'right' });
  await desk.page.waitForTimeout(900);
  now = await desk.at();
  const turned = (a) => a.pos.map((v, i) => Math.round((v - a.target[i]) * 1000) / 1000);
  ok(far(was.target, now.target) > 0.5, 'moves it with its right one');
  is([turned(now), await desk.page.evaluate(() => document.querySelectorAll('.menu').length)], [turned(was), 0], 'without turning it, and no menu opens');
  await mouse.wheel(0, -300);
  await desk.frames();
  ok((await desk.at()).size < now.size * 0.9, 'and zooms it with its wheel');
  await mouse.dblclick(...dm);
  is([await desk.calls().then((c) => c.map((x) => x[0])), await desk.page.evaluate(() => window.opencubeApp.selection.size)], [['tap', 'twice'], 0], 'a click is a tap, and picks nothing by itself');
  ok(await desk.page.evaluate(() => window.text()) === first, 'and the project is as it was');
  // and the editor again
  await desk.page.evaluate(() => { window.stop(); window.opencubeApp.ui.activeView.homeView(); });
  await desk.frames(6);
  const pick = await desk.page.evaluate(() => { const v = window.opencubeApp.ui.activeView, q = v.el.getBoundingClientRect(); for (let y = 0.35; y < 0.7; y += 0.05) for (let x = 0.35; x < 0.7; x += 0.05) if (v.pick(v.W * x, v.H * y)) return [q.left + v.W * x, q.top + v.H * y]; return null; });
  await mouse.click(...pick);
  is([await desk.page.evaluate(() => window.opencubeApp.selection.size), await desk.calls(), await desk.page.evaluate(() => document.getElementById('view-host').style.touchAction)], [1, [], ''], "once it ends, a click picks again, as the editor's own");
  await desk.context.close();
  is(wrong, [], 'and nothing went wrong in any of the pages');
} catch (e) {
  ok(false, `it stopped: ${e.stack || e}`);
} finally {
  await browser.close();
}
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
