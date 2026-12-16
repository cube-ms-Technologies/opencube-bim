// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A view in a tab behind another (src/views/canvasView.js render, src/ui/layout/manager.js fill), in a browser:
//   node tests/hidden_tabs.mjs
//   - a floor plan behind the 3D view in their frame draws nothing after an edit, and works out
//     nothing for it (its display list): the edit only marks it to be drawn
//   - shown again, it is drawn at once with the edit, as a plan that was drawn all along
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip } from './support.mjs';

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
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { for (const d of [...document.querySelectorAll('.modal-back')]) d.remove(); });

  // a floor plan, drawn, with the 3D view opened over it in the same frame; what the plan draws, counted
  const set = await page.evaluate(async () => {
    const app = window.opencubeApp;
    const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
    const pv = [...app.doc.c.views.values()].find((v) => v.kind === 'plan' && (v.sub || 'floor') === 'floor');
    app.ui.openView(pv.id);
    const plan = app.ui.activeView;
    await frames(4);
    const count = { base: 0, lists: 0 };
    const renderBase = plan.renderBase.bind(plan), displayList = plan.displayList.bind(plan);
    plan.renderBase = () => { count.base++; return renderBase(); };
    plan.displayList = () => { const had = plan.dl; const dl = displayList(); if (dl !== had) count.lists++; return dl; };
    window.__tabs = { plan, count };
    app.commands.run('view3d');
    await frames(8);
    const hidden = plan.el.classList.contains('lay-item') && !plan.el.classList.contains('lay-on') && app.ui.activeView !== plan;
    return { hidden, frame: plan.el.parentNode === app.ui.activeView.el.parentNode };
  });
  ok(set.hidden && set.frame, `the floor plan is a tab behind the 3D view in their frame (behind: ${set.hidden}, same frame: ${set.frame})`);

  // an edit: a wall moved, with the plan behind
  const behind = await page.evaluate(async () => {
    const app = window.opencubeApp, { plan, count } = window.__tabs;
    const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
    count.base = 0; count.lists = 0;
    const w = app.doc.byCat('wall').find((e) => e.baseLevel === plan.view.levelId) || app.doc.byCat('wall')[0];
    app.doc.run('Move a wall', () => app.doc.setEl(w.id, { a: [w.a[0], w.a[1] + 300], b: [w.b[0], w.b[1] + 300] }));
    await frames(10);
    await new Promise((r) => setTimeout(r, 300));
    return { ...count, wall: w.id };
  });
  ok(behind.base === 0 && behind.lists === 0, `a plan behind another tab is not drawn after an edit, nor its display list made (${behind.base} drawn, ${behind.lists} made)`);

  // shown again: drawn at once, with the edit
  const shown = await page.evaluate(async (wall) => {
    const app = window.opencubeApp, { plan, count } = window.__tabs;
    const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
    app.ui.activateView(plan.view.id);
    await frames(4);
    const w = app.doc.el(wall), items = plan.dl?.byId?.get(wall) || [];
    const ys = items.flatMap((it) => [it.a, it.b, ...(it.pts || [])].filter(Boolean).map((p) => p[1]));
    return { ...count, on: plan.el.classList.contains('lay-on'), key: plan.dlKey, epoch: app.doc.epoch, drawnAt: ys.length ? [Math.min(...ys), Math.max(...ys)] : null, y: [w.a[1], w.b[1]] };
  }, behind.wall);
  ok(shown.on && shown.base >= 1 && shown.lists === 1 && String(shown.key).startsWith(`${shown.epoch}|`),
    `shown again, the plan is drawn at once from a display list of the project as it now is (${shown.base} drawn, ${shown.lists} made)`);
  ok(!!shown.drawnAt && shown.drawnAt[0] <= Math.min(...shown.y) + 200 && shown.drawnAt[1] >= Math.max(...shown.y) - 200,
    `and the moved wall is drawn where it now is (${shown.drawnAt} about ${shown.y})`);
} finally {
  await browser.close();
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
