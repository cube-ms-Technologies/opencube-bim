// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Moving the window layout with the pointer, in a browser: node tests/ui_layout_drag.mjs
//
// The app is served from this folder (serve.py) and opened in headless Chromium, on the sample project:
//   - a docked panel dragged by its header onto a side of the compass docks on that side, and the ghost
//     by the pointer names where it would go
//   - Esc in the middle of a drag leaves the layout as it was, and takes the compass and ghost away
//   - a panel let go on the compass's middle floats, and a floating window dragged by its header moves
//   - a tab dragged along its own strip changes places with the tab beside it
//   - a tab's cross shows while the mouse is over the tab, which keeps its width, and closes that tab alone;
//     a drag may start on it; a finger closes the front tab with it, and only brings another tab to the front
//   - a dock's handle dragged makes the dock wider
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip, pageCoverage } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill()); // (however the test ends: a skip, a failure, an error)
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());

try {
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.win?.L, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { for (const d of [...document.querySelectorAll('.modal-back')]) d.remove(); document.querySelectorAll('.wn-toast, .toast').forEach((t) => { t.remove(); }); });

  // where an item (a panel, or "v:<view id>") is: its frame, the kind of container and a dock's side
  const where = (item) => page.evaluate((it) => {
    const L = window.opencubeApp.ui.win.L;
    const fid = Object.keys(L.frames).find((f) => L.frames[f].tabs.includes(it));
    const all = [...L.rings.map((c) => ['ring', c]), ['doc', L.doc], ...L.floats.map((c) => ['float', c]), ...L.pops.map((c) => ['pop', c])];
    for (const [kind, c] of all) if (c.lines.some((ln) => ln.frames.includes(fid))) return { fid, kind, side: c.side || null, id: c.id, x: c.x, y: c.y, size: c.size, tabs: L.frames[fid].tabs };
    return { fid, kind: null };
  }, item);
  const layout = () => page.evaluate(() => JSON.stringify(window.opencubeApp.ui.win.L));
  const centre = (box) => [box.x + box.width / 2, box.y + box.height / 2];
  const settle = () => page.waitForTimeout(60); // (the drag follows the pointer once a frame)
  // press on an element, and move far enough for a drag to start
  const grab = async (sel) => {
    const [x, y] = centre(await page.locator(sel).first().boundingBox());
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 4; i++) { await page.mouse.move(x + i * 5, y + i * 4); await settle(); }
    return [x, y];
  };
  const moveTo = async (x, y) => { await page.mouse.move(x, y, { steps: 8 }); await settle(); };
  const target = (t) => `.lc:not(.lc-edge) .lc-t[data-t='${JSON.stringify(t)}']`;
  const hint = () => page.evaluate(() => document.querySelector('.lg .lg-hint')?.textContent || '');
  const overlaysShown = () => page.evaluate(() => ({
    dragging: document.body.classList.contains('lay-dragging'),
    compass: !!document.querySelector('.lc:not(.lc-edge):not([hidden])'),
    ghost: !!document.querySelector('.lg:not([hidden])'),
  }));

  // a docked panel: the first frame of a dock with a panel in front
  const panel = await page.evaluate(() => {
    const L = window.opencubeApp.ui.win.L;
    for (const r of L.rings) for (const ln of r.lines) for (const f of ln.frames) { const a = L.frames[f]?.active; if (a && !a.startsWith('v:')) return a; }
    return null;
  });
  ok(!!panel, `a docked panel to drag (${panel})`);
  const from = await where(panel);
  const to = { left: 'right', right: 'left', top: 'bottom', bottom: 'left' }[from.side] || 'left';
  const head = () => page.evaluate((it) => { const L = window.opencubeApp.ui.win.L; const fid = Object.keys(L.frames).find((f) => L.frames[f].tabs.includes(it)); return `.lf[data-fid="${fid}"] .lf-grip`; }, panel);

  // Esc in the middle of a drag: nothing moves
  const before = await layout();
  await grab(await head());
  await page.waitForSelector(target({ type: 'dock', side: to }), { timeout: 5000 });
  ok((await overlaysShown()).compass && (await overlaysShown()).ghost, 'a drag shows the compass and the ghost');
  await moveTo(...centre(await page.locator(target({ type: 'dock', side: to })).boundingBox()));
  ok((await hint()) === `Dock ${to}`, `over a side of the compass, the ghost says where it would go ("${await hint()}")`);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await settle();
  ok((await layout()) === before, 'Esc in the middle of a drag leaves the layout as it was');
  const gone = await overlaysShown();
  ok(!gone.dragging && !gone.compass && !gone.ghost, 'and takes the compass and the ghost away');

  // a docked panel let go on a side of the compass docks there
  await grab(await head());
  await page.waitForSelector(target({ type: 'dock', side: to }), { timeout: 5000 });
  await moveTo(...centre(await page.locator(target({ type: 'dock', side: to })).boundingBox()));
  await page.mouse.up();
  await page.waitForTimeout(300);
  const docked = await where(panel);
  ok(docked.kind === 'ring' && docked.side === to, `the panel docks on the ${to} (${docked.kind} ${docked.side}, from ${from.side})`);
  ok(!(await overlaysShown()).dragging, 'and the drag is over');

  // its dock's handle dragged makes the dock wider (or taller)
  const ring = await page.evaluate((id) => window.opencubeApp.ui.win.L.rings.find((r) => r.id === id), docked.id);
  const hEl = page.locator(`.lh.lh-${to === 'left' || to === 'right' ? 'x' : 'y'}`);
  let resized = false;
  for (let i = 0, n = await hEl.count(); i < n && !resized; i++) {
    const b = await hEl.nth(i).boundingBox();
    if (!b) continue;
    const [x, y] = centre(b);
    const d = { left: [40, 0], right: [-40, 0], top: [0, 40], bottom: [0, -40] }[to];
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + d[0], y + d[1], { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(200);
    const now = await page.evaluate((id) => window.opencubeApp.ui.win.L.rings.find((r) => r.id === id)?.size, docked.id);
    resized = Math.abs(now - ring.size - 40) <= 2;
    if (!resized && now !== ring.size) { ok(false, `a handle changed the dock by ${now - ring.size}, not 40`); resized = true; }
  }
  ok(resized, `dragging the dock's handle 40 px makes it 40 px ${to === 'left' || to === 'right' ? 'wider' : 'taller'}`);

  // let go on the compass's middle, it floats; dragged by its header, the floating window moves
  await grab(await head());
  await page.waitForSelector(target({ type: 'float', x: 0, y: 0, centre: true }), { timeout: 5000 });
  await moveTo(...centre(await page.locator(target({ type: 'float', x: 0, y: 0, centre: true })).boundingBox()));
  ok((await hint()) === 'Float', `over the compass's middle, the ghost says Float ("${await hint()}")`);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const floating = await where(panel);
  ok(floating.kind === 'float', `the panel floats (${floating.kind})`);
  const [gx, gy] = await grab(await head());
  await moveTo(gx + 80, gy + 50);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const moved = await where(panel);
  ok(moved.kind === 'float' && Math.abs(moved.x - floating.x - 80) <= 2 && Math.abs(moved.y - floating.y - 50) <= 2, `the floating window moves with its header (by ${moved.x - floating.x}, ${moved.y - floating.y})`);

  // a tab dragged along its own strip changes places with the next: two views in the views area's frame
  const views = await page.evaluate(() => {
    const app = window.opencubeApp, vs = [...app.doc.c.views.values()].slice(0, 2);
    for (const v of vs) app.ui.openView(v.id);
    return vs.map((v) => `v:${v.id}`);
  });
  await page.waitForTimeout(800);
  const strip = await where(views[0]);
  if (strip.tabs?.length >= 2 && strip.tabs.includes(views[1])) {
    const order = strip.tabs;
    const first = page.locator(`.lf[data-fid="${strip.fid}"] .lf-tab[data-item="${order[0]}"]`);
    const second = page.locator(`.lf[data-fid="${strip.fid}"] .lf-tab[data-item="${order[1]}"]`);
    const [x, y] = centre(await first.boundingBox());
    const b2 = await second.boundingBox();
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(b2.x + b2.width * 0.85, y, { steps: 10 }); await settle();
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = (await where(order[0])).tabs;
    ok(after.indexOf(order[0]) === 1 && after.indexOf(order[1]) === 0, `a tab dragged past the next along its strip changes places with it (${after.slice(0, 2).join(', ')})`);
  } else ok(false, `two views open as tabs of one frame to reorder (${JSON.stringify(strip.tabs)})`);

  // ------------------------------------------------------------------ the cross on each tab
  const tab = (it) => page.locator(`.lf-tab[data-item="${it}"]`);
  const cross = (it) => tab(it).locator('.lf-tab-x');
  const shows = (it) => cross(it).evaluate((x) => getComputedStyle(x).display !== 'none' && getComputedStyle(x).opacity === '1');
  const frameClose = (it) => page.evaluate((i) => getComputedStyle(document.querySelector(`.lf-tab[data-item="${i}"]`).closest('.lf').querySelector('.lf-x')).display !== 'none', it);
  const state = () => page.evaluate(() => { const ui = window.opencubeApp.ui; return { active: `v:${ui.activeView.id}`, open: [...ui.controllers.keys()].map((id) => `v:${id}`) }; });
  await page.evaluate((id) => {
    const app = window.opencubeApp, more = [...app.doc.c.views.values()].filter((v) => !app.ui.controllers.has(v.id)).slice(0, 2);
    for (const v of more) app.ui.openView(v.id);
    app.ui.activateView(id);
  }, views[0].slice(2));
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  const tabs = (await where(views[0])).tabs;
  const [back, other] = tabs.filter((t) => t !== views[0]);
  const hidden = !(await shows(back)) && !(await shows(views[0]));
  ok(!(await frameClose(back)), 'a frame of several tabs has no close button of its own');
  const w0 = (await tab(back).boundingBox()).width;
  await tab(back).hover();
  await settle();
  const w1 = (await tab(back).boundingBox()).width;
  ok(hidden && (await shows(back)) && !(await shows(other)) && w0 === w1, `a tab's cross shows while the mouse is over that tab, which keeps its width (${w0}, ${w1})`);
  await cross(back).click();
  await page.waitForTimeout(300);
  const s1 = await state();
  ok(!s1.open.includes(back) && s1.active === views[0] && s1.open.length === tabs.length - 1, `the cross closes its tab (${back}), and the one in front stays there (${s1.active})`);

  // a drag that starts on the cross moves the tab, and closes nothing
  const at0 = (await where(other)).tabs, i0 = at0.indexOf(other), beside = at0[i0 ? i0 - 1 : 1];
  const bb = await tab(beside).boundingBox();
  const [cx, cy] = centre(await cross(other).boundingBox());
  await page.mouse.move(cx, cy); await page.mouse.down();
  await page.mouse.move(bb.x + bb.width * (i0 ? 0.15 : 0.85), cy, { steps: 10 }); await settle();
  await page.mouse.up();
  await page.waitForTimeout(300);
  const at1 = (await where(other)).tabs;
  ok(at1?.length === at0.length && at1.indexOf(other) !== i0, `a drag that starts on the cross moves the tab and does not close it (${at0.join(', ')} to ${at1?.join(', ')})`);

  // a finger: the cross of a tab at the back, which it cannot see, brings the tab to the front; the front one's closes it
  const tap = (it) => cross(it).evaluate((x) => x.dispatchEvent(new PointerEvent('click', { bubbles: true, pointerType: 'touch' })));
  await tap(other);
  await page.waitForTimeout(300);
  const s2 = await state();
  await tap(other);
  await page.waitForTimeout(300);
  const s3 = await state();
  ok(s2.active === other && s2.open.length === s1.open.length && !s3.open.includes(other), `a tap on the cross of a tab at the back brings it to the front (${s2.active}); on the front one's, it closes it`);

  // one cross or the other: a frame of several tabs has no close button of its own, and one with one tab has it
  await page.evaluate(() => window.opencubeApp.ui.closeInactive());
  await page.waitForTimeout(300);
  const last = (await state()).active;
  await tab(last).hover();
  await settle();
  ok(!(await shows(last)) && (await frameClose(last)), 'a tab alone in its frame shows no cross, and the frame shows its close button');
} finally {
  await browser.close();
  server.kill();
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
