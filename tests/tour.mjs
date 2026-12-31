// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The tour (src/ui/tour.ts), six short steps in whatever project is open, or in a new one: node tests/tour.mjs
//
//   the card      stands beside what its step is about, inside the window, and off the plan where it can
//   the steps     each is about something the window shows, says so once it is done (a wall, a door, zooming, opening
//                 a view, a selection), and Next goes on either way; what is behind it works as always
//   its project   from the start screen a new one, empty; with a project open that one, asking nothing and changing
//                 nothing of it: work that is not saved, a file someone opened, one with no wall or no plan in it
//   leaving it    End tour, Done, Escape on its card (not in the plan, where Escape puts a tool away), another project
//                 or the start screen
//   an edition    without a command has no step about it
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
  else await page.waitForSelector('#start-screen .ss-main:not([aria-busy]) .ss-learn-row', { timeout: 60000 });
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
    ['Take the tour', 'Open sample model', 'Take the tour', 'Keyboard shortcuts', 'Features and documentation', 'Write a plugin'], 'the start screen offers the tour first, and in Learn');
  ok(/Six short steps in a new project/.test(await page.textContent('.ss-hero')) && /Six short steps in a new project/.test(await page.textContent('.ss-learn')), 'and both say how long it is, and where');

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
  await page.waitForSelector('.su', { timeout: 60000 });
  ok(!(await on(page)) && (await page.evaluate(() => window.opencubeApp.doc.info.name)) === 'Tour project', 'someone new sets up the interface first, over the project the tour is in');
  await page.check('.su input[value=full]');
  await page.click('[data-do=setup]');
  await onStep(page, 1);
  let s = await page.evaluate(() => {
    const { doc } = window.opencubeApp;
    return {
      name: doc.info.name, holds: [...new Set([...doc.c.elements.values()].map((e) => e.cat))], dirty: doc.dirty, screen: !!document.getElementById('start-screen'),
      focus: document.activeElement?.textContent, back: document.querySelector('.tr-acts .btn:not(.primary)').hidden, said: !!document.querySelector('.toast, .modal-back'),
    };
  });
  is([s.name, s.holds, s.dirty], ['Tour project', ['level'], false], 'it opens a new project, with nothing but its storeys in it');
  ok(!s.screen && s.focus === 'Next' && s.back && !s.said, 'and begins once that is done, with nothing else over it, with Next in focus and no way back from the first step');
  const pane = await page.$eval('.view-pane', (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  const at = (fx, fy) => [pane[0] + pane[2] * fx, pane[1] + pane[3] * fy];
  const press = async (fx, fy) => { await page.mouse.move(...at(fx, fy), { steps: 3 }); await page.mouse.down(); await page.mouse.up(); };
  let l = await laid(page);
  ok(l.lit === 2 && !l.over[0] && l.inside, 'the first lights the Wall button and the plan, with the card off the button');
  is(await page.textContent('.tr-did'), '', 'nothing is said to be done before it is');
  ok(/^Choose Wall in the ribbon, or type WA and press Enter\./.test(await page.textContent('#tour-text')), 'it says where the tool is, and how to type the command');
  await next(page);
  await onStep(page, 2);
  ok(/none yet\. Go back to draw one/.test(await page.textContent('#tour-text')), 'without a wall in the project, the door says that it needs one');
  await page.click('.tr-acts .btn:not(.primary)');
  await onStep(page, 1);
  await page.keyboard.type('wa');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.opencubeApp.tool.name === 'wall', null, { timeout: 10000 });
  await press(0.35, 0.5);
  await press(0.65, 0.5);
  ok(/You drew a wall/.test(await did(page)), 'typed, and drawn with two clicks in the plan, the wall is said');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  ok((await on(page)) && (await page.evaluate(() => window.opencubeApp.tool.name)) === 'select', 'Escape in the plan puts the tool away, and the tour stays');

  await next(page);
  await onStep(page, 2);
  ok(/click on a wall/.test(await page.textContent('#tour-text')), 'with a wall there, the door says where it goes');
  await page.click('#ribbon [data-cmd=door]');
  await press(0.5, 0.5);
  ok(/You added a door/.test(await did(page)), 'a door placed in it is said');

  await next(page);
  await onStep(page, 3);
  l = await laid(page);
  ok(l.lit === 1 && !l.over[0] && l.inside && !(await page.textContent('.tr-did')), 'the third lights the plan, and the card is off it');
  await page.mouse.move(...at(0.5, 0.6));
  await page.mouse.wheel(0, 300);
  ok(/how you move/.test(await did(page)), 'zooming is said');

  await next(page);
  await onStep(page, 4);
  l = await laid(page);
  ok(l.lit === 2 && !l.over[0] && l.inside && !(await page.textContent('.tr-did')), 'the fourth lights the list of views, with the card off it, and is not done yet');
  s = await page.evaluate(() => {
    const row = [...document.querySelectorAll('#browser [data-view]')].find((e) => e.textContent === '3D View').getBoundingClientRect(), list = document.querySelector('#browser .dock-body').getBoundingClientRect();
    return row.top >= list.top && row.bottom <= list.bottom;
  });
  ok(s && /3D View shows the whole model/.test(await page.textContent('#tour-text')), 'with the 3D view it names in sight in the list');
  await page.dblclick('#browser >> text="3D View"');
  ok(/You opened 3D View.*\. Hold Shift and drag with the middle/.test(await did(page)), `a view opened from the list is said (${await page.textContent('.tr-did')})`);

  await next(page);
  await onStep(page, 5);
  l = await laid(page);
  ok(l.lit === 2 && !l.over[0] && l.inside && !(await page.textContent('.tr-did')), 'the fifth lights the properties, with nothing selected');
  ok(await page.evaluate(() => window.opencubeApp.ui.activeView.kind === 'plan'), 'and is back in the plan that was drawn in');
  await page.evaluate(() => { const { doc, ui } = window.opencubeApp; ui.setSelection([doc.byCat('wall')[0].id]); });
  ok(/its properties/.test(await did(page)), 'a wall selected is said');

  await next(page);
  await onStep(page, 6);
  l = await laid(page);
  s = await page.evaluate(() => ({ text: document.getElementById('tour-text').textContent, acts: [...document.querySelectorAll('.tr-acts button')].filter((b) => !b.hidden).map((b) => b.textContent) }));
  ok(l.lit === 1 && !l.over[0] && /\(\.ifc\)/.test(s.text) && !/Ctrl\+Z/.test(s.text), 'the last lights Save, and says what file it writes');
  is(s.acts, ['Back', 'Done'], 'and ends with Done');
  await page.click('.tr-acts .btn:not(.primary)');
  await onStep(page, 5);
  ok(true, 'Back goes to the step before');
  await next(page);
  await next(page);
  ok(!(await on(page)), 'Done ends it');
  ok(await page.evaluate(() => { const { doc } = window.opencubeApp; return doc.dirty && doc.byCat('wall').length === 1 && doc.byCat('door').length === 1; }), 'and what was drawn in it is there to go on with');

  // in a project someone is working in, with work in it that is not saved
  const same = () => page.evaluate(() => window.before === window.opencubeApp.doc && window.was === JSON.stringify(window.opencubeApp.doc.toJSON()));
  const keep = () => page.evaluate(() => { window.before = window.opencubeApp.doc; window.was = JSON.stringify(window.before.toJSON()); });
  await keep();
  await run(page, 'tour');
  await onStep(page, 1);
  ok(!(await page.$('.modal-back')) && (await same()), 'File > Take the Tour runs in the open project, with its unsaved work, and asks nothing');
  for (let i = 1; i <= 5; i++) { await onStep(page, i); await next(page); }
  await onStep(page, 6);
  ok(!/Ctrl\+Z/.test(await page.textContent('#tour-text')) && (await same()), 'Next alone changes nothing in it');
  await page.evaluate(() => { const { doc } = window.opencubeApp; doc.run('Wall', () => { const { id, ...w } = doc.byCat('wall')[0]; doc.add('elements', { ...w }); }); });
  ok(await page.waitForFunction(() => /part of it now: Undo \(Ctrl\+Z\) takes it out/.test(document.getElementById('tour-text').textContent), null, { timeout: 5000 }).then(() => true, () => false), 'what was drawn in the tour is said to be part of it, and how to take it out');
  await page.keyboard.press('Control+z');
  ok(await page.waitForFunction(() => !/Ctrl\+Z/.test(document.getElementById('tour-text').textContent), null, { timeout: 5000 }).then(() => true, () => false) && (await same()), 'and once it is undone the project is as it was');
  await next(page);

  // from the start screen, over that project
  await run(page, 'startScreen');
  await page.waitForSelector('#start-screen .ss-main:not([aria-busy])');
  ok(/Six short steps in the open project/.test(await page.textContent('.ss-learn')), 'over an open project, the start screen says that the tour is in it');
  await page.click('.ss-learn-row:has-text("Take the tour")');
  await onStep(page, 1);
  ok(!(await page.$('#start-screen, .modal-back')) && (await same()), 'and starts it there');
  await page.click('.tr-end');

  // a file of someone's own, opened
  await page.evaluate(async () => {
    const { files, doc } = window.opencubeApp;
    const { text } = await files.projectText();
    doc.markSaved();
    await files.openFile(new File([text], 'Mine.ifc'));
  });
  await page.waitForFunction(() => window.opencubeApp.doc !== window.before && window.opencubeApp.ui.activeView, null, { timeout: 60000 });
  await keep();
  await page.evaluate(() => { const { doc, ui } = window.opencubeApp; ui.openView([...doc.c.views.values()].find((v) => v.kind === '3d').id); });
  await run(page, 'tour');
  await onStep(page, 1);
  ok((await same()) && (await page.evaluate(() => window.opencubeApp.ui.activeView.kind === 'plan')), 'in a file that was opened it runs too, and goes to a plan to draw in');
  await next(page);
  await onStep(page, 2);
  ok(/click on a wall/.test(await page.textContent('#tour-text')), 'where the walls there are will do for the door');
  await page.click('.tr-end');

  // a project with no plan to draw in
  await page.evaluate(() => { const { doc } = window.opencubeApp; doc.run('No plans', () => { for (const v of [...doc.c.views.values()]) if (v.kind === 'plan') doc.remove('views', v.id); }); });
  await run(page, 'tour');
  const titles = [];
  for (let i = 1; i <= 3; i++) { await onStep(page, i); titles.push(await page.textContent('#tour-title')); await next(page); }
  is([titles, await on(page)], [['Open another view', 'Change anything', 'Save your work'], false], 'with no plan in the project, the steps that need none are left');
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
    const { app } = await import('/src/ctx.js');
    const all = tourSteps(), get = app.commands.get;
    app.commands.get = (id) => (id === 'door' ? undefined : get.call(app.commands, id));
    const without = tourSteps();
    app.commands.get = get;
    return [all, without];
  });
  is(s, ['six short steps', 'five short steps'], 'a step about a command the edition does not have is left out');
  await page.context().close();

  // in each layout, with the names of its tools or without, and with each kind of mouse and of shortcuts
  for (const [layout, names, mouse, keys, says, turns, left] of [
    ['palette', false, 'pan', 'typed', 'Choose Wall, the lit icon in the tools at the left, or type WA and press Enter.', /Hold Shift and drag with the middle/, '#palette'],
    ['palette', true, 'orbit', 'single', 'Choose Wall in the tools at the left, or type W.', /\. Drag with the middle/, '#palette'],
    ['full', false, 'orbit', 'pairs', 'Choose Wall, the lit icon in the ribbon, or type WA.', /\. Drag with the middle/, '#ribbon'],
    ['minimal', false, 'trackpad', 'pairs', 'Choose Wall, the lit icon in the row at the top, or type WA.', /slide two fingers/, '#ribbon-tabs'],
    ['minimal', true, 'pan', 'single', 'Choose Wall in the row at the top, or type W.', /Hold Shift and drag/, '#ribbon-tabs'],
  ]) {
    const what = `${layout}, ${names ? 'names' : 'icons'}`;
    page = await opened('', { width: 1280, height: 640 });
    await page.click('.ss-hero [data-do=tour]');
    await page.waitForSelector('.su', { timeout: 60000 });
    for (const v of [layout, mouse, keys]) await page.check(`.su input[value=${v}]`);
    await page.setChecked('[name=su-names]', names);
    await page.keyboard.press('Escape');
    await onStep(page, 1);
    const text = await page.textContent('#tour-text');
    ok(text.startsWith(says), `${what}: the tour starts when the setup is closed, and follows it (${text.slice(0, 90)})`);
    const lit = async (sel) => { await page.waitForTimeout(300); return page.evaluate((q) => { const a = document.querySelector(q).getBoundingClientRect(), b = document.querySelector('.tr-rings > *').getBoundingClientRect(); return Math.abs(a.left - b.left) < 6 && Math.abs(a.top - b.top) < 6 && Math.abs(a.right - b.right) < 6; }, sel); };
    const good = [await lit(`${left} [data-cmd=wall]`)], cards = [await laid(page)];
    await page.click(`${left} [data-cmd=wall]`);
    good.push((await page.evaluate(() => window.opencubeApp.tool.name)) === 'wall');
    await next(page); await onStep(page, 2);
    good.push(await lit(`${left} [data-cmd=door]`)); cards.push(await laid(page));
    await next(page); await onStep(page, 3);
    good.push(/two fingers/.test(await page.textContent('#tour-text')) === (mouse === 'trackpad')); cards.push(await laid(page));
    await next(page); await onStep(page, 4);
    cards.push(await laid(page));
    await page.dblclick('#browser >> text="3D View"');
    good.push(turns.test(await did(page)));
    for (const i of [5, 6]) { await next(page); await onStep(page, i); cards.push(await laid(page)); }
    ok(good.every(Boolean), `${what}: the tools it names are the ones lit, and what it says of the mouse is what was chosen (${good.join(', ')})`);
    ok(cards.every((c) => c.lit && c.inside && !c.over[0]), `${what}: every step has something lit, with the card off it`);
    await next(page);
    ok(!(await on(page)), `${what}: and it ends`);
    await page.context().close();
  }

  // a narrow window, where the panels lie over the plan
  page = await opened('', { width: 390, height: 800 });
  await page.click('.ss-hero [data-do=tour]');
  await page.click('[data-do=setup]');
  const seen = [];
  for (let i = 1; i <= 6; i++) { await onStep(page, i); seen.push(await laid(page)); await next(page); }
  // (where the plan alone is lit, it leaves less room beside it than the card needs)
  ok(seen.every((x, i) => x.lit && x.inside && x.over[0] < (i === 2 ? 25000 : 1)), `in a narrow window each step has something lit, and the card is in the window and off it (${seen.map((x) => `${x.lit} lit`).join(', ')})`);
  await page.context().close();
  ok(!wrong.length, `nothing went wrong in any of it${wrong.length ? `: ${wrong.slice(0, 3).join(' | ')}` : ''}`);
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
