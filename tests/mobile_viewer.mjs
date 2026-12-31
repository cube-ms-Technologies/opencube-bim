// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer that phones and tablets start in (src/ui/mobile/viewer.ts, src/ui/device.ts): node tests/mobile_viewer.mjs
//
//   who gets it     a phone and a tablet, told by their pointer and their screen; a computer, however narrow its window,
//                   and a page that asks for the editor (?nostart) do not; ?viewer gives it anywhere, and an edition may
//                   leave it out
//   view only       nothing changes the project: no command, no key, no tool, no finger, and no code that tries; what
//                   others change in it comes in. It is the same to the letter afterwards, and nothing of it was kept
//   the tools       in the three places the menu offers, a bar along the bottom to begin with, and the choice is kept;
//                   only those that are of use in the view on screen
//   Back            closes the sheet, then the tool, then the model, and only then leaves
//   the way over    from the menu to the full editor, with the same project, which can be edited there; and back. A
//                   phone keeps the editor for the tab, a tablet from then on. Neither way leaves anything behind (a
//                   cut, what was hidden, a lock), and no change is lost on it
//   heavy models    start without their services, and say so
//   for fingers     what is touched is large enough and has a name, and nothing is wider than a small phone
// (tests/mobile_home.mjs has its first page and what the browser keeps, tests/mobile_touch.mjs the fingers,
// tests/mobile_tools.mjs the tools.) It needs Playwright with Chromium, and Python 3.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pageCoverage, skip } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');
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

const screen = (width, height, touch) => ({ viewport: { width, height }, screen: { width, height }, hasTouch: touch, isMobile: touch });
const PHONE = screen(390, 844, true), TABLET = screen(820, 1180, true), COMPUTER = screen(1280, 800, false);
const wrong = [];

/** A device of someone's own: what it keeps is its alone. `told`: its message was read before. */
async function device(kind, { told = true, edit = null } = {}) {
  const context = await browser.newContext(kind);
  await context.route((url) => !url.href.startsWith(base), (route) => route.abort());
  if (told) await context.addInitScript(() => { const k = 'opencube.prefs', p = JSON.parse(localStorage.getItem(k) || '{}'); if (!p.mobileTold) localStorage.setItem(k, JSON.stringify({ ...p, mobileTold: true })); });
  if (edit) {
    const manifest = JSON.parse(readFileSync(new URL('../editions/open.json', import.meta.url), 'utf8'));
    edit(manifest);
    await context.route('**/editions/open.json*', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(manifest) }));
  }
  const visit = async (query = '') => {
    const page = await context.newPage();
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await page.goto(`${base}/index.html${query}`);
    await page.waitForSelector('body.started', { timeout: 60000 });
    return page;
  };
  return { context, visit };
}
const viewer = (page) => page.evaluate(() => document.body.classList.contains('viewing') && !!document.getElementById('mv'));
const model = (page) => page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp.ui.activeView && document.querySelector('.mv-stage'), null, { timeout: 60000 });
/** The office sample, opened from the first page. */
const openOffice = async (page) => { await page.locator('#mv button').filter({ hasText: /^Office/ }).first().tap(); await model(page); };
const menu = async (page, label) => { await page.locator('[data-to=menu]').tap(); await page.locator('.mv-sheet button').filter({ hasText: label }).first().tap(); };
/** Everything the project is made of, as text. */
const text = (page) => page.evaluate(() => JSON.stringify(window.opencubeApp.doc.toJSON()));
const seen = (page, sel) => page.$$eval(sel, (els) => els.filter((e) => e.checkVisibility({ visibilityProperty: true })).length);

try {
  // ---------------------------------------------------------------- who gets it
  for (const [kind, query, want, what] of [
    [PHONE, '', true, 'a phone starts in the viewer'], [TABLET, '', true, 'and so does a tablet'],
    [COMPUTER, '', false, 'a computer starts in the editor'], [screen(420, 800, false), '', false, 'in a narrow window as well'],
    [PHONE, '?nostart', false, '?nostart gives a phone the editor'], [COMPUTER, '?viewer', true, '?viewer gives a computer the viewer'],
  ]) {
    const d = await device(kind);
    is(await viewer(await d.visit(query)), want, what);
    await d.context.close();
  }
  {
    const d = await device(PHONE, { edit: (m) => { m.kernel = { ...m.kernel, mobileViewer: false }; } });
    const page = await d.visit();
    ok(!(await viewer(page)), 'an edition that leaves it out has none');
    ok(await page.evaluate(async () => !(await import('/src/ui/device.js')).viewerIsFor()), 'nor a way to it in the editor');
    await d.context.close();
  }

  // ---------------------------------------------------------------- a first visit, and the model
  const phone = await device(PHONE, { told: false });
  let page = await phone.visit();
  await page.getByRole('button', { name: /^Continue on this phone/ }).waitFor();
  is([await seen(page, '.modal-back, .setup, #start-screen, .tour'), await seen(page, '[role=dialog]')], [0, 1], 'a first visit says one thing, over the first page: no other dialog is there with it');
  await page.getByRole('button', { name: /^Continue on this phone/ }).tap();
  await openOffice(page);
  is(await seen(page, '#titlebar, .dw-head, #ribbon-tabs, #ribbon, #statusbar, .lf-head, .lr, .viewcube, #cmdline, .toast, .modal-back'), 0, "a model takes the whole screen: none of the editor's bars, panels or words are there");
  is(await page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return [v.kind, v.W, v.H, window.opencubeApp.ui.controllers.size]; }), ['3d', 390, 844, 1], 'it is shown whole, in 3D, in one view');
  is(await page.evaluate(() => {
    const v = window.opencubeApp.ui.activeView, b = v.modelBox(), at = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) at.push(v.project([x * 1000, y * 1000, z * 1000]));
    return at.every(([x, y]) => x >= -1 && x <= v.W + 1 && y >= -1 && y <= v.H + 1);
  }), true, 'and all of it is in sight on a screen higher than it is wide');

  // ---------------------------------------------------------------- view only
  const before = await text(page), kept = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => !/prefs$/.test(k))));
  const keptBefore = await kept();
  const commands = await page.evaluate(async () => {
    const app = window.opencubeApp, ran = [];
    for (const c of app.commands.all()) { if (c.id === 'feedback') continue; try { await app.commands.run(c.id); ran.push(c.id); } catch (e) { ran.push(`${c.id}: ${e.message}`); } }
    return { ran: ran.length, tool: app.tool.name, dialogs: document.querySelectorAll('.modal-back, .menu').length, view: app.ui.activeView.kind };
  });
  ok(commands.ran > 250 && commands.tool === 'look' && commands.dialogs === 0 && commands.view === '3d', `none of the ${commands.ran} commands does anything in it (${JSON.stringify(commands)})`);
  ok(await text(page) === before, 'and the project is the same after all of them');
  await page.evaluate(() => { const a = window.opencubeApp; a.ui.setSelection([[...a.doc.elements()].find((e) => e.cat === 'wall').id]); });
  for (const key of ['Delete', 'Backspace', 'w', 'a', 'Control+z', 'Control+x', 'Control+v', 'Control+s', 'm', 'v', 'ArrowLeft', 'ArrowUp', 'Enter', ' ', 'F8']) await page.keyboard.press(key);
  is([await text(page) === before, await page.evaluate(() => window.opencubeApp.tool.name), await seen(page, '.modal-back, .menu')], [true, 'look', 0], 'no key does either, with a wall selected');
  const box = await page.locator('#view-host').boundingBox();
  for (const [x, y] of [[0.5, 0.45], [0.4, 0.5], [0.6, 0.55]]) { await page.touchscreen.tap(box.width * x, box.height * y); await page.waitForTimeout(60); await page.touchscreen.tap(box.width * x, box.height * y); await page.waitForTimeout(350); }
  await page.mouse.click(box.width * 0.5, box.height * 0.3, { button: 'right' });
  is([await text(page) === before, await seen(page, '.modal-back, .menu, .inline-edit')], [true, 0], 'nor do taps, twice on one spot or with the other button: no menu, no field to type in');
  const tried = await page.evaluate(() => {
    const { doc } = window.opencubeApp, w = [...doc.elements()].find((e) => e.cat === 'wall').id;
    const says = [];
    for (const edit of [() => doc.patch('elements', w, { height: 1 }), () => doc.remove('elements', w), () => doc.add('elements', { id: 'x1', cat: 'wall' }), () => doc.patch('meta', 'info', { name: 'Other' })]) {
      let why = 'nothing';
      const off = doc.bus.on('refused', (r) => { why = r?.reason ?? r; });
      try { doc.run('Try', edit); } catch (e) { why = e.message; }
      off();
      says.push(why);
    }
    return { says, may: doc.canEdit('elements', w, 'height'), can: doc.canCreate('elements', { cat: 'wall' }) };
  });
  is([await text(page) === before, tried.may, tried.can, new Set(tried.says).size], [true, false, false, 1], 'the project itself refuses an edit, a deletion and a new element, whatever asks');
  is(await page.evaluate(async () => {
    const { doc } = window.opencubeApp, { Doc } = await import('/src/model/doc.js');
    const theirs = new Doc(JSON.parse(JSON.stringify(doc.toJSON())), { clientId: 'ann', user: 'Ann' });
    theirs.bus.on('commit', (set) => doc.applyRemote(set));
    theirs.run('Rename', () => theirs.patch('meta', 'info', { name: 'Renamed by Ann' }));
    return doc.info.name;
  }), 'Renamed by Ann', 'while what someone else changes in it comes in');
  is(await kept(), keptBefore, 'and the browser keeps nothing new of it: no layout, no copy');
  is(await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }), false, 'leaving asks nothing');

  // ---------------------------------------------------------------- the tools, in their places
  const tools = () => page.$$eval('.mv-tools .mv-t', (els) => els.map((e) => (e.getAttribute('aria-label') || e.textContent).trim()));
  const place = () => page.evaluate(() => { const r = document.querySelector('.mv-tools .mv-t, .mv-fab').getBoundingClientRect(); return [document.querySelector('.mv-stage').dataset.tools, r.top > innerHeight * 0.8, r.left > innerWidth * 0.7]; });
  const five = ['Views', 'Layers', 'Cut', 'Measure', 'Walk'];
  is([await place(), await tools()], [['bar', true, false], five], 'the tools are in a bar along the bottom to begin with');
  await page.locator('[data-to=menu]').tap();
  await page.locator('[data-value=button]').tap();
  await page.locator('.mv-x').tap();
  is([await place(), await tools()], [['button', true, true], []], 'the menu puts them behind one round button');
  await page.locator('.mv-fab').tap();
  is(await tools(), five, 'which lists them');
  await page.locator('[data-to=menu]').tap();
  await page.locator('[data-value=column]').tap();
  await page.locator('.mv-x').tap();
  is([(await place())[0], (await place())[2], await tools()], ['column', true, five], 'or in a column at the side');
  await page.evaluate(async () => { const { showView } = await import('/src/ui/mobile/stage.js'); showView([...window.opencubeApp.doc.c.views.values()].find((v) => v.kind === 'plan').id); });
  is([await tools(), await page.evaluate(() => [window.opencubeApp.ui.activeView.kind, window.opencubeApp.ui.controllers.size])], [['Views', 'Layers', 'Measure'], ['plan', 1]], 'a plan has only those that are of use in it, and takes the place of the 3D view');
  await page.reload();
  await model(page);
  is((await place())[0], 'column', 'the place chosen is kept');
  await page.evaluate(async () => { window.opencubeApp.prefs.viewerTools = 'bar'; (await import('/src/ui/mobile/stage.js')).drawTools(); });

  // ---------------------------------------------------------------- Back
  await page.locator('[data-tool=measure]').tap();
  await page.locator('[data-to=menu]').tap();
  await page.waitForTimeout(150);
  const at = () => page.evaluate(() => [!!document.querySelector('.mv-sheet'), document.querySelector('.mv-t.on')?.dataset.tool ?? null, !!document.querySelector('.mv-stage')]);
  const steps = [await at()];
  for (let i = 0; i < 3; i++) { await page.evaluate(() => history.back()); await page.waitForTimeout(250); steps.push(await at()); }
  is(steps, [[true, 'measure', true], [false, 'measure', true], [false, null, true], [false, null, false]], "the phone's Back closes the sheet, then the tool, then the model");
  ok(await viewer(page), 'and is then on the first page');

  // ---------------------------------------------------------------- the way over, and back
  await openOffice(page);
  const same = await page.evaluate(() => { window.theDoc = window.opencubeApp.doc; return window.theDoc.info.name; });
  await menu(page, 'Open the full editor');
  await page.waitForSelector('#mv', { state: 'detached' });
  await page.waitForTimeout(300);
  is([await viewer(page), await page.evaluate(() => window.opencubeApp.doc === window.theDoc), await seen(page, '#titlebar, #ribbon') > 0], [false, true, true], `the menu goes on to the full editor, with the same project (${same})`);
  is(await page.evaluate(() => { const { doc, tool } = window.opencubeApp; doc.run('Rename', () => doc.patch('meta', 'info', { name: 'Edited' })); return [doc.info.name, tool.name]; }), ['Edited', 'select'], 'where it can be edited');
  await page.keyboard.press('Control+z');
  is(await page.evaluate(() => window.opencubeApp.doc.info.name), same, 'and the keyboard works');
  await page.evaluate(() => { const { doc } = window.opencubeApp; doc.run('Rename', () => doc.patch('meta', 'info', { name: 'Edited' })); });
  const entry = await page.evaluate(async () => { const { viewerIsFor } = await import('/src/ui/device.js'); return viewerIsFor(); });
  await page.locator('#file-btn').tap();
  await page.getByText('Back to the Viewer').first().tap();
  await model(page);
  is([entry, await viewer(page), await page.evaluate(() => [window.opencubeApp.doc === window.theDoc, window.opencubeApp.doc.info.name])], [true, true, [true, 'Edited']], "its own menu leads back, with what was edited");
  is(await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return [window.opencubeApp.doc.dirty, e.defaultPrevented]; }), [true, false], 'what was edited is in its autosave, so leaving still asks nothing');
  await menu(page, 'Open the full editor');
  await page.waitForSelector('#mv', { state: 'detached' });
  await page.waitForFunction(() => !history.state?.viewer); // (the tab's history has gone back with it)
  await page.reload();
  await page.waitForSelector('body.started');
  ok(!(await viewer(page)), 'a phone loaded again in the editor stays there');
  ok(await viewer(await phone.visit()), 'and a new tab starts in the viewer');
  await phone.context.close();

  // ---------------------------------------------------------------- and leaves nothing behind, and loses nothing
  const goIn = () => page.evaluate(async () => { await (await import('/src/ui/mobile/viewer.js')).enterViewer(); });
  const goOut = async () => { await menu(page, 'Open the full editor'); await page.waitForSelector('#mv', { state: 'detached' }); };
  const looks = () => page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return [v.size, ...v.target.toArray(), ...v.camPos.toArray()].map((n) => Math.round(n * 1000)); });
  const twice = await device(PHONE);
  page = await twice.visit();
  await openOffice(page);
  await goOut();
  await page.evaluate(() => { const v = window.opencubeApp.ui.activeView; v.orbit(70, 20, null); v.saveCamera(); });
  await page.evaluate(async () => { await (await import('/plugins/object-editor/editor.js')).openFamilyEditor({ cat: 'furniture' }); });
  await page.locator('.fe-root').waitFor();
  const from = await looks();
  await Promise.all([goIn(), goIn()]);
  await model(page);
  is(await page.locator('.mv').count(), 1, 'asked for twice, as on a slow connection, the viewer opens once');
  is(await page.evaluate(() => [...document.body.children].filter((e) => !['app', 'mv'].includes(e.id) && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().height).map((e) => e.className || e.id)), [], 'and nothing the editor had open lies over it');
  await page.locator('[data-tool=cut]').tap();
  await page.locator('.mv-chip').nth(2).tap();
  await page.evaluate(async () => { (await import('/src/ui/mobile/hidden.js')).setLayers(['wall'], false); window.opencubeApp.ui.activeView.orbit(-150, 30, null); });
  const marks = () => page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return [!!v.cut, !!v.temp]; });
  const inViewer = await marks(), moved = JSON.stringify(await looks()) !== JSON.stringify(from);
  await goOut();
  is([inViewer, moved, await marks(), await looks()], [[true, true], true, [false, false], from], 'a cut and what was hidden end with it, and the editor looks from where it did');
  is(await page.evaluate(() => { const { doc } = window.opencubeApp, w = [...doc.elements()].find((e) => e.cat === 'wall').id; return doc.canEdit('elements', w, 'height'); }), true, 'where nothing is locked any more');
  is(await page.evaluate(async () => {
    const app = window.opencubeApp, { store } = app.files, real = store.saveSnapshot, on = () => document.body.classList.contains('viewing');
    const { enterViewer } = await import('/src/ui/mobile/viewer.js');
    store.saveSnapshot = async () => { throw new DOMException('no room', 'QuotaExceededError'); };
    app.doc.run('Rename', () => app.doc.patch('meta', 'info', { name: 'Not kept yet' }));
    await enterViewer();
    const full = [on(), /could not keep your last changes/.test(document.body.textContent)];
    store.saveSnapshot = real;
    await enterViewer();
    return [full, on(), app.files.autosavePending()];
  }), [[false, true], true, false], 'changes the browser has no room to keep are not left behind: the editor stays, and says so, until they are kept');
  await twice.context.close();
  {
    // one tab edits a project; another looks at it, and then goes on to the editor with what it was
    const two = await device(PHONE);
    const editing = await two.visit('?nostart');
    const edit = (name) => editing.evaluate(async (n) => {
      const app = window.opencubeApp;
      if (!app.doc) await app.files.openStarter('sample');
      app.doc.run('Rename', () => app.doc.patch('meta', 'info', { client: n }));
      await app.files.autosaveNow();
    }, name);
    await edit('The first');
    page = await two.visit();
    await page.locator('#mv [data-do^=autosave]').first().tap();
    await model(page);
    await edit('The second');
    await goOut();
    const kept = await page.evaluate(async () => {
      const { files, doc } = window.opencubeApp, clients = [];
      await files.autosaveNow();
      for (const a of await files.autosaves()) clients.push(JSON.parse((await files.store.load(a.key)).snapshot).meta);
      return [doc.info.client, clients.map((m) => JSON.stringify(m).match(/The (first|second)/)?.[0]).sort()];
    });
    is(kept, ['The first', ['The first', 'The second']], 'and what another tab changed meanwhile stays kept beside it');
    await two.context.close();
  }
  {
    // a building with thousands of pipes, ducts and wires
    const heavy = await device(PHONE);
    page = await heavy.visit();
    await page.locator('[data-do="starter:hospital"]').tap();
    await model(page);
    const hides = () => page.evaluate(() => { const v = window.opencubeApp.ui.activeView, off = v.temp?.hideCats; return [!!off?.has('duct'), !!off?.has('wall'), document.querySelector('.mv-hid')?.textContent ?? '']; });
    is(await hides(), [true, false, 'Services hiddenShow all'], 'a very heavy model starts without its services in 3D, and says so');
    // (its picture for the first page is taken a moment after it opened)
    await page.waitForFunction(async () => { const { pictureFor } = await import('/src/ui/mobile/kept.js'), { projectId } = await import('/src/ui/recent.js'); return !!(await pictureFor(projectId(window.opencubeApp.doc))); }, null, { timeout: 60000, polling: 500 });
    is(await page.evaluate(() => { const { objs } = window.opencubeApp.scene3d; return [objs.size > 1000, objs.size < 6000]; }), [true, true], 'nothing is made of them in the memory meanwhile, not for its picture either');
    await page.locator('.mv-hid').tap();
    is(await hides(), [false, false, ''], 'and one touch shows them');
    await heavy.context.close();
  }
  {
    const tablet = await device(TABLET);
    page = await tablet.visit();
    await page.locator('[data-to=menu], [data-do=menu]').first().tap();
    await page.locator('.mv-sheet button').filter({ hasText: 'Open the full editor' }).tap();
    await page.waitForSelector('#mv', { state: 'detached' });
    await page.waitForSelector('#start-screen');
    ok(!(await viewer(await tablet.visit())), 'a tablet moved on to the editor starts in it from then on, on its start screen');
    await tablet.context.close();
  }

  // ---------------------------------------------------------------- for fingers
  const small = await device(screen(320, 568, true));
  page = await small.visit();
  const fit = () => page.evaluate(() => {
    const shown = [...document.querySelectorAll('#mv button, #mv [role=slider], #mv a')].filter((e) => e.checkVisibility({ visibilityProperty: true }));
    const small = shown.filter((e) => { const r = e.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).map((e) => e.getAttribute('aria-label') || e.textContent.trim());
    const mute = shown.filter((e) => !(e.getAttribute('aria-label') || e.textContent).trim()).length;
    const words = [...document.querySelectorAll('#mv *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && e.checkVisibility());
    const tiny = words.filter((e) => { const s = getComputedStyle(e); return parseFloat(s.fontSize) < 12.9 || +s.fontWeight < 500; }).map((e) => e.textContent.trim().slice(0, 30));
    const wide = [...document.querySelectorAll('#mv *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && !e.closest('.mv-chips, svg'); }).map((e) => e.className || e.tagName).slice(0, 4);
    return { small, mute, tiny, wide, scroll: document.scrollingElement.scrollWidth > innerWidth };
  });
  const good = { small: [], mute: 0, tiny: [], wide: [], scroll: false };
  is(await fit(), good, 'on the smallest phone everything on the first page is large enough to touch and to read, has a name, and fits');
  await openOffice(page);
  is(await fit(), good, 'and so with a model');
  await page.locator('[data-to=menu]').tap();
  is(await fit(), good, 'and in the menu');
  await small.context.close();
  is(wrong, [], 'and nothing went wrong on any of these pages');
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
