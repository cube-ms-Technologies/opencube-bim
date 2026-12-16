// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Narrow windows: node tests/narrow_windows.mjs
//
// The app is served from this folder (serve.py) and opened in headless Chromium at phone and tablet
// widths. At 900 px or less the docks fold away: the active view's canvas has the whole views area and
// no panel covers it, the window header keeps Save wholly in the window, and the Panels button (or a
// panel's command) shows the docks over the views and hides them again. The selection's tab in the
// ribbon's tab row stays clear of the switch to the minimal UI. At 1600x1000 the docks are where and
// as large as they were before.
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

// a fresh page (its own storage, so no saved layout) at w x h
async function openAt(w, h) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); });
  await settle(page);
  return { context, page };
}
// two animation frames: the layout draws on the next one
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

// The active view's canvas: whether it spans the views area (the viewer) and whether anything other
// than the view itself lies over it (a grid of points over the canvas, each hit tested).
const viewState = (page) => page.evaluate(() => {
  const view = window.opencubeApp.ui.activeView.el;
  const c = view.querySelector('canvas').getBoundingClientRect();
  const v = document.getElementById('viewer').getBoundingClientRect();
  let covered = 0, by = '';
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const x = c.left + 8 + ((c.width - 16) * i) / 5, y = c.top + 8 + ((c.height - 16) * j) / 5;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !view.contains(hit)) { covered++; by ||= hit ? (hit.closest('.lr, .lw, .lp, .dock-panel')?.className || hit.className || hit.tagName) : 'nothing'; }
  }
  const docks = [...document.querySelectorAll('#viewer > .lr')].filter((d) => d.offsetWidth && d.offsetHeight).length;
  return { canvasW: Math.round(c.width), viewerW: Math.round(v.width), covered, by: String(by), docks };
});
const uncovered = (s) => s.covered === 0 && s.canvasW >= s.viewerW - 1 && s.docks === 0;
const describe = (s) => `canvas ${s.canvasW} of ${s.viewerW} px wide, ${s.covered} of 36 points covered${s.by ? ` (by ${s.by})` : ''}, ${s.docks} dock(s) shown`;

// whether the element lies wholly inside the window and shows there (a point near each of its edges,
// clear of the rounded corners, hits it, so nothing clips or covers it)
const wholly = (page, sel) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return { in: false, text: 'missing' };
  const r = el.getBoundingClientRect();
  const inside = r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const edges = [[r.left + 3, cy], [r.right - 3, cy], [cx, r.top + 3], [cx, r.bottom - 3]];
  const shows = edges.every(([x, y]) => { const hit = document.elementFromPoint(x, y); return !!hit && el.contains(hit); });
  return { in: inside && shows, text: `${Math.round(r.left)}..${Math.round(r.right)} of ${innerWidth}` };
}, sel);

// whether the Properties panel shows over the active view's canvas
const propsOverView = (page) => page.evaluate(() => {
  const p = document.getElementById('properties');
  const r = p.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const c = window.opencubeApp.ui.activeView.el.querySelector('canvas').getBoundingClientRect();
  const over = r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top;
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return over && !!hit && p.contains(hit);
});

// (a dock that comes into view slides in for 180 ms)
const pressPanels = async (page) => {
  try { await page.click('#panels-btn', { timeout: 3000 }); } catch { return false; }
  await page.waitForTimeout(400);
  await settle(page);
  return true;
};

try {
  const saves = [];
  for (const [w, h] of [[390, 844], [700, 900]]) {
    const { context, page } = await openAt(w, h);
    const start = await viewState(page);
    ok(uncovered(start), `at ${w}x${h} the docks are folded away: the active view's canvas spans the views area and no panel covers it (${describe(start)})`);
    saves.push(`${w}x${h}: ${JSON.stringify(await wholly(page, '#save-btn'))}`);
    // the Panels button shows the docks over the view, and hides them again
    const pressed = await pressPanels(page);
    const shown = pressed && await propsOverView(page);
    const expanded = pressed && await page.evaluate(() => document.getElementById('panels-btn').getAttribute('aria-expanded'));
    const pressedAgain = pressed && await pressPanels(page);
    const after = await viewState(page);
    ok(pressed && shown && expanded === 'true' && pressedAgain && uncovered(after),
      `at ${w}x${h} the Panels button shows Properties over the view and hides it again (button ${pressed ? 'pressed' : 'missing or hidden'}, shown over the view: ${shown}, expanded: ${expanded}; after: ${describe(after)})`);
    // with the docks folded, a panel's command shows them
    await page.evaluate(() => window.opencubeApp.commands.run('props'));
    await page.waitForTimeout(400);
    await settle(page);
    const byCommand = await propsOverView(page);
    const closed = (await pressPanels(page)) && uncovered(await viewState(page));
    ok(uncovered(start) && byCommand && closed, `at ${w}x${h} the Properties command shows the folded docks over the view, and the Panels button hides them (shown: ${byCommand}, hidden again: ${closed})`);
    // a wall selected: its tab at the right end of the tab row stays clear of the minimal UI switch
    await page.evaluate(() => { window.opencubeApp.ui.setSelection([window.opencubeApp.doc.byCat('wall')[0].id]); });
    await settle(page);
    const tabs = await page.evaluate(() => {
      const box = (el) => el?.getBoundingClientRect();
      const row = box(document.getElementById('ribbon-tabs')), ctx = box(document.querySelector('#ribbon-tabs .rtab.context')), sw = box(document.querySelector('#ribbon-tabs .rtab-ui'));
      if (!ctx || !sw) return { ok: false, text: `tab ${!!ctx}, switch ${!!sw}` };
      const apart = ctx.right <= sw.left;
      const within = ctx.left >= row.left && sw.right <= row.right;
      return { ok: apart && within, text: `tab ${Math.round(ctx.left)}..${Math.round(ctx.right)}, switch ${Math.round(sw.left)}..${Math.round(sw.right)}, row ${Math.round(row.left)}..${Math.round(row.right)}` };
    });
    ok(tabs.ok, `at ${w}x${h} the "Selected: ..." tab and the minimal UI switch do not overlap (${tabs.text})`);
    await context.close();
  }
  ok(saves.every((s) => s.includes('"in":true')), `Save lies wholly inside the window and shows (${saves.join('; ')})`);

  // 1600x1000: the docks are where and as large as before (measured on the layout before narrow
  // windows folded them): Properties above the Project Explorer in a left dock 300 px wide
  const { context, page } = await openAt(1600, 1000);
  const rects = () => page.evaluate(() => {
    const r = (el) => { if (!el) return 'missing'; const b = el.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round).join(','); };
    const W = window.opencubeApp.ui.win;
    const frame = (id) => W.frames.get(Object.keys(W.L.frames).find((f) => W.L.frames[f].tabs.includes(id)));
    const docks = [...document.querySelectorAll('#viewer > .lr')].filter((d) => d.offsetWidth).map(r);
    return { docks: docks.join(' '), props: r(frame('properties')), browser: r(frame('browser')), views: r(document.getElementById('view-host')), button: document.getElementById('panels-btn')?.offsetWidth || 0 };
  });
  // (the docks start below the ribbon, 110 px high: its small buttons are 24 px, WCAG 2.5.8's least target)
  const want = { docks: '15,270,300,649', props: '15,270,300,325', browser: '15,595,300,325', views: '315,270,1270,649', button: 0 };
  const wide = await rects();
  ok(JSON.stringify(wide) === JSON.stringify(want), `at 1600x1000 the docks' sizes and places are as before, with no Panels button (${JSON.stringify(wide)})`);
  // made narrow, the window folds its docks; made wide again, they are back as before
  await page.setViewportSize({ width: 700, height: 900 });
  await page.waitForTimeout(300);
  await settle(page);
  const narrow = await viewState(page);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.waitForTimeout(300);
  await settle(page);
  const back = await rects();
  ok(uncovered(narrow) && JSON.stringify(back) === JSON.stringify(want), `a window made narrow folds its docks, and made wide again has them back as before (${describe(narrow)}; ${JSON.stringify(back)})`);
  await context.close();
} finally {
  await browser.close();
  server.kill();
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
