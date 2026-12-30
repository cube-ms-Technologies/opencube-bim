// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The start screen (src/ui/startScreen.ts) and the projects it lists (src/ui/recent.ts): node tests/start_screen.mjs
//
//   the list      the browser's autosaves and its recent projects made into one, newest first: each project once,
//                 work that is in no file always there, and what is open now left out
//   what is kept  up to 50 recent projects, each one's text under a key of its own; the list an earlier build kept,
//                 with the texts in it, is still read
//   a first visit nothing opens by itself: a sample model (chosen in a dialog, or opened at once where an edition
//                 has one alone), a new project or a file, and a name that may be left out
//   coming back   the project left last is one press of Enter away, as it was left, its unsaved work still said to
//                 be unsaved; the others are listed under it, the newest five, and all of them in a dialog
//   out of the way  a page loaded again goes straight to its project; the box at the foot, ?nostart and an edition
//                 that says so turn it off (that edition asks for a name first, as it did)
//   over the editor  File > Start Screen, with Escape back; what is behind it takes no key and no click, and leaving
//                 a project with unsaved work is asked about first
//   a file        dropped anywhere on it, opens
//   its layout    its two columns end level, and nothing is cut off in a narrow window; a large one is filled, with more
//                 of the projects, as cards, or with the sample models where there are few
//   pictures      (src/ui/pictures.ts) each project is shown by its model, as it was last open here, or by an open cube;
//                 a picture goes with the last copy of its project
// (tests/a11y.mjs checks it for accessibility.) The browser's part needs Playwright with Chromium, and Python 3.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import '../tools/overlay.mjs';
import { pageCoverage } from './support.mjs';

const { keptProjects, fmtWhen, sessionOf, autosaveKey, recentEntries, recentText, keepRecent, clearRecent } = await import('../src/ui/recent.js');
const { memoryKV } = await import('../src/kernel/store.js');
const { pictureOf, keepPicture, prunePictures } = await import('../src/ui/pictures.js');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const is = (got, want, m) => ok(JSON.stringify(got) === JSON.stringify(want), `${m} (${JSON.stringify(got)}${JSON.stringify(got) === JSON.stringify(want) ? '' : `, not ${JSON.stringify(want)}`})`);

// ---------------------------------------------------------------- the list
const auto = (session, title, time, more = {}) => ({ key: autosaveKey(session), title, time, elements: 10, unsaved: false, project: `p-${title}`, ...more });
const rec = (name, time, more = {}) => ({ name, time, id: `p-${name}`, elements: 10, unsaved: false, ...more });
const said = (list) => list.map((p) => `${p.name} ${p.time}${p.unsaved ? ' unsaved' : ''}${p.autosave ? ' a' : ''}${p.recent ? ' r' : ''}`);

is(said(keptProjects([], [])), [], 'a browser that keeps nothing lists nothing');
is(said(keptProjects([auto('s1', 'Clinic', 5), auto('s2', 'School', 9)], [rec('House', 7)])), ['School 9 a', 'House 7 r', 'Clinic 5 a'], 'autosaves and recent projects are one list, newest first');
{
  const list = keptProjects([auto('s1', 'Clinic', 5, { unsaved: true })], [rec('Clinic', 8, { session: 's1', unsaved: true })]);
  is(said(list), ['Clinic 8 unsaved a r'], 'the two copies of one open document are one, the newer');
  ok(list[0].autosave?.key === 'autosave:s1' && !!list[0].recent, 'and it knows the autosave of the older, to go on in');
}
is(said(keptProjects([auto('s1', 'Clinic', 9), auto('s2', 'Clinic', 3)], [rec('Clinic', 5)])), ['Clinic 9 a'], "a project's older copies are not listed again");
is(said(keptProjects([auto('s1', 'Clinic', 9), auto('s2', 'Clinic', 3, { unsaved: true })], [])), ['Clinic 9 a', 'Clinic 3 unsaved a'], 'but for one with work that is in no file, which is');
is(said(keptProjects([auto('s1', 'Tower', 9), auto('s2', 'Tower B', 3, { project: 'p-Tower' })], [])), ['Tower 9 a', 'Tower B 3 a'], 'a copy under another name is a project of its own');
is(said(keptProjects([auto('s1', 'Project Name', 9, { project: 'x' }), auto('s2', 'Project Name', 3, { project: 'y', elements: 40 })], [])), ['Project Name 9 a', 'Project Name 3 a'], 'and so are two projects of one name');
is(said(keptProjects([auto('s1', 'Sample', 9, { project: 'x' }), auto('s2', 'Sample', 3, { project: 'y' })], [])), ['Sample 9 a'], 'the sample opened twice and left as it was is there once');
is(said(keptProjects([auto('s1', 'Clinic', 9, { project: undefined })], [rec('Clinic', 3)])), ['Clinic 9 a'], "an earlier build's entry, which does not say which project it is, is told by its name");
is(said(keptProjects([auto('s1', 'Clinic', 9), auto('s2', 'School', 5)], [rec('Clinic', 8, { session: 's1' })], ['s1'])), ['School 5 a'], 'what is open now is left out');
is([sessionOf('autosave:s1'), sessionOf('autosave')], ['s1', ''], "an autosave's key says which session it is of, but for the one slot of older builds");
{
  const now = new Date(2026, 2, 1, 9, 0);
  const at = (...d) => fmtWhen(new Date(...d).getTime(), now);
  ok(/^Today, /.test(at(2026, 2, 1, 0, 5)) && /^Yesterday, /.test(at(2026, 1, 28, 23, 59)) && /2026, /.test(at(2026, 1, 27, 9, 0)) && !/day/.test(at(2026, 1, 27, 9, 0)),
    `when it was kept is said by the calendar's days, across a month too (${at(2026, 2, 1, 0, 5)}; ${at(2026, 1, 28, 23, 59)}; ${at(2026, 1, 27, 9, 0)})`);
}

// ---------------------------------------------------------------- what is kept
{
  const kv = memoryKV(), entry = (n, more = {}) => ({ id: `p${n}`, name: `Project ${n}`, time: n, ...more });
  const names = async () => (await recentEntries(kv)).map((r) => r.id ?? r.name);
  for (let n = 1; n <= 52; n++) await keepRecent(kv, entry(n), `text ${n}`);
  let list = await names();
  is([list.length, list[0], list.at(-1)], [50, 'p52', 'p3'], 'the 50 projects kept last are kept, newest first');
  is([await recentText(kv, entry(3)), await recentText(kv, entry(2)), await kv.get('recent:p2') ?? null], ['text 3', null, null], 'each with its text, and those of the older ones are gone');
  ok(!JSON.stringify(await kv.get('recent')).includes('text '), 'their list holds none of the texts');
  await keepRecent(kv, entry(3, { name: 'Renamed' }), 'newer');
  list = await recentEntries(kv);
  is([list.length, list[0].name, list[0].size, await recentText(kv, entry(3))], [50, 'Renamed', 5, 'newer'], 'one kept again takes the place of its older copy');
  await clearRecent(kv);
  is([await names(), await recentText(kv, entry(3)), await kv.get('recent:p3') ?? null], [[], null, null], 'cleared, neither they nor their texts are there');
  // (as an earlier build kept them: the texts in the list, some with no id)
  await kv.set('recent', [{ name: 'Old', time: 2, json: 'old text' }, { id: 'q', name: 'Older', time: 1, json: 'older text' }]);
  is([await names(), await recentText(kv, { name: 'Old', time: 2 })], [['Old', 'q'], 'old text'], "an earlier build's list is read as it is");
  ok((await recentEntries(kv)).every((r) => !('json' in r) && r.size > 7), 'and the start screen is not handed its texts');
  await keepRecent(kv, entry(9), 'new text');
  is([await names(), await recentText(kv, { name: 'Old', time: 2 }), await recentText(kv, { id: 'q', name: 'Older', time: 1 })], [['p9', 'Old', 'q'], 'old text', 'older text'], 'one more kept beside them loses none');
  ok(!JSON.stringify(await kv.get('recent')).includes('text"'), 'and their texts are out of the list then');
  await kv.set('recent', [entry(1, { size: 150 << 20 }), entry(2, { size: 60 << 20 }), entry(3, { size: 1 })]);
  await keepRecent(kv, entry(4), 'x');
  is(await names(), ['p4', 'p1'], 'very large projects push out the oldest before there are 50');
  await clearRecent(kv);
  await Promise.all([1, 2, 3].map((n) => keepRecent(kv, entry(n), 'x')));
  is(await names(), ['p3', 'p2', 'p1'], 'of some kept at the same moment none is lost');
}

{
  const kv = memoryKV(), of = (...ids) => Promise.all(ids.map((id) => pictureOf(kv, id)));
  await Promise.all(['a', 'b', 'c'].map((id) => keepPicture(kv, id, `data:image/webp;base64,${id}`)));
  await keepPicture(kv, 'a', 'data:image/webp;base64,newer');
  is([await of('a', 'b', 'd', undefined), (await kv.get('pictures')).length], [['data:image/webp;base64,newer', 'data:image/webp;base64,b', null, null], 3], "a project's newest picture is the one kept, and one with none has none");
  await prunePictures(kv, ['c', undefined, 'd']);
  is([await of('a', 'b', 'c'), await kv.get('picture:a') ?? null, await kv.get('pictures')], [[null, null, 'data:image/webp;base64,c'], null, ['c']], 'those of projects that are kept no more go');
  await kv.set('picture:e', 'https://example.org/a.png');
  is(await of('e'), [null], 'and nothing but a picture itself is ever shown as one');
}

// ---------------------------------------------------------------- in the browser
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { /* said below */ }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!chromium || !python) {
  console.log(`SKIP the start screen in a browser: ${chromium ? 'Python 3' : 'Playwright'} is not installed`);
  process.exit(fails ? 1 : 0);
}
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());

/** A browser of someone's own: what it keeps is its alone, and what goes wrong in its pages is in `wrong`. */
async function visitor({ edit = null, size = { width: 1440, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport: size });
  const wrong = [];
  await context.route((url) => !url.href.startsWith(base), (route) => route.abort());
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
    return page;
  };
  return { context, visit, wrong };
}
const shown = (page) => page.waitForSelector('#start-screen .ss-main:not([aria-busy])', { timeout: 60000 });
/** The start screen, past the setting up that a first visit begins with (tests/interface_setup.mjs). */
const screenOf = async (page) => {
  await shown(page);
  if (await page.$('[data-do=setup]')) { await page.click('[data-do=setup]'); await page.waitForSelector('#start-screen .ss-foot'); await shown(page); }
};
const project = (page) => page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView && !document.getElementById('start-screen'), null, { timeout: 60000 });
const state = (page) => page.evaluate(() => { const app = window.opencubeApp; return { shown: !!document.getElementById('start-screen'), name: app.doc?.info.name, dirty: !!app.doc?.dirty, user: app.identity.user, inert: document.getElementById('app').inert }; });
/** The project renamed (a change to it), and kept, as the app keeps it a moment after a change. */
const rename = (page, name) => page.evaluate(async (n) => { const { doc, files } = window.opencubeApp; doc.run('Rename', () => doc.patch('meta', 'info', { name: n })); await files.autosaveNow(); }, name);
const go = '[data-do=continue]', samples = '[data-do=samples]', clinic = '[data-do="starter:clinic"]';

try {
  const sam = await visitor();
  // a first visit
  let page = await sam.visit();
  await screenOf(page);
  let s = await state(page);
  ok(s.shown && s.inert && s.name === undefined && !(await page.$('.modal-back')), 'a first visit opens on the start screen: no project behind it, and no dialog over it');
  is(await page.$$eval('#start-screen h1, #start-screen h2', (els) => els.map((e) => e.textContent)), ['Welcome to openCUBE BIM', 'New here? Take the tour', 'Learn'], 'it welcomes, offers the tour and says where to learn');
  ok(!(await page.$(go)) && !(await page.$('.ss-recent')), 'with no project to go on with, and no empty list of them');
  is(await page.$$eval('.ss-learn-row b', (els) => els.map((e) => e.textContent)), ['Take the tour', 'Keyboard shortcuts', 'Features and documentation', 'Write a plugin'], 'Learn has the tour and what there is to read');
  const links = await page.$$eval('#start-screen a', (els) => els.map((a) => ({ url: a.href, blank: a.target === '_blank' && a.rel.includes('noopener') })));
  ok(links.length >= 5 && links.every((a) => a.url.startsWith('https://') && a.blank), `each of its ${links.length} links opens in a tab of its own`);
  const level = () => page.evaluate(() => ['.ss-left', '.ss-right'].map((c) => Math.round([...document.querySelector(c).children].filter((e) => !e.hidden).at(-1).getBoundingClientRect().bottom)));
  let ends = await level();
  ok(ends[0] === ends[1], `its two columns end level (${ends.join(' and ')})`);
  const two = await page.$$eval('.ss-hero button', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.width, r.height].map(Math.round).join(' '); }));
  ok(two.length === 2 && two[0] === two[1], `the tour and the sample models have buttons of one size (${two.join(', ')})`);
  // the theme, at its foot, is the app's own and is kept
  const themed = () => page.evaluate(() => [document.querySelector('.ss-theme input:checked').value, document.documentElement.dataset.theme]);
  is(await themed(), ['system', 'light'], 'the theme is the system\'s to begin with');
  await page.check('.ss-theme [value=dark]');
  await page.reload();
  await screenOf(page);
  is(await themed(), ['dark', 'dark'], 'one picked at its foot is taken at once, and kept');
  await page.focus('.ss-theme [value=dark]');
  await page.keyboard.press('ArrowRight');
  is(await themed(), ['system', 'light'], 'and the arrow keys go on from it, to the system\'s again');
  await page.click('.ss-learn-row:has-text("Keyboard shortcuts")');
  await page.waitForSelector('.modal-back');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal-back', { state: 'detached' });
  ok((await state(page)).shown, 'the shortcuts open over it, and Escape closes them and leaves the screen');
  await page.keyboard.press('Escape');
  ok((await state(page)).shown, 'with no project open, Escape does not take it away');
  await page.fill('#ss-name', '  Sam   Lee ');
  await page.click(samples);
  await page.waitForSelector('.dialog');
  await page.waitForFunction(() => [...document.querySelectorAll('.ss-sample img')].every((i) => i.complete));
  const shown = await page.$$eval('.ss-sample', (els) => els.map((e) => ({ name: e.querySelector('b').textContent, size: [...e.querySelector('.ss-size').children].map((x) => x.textContent).join(' '), bar: e.querySelector('.ss-bar i').offsetWidth, picture: e.querySelector('img').naturalWidth, top: Math.round(e.getBoundingClientRect().top), high: e.offsetHeight })));
  is(shown.map((x) => [x.name, x.size]), [['Office', 'Light 317 elements'], ['Clinic', 'Medium 3,961 elements'], ['Hospital', 'Heavy 18,355 elements']], 'Open sample model shows the three there are, light to heavy, and how large each is');
  ok(shown[0].bar < shown[1].bar && shown[1].bar < shown[2].bar && shown.every((x) => x.picture > 0), `with a picture of each, and bars that grow with them (${shown.map((x) => x.bar).join(', ')} px)`);
  ok(new Set(shown.map((x) => `${x.top} ${x.high}`)).size === 1, 'as cards of one height in a row');
  const made = await page.evaluate(async () => {
    const { starters } = await import('/src/kernel/api.js');
    return Promise.all(starters.entries().map(async ([, s]) => [s.label, s.elements - (await s.build(window.opencubeApp.identity)).c.elements.size]));
  });
  ok(made.length === 3 && made.every(([, off]) => off === 0), `and each has as many elements as it says (${made.map(([n, off]) => `${n}: ${off} off`).join(', ')})`);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal-back', { state: 'detached' });
  ok((await state(page)).shown && await page.evaluate((b) => document.activeElement === document.querySelector(b), samples), 'Escape closes them, back on its button');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.dialog');
  await page.waitForFunction(() => document.activeElement?.closest('.dialog')); // (a dialog takes the focus a moment after it opens)
  for (let n = 0; n < 9 && !(await page.evaluate((b) => document.activeElement === document.querySelector(b), clinic)); n++) await page.keyboard.press('Tab');
  // (what is on the screen as the script that makes the project begins)
  await page.evaluate(async (b) => {
    const { starters } = await import('/src/kernel/api.js'), s = starters.get('clinic'), { build } = s;
    s.build = (who) => { window.asMade = document.querySelector(b)?.textContent; s.build = build; return build(who); };
  }, clinic);
  await page.keyboard.press('Enter');
  await project(page);
  ok(/Opening/.test(await page.evaluate(() => window.asMade)) && !(await page.$('.modal-back')), 'the one picked says it is being opened while it is made, and the dialog goes once it is there');
  s = await state(page);
  ok(s.user === 'Sam Lee' && !s.inert && !s.dirty, `the name typed is theirs, and the one picked with the keyboard opens (${s.name}, for ${s.user})`);
  await page.waitForTimeout(400);
  ok(!(await page.$('.wn')), "What's new is not shown to someone new, though they loaded the screen twice");
  // over the editor
  await rename(page, 'Riverside Clinic');
  await page.click('#file-btn');
  await page.click('[role=menu] [role=menuitem]:has-text("Start Screen")');
  await screenOf(page);
  s = await state(page);
  ok(s.shown && s.name === 'Riverside Clinic' && s.inert && /Riverside Clinic.*Open now, [\d,]+ elements.*Not saved to a file.*Back to it/s.test(await page.textContent('.ss-on')), 'File > Start Screen shows it over the open project, which it offers to go back to');
  const typed = async () => { // (with shortcuts that run as they are typed: Enter, here, goes back to the project)
    await page.evaluate(() => { window.opencubeApp.prefs.cmdlineInstant = true; document.activeElement?.blur(); });
    await page.keyboard.type('wa');
    await page.waitForTimeout(150);
    return page.evaluate(() => window.opencubeApp.tool.name);
  };
  const tool = await typed();
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  s = await state(page);
  ok(s.shown && tool === 'select' && s.name === 'Riverside Clinic', `keys pressed on it are not the editor's (tool: ${tool}, project: ${s.name})`);
  await page.click('[data-do=new]');
  await page.waitForSelector('.modal-back');
  ok(/unsaved changes/.test(await page.textContent('.modal-back')), 'a new project asks about the unsaved changes first');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal-back', { state: 'detached' }); // (a dialog closes a moment after the key)
  await page.keyboard.press('Escape');
  s = await state(page);
  ok(!s.shown && !s.inert && s.name === 'Riverside Clinic' && s.dirty, 'and Escape goes back to the project, as it was');
  ok((await typed()) === 'wall', 'where the same keys start a wall');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // a page loaded again
  await page.evaluate(() => window.opencubeApp.files.autosaveNow());
  await page.reload();
  await project(page);
  s = await state(page);
  ok(!s.shown && s.name === 'Riverside Clinic' && s.dirty, 'the page loaded again goes straight back to the project');
  await page.close();

  // coming back, in a new tab
  page = await sam.visit();
  await screenOf(page);
  ok((await page.textContent('#start-screen h1')) === 'Welcome back, Sam' && !(await page.$('#ss-name')), 'someone back is greeted by name, and not asked for it');
  ok(/^Riverside ClinicToday, .*\d+ elementsNot saved to a file/.test(await page.textContent('.ss-on')), `the project left last is there to go on with (${await page.textContent('.ss-on')})`);
  ends = await level();
  ok(ends[0] === ends[1], `the columns end level here too (${ends.join(' and ')})`);
  const sizes = await page.$$eval('.ss-choice', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.top, r.width, r.height].map(Math.round).join(' '); }));
  ok(sizes.length === 3 && new Set(sizes).size === 1, `a new project, a file and the sample models are three equal cards in a row (${sizes.join(', ')})`);
  ok(await page.evaluate((b) => document.activeElement === document.querySelector(b), go), 'Continue has the focus');
  await page.keyboard.press('Enter');
  await project(page);
  s = await state(page);
  ok(s.name === 'Riverside Clinic' && s.dirty, 'so Enter opens it, with its work still said to be unsaved');
  await page.waitForTimeout(400);
  ok(!(await page.$('.wn')), "What's new, which the screen lists, is not shown a second time over the project");
  // a second project, and the first from the list
  await page.evaluate(() => { void window.opencubeApp.files.openStarter('sample'); });
  await page.click('.dialog-foot .btn.primary');
  await page.waitForFunction(() => window.opencubeApp.doc.info.name !== 'Riverside Clinic');
  const front = await page.evaluate(() => { const v = window.opencubeApp.ui.activeView.view; return [v.kind, v.name, !!v.sectionBox].join(); });
  ok(front === '3d,3D View,false', `the sample office comes forward in its 3D view, whole (${front})`);
  await rename(page, 'Hill School');
  const file = await page.evaluate(async () => (await window.opencubeApp.files.projectText()).text); // (as Save writes it)
  await page.close();
  page = await sam.visit();
  await screenOf(page);
  ok(/^Hill School/.test(await page.textContent('.ss-on')), 'the last project is the one to go on with');
  is(await page.$$eval('.ss-row b', (els) => els.map((e) => e.textContent)), ['Riverside Clinic'], 'and the one before it is in Recent projects, once');
  const opening = Date.now();
  await page.click('.ss-row');
  await project(page);
  s = await state(page);
  ok(s.name === 'Riverside Clinic' && s.dirty, 'from where it opens as it was left');
  const lists = await page.evaluate(async () => {
    const { files, store } = await import('/src/ui/files.js'), { kv } = store, set = kv.set, out = [];
    kv.set = (key, value) => { if (key === 'autosaves') out.push(value.filter((a) => a.title === 'Riverside Clinic').length); return set.call(kv, key, value); };
    await files.autosaveNow();
    kv.set = set;
    return out;
  });
  is(lists, [1], 'its autosave takes the place of the one it came from in one write: a tab closed meanwhile leaves it there once');
  // many of them (once the app has kept the one just opened: it does so after showing it, later on a slow machine)
  await page.evaluate(async (since) => {
    const { keepRecent, recentEntries } = await import('/src/ui/recent.js'), { store } = await import('/src/ui/files.js');
    while (!(await recentEntries(store.kv)).some((e) => e.name === 'Riverside Clinic' && e.time >= since)) await new Promise((r) => { setTimeout(r, 50); });
    const json = JSON.stringify(window.opencubeApp.doc.toJSON());
    for (let n = 1; n <= 12; n++) {
      const known = n === 7 ? { number: 'A-107', client: 'Lake Council' } : { number: 'Project Number', client: 'Owner' };
      await keepRecent(store.kv, { id: `many${n}`, name: `Building ${n}`, time: n * 864e5, elements: 100 + n, unsaved: n === 7, ...known }, json);
    }
  }, opening);
  await page.close();
  page = await sam.visit();
  await screenOf(page);
  is([(await page.$$('.ss-row')).length, await page.textContent('.ss-max')], [5, 'Show all 14'], 'of many projects the newest five are listed, and a button says how many there are');
  ends = await level();
  ok(ends[0] === ends[1], `with the columns still level (${ends.join(' and ')})`);
  await page.click('.ss-max');
  await page.waitForSelector('.ss-all');
  const listed = () => page.$$eval('.ss-all li:not([hidden]) b', (els) => els.map((e) => e.textContent));
  const all = await listed();
  is([all.length, all[0], all.at(-1)], [14, 'Riverside Clinic', 'Building 1'], 'which shows them all, newest first');
  const [seven, eight] = await page.$$eval('.ss-all li', (els) => [7, 8].map((n) => els.find((e) => e.textContent.includes(`Building ${n}`)).textContent));
  ok(/A-107, Lake Council.*1970.*107 elements.*Not saved to a file/.test(seven) && /1970.*108 elements.*No unsaved work/.test(eight) && !/Owner|Project Number/.test(eight),
    `with what is known of each, and nothing that was never filled in (${seven}; ${eight})`);
  await page.waitForFunction(() => document.activeElement?.type === 'search');
  await page.keyboard.type('lake 107');
  is(await listed(), ['Building 7'], 'one is found by its client and number');
  await page.fill('.dlg-search', 'nowhere');
  ok(!(await listed()).length && /No project has that/.test(await page.textContent('.ss-all')), 'and where none is, it says so');
  await page.fill('.dlg-search', '');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal-back', { state: 'detached' });
  ok((await state(page)).shown && await page.evaluate(() => document.activeElement.classList.contains('ss-max')), 'Escape closes it, back on its button');
  await page.click('.ss-max');
  await page.click('.ss-all button:has-text("Building 7")');
  await project(page);
  s = await state(page);
  ok(s.dirty && !(await page.$('.modal-back')), `one picked there opens, with its unsaved work still said to be (${s.name})`);
  // turned off
  await page.evaluate(() => { void window.opencubeApp.commands.run('startScreen'); });
  await screenOf(page);
  await page.uncheck('#ss-again');
  await page.close();
  page = await sam.visit();
  await project(page);
  ok(!(await state(page)).shown, 'with its box cleared, the next visit starts in the project');
  await page.evaluate(() => { void window.opencubeApp.commands.run('startScreen'); });
  await screenOf(page);
  ok(!(await page.isChecked('#ss-again')), 'File > Start Screen still shows it, with the box as it was left');
  ok(!sam.wrong.length, `nothing went wrong in any of it${sam.wrong.length ? `: ${sam.wrong.slice(0, 3).join(' | ')}` : ''}`);
  await sam.context.close();

  // a file dropped on it, in a narrow window
  const kim = await visitor({ size: { width: 390, height: 800 } });
  page = await kim.visit();
  await screenOf(page);
  const wide = await page.evaluate(() => { const e = document.getElementById('start-screen'); return [e.scrollWidth, e.clientWidth, [...e.querySelectorAll('button, a, input')].filter((b) => b.getBoundingClientRect().right > innerWidth).length]; });
  ok(wide[0] <= wide[1] && !wide[2], `in a narrow window nothing of it is cut off (${wide[0]} of ${wide[1]} px)`);
  await page.click(samples);
  const cards = await page.$$eval('.dialog, .dialog .ss-sample', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right].map(Math.round); }));
  ok(cards.length === 4 && cards.every(([l, r]) => l >= 0 && r <= 390) && new Set(cards.slice(1).map(String)).size === 1, `nor of the sample models, one under the other (${cards.join('; ')})`);
  await page.click('.dialog-foot .btn');
  const drop = (files) => page.evaluate((list) => {
    const dt = new DataTransfer();
    for (const [name, text] of list) dt.items.add(new File([text], name));
    const at = document.querySelector('.ss-foot');
    const told = !at.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    const marked = document.getElementById('start-screen').classList.contains('drop');
    at.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    return { told, marked };
  }, files);
  await drop([['a.ifc', ''], ['b.ifc', '']]);
  await page.waitForSelector('.toast');
  ok(/one file at a time/.test(await page.textContent('.toast')) && (await state(page)).shown, 'two files dropped at once are refused, with why');
  const seen = await drop([['Hill School.ifc', file]]);
  await project(page);
  s = await state(page);
  ok(seen.told && seen.marked && s.name === 'Hill School' && !s.user, `a project file dropped on it opens, with no name given (${s.name})`);
  ok(!kim.wrong.length, `and nothing went wrong${kim.wrong.length ? `: ${kim.wrong.slice(0, 3).join(' | ')}` : ''}`);
  await kim.context.close();

  // a large screen
  const ada = await visitor({ size: { width: 1920, height: 1080 } });
  page = await ada.visit();
  await screenOf(page);
  /** How the page fills its window: what is out of sight below and beside, and how much is left empty at each side and at the foot. */
  const filled = () => page.evaluate(() => {
    const e = document.getElementById('start-screen'), m = e.querySelector('.ss-main').getBoundingClientRect(), f = e.querySelector('.ss-foot').getBoundingClientRect();
    return { below: e.scrollHeight - e.clientHeight, beside: e.scrollWidth - e.clientWidth, side: Math.round((innerWidth - m.width) / 2), foot: Math.round(innerHeight - f.bottom) };
  });
  const fits = (f, side) => f.below <= 0 && f.beside <= 0 && f.side <= side && f.foot >= 0 && f.foot < 40;
  let full = await filled();
  ok(fits(full, 100), `on a large screen a first visit fills the window, and all of it is in sight (${JSON.stringify(full)})`);
  is(await page.$$eval('.ss-gallery .ss-sample b', (els) => els.map((e) => e.textContent)), ['Office', 'Clinic', 'Hospital'], 'with the sample models on it, each to open at once');
  const pair = await page.$$eval('.ss-hero button', (els) => els.map((e) => [e.offsetWidth, e.offsetHeight].join(' ')));
  ok(pair.length === 2 && pair[0] === pair[1], `and the tour and the sample models still have buttons of one size (${pair.join(', ')})`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForFunction(() => document.querySelector('.ss-gallery').hidden);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForSelector('.ss-gallery .ss-sample');
  ok(true, 'they go as the window gets smaller, and are back as it grows');
  await page.click('.ss-gallery [data-do="starter:sample"]');
  await project(page);
  // (taken by itself, a moment after the project is left alone)
  /** Wait for the open project to have a picture, or for that of project `gone` to be no more: whether it came to be in time. */
  const within = (ms, gone) => page.evaluate(async ([limit, other]) => {
    const [{ pictureOf }, { projectId }] = [await import('/src/ui/pictures.js'), await import('/src/ui/recent.js')], { store, doc } = window.opencubeApp;
    const id = other ?? projectId(doc), end = Date.now() + limit;
    while (!!(await pictureOf(store.kv, id)) === !!other) { if (Date.now() > end) return false; await new Promise((then) => { setTimeout(then, 100); }); }
    return true;
  }, [ms, gone]);
  ok(await within(60000), 'a project opened has its picture taken by itself');
  await rename(page, 'Hill School');
  await page.evaluate(async () => {
    const { keepRecent, projectId } = await import('/src/ui/recent.js'), { keepPicture, pictureOf } = await import('/src/ui/pictures.js');
    const { store, doc } = window.opencubeApp, json = JSON.stringify(doc.toJSON()), taken = await pictureOf(store.kv, projectId(doc));
    for (let n = 1; n <= 3; n++) {
      await keepRecent(store.kv, { id: `ada${n}`, name: `Building ${n}`, time: n * 864e5, elements: 100 + n, unsaved: n === 2 }, json);
      if (n !== 2) await keepPicture(store.kv, `ada${n}`, taken);
    }
    await keepPicture(store.kv, 'gone', taken);
  });
  await page.close();
  page = await ada.visit();
  await screenOf(page);
  await page.waitForSelector('.ss-on > .ss-shot.there img');
  const drawn = await page.evaluate(async () => {
    const img = document.querySelector('.ss-on > .ss-shot img');
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const { data } = g.getImageData(0, 0, c.width, c.height), colours = new Set();
    let there = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) { there++; colours.add(`${data[i] >> 5} ${data[i + 1] >> 5} ${data[i + 2] >> 5}`); }
    return { size: [c.width, c.height], part: Math.round((there / (c.width * c.height)) * 100), colours: colours.size, corner: data[3] };
  });
  ok(drawn.size.join() === '960,600' && drawn.part > 15 && drawn.part < 90 && drawn.colours > 12 && drawn.corner === 0, `the project to go on with is shown by its model, on nothing (${JSON.stringify(drawn)})`);
  await page.waitForFunction(() => document.querySelectorAll('.ss-row .ss-shot.there').length === 2);
  is(await page.$$eval('.ss-row', (els) => els.map((e) => [e.querySelector('b').textContent, e.querySelector('.ss-shot img') ? 'picture' : e.querySelector('.ss-shot svg') ? 'cube' : 'nothing'])),
    [['Building 3', 'picture'], ['Building 2', 'cube'], ['Building 1', 'picture']], 'the others by theirs, or by an open cube where there is none');
  full = await filled();
  ok(fits(full, 100) && (await page.$$('.ss-gallery .ss-sample')).length === 3, `with few projects the sample models fill the rest (${JSON.stringify(full)})`);
  ends = await level();
  ok(ends[0] === ends[1], `and the columns end level (${ends.join(' and ')})`);
  ok(await within(20000, 'gone'), 'the picture of a project that is not kept is let go');
  await page.evaluate(async () => {
    const { keepRecent } = await import('/src/ui/recent.js'), { store } = window.opencubeApp;
    for (let n = 4; n <= 24; n++) await keepRecent(store.kv, { id: `ada${n}`, name: `Building ${n}`, time: n * 864e5, elements: 100 + n, unsaved: n % 2 === 0 }, '{}');
  });
  await page.close();
  page = await ada.visit();
  await screenOf(page);
  const many = [];
  for (const [width, height, want, across] of [[1920, 1080, 8, 4], [2560, 1440, 10, 5], [3440, 1440, 12, 6], [3840, 2160, 18, 6], [1600, 820, 4, 4], [1440, 900, 5, 1]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction((n) => document.querySelectorAll('.ss-row').length === n, want, { timeout: 5000 }).catch(() => {});
    const tops = await page.$$eval('.ss-row', (els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    // (parts of a card that reach out of it)
    const over = await page.$$eval('.ss-row > *, .ss-row .ss-pill', (els) => els.filter((e) => {
      const r = e.getBoundingClientRect(), c = e.closest('.ss-row').getBoundingClientRect();
      return r.right > c.right + 1 || r.bottom > c.bottom + 1;
    }).length);
    const f = await filled(), bottoms = await level();
    const good = tops.length === want && tops.filter((t) => t === tops[0]).length === across && !over && bottoms[0] === bottoms[1]
      && f.beside <= 0 && (across === 1 || (f.below <= 1 && f.side <= width * 0.09));
    if (!good) many.push(`${width} x ${height}: ${JSON.stringify({ tops, over, bottoms, ...f })}`);
  }
  is(many, [], 'with many projects, a larger window lists more of them, as cards in rows with nothing cut off, and a laptop its five');
  ok(!ada.wrong.length, `and nothing went wrong${ada.wrong.length ? `: ${ada.wrong.slice(0, 3).join(' | ')}` : ''}`);
  await ada.context.close();

  // the sample models elsewhere, and in an edition that has one alone, or none
  const lee = await visitor();
  page = await lee.visit('?nostart');
  await project(page);
  await rename(page, 'Mine');
  await page.click('#file-btn');
  await page.click('[role=menu] [role=menuitem]:has-text("Open Sample Model")');
  await page.click('.dialog [data-do="starter:sample"]');
  await page.waitForSelector('.dialog:has-text("unsaved changes")');
  ok((await state(page)).name === 'Mine', 'File > Open Sample Model asks about unsaved changes before it opens one');
  await page.click('.dialog-foot .btn.primary');
  await page.waitForFunction(() => window.opencubeApp.doc.info.name !== 'Mine');
  const offers = await page.evaluate(async () => {
    const panel = document.createElement('div'), { files } = window.opencubeApp;
    await files.renderStart(panel);
    panel.querySelector('[data-a=sample]').click();
    return [...document.querySelectorAll('.dialog .ss-sample')].length;
  });
  is(offers, 3, 'the panel shown with no view open offers them too');
  ok(!lee.wrong.length, `and nothing went wrong${lee.wrong.length ? `: ${lee.wrong.slice(0, 3).join(' | ')}` : ''}`);
  await lee.context.close();
  const without = (...ids) => ({ edit: (m) => { m.plugins = m.plugins.filter((id) => !ids.includes(id)); } });
  const one = await visitor(without('sample-healthcare'));
  page = await one.visit();
  await screenOf(page);
  await page.click(samples);
  await project(page);
  ok(!(await page.$('.modal-back')), `with one sample model alone, its button opens it at once (${(await state(page)).name})`);
  await one.context.close();
  const none = await visitor(without('sample-healthcare', 'sample-project'));
  page = await none.visit();
  await screenOf(page);
  ok(!(await page.$(samples)) && (await page.$('[data-do=tour]')) && !/finished/.test(await page.textContent('.ss-hero')), 'and with none, the tour is what it offers, and says nothing of them');
  await none.context.close();

  // where it is off
  const quick = await visitor();
  page = await quick.visit('?nostart');
  await project(page);
  ok(!(await state(page)).shown && !(await page.$('.modal-back')), '?nostart opens a project at once');
  await quick.context.close();
  const own = await visitor({ edit: (m) => { m.kernel.startScreen = false; } });
  page = await own.visit();
  await project(page);
  ok(!(await state(page)).shown && (await page.textContent('.wl h2')) === 'Welcome to openCUBE BIM', 'an edition that leaves it out opens a project at once, and asks for a name');
  await own.context.close();
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
