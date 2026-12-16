// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Walk, in a browser: node tests/ui_walk.mjs
//
// The app is served from this folder (serve.py) and opened in headless Chromium, on the sample project:
//   - Walk starts in a 3D view, and the walker stands on something: on the ground, the eye WALK.eye above the feet
//   - W walks them ahead, and letting go stops them
//   - V shows them in third person (a figure stands in until a person is loaded), and V again looks through
//     their eyes, where the edition offers people to walk as (else it stays in first person); M shows the
//     radar and hides it again
//   - Esc ends the walk and puts the view's camera back where it was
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
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { for (const d of [...document.querySelectorAll('.modal-back')]) d.remove(); document.querySelectorAll('.wn-toast, .toast').forEach((t) => { t.remove(); }); });

  // a 3D view of the sample project, and its camera before the walk
  await page.evaluate(() => {
    const app = window.opencubeApp, v = [...app.doc.c.views.values()].find((x) => x.kind === '3d');
    app.ui.openView(v.id);
  });
  await page.waitForFunction(() => window.opencubeApp.ui.activeView?.kind === '3d', null, { timeout: 30000 });
  await page.waitForTimeout(1000);
  const camera = () => page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return [...v.camPos.toArray(), ...v.target.toArray()].map((x) => Math.round(x * 1000) / 1000); });
  const before = await camera();

  // the walk
  await page.evaluate(() => window.opencubeApp.commands.run('walk'));
  await page.waitForFunction(() => window.opencubeApp.ui.activeView?.walk?.on, null, { timeout: 30000 });
  await page.waitForTimeout(1500); // (they land)
  const state = () => page.evaluate(() => {
    const w = window.opencubeApp.ui.activeView.walk, k = w.walker;
    return { on: !!w.on, x: k.pos.x, y: k.pos.y, z: k.pos.z, ground: k.onGround, eye: k.eyeZ, moving: k.moving, third: !!w.third, map: !!w.mapOn, figure: !!(w.person || w.avatar) };
  });
  const s0 = await state();
  ok(s0.on && s0.ground && Number.isFinite(s0.z) && Math.abs(s0.eye - s0.z - 1.62) < 0.05,
    `Walk starts in a 3D view and the walker stands on something, the eye 1.62 m above the feet (feet at ${s0.z.toFixed(2)} m, eye ${(s0.eye ?? NaN).toFixed(2)} m)`);

  // W walks ahead; letting go stops them. W is held until they have gone 0.5 m, up to 20 s: each frame moves
  // them by at most 0.05 s of walking (walk.ts), so where the page draws few frames a second (a slow machine,
  // or the coverage CI takes) they go as far in more time
  const held = Date.now();
  await page.keyboard.down('KeyW');
  await page.waitForFunction(([x, y]) => { const k = window.opencubeApp.ui.activeView.walk.walker; return Math.hypot(k.pos.x - x, k.pos.y - y) > 0.5; }, [s0.x, s0.y], { timeout: 20000 }).catch(() => {});
  const secs = (Date.now() - held) / 1000;
  await page.keyboard.up('KeyW');
  await page.waitForFunction(() => window.opencubeApp.ui.activeView.walk.walker.moving < 0.05, null, { timeout: 10000 }).catch(() => {});
  const s1 = await state();
  const moved = Math.hypot(s1.x - s0.x, s1.y - s0.y);
  ok(moved > 0.3 && s1.ground && s1.moving < 0.05, `W walks them ahead and letting go stops them (${moved.toFixed(2)} m in ${secs.toFixed(1)} s, now ${s1.moving.toFixed(2)} m/s)`);

  // third person and back; the radar on and off
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(600);
  const s2 = await state();
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(300);
  const s3 = await state();
  // (an edition without the people, as this repository is, walks in first person only: src/views/people.js)
  const offered = await page.evaluate(async () => (await import('/src/views/people.js')).thirdPersonOffered());
  ok(offered ? s2.third && s2.figure && !s3.third : !s2.third && !s3.third,
    offered ? `V shows them in third person, with a figure (${s2.third ? 'third person' : 'first'}, ${s2.figure ? 'a figure' : 'none'}), and V again looks through their eyes`
      : `V keeps them in first person where the edition offers no people to walk as (${s2.third || s3.third ? 'third person' : 'first'})`);
  const mapWas = s3.map;
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(300);
  const s4 = await state();
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(300);
  const s5 = await state();
  ok(s4.map !== mapWas && s5.map === mapWas, `M shows the radar and hides it again (${mapWas} -> ${s4.map} -> ${s5.map})`);

  // Esc ends it, and the camera is where it was
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  const after = await camera();
  const off = await page.evaluate(() => !window.opencubeApp.ui.activeView?.walk?.on);
  ok(off && after.every((x, i) => Math.abs(x - before[i]) < 0.01), `Esc ends the walk and the camera is back where it was (${off ? 'ended' : 'still on'}; ${after.join(', ')} vs ${before.join(', ')})`);
} finally {
  await browser.close();
  server.kill();
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
