// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Drawing in the 3D view with the pointer, in a browser: node tests/draw_in_3d.mjs
//
// The tools that make elements work in a 3D view too, on the plane of a storey, and the pointer snaps there as it does
// in a plan (View3D.snap goes through CanvasView's): a wall is drawn between two clicks, square to the model's axes
// where the pointer is nearly so, and the next starts at the end of the last. Then every command that makes elements
// and whose tool draws in 3D is started there, and the pointer moved and clicked, with nothing going wrong.
// Needs Playwright with Chromium, and Python 3.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import '../tools/overlay.mjs';
import { pageCoverage, skip } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('drawing in the 3D view: Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('drawing in the 3D view: Python 3 is not installed');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  const wrong = [];
  page.on('pageerror', (e) => wrong.push(String(e)));
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  // an empty project, its 3D view looking down on the first storey from the front right
  await page.evaluate(async () => {
    const { newProject } = await import('/src/model/template.js');
    const app = window.opencubeApp;
    app.ui.attachDoc(newProject(app.identity, { name: 'Drawn in 3D' }), { fresh: true });
    app.commands.run('view3d');
    const c = app.ui.activeView;
    for (let i = 0; i < 20 || c.frame || c.building; i++) await new Promise((r) => requestAnimationFrame(r));
  });
  const box = await page.$eval('.view-pane.v3d', (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top]; });
  /** Where a point of the storey's plane (mm) is in the window. */
  const at = async (p) => { const s = await page.evaluate((q) => window.opencubeApp.ui.activeView.toScreen(q), p); return [box[0] + s[0], box[1] + s[1]]; };
  const click = async ([x, y]) => { await page.mouse.move(x - 3, y - 3); await page.mouse.move(x, y, { steps: 2 }); await page.mouse.down(); await page.mouse.up(); };
  const start = (id) => page.evaluate((c) => { const a = window.opencubeApp; a.commands.run(c); return { in3d: !!a.tool.drawsIn3d && a.ui.activeView?.kind === '3d', name: a.tool.name }; }, id);
  const stop = () => page.evaluate(() => window.opencubeApp.ui.setTool(null));
  const walls = () => page.evaluate(() => window.opencubeApp.doc.byCat('wall').map((w) => [w.a, w.b]));
  const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6;

  ok((await start('wall')).in3d, 'Wall draws in a 3D view');
  await click(await at([0, 0]));
  await click(await at([5000, 60]));
  await stop();
  const [one] = await walls();
  ok(!!one, 'two clicks in the 3D view draw a wall');
  ok(!!one && Math.abs(one[0][1] - one[1][1]) < 1e-6 && Math.abs(one[1][0] - one[0][0] - 5000) < 600,
    `along the axis the pointer was nearly on (${JSON.stringify(one)})`);

  await start('wall');
  const [ex, ey] = await at(one?.[1] ?? [5000, 0]);
  await click([ex + 4, ey + 3]);
  await click(await at([5000, 4000]));
  await stop();
  const two = (await walls())[1];
  ok(!!one && !!two && same(two[0], one[1]), `a click 5 pixels off the end of a wall starts the next one at it (${JSON.stringify(two)})`);
  ok(!wrong.length, `nothing goes wrong meanwhile${wrong.length ? `: ${wrong[0]} (${wrong.length} times)` : ''}`);

  // every tool that makes something and draws in 3D
  const makes = await page.evaluate(() => window.opencubeApp.commands.all().filter((c) => c.creates || ['duct', 'pipe', 'cableTray', 'conduit'].includes(c.id)).map((c) => c.id));
  const ran = [], bad = [];
  for (const id of makes) {
    wrong.length = 0;
    const s = await start(id);
    if (s.in3d) {
      ran.push(id);
      for (const p of [[1000, -2000], [3000, -2000], [3000, -4000]]) await click(await at(p));
      if (wrong.length) bad.push(`${id}: ${wrong[0]}`);
    }
    await stop();
    await page.evaluate(() => { for (const m of document.querySelectorAll('.modal-back')) m.remove(); });
  }
  ok(ran.length > 10 && !bad.length, `the ${ran.length} commands whose tools draw in 3D take the pointer there (${bad.length ? bad.slice(0, 3).join(' | ') : ran.join(', ')})`);
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
