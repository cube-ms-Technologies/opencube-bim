// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Shortcuts of one's own (src/kernel/keymap.ts, src/ui/shortcutsUI.ts): node tests/shortcuts.mjs
//
//   keys      which can be a shortcut, how a key pressed is written, and what a file of them may bring
//   the list  a shortcut changed, added, taken from another command, removed and put back, all from the keyboard
//   in use    the new key runs the command, the old one does not, and tips and menus name the new one
//   kinds     two letters and one letter keep choices of their own; a plugin's command takes a key as any other does
//   a file    the shortcuts, or with the interface's settings, exported, imported in another browser, and refused when
//             it is something else
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
import fs from 'node:fs';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { pageCoverage, skip } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const is = (got, want, m) => { const g = JSON.stringify(got), w = JSON.stringify(want); ok(g === w, `${m} (${g}${g === w ? '' : `, not ${w}`})`); };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());
const wrong = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  await context.route((url) => !url.href.startsWith(base), (route) => route.abort());
  const page = await context.newPage();
  page.on('pageerror', (e) => wrong.push(String(e)));
  const load = async () => {
    await page.goto(`${base}/index.html?nostart`);
    await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => { document.querySelectorAll('.modal-back, .wn, .toast').forEach((t) => { t.remove(); }); });
  };
  await load();

  // ---------------------------------------------------------------- keys
  const K = await page.evaluate(async () => {
    const m = await import('/src/kernel/keymap.js');
    const press = (key, code, mods = '') => m.chordOf({ key, code, ctrlKey: mods.includes('c'), metaKey: mods.includes('m'), altKey: mods.includes('a'), shiftKey: mods.includes('s') });
    const C = window.opencubeApp.commands;
    const pairs = C.all().flatMap((c) => C.defaultKeysOf(c.id, 'pairs').map((k) => [k, c.id]));
    return {
      kinds: ['WA', 'EOD', '3D', 'W', 'F8', 'Ctrl+Shift+E', 'Alt+K', 'Shift+F3', 'wa', 'Ctrl+Alt+E', 'Ctrl+', 'Shift+W', ''].map(m.kindOf),
      pressed: [press('s', 'KeyS', 'c'), press('s', 'KeyS', 'm'), press('E', 'KeyE', 'cs'), press('∑', 'KeyW', 'a'), press('!', 'Digit1', 'cs'), press('я', 'KeyZ', 'c'), press('z', 'KeyW', 'c'), press('F8', 'F8'), press('€', 'KeyE', 'ca'), press('w', 'KeyW'), press('Control', 'ControlLeft', 'c')],
      refused: ['Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'F11', 'Alt+F4', 'Ctrl+K', 'F2', 'nonsense'].map((k) => !!m.refusal(k)),
      free: ['WA', 'F8', 'Ctrl+S', 'Ctrl+R'].map(m.refusal),
      read: m.readShortcuts({ pairs: { wall: ['XW', 'Ctrl+W', 5, 'XWA'], door: ['XW'], window: [], roof: 'QQ' }, chords: { wall: ['Ctrl+T', 'F9'] }, other: { wall: ['ZZ'] } }),
      bad: [null, 7, 'x', [], { pairs: [] }, { pairs: null }, JSON.parse('{"pairs":{"__proto__":["QQ"]}}')].map((x) => JSON.stringify(m.readShortcuts(x).shortcuts)),
      hidden: pairs.filter(([a, i]) => pairs.some(([b, j]) => i !== j && b.startsWith(a) && b !== a)).map(([k]) => k),
    };
  });
  is(K.kinds, ['pairs', 'pairs', 'pairs', 'single', 'chords', 'chords', 'chords', 'chords', null, null, null, null, null], 'what is a shortcut, and of which kind');
  is(K.pressed, ['Ctrl+S', 'Ctrl+S', 'Ctrl+Shift+E', 'Alt+W', 'Ctrl+Shift+1', 'Ctrl+Z', 'Ctrl+Z', 'F8', '', '', ''], 'a key pressed is written the same on a Mac, with Shift, and in other layouts and alphabets');
  ok(K.refused.every(Boolean), 'the keys a browser keeps, the app\'s fixed ones and nonsense are refused');
  is(K.free, ['', '', '', ''], 'the others are not');
  is(K.read, { shortcuts: { pairs: { wall: ['XW'], window: [] }, chords: { wall: ['F9'] } }, left: 6 }, 'what is read keeps only the keys that can be used, each for one command');
  is(K.bad, Array(7).fill('{}'), 'and nothing of what is no list of shortcuts');
  is(K.hidden, [], 'no shortcut the app comes with begins another, which could then never be typed');

  // ---------------------------------------------------------------- the list
  const run = (id) => page.evaluate((c) => { void window.opencubeApp.commands.run(c); }, id);
  const keys = (id) => page.evaluate(async (c) => (await import('/src/ui/controls.js')).keysOf(c), id);
  const open = async () => { await run('shortcuts'); await page.waitForSelector('.sc-list'); await page.waitForTimeout(80); };
  const close = async () => { await page.keyboard.press('Escape'); await page.waitForSelector('.modal-back', { state: 'detached' }); };
  const said = () => page.textContent('.sc-said');
  const note = () => page.textContent('.sc-note');
  const at = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent);
  const ask = async (id, key = '') => { await page.fill('.sc-find', id); await page.focus(`tr[data-cmd="${id}"] [data-key="${key}"]`); await page.keyboard.press('Enter'); };
  await open();
  ok(await page.$$eval('.sc-list tbody tr', (r) => r.length > 60 && r.every((x) => x.querySelector('.sc-key:not(.sc-add)'))), 'the list starts with the commands that have a shortcut');
  await ask('wall', 'WA');
  is(await at(), 'New shortcut for Wall', 'Enter on a shortcut asks for another, and the field has the focus');
  await page.keyboard.type('x');
  ok(await page.isDisabled('.sc-ask .primary'), 'one letter is not enough where two are typed');
  await page.keyboard.type('w');
  await page.keyboard.press('Enter');
  is([await said(), await keys('wall')], ['XW runs Wall.', ['XW']], 'two letters and Enter: it is changed');
  ok(await page.isVisible('.sc-list'), 'and the list stays open');
  await ask('wall');
  await page.keyboard.press('Control+Shift+KeyE');
  await page.keyboard.press('Enter');
  is(await keys('wall'), ['XW', 'Ctrl+Shift+E'], 'one more, held with Ctrl');
  await ask('wall');
  await page.keyboard.type('f8');
  is(await page.inputValue('.sc-field'), 'F', 'the letters F and 8 are not taken for the key F8');
  await page.keyboard.press('F11');
  ok(/belongs to the browser/.test(await note()) && await page.isDisabled('.sc-ask .primary'), `a key the browser keeps is refused, with why (${await note()})`);
  await page.keyboard.press('F5');
  ok(/loads the page again/.test(await note()) && await page.isEnabled('.sc-ask .primary'), 'one it uses is allowed, and it says what the browser does with it');
  await page.keyboard.press('Escape');
  ok(await page.isVisible('.sc-list') && !(await page.$('.sc-ask')), 'Escape leaves the field, not the list');
  is(await keys('wall'), ['XW', 'Ctrl+Shift+E'], 'and changes nothing');
  await ask('window', 'WN');
  await page.keyboard.type('dr');
  ok(/DR runs Door/.test(await note()) && await page.textContent('.sc-ask .primary') === 'Use it here', `a key that is taken says whose it is (${await note()})`);
  await page.keyboard.press('Enter');
  is([await keys('window'), await keys('door'), await said()], [['DR'], [], 'DR runs Window. Door has no shortcut now.'], 'and is taken when asked');
  await ask('window', 'DR');
  await page.keyboard.type('vo');
  ok(/Graphic Override: Layer would lose/.test(await note()), `letters that begin another shortcut say so (${await note()})`);
  await page.keyboard.press('Escape');
  await page.focus('tr[data-cmd=window] .sc-reset');
  await page.keyboard.press('Enter');
  is([await keys('window'), await keys('door')], [['WN'], ['DR']], 'Reset gives both commands their own again');
  await ask('door', 'DR');
  await page.click('.sc-ask .btn:has-text("Remove")');
  is(await keys('door'), [], 'Remove leaves a command with none');
  await page.fill('.sc-find', '');
  await page.check('.sc-top input[type=checkbox]');
  is(await page.$$eval('.sc-list tbody tr', (r) => r.map((x) => x.dataset.cmd)), ['door', 'wall'], 'Only my changes lists them');
  await close();

  // ---------------------------------------------------------------- in use
  const tool = () => page.evaluate(() => window.opencubeApp.tool?.name);
  const style = (s) => page.evaluate(async (k) => { (await import('/src/ui/controls.js')).setKeyStyle(k); }, s);
  const stop = () => page.evaluate(() => { document.activeElement?.blur(); const i = document.querySelector('#cmdline input'); if (i) i.value = ''; window.opencubeApp.ui.keyBuf = ''; window.opencubeApp.ui.setTool(null); });
  const typed = async (text) => { await stop(); await page.keyboard.type(text); await page.waitForTimeout(100); return tool(); };
  await stop();
  await page.keyboard.type('xw');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  is(await tool(), 'wall', 'typed, XW and Enter start a wall');
  await style('pairs');
  is([await typed('xw'), await typed('wa')], ['wall', 'select'], 'two letters: XW starts a wall, and WA no longer does');
  await stop();
  await page.keyboard.press('Control+Shift+KeyE');
  await page.waitForTimeout(100);
  is(await tool(), 'wall', 'and so does Ctrl+Shift+E');
  await stop();
  ok(/XW, Ctrl\+Shift\+E/.test(await page.$eval('#ribbon [data-cmd=wall]', (b) => b.title)), 'the ribbon\'s tip names them');
  await stop();
  await page.evaluate(async () => { const m = await import('/src/ui/controls.js'); m.setKeys('units', 'pairs', ['QU']); });
  await page.click('#file-btn');
  is(await page.$$eval('.menu .mi', (els) => els.filter((e) => /^Units/.test(e.textContent)).map((e) => e.querySelector('kbd')?.textContent)), ['QU'], 'and a menu names the new one');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await stop();
  // undo, given another key
  await page.evaluate(async () => { const m = await import('/src/ui/controls.js'); m.setKeys('undo', 'chords', ['Ctrl+U']); });
  await page.evaluate(() => { const a = window.opencubeApp; a.doc.run('Rename', () => a.doc.patch('views', a.ui.activeView.id, { name: 'Renamed' })); });
  const undone = () => page.evaluate(() => window.opencubeApp.doc.redoStack.length);
  await page.keyboard.press('Control+KeyZ');
  const z = await undone();
  await page.keyboard.press('Control+KeyU');
  is([z, await undone()], [0, 1], 'Undo moved to Ctrl+U: Ctrl+Z undoes nothing, Ctrl+U does');

  // ---------------------------------------------------------------- kinds
  await style('single');
  is([await typed('w'), await keys('wall')], ['wall', ['W', 'Ctrl+Shift+E']], 'one letter: W starts a wall as it did, and the key with Ctrl stays');
  await stop();
  await page.evaluate(() => { window.opencubeApp.commands.register('testKiosk', { label: 'testKiosk', keys: ['KI'], plugin: 'test', run: () => { window.kiosks = (window.kiosks ?? 0) + 1; } }); });
  await open();
  await ask('testKiosk');
  await page.keyboard.type('wj');
  is(await page.inputValue('.sc-field'), 'J', 'it asks for one letter');
  await page.keyboard.press('Enter');
  await close();
  await typed('j');
  is(await page.evaluate(() => window.kiosks), 1, 'a plugin\'s command runs from the letter given to it');
  await style('pairs');
  is([await keys('testKiosk'), await keys('wall')], [['KI'], ['XW', 'Ctrl+Shift+E']], 'and two letters are as they were chosen');
  await load();
  is(await keys('wall'), ['XW', 'Ctrl+Shift+E'], 'loading the page again keeps them');

  // ---------------------------------------------------------------- a file
  await open();
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('.dialog-foot .btn:has-text("Export")')]);
  const text = fs.readFileSync(await file.path(), 'utf8'), out = JSON.parse(text);
  ok(file.suggestedFilename() === 'keyboard-shortcuts.json' && out.format === 'interface-settings' && !out.preferences && out.shortcuts.pairs.wall[0] === 'XW' && out.shortcuts.single.testKiosk[0] === 'J', 'Export writes them all, of every kind');
  await page.click('.dialog-foot .btn:has-text("Reset All")');
  await page.click('.dialog:has-text("Reset All Shortcuts") .btn.primary');
  await page.waitForTimeout(100);
  is([await keys('wall'), await keys('door'), await keys('undo')], [['WA'], ['DR'], ['Ctrl+Z']], 'Reset All puts every one back');
  const give = async (name, body) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.dialog-foot .btn:has-text("Import")')]);
    await chooser.setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(body) });
    await page.waitForTimeout(200);
  };
  await give('other.json', '{"pairs":{"wall":["QQ"]}}');
  is(await keys('wall'), ['WA'], 'a file that is not of shortcuts changes nothing');
  await give('keys.json', text);
  is([await keys('wall'), await said()], [['XW', 'Ctrl+Shift+E'], 'Imported shortcuts for 5 commands.'], 'Import brings them back');
  await close();

  // ---------------------------------------------------------------- with the interface's settings
  const state = (p) => p.evaluate(() => { const a = window.opencubeApp, q = a.prefs; return [a.ribbon.layout, document.documentElement.dataset.theme, q.mouse, !!q.oneLetter, q.cmdline, a.cmdline.on, a.snaps.mid, q.selPinned ?? null, q.shortcuts?.pairs?.wall ?? null]; });
  await page.evaluate(async () => {
    const m = await import('/src/ui/controls.js'), t = await import('/src/ui/theme.js'), a = window.opencubeApp;
    a.prefs.setUp = true; a.prefs.user = 'Asha';
    a.ribbon.setLayout('palette'); t.applyTheme('dark'); m.setMouseStyle('orbit'); m.setKeyStyle('single'); m.setCommandLine(false);
    a.snaps.mid = false; a.prefs.snaps = a.snaps; a.prefs.selPinned = false;
  });
  const mine = await state(page);
  is(mine, ['palette', 'dark', 'orbit', true, false, false, false, false, ['XW']], 'an interface set up');
  await run('setupUI');
  await page.waitForSelector('.dialog .su');
  const [all] = await Promise.all([page.waitForEvent('download'), page.click('.dialog-foot .btn:has-text("Export")')]);
  const whole = fs.readFileSync(await all.path(), 'utf8');
  ok(all.suggestedFilename() === 'interface-settings.json' && !/Asha|clientId/.test(whole), 'Set Up the Interface exports it, without who the user is');

  const other = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  await other.route((url) => !url.href.startsWith(base), (route) => route.abort());
  const there = await other.newPage();
  there.on('pageerror', (e) => wrong.push(String(e)));
  await there.goto(`${base}/index.html`);
  await there.click('[data-do=new]', { timeout: 60000 });
  await there.click('.dialog-foot .primary');
  await there.waitForSelector('.dialog .su', { timeout: 60000 });
  const bring = async (body) => {
    const [chooser] = await Promise.all([there.waitForEvent('filechooser'), there.click('.dialog-foot .btn:has-text("Import")')]);
    await chooser.setFiles({ name: 'interface-settings.json', mimeType: 'application/json', buffer: Buffer.from(body) });
    await there.waitForTimeout(300);
  };
  await bring(whole);
  is(await there.$$eval('.su input[type=radio]:checked', (els) => els.map((e) => e.value)), ['palette', 'dark', 'hidden', 'orbit', 'single'], 'a first project in another browser imports it, and the questions show it');
  await there.click('[data-do=setup]');
  await there.goto(`${base}/index.html?nostart`);
  await there.waitForFunction(() => window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  is(await state(there), mine, 'and the next visit has it all, the shortcuts too');
  await there.evaluate(() => { void window.opencubeApp.commands.run('setupUI'); });
  await there.waitForSelector('.dialog .su');
  await bring('{"format":"interface-settings","version":2,"preferences":{"theme":"light"}}');
  is(await state(there), mine, 'a file of a newer version changes nothing');
  await bring('{"format":"interface-settings","version":1,"preferences":{"theme":"light","uiMode":"<b>","user":"X","mouse":5,"snaps":{"end":"no"},"__proto__":{"a":1}}}');
  is([await state(there), await there.evaluate(() => window.opencubeApp.prefs.user ?? null)], [['full', 'light', null, false, true, true, true, null, ['XW']], null], 'only what a setting can be is taken; the rest is as the app comes, and shortcuts it does not name stay');
  is(wrong, [], 'nothing went wrong in the page');
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
