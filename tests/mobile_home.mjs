// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's first page, the message of the first visit and what the viewer keeps (src/ui/mobile/home.ts, message.ts,
// open.ts, kept.ts): node tests/mobile_home.mjs
//
//   while it starts  a phone shows the app's cube, not the editor's panels
//   the message      the first visit says the app is made for laptops and desktops, once; its link is sent with what the
//                    phone sends things with, or copied, or shown
//   the first page   the samples, a file, and what was opened before, with nothing of the editor's (no new project, tour,
//                    name or What's new); nothing is wider than the screen, and what fingers touch is 44 px or more
//   opening          a sample, a project file and an IFC file each open with nothing to choose; what was pressed says so,
//                    and nothing else can be pressed; a file that cannot be read says why, and the page goes on
//   opened before    a file opened here is listed, opens again without its file and can be taken off the list; a page
//                    loaded again shows the model it had; one that stopped the page as it opened is not opened by itself
//   the editor's     what the editor keeps in this browser (every key of its databases and of localStorage) is the same
//                    after viewing, unsaved work is still there and still said to be unsaved, and the full editor goes on
//                    with the project that was looked at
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
const is = (got, want, m) => ok(JSON.stringify(got) === JSON.stringify(want), `${m} (${JSON.stringify(got)}${JSON.stringify(got) === JSON.stringify(want) ? '' : `, not ${JSON.stringify(want)}`})`);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());

const PHONE = { width: 390, height: 844 };
/** Someone's phone: what its browser keeps is its alone, and what goes wrong in its pages is in `wrong`. */
async function phone(size = PHONE) {
  const context = await browser.newContext({ viewport: size, screen: size, hasTouch: true, isMobile: true });
  const wrong = [];
  await context.route((url) => !url.href.startsWith(base), (route) => route.abort());
  const visit = async (query = '') => {
    const page = await context.newPage();
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await page.goto(`${base}/index.html${query}`);
    return page;
  };
  return { context, visit, wrong };
}
const W = { timeout: 90000 };
const message = '.mvm', first = '.mvh', stage = '.mv-stage', go = '[data-do=continue]';
// (and the tab's history has gone back with it: a page loaded again meanwhile would not load)
const homeOf = async (page) => { await page.waitForSelector(`${first} .mvh-part:last-child:not([hidden])`, W); await page.waitForFunction(() => !history.state?.viewer, null, W); };
const modelOf = (page, name) => page.waitForFunction(([s, n]) => !!document.querySelector(s) && !document.querySelector('.mvh') && window.opencubeApp?.doc?.info.name === n, [stage, name], W);
const cards = (page) => page.$$eval('.mvh-part:last-child .mvh-card', (els) => els.map((e) => [e.querySelector('b').textContent, e.querySelector('small').textContent.replace(/\. (Today|Yesterday).*/, '')]));
const pickFile = async (page, name, text) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', W), page.tap('[data-do=file]')]);
  await chooser.setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
};
/** Everything this browser keeps for the app, as text: each key of its databases and of localStorage. */
const keeps = (page) => page.evaluate(async () => {
  const all = {}, done = (r) => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  const plain = (_k, v) => (ArrayBuffer.isView(v) || v instanceof ArrayBuffer ? `bytes ${[...new Uint8Array(v.buffer ?? v)].join()}` : v);
  for (const { name } of await indexedDB.databases()) {
    const db = await done(indexedDB.open(name));
    for (const store of db.objectStoreNames) {
      const s = db.transaction(store).objectStore(store), [keys, values] = await Promise.all([done(s.getAllKeys()), done(s.getAll())]);
      keys.forEach((k, i) => { all[`${name} ${store} ${k}`] = JSON.stringify(values[i], plain); });
    }
    db.close();
  }
  for (const k of Object.keys(localStorage)) all[`local ${k}`] = localStorage.getItem(k);
  return all;
});
const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);

try {
  const sam = await phone();
  // ---------------------------------------------------------------- while it starts
  {
    const page = await sam.context.newPage();
    await page.route('**/src/main.js*', (route) => route.abort());
    await page.goto(`${base}/index.html`);
    const seen = await page.evaluate(() => ({ app: getComputedStyle(document.getElementById('app')).visibility, cube: getComputedStyle(document.body, '::after').backgroundImage.slice(0, 24) }));
    is(seen, { app: 'hidden', cube: 'url("data:image/svg+xml,' }, 'before the app has started, a phone shows its cube and not the editor');
    await page.close();
  }

  // ---------------------------------------------------------------- the message, once
  let page = await sam.visit();
  await page.waitForSelector(message, W);
  is(await page.$$eval(`${message} h2, ${message} button`, (els) => els.map((e) => e.textContent)), ['Made for laptops and desktops', 'Continue on this phone', 'Send the link to my computer'], 'the first visit on a phone says the app is made for laptops and desktops');
  const says = await page.textContent(message);
  ok(/openCUBE BIM works best with a large screen/.test(says) && /On this phone you can view models/.test(says) && /To edit, use a computer/.test(says), 'with what a phone is good for here');
  ok(await page.evaluate(() => { const d = document.querySelector('[role=dialog]'); return d.contains(document.activeElement) && document.querySelector('.mvh').inert && document.getElementById(d.getAttribute('aria-labelledby')).textContent.length > 0; }), 'it has the focus and a name, and the page behind it is out of reach');
  await page.evaluate(() => { window.sent = []; navigator.share = async (x) => { window.sent.push(x); }; });
  await page.tap('[data-do=send]');
  await page.waitForFunction(() => document.querySelector('.mvm-said').textContent);
  is(await page.evaluate(() => window.sent), [{ title: 'openCUBE BIM', url: `${base}/index.html` }], 'the link goes out through the phone\'s own way to send things');
  await page.evaluate(() => { navigator.share = undefined; navigator.clipboard.writeText = async (x) => { window.sent.push(x); }; });
  await page.tap('[data-do=send]');
  await page.waitForFunction(() => /copied/.test(document.querySelector('.mvm-said').textContent));
  is(await page.evaluate(() => window.sent.at(-1)), `${base}/index.html`, 'or onto the clipboard, and it says so');
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('no'); }; });
  await page.tap('[data-do=send]');
  await page.waitForFunction((b) => document.querySelector('.mvm-said').textContent.includes(b), base);
  ok(await page.$(message) !== null, 'or, with neither, is shown to be typed; the message stays');
  await page.tap(go);
  await homeOf(page);
  ok(!(await page.$(message)) && !(await page.evaluate(() => document.querySelector('.mvh').inert)), 'Continue takes it away');
  await page.reload();
  await homeOf(page);
  ok(!(await page.$(message)), 'and it is not said again');
  {
    const eve = await phone({ width: 820, height: 1180 }), tab = await eve.visit();
    await tab.waitForSelector(message, W);
    ok(/Continue on this tablet/.test(await tab.textContent(message)), 'a tablet is called a tablet');
    await tab.keyboard.press('Escape');
    await homeOf(tab);
    ok(!(await tab.$(message)), 'and Escape reads it too');
    is(eve.wrong, [], 'with nothing in its console');
    await eve.context.close();
  }

  // ---------------------------------------------------------------- the first page
  is(await page.$$eval('.mvh-samples b', (els) => els.map((e) => e.textContent)), ['Office', 'Clinic', 'Hospital'], 'the first page has the three samples');
  ok(/Heavy, so slower on a phone/.test(await page.textContent('[data-do="starter:hospital"]')) && !/Heavy/.test(await page.textContent('[data-do="starter:clinic"]')), 'and says which is heavy for a phone');
  ok(/Nothing yet/.test(await page.textContent('.mvh-none')), 'with nothing opened before, it says what will be there');
  const shown = await page.evaluate(() => [...document.querySelectorAll('button, a, input')].filter((e) => e.offsetParent && getComputedStyle(e).visibility === 'visible').map((e) => e.getAttribute('aria-label') || e.querySelector('b')?.textContent || e.textContent));
  is(shown, ['Open a file', 'Menu', 'Office', 'Clinic', 'Hospital'], 'and nothing else: no new project, tour, name or What\'s new');
  for (const [w, high] of [[390, 844], [360, 640], [844, 390], [820, 1180]]) {
    await page.setViewportSize({ width: w, height: high });
    const bad = await page.evaluate(() => {
      const m = document.querySelector('.mvh'), wide = m.scrollWidth > m.clientWidth;
      const small = [...m.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length;
      const cut = [...m.querySelectorAll('b, small, h1, h2, p')].filter((e) => e.scrollWidth > e.clientWidth + 1).length;
      const tiny = [...m.querySelectorAll('b, small, h1, h2, p, button')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 13).length;
      return { wide, small, cut, tiny };
    });
    is(bad, { wide: false, small: 0, cut: 0, tiny: 0 }, `at ${w} by ${high} nothing is cut off, too small to press or too small to read`);
  }
  await page.setViewportSize(PHONE);
  await page.tap('[data-do=menu]');
  await page.waitForSelector('.mv-menu');
  ok(/Open the full editor/.test(await page.textContent('.mv-menu')), 'its menu has the way to the full editor');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.mv-menu', { state: 'detached' });

  // ---------------------------------------------------------------- a sample
  await page.evaluate(async () => {
    const { starters } = await import('/src/kernel/api.js'), s = starters.get('sample'), { build } = s;
    s.build = (who) => {
      const at = (x) => document.querySelector(`[data-do="${x}"]`);
      window.asMade = { says: at('starter:sample').querySelector('small').textContent, rest: getComputedStyle(at('starter:clinic').parentNode).pointerEvents };
      at('starter:clinic').click(); // (it is the only one that opens, however it is pressed)
      s.build = build;
      return build(who);
    };
  });
  await page.tap('[data-do="starter:sample"]');
  await page.waitForSelector(stage, W);
  is(await page.evaluate(() => window.asMade), { says: 'Opening...', rest: 'none' }, 'the sample pressed says that it opens while it is made, and the others wait');
  const office = await page.evaluate(() => window.opencubeApp.doc.info.name);
  ok(!(await page.$(first)) && !(await page.$('.modal-back')), `and is there, with no dialog over it (${office})`);
  await page.reload();
  await modelOf(page, office);
  ok(true, 'a page loaded again shows it again');
  await page.tap('[data-to=home]');
  await homeOf(page);
  ok(/^Back to /.test(await page.$eval('.mvh-now b', (e) => e.textContent)) && (await page.$$('.mvh-part'))[0] !== undefined, 'the house leads to the first page, where the way back to it comes first');
  const same = await page.evaluate(() => window.opencubeApp.doc.session);
  await page.tap('[data-do=back]');
  await page.waitForSelector(stage);
  is(await page.evaluate(() => window.opencubeApp.doc.session), same, 'and it is as it was left');

  // ---------------------------------------------------------------- a project file, an IFC file and one that is neither
  const files = await page.evaluate(async () => {
    const { newProject } = await import('/src/model/template.js'), { actions } = await import('/src/kernel/actions.js');
    const app = window.opencubeApp, ifc = (await actions.run('io.exportIFC', {})).text;
    const own = await new Response(await app.files.projectData(newProject(app.identity, { name: 'Tower B' }))).text(); // (as Save makes it)
    return { own, ifc };
  });
  await page.tap('[data-to=home]');
  await homeOf(page);
  await pickFile(page, 'broken.ifc', 'ISO-10303-21; nothing');
  await page.waitForFunction(() => document.querySelector('.modal-back, .toast')?.textContent, null, W);
  ok(/broken/.test(await page.evaluate(() => document.querySelector('.modal-back .dialog, .toast').textContent)), `a file that cannot be read says so (${(await page.evaluate(() => document.querySelector('.modal-back .dialog, .toast').textContent)).slice(0, 110)})`);
  await page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); });
  await page.waitForFunction(() => !document.querySelector('.mvh.busy'));
  await pickFile(page, 'notes.txt', 'hello');
  await page.waitForFunction(() => /notes\.txt is not a kind of file/.test([...document.querySelectorAll('.toast')].map((x) => x.textContent).join()), null, W);
  ok(await page.$(first) !== null && await page.evaluate(() => window.opencubeApp.doc.session) === same, 'the first page goes on, and the model behind it is still open');
  await pickFile(page, 'tower.ifc', files.own);
  await modelOf(page, 'Tower B');
  ok(!(await page.$('.modal-back')), 'a project file opens');
  await page.waitForFunction(() => /"id":"own:/.test(sessionStorage.getItem(Object.keys(sessionStorage).find((k) => /viewerOpen$/.test(k)) ?? '') ?? ''), null, W);
  await page.reload();
  await modelOf(page, 'Tower B');
  ok(true, 'and a page loaded again shows it, without the file');
  await page.tap('[data-to=home]');
  await homeOf(page);
  await pickFile(page, 'Harbour house.ifc', files.ifc);
  await modelOf(page, 'Harbour house');
  const read = await page.evaluate(() => { const c = {}; for (const e of window.opencubeApp.doc.elements()) c[e.cat] = (c[e.cat] ?? 0) + 1; return { walls: c.wall, dialog: !!document.querySelector('.modal-back') }; });
  ok(read.walls > 5 && !read.dialog, `an IFC file from another program opens as elements with nothing to choose and no summary (${read.walls} walls)`);
  await page.waitForFunction(() => /"id":"own:/.test(sessionStorage.getItem(Object.keys(sessionStorage).find((k) => /viewerOpen$/.test(k)) ?? '') ?? ''), null, W);

  // ---------------------------------------------------------------- opened before
  await page.tap('[data-to=home]');
  await homeOf(page);
  is(await cards(page), [['Tower B', 'IFC file']], 'the files opened here are listed, but for the one that is open');
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await homeOf(page);
  is(await cards(page), [['Harbour house', 'IFC file'], ['Tower B', 'IFC file']], 'and both in a new visit, the newest first');
  await page.tap('.mvh-part:last-child .mvh-card:nth-child(1) .mvh-go');
  await modelOf(page, 'Harbour house');
  ok(true, 'one of them opens again without its file');
  await page.tap('[data-to=home]');
  await homeOf(page);
  await page.tap('[aria-label="Remove Tower B"]');
  ok(/Your file stays where it is/.test(await page.textContent('.mvh-ask')), 'taking one off the list asks first');
  await page.tap('.mvh-ask .mv-b:not(.mvh-yes)');
  is((await cards(page)).length, 1, 'Keep keeps it');
  await page.tap('[aria-label="Remove Tower B"]');
  await page.tap('.mvh-yes');
  await page.waitForSelector('.mvh-none');
  ok(!Object.entries(await keeps(page)).some(([k, v]) => /viewer\/recent/.test(k) && /Tower B/.test(v)), 'Remove lets go of it, and of its text');
  // (as a page finds it that was stopped while a model opened: the browser had no memory left)
  const [key, mark] = await page.evaluate(() => { const k = Object.keys(sessionStorage).find((x) => /viewerOpen$/.test(x)); return [k, sessionStorage.getItem(k)]; });
  for (const [as, says, what] of [
    [{ opening: true }, /^Harbour house did not finish opening/, 'a model that stopped the page as it opened is not opened by itself again, and the first page says so'],
    [{ id: 'visit:1', opening: undefined }, /^This phone could not keep Harbour house: open its file again/, 'of one it had no room to keep, or whose copy is gone, it says that its file is needed'],
    [{ id: 'own:1', opening: undefined }, /^Harbour house was changed or removed in another tab/, 'and of one that is not there as it was any more, what may have become of it'],
  ]) {
    page = await sam.context.newPage();
    await page.addInitScript(([k, m]) => sessionStorage.setItem(k, m), [key, JSON.stringify({ ...JSON.parse(mark), ...as })]);
    await page.goto(`${base}/index.html`);
    await homeOf(page);
    const word = await page.textContent('.mvh-word');
    ok(says.test(word), `${what} (${word})`);
  }
  is(sam.wrong.filter((w) => !/ERR_FAILED|broken|IFC/.test(w)), [], 'nothing went wrong in the console');
  await sam.context.close();

  // ---------------------------------------------------------------- what the editor keeps
  const ada = await phone({ width: 820, height: 1180 });
  page = await ada.visit('?nostart');
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, W);
  await page.evaluate(async () => {
    const app = window.opencubeApp;
    while (document.querySelector('.modal-back')) app.dialogs.closeTop();
    app.doc.run('Rename', () => app.doc.patch('meta', 'info', { name: 'Unsaved school' }));
    await app.files.autosaveNow();
    app.prefs.mobileTold = true;
    window.dispatchEvent(new Event('beforeunload')); // (the settings are written)
  });
  await page.waitForTimeout(1500);
  await page.goto(`${base}/index.html`);
  await homeOf(page);
  const was = await keeps(page);
  ok(Object.keys(was).some((k) => / autosave:/.test(k)), 'the editor keeps a project with unsaved work in this browser');
  is(await cards(page), [['Unsaved school', 'Your project, not saved to a file yet']], 'which the viewer lists as theirs');
  ok(!(await page.$('.mvh-rm')), 'and never offers to remove');
  await page.tap('[data-do="starter:sample"]');
  await page.waitForSelector(stage, W);
  await page.waitForTimeout(4500); // (its picture, and an autosave, if one were made)
  await page.tap('[data-to=home]');
  await homeOf(page);
  await pickFile(page, 'tower.ifc', files.own);
  await modelOf(page, 'Tower B');
  await page.waitForTimeout(3500);
  await page.tap('[data-to=home]');
  await homeOf(page);
  await page.tap('.mvh-card:has-text("Unsaved school") .mvh-go');
  await modelOf(page, 'Unsaved school');
  await page.waitForTimeout(3500);
  await page.reload();
  await modelOf(page, 'Unsaved school');
  await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  const now = await keeps(page), changed = differ(was, now);
  is(changed.filter((k) => !/ viewer\//.test(k)), [], `after a sample, a file and the project itself were looked at, every key the editor keeps is as it was (${Object.keys(was).length} of them)`);
  ok(changed.length > 0 && changed.every((k) => !(k in was)), `what the viewer keeps is under keys of its own (${changed.map((k) => k.replace(/.* /, '')).join(', ')})`);
  await page.evaluate(async () => { await (await import('/src/ui/mobile/viewer.js')).leaveViewer(); });
  await page.waitForFunction(() => !document.body.classList.contains('viewing') && window.opencubeApp.ui.activeView, null, W);
  is(await page.evaluate(() => [window.opencubeApp.doc.info.name, window.opencubeApp.doc.dirty]), ['Unsaved school', true], 'the full editor goes on with the project, its work still said to be unsaved');
  await page.evaluate(async () => { const { doc, files: f } = window.opencubeApp; doc.run('Rename', () => doc.patch('meta', 'info', { name: 'School, went on' })); await f.autosaveNow(); });
  const after = await keeps(page);
  ok(Object.entries(after).some(([k, v]) => / autosave/.test(k) && /School, went on/.test(v)), 'and keeps it again as it is changed');
  is(ada.wrong.filter((w) => !/ERR_FAILED/.test(w)), [], 'nothing went wrong in the console');
  await ada.context.close();
} catch (e) { ok(false, `the test ran to its end: ${e?.stack || e}`); }
await browser.close();
server.kill();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
