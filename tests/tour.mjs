// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The tour (src/ui/tour.ts), six short steps in the sample project: node tests/tour.mjs
//
//   the card      stands beside what its step is about, inside the window, and off the plan where it can
//   the steps     each is about something the window shows, says so once it is done (zooming, opening a view, a wall,
//                 a door, a selection), and Next goes on either way; what is behind it works as always
//   leaving it    End tour, Done, Escape on its card (not in the plan, where Escape puts a tool away), another project
//                 or the start screen
//   before it     work that is not saved is asked about, and Cancel leaves the project as it was, with no tour
//   an edition    without a command has no step about it, and one without a project to give it in offers no tour
// (tests/a11y.mjs checks it for accessibility.) The browser's part needs Playwright with Chromium, and Python 3.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import '../tools/overlay.mjs';
import { pageCoverage, skip } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('the tour: Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('the tour: Python 3 is not installed');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const is = (got, want, m) => ok(JSON.stringify(got) === JSON.stringify(want), `${m} (${JSON.stringify(got)}${JSON.stringify(got) === JSON.stringify(want) ? '' : `, not ${JSON.stringify(want)}`})`);

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());

const wrong = [];
async function opened(query = '', size = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport: size });
  await context.route((url) => !url.href.startsWith(base), (route) => route.abort());
  const page = await context.newPage();
  page.on('pageerror', (e) => wrong.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
  await page.goto(`${base}/index.html${query}`);
  if (query) await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  else { await page.click('[data-do=setup]', { timeout: 60000 }); await page.waitForSelector('#start-screen .ss-main:not([aria-busy]) .ss-learn-row', { timeout: 60000 }); }
  return page;
}
const onStep = (page, n) => page.waitForFunction((t) => document.querySelector('#tour .tr-n')?.textContent.startsWith(`Step ${t} `), n, { timeout: 60000 });
const on = (page) => page.evaluate(() => !!document.getElementById('tour'));
const next = (page) => page.click('.tr-card .primary');
const run = (page, command) => page.evaluate((c) => { void window.opencubeApp.commands.run(c); }, command);
/** What the card says has been done, once it says something. */
const did = async (page) => { await page.waitForFunction(() => document.querySelector('.tr-did')?.textContent, null, { timeout: 10000 }).catch(() => {}); return page.textContent('.tr-did'); };
/** The card and what is lit, as boxes; how much of the first of those the card covers; and whether it is all in the window. */
const laid = async (page) => {
  await page.waitForTimeout(300); // (it follows the window every 200 ms)
  return page.evaluate(() => {
    const of = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const c = of(document.querySelector('.tr-card')), lit = [...document.querySelectorAll('.tr-rings > *')].map(of);
    const over = (a) => (a ? Math.max(0, Math.min(a.r, c.r) - Math.max(a.l, c.l)) * Math.max(0, Math.min(a.b, c.b) - Math.max(a.t, c.t)) : 0);
    return { lit: lit.length, over: lit.map(over), inside: c.l >= 0 && c.t >= 0 && c.r <= innerWidth && c.b <= innerHeight };
  });
};

try {
  // from the start screen, step by step
  let page = await opened();
  is(await page.$$eval('.ss-hero button, .ss-learn-row b', (els) => els.map((e) => e.textContent)),
    ['Take the tour', 'Just open the sample office', 'Take the tour', 'Keyboard shortcuts', 'Features and documentation', 'Write a plugin'], 'the start screen offers the tour first, and in Learn');
  ok(/six short steps/.test(await page.textContent('.ss-hero')), 'and says how long it is');

  // where the card goes
  const places = await page.evaluate(async () => {
    const { besides } = await import('/src/ui/tour.js');
    const W = 1000, H = 800, w = 300, h = 200;
    const over = (p, b) => p.x < b.x + b.w && b.x < p.x + w && p.y < b.y + b.h && b.y < p.y + h;
    const inside = (p) => p.x >= 0 && p.y >= 0 && p.x + w <= W && p.y + h <= H;
    const one = (b) => { const p = besides([b], w, h, W, H); return inside(p) && !over(p, b); };
    const plan = { x: 320, y: 300, w: 680, h: 400 };
    const beside = besides([{ x: 80, y: 180, w: 60, h: 50 }, plan], w, h, W, H);
    return {
      none: inside(besides([], w, h, W, H)),
      each: [{ x: 0, y: 0, w: 200, h: 800 }, { x: 700, y: 0, w: 300, h: 800 }, { x: 0, y: 0, w: 1000, h: 200 }, { x: 0, y: 600, w: 1000, h: 200 }, { x: 900, y: 10, w: 80, h: 30 }].map(one),
      both: inside(beside) && !over(beside, plan),
      all: inside(besides([{ x: 0, y: 0, w: W, h: H }], w, h, W, H)),
      small: besides([{ x: 0, y: 0, w: 200, h: 100 }], w, h, 200, 100),
    };
  });
  ok(places.each.every(Boolean), `the card stands off a box at the left, the right, the top, the foot and in a corner (${places.each.join(', ')})`);
  ok(places.both, 'and off the plan too, beside a button over it');
  ok(places.none && places.all, 'with nothing to stand beside, or nowhere off it, it is in the window all the same');
  is(places.small, { x: 14, y: 14 }, 'and in a window smaller than it, its top left corner shows');

  await page.click('.ss-hero [data-do=tour]');
  await onStep(page, 1);
  let s = await page.evaluate(() => ({ name: window.opencubeApp.doc.info.name, screen: !!document.getElementById('start-screen'), focus: document.activeElement?.textContent, back: document.querySelector('.tr-acts .btn:not(.primary)').hidden, toast: !!document.querySelector('.toast') }));
  ok(!s.screen && s.focus === 'Next' && s.back && !s.toast, `it opens ${s.name} and begins, with Next in focus and no way back from the first step`);
  const pane = await page.$eval('.view-pane', (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  const at = (fx, fy) => [pane[0] + pane[2] * fx, pane[1] + pane[3] * fy];
  const press = async (fx, fy) => { await page.mouse.move(...at(fx, fy), { steps: 3 }); await page.mouse.down(); await page.mouse.up(); };
  let l = await laid(page);
  ok(l.lit === 1 && !l.over[0] && l.inside, 'the plan is lit, and the card is off it');
  is(await page.textContent('.tr-did'), '', 'nothing is said to be done before it is');
  await page.mouse.move(...at(0.5, 0.5));
  await page.mouse.wheel(0, 300);
  ok(/how you move/.test(await did(page)), 'zooming is the first step done');

  await next(page);
  await onStep(page, 2);
  l = await laid(page);
  ok(l.lit === 2 && !l.over[0] && l.inside && !(await page.textContent('.tr-did')), 'the second lights the list of views, with the card off it, and is not done yet');
  await page.dblclick('#browser >> text="Storey 2"');
  ok(/You opened .*Storey 2/.test(await did(page)), `a view opened from the list is said (${await page.textContent('.tr-did')})`);

  await next(page);
  await onStep(page, 3);
  l = await laid(page);
  ok(l.lit === 2 && !l.over[0] && l.inside, 'the third lights the Wall button and the plan');
  ok(/type WA and press Enter/.test(await page.textContent('#tour-text')), 'and says how to type it');
  await page.keyboard.type('wa');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.opencubeApp.tool.name === 'wall', null, { timeout: 10000 });
  await press(0.35, 0.85);
  await press(0.6, 0.85);
  ok(/You drew a wall/.test(await did(page)), 'typed, and drawn with two clicks in the plan, the wall is said');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  ok((await on(page)) && (await page.evaluate(() => window.opencubeApp.tool.name)) === 'select', 'Escape in the plan puts the tool away, and the tour stays');

  await next(page);
  await onStep(page, 4);
  await page.click('#ribbon [data-cmd=door]');
  await press(0.48, 0.85);
  ok(/You added a door/.test(await did(page)), 'a door placed in it is said');

  await next(page);
  await onStep(page, 5);
  l = await laid(page);
  ok(l.lit === 2 && !l.over[0] && l.inside && !(await page.textContent('.tr-did')), 'the fifth lights the properties, with nothing selected');
  await press(0.4, 0.85);
  ok(/its properties/.test(await did(page)), 'and a wall selected is said');

  await next(page);
  await onStep(page, 6);
  l = await laid(page);
  s = await page.evaluate(() => ({ text: document.getElementById('tour-text').textContent, acts: [...document.querySelectorAll('.tr-acts button')].filter((b) => !b.hidden).map((b) => b.textContent) }));
  ok(l.lit === 1 && !l.over[0] && /\(\.ifc\)/.test(s.text), 'the last lights Save, and says what file it writes');
  is(s.acts, ['Back', 'Done'], 'and ends with Done');
  await page.click('.tr-acts .btn:not(.primary)');
  await onStep(page, 5);
  ok(true, 'Back goes to the step before');
  await next(page);
  await next(page);
  ok(!(await on(page)), 'Done ends it');
  s = await page.evaluate(() => ({ dirty: window.opencubeApp.doc.dirty, name: window.opencubeApp.doc.info.name }));
  ok(s.dirty, 'and what was drawn in it is there to go on with');

  // work that is not saved
  await run(page, 'tour');
  await page.waitForSelector('.modal-back');
  ok(/unsaved changes/.test(await page.textContent('.modal-back')), 'File > Take the Tour asks about the unsaved changes first');
  await page.evaluate(() => { window.before = window.opencubeApp.doc; });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal-back', { state: 'detached' });
  await page.waitForTimeout(200);
  ok(!(await on(page)) && (await page.evaluate(() => window.before === window.opencubeApp.doc && window.before.dirty)), 'and with Escape the project stays as it was, with no tour');
  await page.context().close();

  // without doing any of it, and the ways out
  page = await opened('?nostart');
  await page.click('#file-btn');
  await page.click('[role=menu] [role=menuitem]:has-text("Take the Tour")');
  for (let i = 1; i <= 6; i++) { await onStep(page, i); await next(page); }
  ok(!(await on(page)) && !(await page.evaluate(() => window.opencubeApp.doc.dirty)), 'Next alone goes through all of it, and changes nothing');
  const again = async () => { await run(page, 'tour'); await onStep(page, 1); };
  await again();
  await page.click('.tr-end');
  ok(!(await on(page)), 'End tour ends it');
  await again();
  await page.keyboard.press('Shift+Tab');
  ok((await page.evaluate(() => document.activeElement?.textContent)) === 'End tour' && (await on(page)), 'Shift+Tab goes from Next to it');
  await page.keyboard.press('Escape');
  ok(!(await on(page)), 'and so does Escape on its card');
  await again();
  await run(page, 'startScreen');
  await page.waitForSelector('#start-screen');
  ok(!(await on(page)), 'the start screen takes its place');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#start-screen', { state: 'detached' });
  await again();
  await run(page, 'tour');
  await page.waitForFunction(() => document.querySelectorAll('#tour').length === 1);
  await onStep(page, 1);
  await page.evaluate(() => window.opencubeApp.files.openStarter('sample'));
  await page.waitForFunction(() => !document.getElementById('tour'), null, { timeout: 10000 }).catch(() => {});
  ok(!(await on(page)), 'and another project opened ends it');

  // what an edition has
  s = await page.evaluate(async () => {
    const { tourSteps } = await import('/src/ui/tour.js');
    const { starters } = await import('/src/kernel/api.js');
    const { app } = await import('/src/ctx.js');
    const all = tourSteps(), get = app.commands.get, entries = starters.entries;
    app.commands.get = (id) => (id === 'door' ? undefined : get.call(app.commands, id));
    const without = tourSteps();
    app.commands.get = get;
    starters.entries = () => entries.call(starters).map(([id, d]) => [id, { ...d, startup: false }]);
    const none = tourSteps();
    starters.entries = entries;
    return [all, without, none];
  });
  is(s, ['six short steps', 'five short steps', ''], 'a step about a command the edition does not have is left out, and with no project to give it in there is no tour');
  await page.context().close();

  // a narrow window, where the panels lie over the plan
  page = await opened('', { width: 390, height: 800 });
  await page.click('.ss-hero [data-do=tour]');
  const seen = [];
  for (let i = 1; i <= 6; i++) { await onStep(page, i); seen.push(await laid(page)); await next(page); }
  ok(seen.every((x) => x.lit && x.inside && !x.over[0]), `in a narrow window each step has something lit, and the card is in the window and off it (${seen.map((x) => `${x.lit} lit`).join(', ')})`);
  await page.context().close();
  ok(!wrong.length, `nothing went wrong in any of it${wrong.length ? `: ${wrong.slice(0, 3).join(' | ')}` : ''}`);
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
