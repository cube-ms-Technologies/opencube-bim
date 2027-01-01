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
//   the way over    from the menu to the full editor, with the same project, which can be edited there; and back, also
//                   from a schedule. A phone keeps the editor for the tab, a tablet from then on. Neither way leaves
//                   anything behind (a cut, what was hidden, a lock), and no change is lost on it, whenever it is made.
//                   The editor's start screen leads back too
//   bad luck        a page enlarged with two fingers, a picture the phone took away, a browser that keeps nothing of a
//                   site, and code that does not arrive, or nothing but the page: the viewer can still be used, or it
//                   is said what to do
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
    const d = await device(PHONE);
    await d.context.addInitScript(() => { localStorage.setItem('opencube.prefs', JSON.stringify({ mobileTold: true, fullEditor: true })); });
    ok(await viewer(await d.visit()), 'the full editor chosen on a tablet that folds is not what it starts with folded, as a phone');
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
  // (low and narrow: a small phone under its browser's bars, two apps on one screen, or a page enlarged with the browser's zoom)
  const off = [];
  for (const [width, height] of [[390, 844], [360, 640], [320, 454], [360, 450], [400, 470], [568, 320], [640, 360], [844, 390], [820, 1180]]) {
    await page.setViewportSize({ width, height });
    for (const way of ['button', 'column', 'bar']) {
      off.push(...await page.evaluate(async (w) => {
        const { drawTools, useTool, showView } = await import('/src/ui/mobile/stage.js'), at = `${w} at ${innerWidth} by ${innerHeight}`;
        const rects = (sel) => [...document.querySelectorAll(sel)].map((e) => [e.getAttribute('aria-label') || e.textContent.trim(), e.getBoundingClientRect()]);
        const over = (r, o) => o.left < r.right - 1 && o.right > r.left + 1 && o.top < r.bottom - 1 && o.bottom > r.top + 1;
        window.opencubeApp.prefs.viewerTools = w;
        showView([...window.opencubeApp.doc.c.views.values()].find((v) => v.kind === '3d').id);
        drawTools();
        const list = () => { if (!document.querySelector('.mv-tools .mv-t')) document.querySelector('.mv-fab').click(); };
        list();
        const all = rects('.mv-tools .mv-t');
        const bad = all.filter(([, r], i) => r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight || r.height < 44 || r.width < 44 || all.some(([, o], k) => k > i && over(r, o)));
        useTool('cut');
        const under = rects('.mv-tools .mv-t, .mv-fab').filter(([, r]) => over(r, document.querySelector('.mv-panel').getBoundingClientRect()));
        // (and what the card holds: the three ways, the line with its two ends, and Whole)
        for (const b of document.querySelectorAll('.mv-ways button')) {
          b.click();
          const parts = rects('.mv-ways button, .mv-trim, .mv-whole'), others = rects('.mv-tools .mv-t, .mv-fab, .mv-top > *');
          bad.push(...parts.filter(([, r], i) => r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight || r.height < 44 || r.width < 44 || [...parts.slice(i + 1), ...others].some(([, o]) => over(r, o))).map(([n, r]) => [`${n || 'the line'} of Cut (${b.textContent})`, r]));
        }
        useTool(null);
        return [...bad.map(([name]) => `${name}, ${at}`), ...under.map(([name]) => `${name} under the card of Cut, ${at}`), ...(all.length === 5 ? [] : [`${all.length} tools, ${at}`])];
      }, way));
    }
  }
  is(off, [], 'on every size of screen each of them is wholly on it, large enough for a finger, and beside the others and the card of the one in use');
  await page.evaluate(async () => { window.opencubeApp.prefs.viewerTools = 'button'; (await import('/src/ui/mobile/stage.js')).drawTools(); });
  await page.touchscreen.tap(410, 560);
  await page.locator('.mv-details').waitFor();
  await page.locator('.mv-fab').tap();
  is([await tools(), await page.locator('.mv-details').count()], [five, 0], 'and the list of them takes the place of the details, which would lie over it on a tablet');
  await page.evaluate(async () => { window.opencubeApp.prefs.viewerTools = 'bar'; (await import('/src/ui/mobile/stage.js')).drawTools(); });
  await page.setViewportSize(PHONE.viewport);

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
  await page.locator('.mv-chip').nth(1).tap();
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
  await goOut();
  is(await page.evaluate(async () => {
    const { files, doc } = window.opencubeApp, { store } = files, on = () => document.body.classList.contains('viewing');
    const name = (n) => doc.run('Rename', () => doc.patch('meta', 'info', { name: n }));
    // (the second edit is made while the first is being written: all of it, or what changed since)
    let wait = true;
    for (const way of ['saveSnapshot', 'appendChanges']) {
      const real = store[way];
      store[way] = async (...given) => { store[way] = real; if (wait) { wait = false; name('While it is written'); } return real.apply(store, given); };
    }
    name('Before it is written');
    await files.autosaveNow();
    const pending = files.autosavePending();
    await (await import('/src/ui/mobile/viewer.js')).enterViewer();
    const kept = await store.load(`autosave:${doc.session}`);
    return [pending, on(), JSON.stringify(kept).includes('While it is written')];
  }), [true, true, true], 'nor is one made while the one before it was being kept');
  await goOut();
  for (const nth of [1, 2]) {
    is(await page.evaluate(async (n) => {
      const { files, doc } = window.opencubeApp, real = files.autosaves, name = `Edited at reading ${n}`;
      let read = 0;
      files.autosaves = async function (...given) { const list = await real.apply(this, given); if (++read === n) doc.run('Rename', () => doc.patch('meta', 'info', { name })); return list; };
      doc.run('Rename', () => doc.patch('meta', 'info', { name: 'Edited before' }));
      await (await import('/src/ui/mobile/viewer.js')).enterViewer();
      files.autosaves = real;
      const kept = await files.store.load(`autosave:${doc.session}`);
      return [document.body.classList.contains('viewing'), JSON.stringify(kept).includes(doc.info.name)];
    }, nth), [true, true], `nor one made as the browser is asked what it keeps, for the ${nth === 1 ? 'first' : 'second'} time`);
    await goOut();
  }
  is(await page.evaluate(async () => {
    const { doc, ui } = window.opencubeApp;
    ui.openView([...doc.c.views.values()].find((v) => v.kind === 'schedule').id);
    ui.closeInactive();
    const from = ui.activeView.kind;
    await (await import('/src/ui/mobile/viewer.js')).enterViewer();
    return [from, document.body.classList.contains('viewing'), ui.activeView.kind, ui.controllers.size];
  }), ['schedule', true, '3d', 1], 'from a schedule, which is no view for a phone, it leads back to one that is');
  await goOut();
  await page.evaluate(async () => { window.opencubeApp.prefs.setUp = true; await (await import('/src/ui/tour.js')).takeTour(); });
  await page.locator('#tour .tr-card').waitFor();
  await goIn();
  is(await page.locator('#tour').count(), 0, 'the tour of the editor ends where the viewer begins');
  await goOut();
  is(await page.evaluate(async () => {
    const app = window.opencubeApp, { files, doc } = app, real = files.autosaves;
    files.autosaves = async () => []; // (a browser with its storage off, or one that let go of it: it takes everything, and has nothing)
    doc.run('Rename', () => doc.patch('meta', 'info', { name: 'Kept nowhere' }));
    await (await import('/src/ui/mobile/viewer.js')).enterViewer();
    const stays = [document.body.classList.contains('viewing'), /could not keep your last changes/.test(document.querySelector('.toast')?.textContent), doc.info.name];
    files.autosaves = real;
    return stays;
  }), [false, true, 'Kept nowhere'], 'nor any, where the browser takes them and keeps nothing');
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
    // a list read before the other tab wrote to it once more: what is opened is what is kept now, and it is kept once
    const pair = await device(COMPUTER), one = await pair.visit('?nostart'), other = await pair.visit('?nostart');
    const change = (tab, what) => tab.evaluate(async (n) => { const { files, doc } = window.opencubeApp; doc.run('Rename', () => doc.patch('meta', 'info', n)); await files.autosaveNow(); }, what);
    await one.evaluate(() => window.opencubeApp.files.openStarter('sample'));
    await change(one, { client: 'Read' });
    await other.evaluate(async () => { [window.read] = await window.opencubeApp.files.autosaves(); });
    await change(one, { client: 'Written since' });
    await other.evaluate(() => window.opencubeApp.files.openAutosave(window.read));
    await change(other, { number: '7' });
    is(await other.evaluate(async () => { const { files, doc } = window.opencubeApp; return [doc.info.client, (await files.autosaves()).length]; }), ['Written since', 1], 'a project gone on with in another tab, from a list read a little before, is not kept twice');
    // (its entry was taken over by the tab that went on with it: the first tab has nothing to write, and yet has to)
    is(await one.evaluate(async () => {
      const { files } = window.opencubeApp, pending = files.autosavePending();
      await (await import('/src/ui/mobile/viewer.js')).enterViewer();
      return [pending, document.body.classList.contains('viewing'), (await files.autosaves()).length];
    }), [false, true, 2], 'and the tab it was open in before goes back to the viewer, with its own copy kept again');
    await pair.context.close();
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
    await page.locator('#start-screen [data-do=viewer]').tap();
    await page.waitForSelector('#mv .mvh');
    ok(await viewer(await tablet.visit()), 'which has the way back to the viewer, for good as well');
    await page.bringToFront();
    await openOffice(page);
    await goOut();
    await page.setViewportSize({ width: 740, height: 300 });
    await page.evaluate(async () => {
      const { doc, files } = window.opencubeApp, there = (id) => !!document.getElementById(id);
      window.theDoc = doc;
      doc.run('Rename', () => doc.patch('meta', 'info', { name: 'Changed, and in no file' }));
      await files.autosaveNow();
      (await import('/src/ui/startScreen.js')).openStartScreen();
      new MutationObserver(() => { if (!there('start-screen') && !there('mv')) window.bare = true; }).observe(document.body, { childList: true });
    });
    await page.locator('#start-screen [data-do=continue]').waitFor();
    is(await page.evaluate(() => {
      const [back, on] = ['viewer', 'continue'].map((to) => document.querySelector(`#start-screen [data-do=${to}]`));
      return [document.activeElement === on, on.getBoundingClientRect().bottom > innerHeight, back.getBoundingClientRect().top > 0 && back.getBoundingClientRect().bottom < innerHeight];
    }), [true, true, true], 'and over a project it is in sight, also where Continue, which has the focus, is further down than the screen');
    await page.locator('#start-screen [data-do=viewer]').tap();
    await model(page);
    is(await page.evaluate(() => [window.opencubeApp.doc === window.theDoc, !!document.getElementById('start-screen'), document.getElementById('app').inert, !!window.bare]), [true, false, false, false], 'and goes there with that project, with the editor at no moment in between for a second tap to press');
    await tablet.context.close();
    const desk = await device(COMPUTER);
    page = await desk.visit();
    await page.waitForSelector('#start-screen');
    is(await page.locator('[data-do=viewer]').count(), 0, "a computer's start screen says nothing of it");
    await desk.context.close();
  }

  // ---------------------------------------------------------------- bad luck
  {
    const hand = await device(PHONE);
    page = await hand.visit();
    const cdp = await hand.context.newCDPSession(page);
    /** Fingers where they are on the glass, whatever the page is enlarged to by then. */
    const touch = async (type, points = []) => {
      const k = await page.evaluate(() => window.visualViewport.scale);
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x: x / k, y: y / k, id })) });
    };
    const draw = async (at, steps) => {
      await touch('touchStart', at(0));
      for (let i = 1; i <= steps; i++) { await touch('touchMove', at(i / steps)); await page.waitForTimeout(16); }
      await touch('touchEnd');
      await page.waitForTimeout(400);
    };
    /** Two of them from so far apart to so far, about a point of the screen. */
    const spread = (x, y, from, to) => draw((t) => { const d = from + (to - from) * t; return [[x - d / 2, y], [x + d / 2, y]]; }, 8);
    /** One drawn sideways from a point (a tap: by nothing). */
    const stroke = ([x, y], by) => draw((t) => [[x + by * t, y]], by ? 6 : 0);
    /** How much the page is enlarged, and how many of the buttons over the model are wholly on the screen. */
    const page1 = () => page.evaluate(() => {
      const v = window.visualViewport, all = [...document.querySelectorAll('.mv-rb, .mv-t')].map((e) => e.getBoundingClientRect());
      const on = all.filter((r) => r.left >= v.offsetLeft - 1 && r.right <= v.offsetLeft + v.width + 1 && r.top >= v.offsetTop - 1 && r.bottom <= v.offsetTop + v.height + 1);
      return [Math.round(v.scale * 10) / 10, on.length];
    });
    await spread(195, 330, 150, 260);
    const large = (await page1())[0], side = () => page.evaluate(() => window.visualViewport.offsetLeft), before = await side();
    await stroke([290, 400], -160);
    ok(large > 1.3 && await side() > before + 40, `two fingers enlarge the first page, to read it (${large} times), and one then moves it`);
    await page.evaluate(() => document.querySelector('[data-do="starter:sample"]').click());
    await model(page);
    await page.waitForTimeout(600);
    is(await page1(), [1, 7], 'a model opened from there has the whole screen, with every button on it');
    await page.locator('[data-to=menu]').tap();
    const sheet = await page.locator('.mv-sheet .mv-body').boundingBox();
    await spread(195, sheet.y + 30, 120, 260); // (so that what is seen of the page has the model in it)
    await page.evaluate(() => document.querySelector('.mv-x').click());
    const look = () => page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return [v.size, ...v.camPos.toArray()]; });
    const was = await look(), wide = (await page1())[0];
    // (one finger is the model's all the same: where a computer's page is asked for, a page opened enlarged stays so, and would else be dead)
    const stood = await page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return { target: v.target.toArray(), pos: v.camPos.toArray(), size: v.size }; });
    const over = await page.evaluate(() => {
      const v = window.opencubeApp.ui.activeView, s = window.visualViewport, right = s.offsetLeft + s.width - 60, low = s.offsetTop + s.height - 20;
      for (let y = s.offsetTop + 20; y < low; y += 12) for (let x = s.offsetLeft + 20; x < right; x += 12) {
        if (document.elementFromPoint(x, y)?.closest('#view-host') && [-6, 0, 6].every((d) => v.candidatesAt(x + d, y)[0])) return [(x - s.offsetLeft) * s.scale, (y - s.offsetTop) * s.scale];
      }
      return null;
    });
    await stroke(over, 0);
    const told = await page.locator('.mv-details').count();
    await page.evaluate((c) => { document.querySelector('.mv-details .mv-x')?.click(); const v = window.opencubeApp.ui.activeView; v.restoreCam(c); v.saveCamera(); }, stood);
    await stroke(over, 60);
    const turned = await look();
    is([told, turned[0] === was[0], turned[1] !== was[1], (await page1())[0]], [1, true, true, wide], 'on an enlarged page a tap still picks and one finger still turns the model');
    await page.evaluate((c) => { const v = window.opencubeApp.ui.activeView; v.restoreCam(c); v.saveCamera(); v.schedule(true); }, stood);
    await spread(195, 420, 300, 60);
    is([wide > 1.3, await page1(), await look()], [true, [1, 7], was], 'enlarged from a sheet over it, two fingers on the model shrink the page again, and leave the model as it is');
    await spread(195, 420, 120, 240);
    is([(await page1())[0], (await look())[0] < was[0] * 0.7], [1, true], 'and then they zoom the model');
    const times = () => page.evaluate(() => Math.round(window.visualViewport.scale * 100) / 100);
    await page.locator('[data-to=menu]').tap();
    await page.waitForTimeout(350);
    for (let to = 128; to < 150 && await times() < 1.04; to += 4) await spread(195, sheet.y + 30, 60, to);
    const hair = await times();
    await page.locator('.mv-x').tap();
    await page.waitForTimeout(400);
    is([hair >= 1.04 && hair < 1.15, await times()], [true, 1], `a page enlarged by so little on a sheet that nobody sees it (${hair} times) is whole again as the sheet closes`);
    // the picture is gone when the phone is looked at again (its graphics were taken away meanwhile)
    const drawn = () => page.evaluate(() => {
      const g = window.opencubeApp.ui.activeView.glc, c = Object.assign(document.createElement('canvas'), { width: 40, height: 80 }), k = c.getContext('2d');
      k.drawImage(g, 0, 0, 40, 80);
      return k.getImageData(0, 0, 40, 80).data.some((n) => n > 0);
    });
    const again = [];
    for (const type of ['visibilitychange', 'pageshow']) {
      await page.evaluate(() => { const g = window.opencubeApp.ui.activeView.glc; g.getContext('2d').clearRect(0, 0, g.width, g.height); });
      again.push(await drawn());
      await page.evaluate((t) => (t === 'pageshow' ? window : document).dispatchEvent(new Event(t)), type);
      await page.waitForTimeout(300);
      again.push(await drawn());
    }
    is(again, [false, true, false, true], 'a view that the phone emptied while it was put away is drawn again as it is looked at, also where it comes back with Back');
    // a phone's browser enlarges the page for a field with smaller text in it
    await menu(page, 'Send feedback');
    await page.locator('#fb-message').waitFor();
    is(await page.$$eval('.dialog :is(input, textarea, select)', (all) => [all.length > 1, all.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length]), [true, 0], 'the fields of Send feedback have text large enough for that not to happen');
    await hand.context.close();
  }
  {
    // a browser told to keep nothing of a site: reading any of its storage throws
    const shut = await device(PHONE, { told: false });
    await shut.context.addInitScript(() => {
      for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) Object.defineProperty(window, name, { get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); } });
    });
    page = await shut.visit();
    await page.getByRole('button', { name: /^Continue on this phone/ }).tap();
    await openOffice(page);
    ok(await viewer(page), 'a browser that lets a site keep nothing starts the viewer all the same, and opens a model in it');
    await shut.context.close();
  }
  {
    // the connection is lost on the way
    const errors = wrong.length, lost = await device(PHONE);
    for (const [gone, what] of [[(r) => /\/src\/main\.js/.test(r.url()), 'where the app does not arrive'], [(r) => !r.isNavigationRequest(), 'and where nothing but the page does, not even its styles']]) {
      const late = await lost.context.newPage();
      await late.route('**/*', (route) => (gone(route.request()) ? route.abort() : route.continue()));
      await late.goto(`${base}/index.html`);
      await late.waitForTimeout(300);
      const says = () => late.evaluate(() => {
        const [words, cube] = ['::before', '::after'].map((part) => getComputedStyle(document.body, part));
        return [/check the connection and load the page again/.test(words.content), /^rgba\(.*, 0\)$/.test(words.color), cube.width, /^url\("data:image\/svg/.test(cube.backgroundImage), getComputedStyle(document.getElementById('app')).visibility];
      });
      const first = await says();
      await late.evaluate(() => { for (const a of document.getAnimations()) if (a.animationName === 'start-late') a.finish(); });
      is([first, await says()], [[true, true, '80px', true, 'hidden'], [true, false, '80px', true, 'hidden']], `${what}, it shows the app's cube, and says after a while what to do`);
      await late.close();
    }
    const half = await lost.context.newPage(), part = '**/src/app.js*';
    await half.route(part, (route) => route.abort());
    await half.goto(`${base}/index.html`);
    await half.locator('#did-not-start').waitFor();
    is(await half.$$eval('#did-not-start :is(p, button)', (els) => els.map((e) => e.textContent)), ['A part of the app did not arrive. Check the connection and load the page again.', 'Load the page again'], 'where a part of it does not, that is said in the same words');
    await half.unroute(part);
    await half.locator('#did-not-start button').tap();
    await half.locator('#mv .mvh').waitFor({ timeout: 60000 });
    ok(!(await half.locator('#did-not-start').count()), 'over a button that does it');
    await half.close();
    await lost.context.route('**/src/ui/mobile/viewer.js*', (route) => route.abort());
    page = await lost.visit();
    await page.locator('.toast').waitFor();
    is([await viewer(page), ...await page.locator('.toast').evaluate((t) => [t.className, t.getAttribute('role'), t.textContent])],
      [false, 'toast err', 'alert', 'The viewer for phones and tablets could not be loaded. Check the connection, then load the page again.'], 'and where only the viewer does not, the editor opens and says why, also to a screen reader');
    is(await page.evaluate(() => {
      const { ui } = window.opencubeApp, real = window.setTimeout, given = [];
      window.setTimeout = (run, ms) => { given.push(ms); return real(run, ms); };
      for (const [says, kind] of [['x'.repeat(100), 'warn'], ['x'.repeat(100), ''], ['Too short', 'err']]) ui.toast(says, kind);
      window.setTimeout = real;
      return given.filter((ms) => ms !== 6000); // (the command line keeps what was said for that long)
    }), [6600, 2800, 4200], 'in words that stay for as long as it takes to read them');
    await lost.context.close();
    const train = await device(PHONE);
    page = await train.visit();
    await train.context.setOffline(true);
    await page.locator('[data-do="starter:clinic"]').tap();
    await page.locator('.toast').waitFor();
    is(await page.locator('.toast').textContent(), 'Clinic could not be opened: a part of the app did not arrive. Check the connection and try again, or load the page again.', 'a sample that cannot be fetched says so in plain words');
    await train.context.setOffline(false);
    await page.locator('[data-do="starter:clinic"]').tap();
    await model(page);
    ok(await viewer(page), 'and opens once the connection is back');
    await train.context.close();
    wrong.length = errors; // (what the browser says of files that did not arrive is meant to be there)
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
  await page.locator('.mv-x').tap();
  await page.locator('[data-tool=views]').focus();
  await page.keyboard.press('Enter');
  await page.locator('.mv-views').waitFor();
  const inside = await page.evaluate(() => document.querySelector('.mv-views').contains(document.activeElement));
  await page.keyboard.press('Escape');
  is([inside, await page.locator('.mv-views').count(), await page.evaluate(() => document.activeElement.dataset.tool)], [true, 0, 'views'], 'with a keyboard, a sheet that dims the rest takes the focus, and gives it back to the tool that opened it');
  await menu(page, 'Open the full editor');
  await page.waitForSelector('#mv', { state: 'detached' });
  await page.evaluate(() => window.opencubeApp.dialogs.about());
  is(await page.$eval('.dialog', (d) => { const r = d.getBoundingClientRect(); return [r.left >= 0, r.right <= innerWidth, r.width > 280]; }), [true, true, true], 'and the dialogs of the full editor are no wider than it');
  await small.context.close();
  is(wrong, [], 'and nothing went wrong on any of these pages');
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
