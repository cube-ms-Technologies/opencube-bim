// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The keyboard and the dialogs, in a browser: node tests/ui_keys.mjs
//
// The app is served from this folder (serve.py) and opened in headless Chromium:
//   - the typefaces load from the app itself, with every request outside it refused
//   - a button focused from the keyboard is pressed by Enter (not the last command run again), and
//     Delete with it focused deletes nothing that is selected; Delete on a tab closes that tab
//   - with a menu open, the arrows do not move the selected elements
//   - a dialog is one (role, modal, named by its title); Escape in a field that keeps its keys closes it;
//     one Escape closes one of two dialogs, and a confirm closed so says Cancel; an Escape that a field or
//     a drawing in the dialog uses itself (a find box with text, a sketch going on) leaves it open; Enter
//     after typing a material's transparency keeps it
//   - the same command twice before its dialog shows opens one dialog
//   - a menu works from the keyboard, and so do the Project Explorer (a tree), the ribbon's tabs and a frame's tabs
//   - two tabs keep an autosave each; a tab with unsaved work asks before it is closed, one with none does not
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
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } }); // (tabs of one browser)
  const page = await context.newPage();
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { for (const d of [...document.querySelectorAll('.modal-back')]) d.remove(); document.querySelectorAll('.wn-toast, .toast').forEach((t) => { t.remove(); }); });
  const titles = () => page.evaluate(() => [...document.querySelectorAll('.dialog .dialog-head span')].map((s) => s.textContent));
  const closeAll = () => page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); });

  // ------------------------------------------------------------------ the fonts, from this app
  // (every request outside it is refused here: the typefaces load all the same)
  const fonts = await page.evaluate(async () => {
    const dm = await document.fonts.load('600 14px "DM Sans"'), ss = await document.fonts.load('400 14px "Source Sans 3"');
    return { dm: dm.filter((f) => f.status === 'loaded').length, ss: ss.filter((f) => f.status === 'loaded').length, outside: performance.getEntriesByType('resource').map((r) => r.name).filter((u) => !u.startsWith(location.origin)) };
  });
  ok(fonts.dm > 0 && fonts.ss > 0 && !fonts.outside.length, `the two typefaces load from the app itself (DM Sans ${fonts.dm}, Source Sans 3 ${fonts.ss}), and the page asks for nothing outside it (${fonts.outside.join(', ') || 'nothing'})`);

  // ------------------------------------------------------------------ a button focused from the keyboard
  await page.evaluate(() => { window.opencubeApp.ui.lastCommand = 'about'; });
  await page.keyboard.press('Shift'); // (the keyboard is what is in use)
  await page.focus('#help-btn');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const opened = await titles();
  ok(opened.some((t) => /Keyboard Shortcuts/i.test(t)) && !opened.some((t) => /^About/.test(t)), `Enter on a button focused from the keyboard presses it, not the last command (${opened.join(', ') || 'nothing'})`);
  await closeAll();
  const wallId = await page.evaluate(() => window.opencubeApp.doc.byCat('wall')[0]?.id);
  await page.evaluate((id) => window.opencubeApp.ui.setSelection([id]), wallId);
  await page.focus('#help-btn');
  await page.keyboard.press('Delete');
  await page.waitForTimeout(200);
  ok(await page.evaluate((id) => !!window.opencubeApp.doc.el(id), wallId), 'Delete with a button focused from the keyboard deletes nothing that is selected');
  await closeAll();

  // ------------------------------------------------------------------ the arrows with a menu open
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.evaluate((id) => window.opencubeApp.ui.setSelection([id]), wallId);
  const before = await page.evaluate((id) => JSON.stringify(window.opencubeApp.doc.el(id).a), wallId);
  await page.click('#file-btn');
  await page.waitForTimeout(200);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  const after = await page.evaluate((id) => JSON.stringify(window.opencubeApp.doc.el(id).a), wallId);
  ok(before === after, `with a menu open, the arrows do not move the selected wall (${before} -> ${after})`);
  await page.keyboard.press('Escape');

  // ------------------------------------------------------------------ a menu from the keyboard
  await page.keyboard.press('Shift');
  await page.focus('#file-btn');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const inMenu = await page.evaluate(() => ({ role: document.activeElement?.getAttribute('role'), text: document.activeElement?.textContent?.trim().slice(0, 30), items: document.querySelectorAll('[role=menu] [role=menuitem]').length }));
  await page.keyboard.press('ArrowDown');
  const next = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 30));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const back = await page.evaluate(() => document.activeElement?.id);
  ok(inMenu.role === 'menuitem' && inMenu.items > 3 && next && next !== inMenu.text && back === 'file-btn', `a menu opened from the keyboard: its first item takes the focus ("${inMenu.text}"), Down moves on ("${next}"), Escape gives the focus back (${back})`);

  // ------------------------------------------------------------------ the Project Explorer from the keyboard
  const tree = await page.evaluate(() => ({ role: document.querySelector('.tree')?.getAttribute('role'), items: document.querySelectorAll('.tree [role=treeitem]').length, inTab: document.querySelectorAll('.tree [role=treeitem][tabindex="0"]').length }));
  await page.keyboard.press('Shift');
  await page.focus('.tree [role=treeitem][tabindex="0"]');
  await page.keyboard.press('Home');
  const top = await page.evaluate(() => ({ text: document.activeElement?.textContent?.trim().slice(0, 30), expanded: document.activeElement?.getAttribute('aria-expanded') }));
  await page.keyboard.press(top.expanded === 'true' ? 'ArrowLeft' : 'ArrowRight');
  const toggled = await page.evaluate(() => document.activeElement?.getAttribute('aria-expanded'));
  await page.keyboard.press(toggled === 'true' ? 'ArrowLeft' : 'ArrowRight');
  await page.keyboard.press('ArrowDown');
  const t1 = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 30));
  ok(tree.role === 'tree' && tree.items > 5 && tree.inTab === 1 && top.expanded != null && toggled !== top.expanded && t1 && t1 !== top.text,
    `the Project Explorer is a tree (${tree.items} items, one in the Tab order): Home goes to "${top.text}", Left and Right fold and open it (${top.expanded} -> ${toggled}), Down moves on ("${t1}")`);
  // Enter on a view opens it
  const viewNode = await page.evaluate(() => { const n = [...document.querySelectorAll('.tree [role=treeitem]')].find((x) => !x.hasAttribute('aria-expanded') && x.getClientRects().length && !x.classList.contains('active')); if (n) { n.setAttribute('data-test', 'v'); } return n?.textContent?.trim().slice(0, 30); });
  const viewBefore = await page.evaluate(() => window.opencubeApp.ui.activeView?.id);
  if (viewNode) { await page.focus('[data-test=v]'); await page.keyboard.press('Enter'); await page.waitForTimeout(500); }
  const viewAfter = await page.evaluate(() => window.opencubeApp.ui.activeView?.id);
  ok(viewNode && viewAfter && viewAfter !== viewBefore, `Enter on a view in the tree opens it ("${viewNode}")`);

  // ------------------------------------------------------------------ the ribbon's tabs from the keyboard
  const rib = await page.evaluate(() => {
    const list = document.querySelector('.rtab-list');
    const tabs = [...list.querySelectorAll('[role=tab]')];
    const sel = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
    const panel = document.getElementById(sel?.getAttribute('aria-controls'));
    return { role: list.getAttribute('role'), kids: [...new Set([...list.children].map((c) => c.getAttribute('role')))], tabs: tabs.length, inTab: tabs.filter((t) => t.tabIndex === 0).length, sel: sel?.textContent, panel: panel?.getAttribute('role'), labelled: !!sel && panel?.getAttribute('aria-labelledby') === sel.id };
  });
  await page.keyboard.press('Shift');
  await page.focus('.rtab-list [role=tab][tabindex="0"]');
  await page.keyboard.press('ArrowRight');
  const onNext = await page.evaluate(() => ({ text: document.activeElement?.textContent, selected: document.activeElement?.getAttribute('aria-selected') }));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const openedTab = await page.evaluate(() => ({ text: document.activeElement?.textContent, role: document.activeElement?.getAttribute('role'), selected: document.activeElement?.getAttribute('aria-selected'), labelled: document.getElementById('ribbon')?.getAttribute('aria-labelledby') === document.activeElement?.id }));
  await page.keyboard.press('End');
  const atEnd = await page.evaluate(() => { const tabs = [...document.querySelectorAll('.rtab-list [role=tab]')]; return document.activeElement === tabs[tabs.length - 1]; });
  ok(rib.role === 'tablist' && rib.kids.every((r) => r === 'tab' || r === 'none') && rib.tabs > 3 && rib.inTab === 1 && rib.panel === 'tabpanel' && rib.labelled
    && onNext.text !== rib.sel && onNext.selected === 'false' && openedTab.role === 'tab' && openedTab.text === onNext.text && openedTab.selected === 'true' && openedTab.labelled && atEnd,
    `the ribbon's tabs are a tab list (${rib.tabs} tabs, one in the Tab order, the ribbon their panel): Right moves to "${onNext.text}", Enter opens it and keeps the focus, End goes to the last`);

  // ------------------------------------------------------------------ a frame's tabs from the keyboard
  // (a second view opens beside the first, in the same frame: the arrows move along their tabs, Enter opens one)
  const second = await page.evaluate(() => {
    const ui = window.opencubeApp.ui, at = ui.activeView.id;
    const views = [...window.opencubeApp.doc.c.views.values()];
    const other = views.find((v) => v.id !== at && v.kind === '3d') || views.find((v) => v.id !== at);
    ui.openView(other.id);
    return { at, other: other.id };
  });
  await page.waitForTimeout(300);
  const strip = await page.evaluate((s) => {
    const tab = document.querySelector(`.lf-tab[data-item="v:${s.other}"]`);
    const list = tab?.closest('[role=tablist]');
    return { name: list?.getAttribute('aria-label'), tabs: list ? [...list.querySelectorAll('[role=tab]')].map((t) => [t.dataset.item, t.tabIndex]) : [] };
  }, second);
  await page.focus(`.lf-tab[data-item="v:${second.other}"]`);
  await page.keyboard.press(strip.tabs[0]?.[0] === `v:${second.other}` ? 'ArrowRight' : 'ArrowLeft');
  const moved = await page.evaluate(() => document.activeElement?.dataset?.item);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const frameOpened = await page.evaluate(() => ({ active: window.opencubeApp.ui.activeView.id, focus: document.activeElement?.dataset?.item, selected: document.activeElement?.getAttribute('aria-selected') }));
  ok(strip.name && strip.tabs.length >= 2 && strip.tabs.filter(([, t]) => t === 0).length === 1 && moved === `v:${second.at}` && frameOpened.active === second.at
    && frameOpened.focus === `v:${second.at}` && frameOpened.selected === 'true',
  `a frame's tabs are a named tab list ("${strip.name}", ${strip.tabs.length} tabs, one in the Tab order): an arrow moves to the other view's tab, Enter opens that view and keeps the focus on its tab`);

  // Delete closes the tab focused from the keyboard, and deletes nothing in the model; the tab in front stays, and the focus stays on the tabs
  await page.evaluate((id) => window.opencubeApp.ui.setSelection([id]), wallId);
  await page.focus(`.lf-tab[data-item="v:${second.at}"]`);
  await page.keyboard.press(strip.tabs[0]?.[0] === `v:${second.other}` ? 'ArrowLeft' : 'ArrowRight');
  const toClose = await page.evaluate(() => document.activeElement?.dataset?.item);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(300);
  const closed = await page.evaluate((id) => ({ wall: !!window.opencubeApp.doc.el(id) && window.opencubeApp.selection.has(id), open: window.opencubeApp.ui.win.isOpen(document.activeElement?.dataset?.item), views: [...window.opencubeApp.ui.controllers.keys()], active: window.opencubeApp.ui.activeView.id, focus: document.activeElement?.dataset?.item }), wallId);
  ok(toClose === `v:${second.other}` && !closed.views.includes(second.other) && closed.active === second.at && closed.open && closed.focus?.startsWith('v:') && closed.wall,
    `Delete on a tab closes it (${toClose}), leaves the one in front (${closed.active}) and the model as they were, and the focus on a tab (${closed.focus})`);

  // ------------------------------------------------------------------ dialogs
  await page.evaluate(() => {
    window.opencubeApp.dialogs.modal({ title: 'Field Test', build: (b) => { const inp = document.createElement('input'); inp.id = 'kept-keys'; inp.onkeydown = (e) => e.stopPropagation(); b.append(inp); } });
  });
  await page.waitForTimeout(100);
  const shape = await page.evaluate(() => { const d = document.querySelector('.dialog'); const id = d?.getAttribute('aria-labelledby'); return { role: d?.getAttribute('role'), modal: d?.getAttribute('aria-modal'), name: id && document.getElementById(id)?.textContent }; });
  ok(shape.role === 'dialog' && shape.modal === 'true' && shape.name === 'Field Test', `a dialog is one: role ${shape.role}, modal ${shape.modal}, named "${shape.name}"`);
  await page.focus('#kept-keys');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  ok((await titles()).length === 0, 'Escape in a field that keeps its own keys closes the dialog');
  await page.evaluate(() => {
    window.opencubeApp.dialogs.modal({ title: 'Under' });
    window.confirmed = 'waiting';
    window.opencubeApp.dialogs.confirm('Over?').then((v) => { window.confirmed = v; });
  });
  await page.waitForTimeout(100);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const left = await titles();
  ok(left.length === 1 && left[0] === 'Under' && (await page.evaluate(() => window.confirmed)) === false, `one Escape closes the dialog on top only (${left.join(', ')} left), and the confirm it closed says Cancel`);
  await closeAll();
  // (a find box empties on Escape while it holds text; a sketch, focused, stops on it: neither closes the dialog)
  await page.evaluate(() => {
    window.opencubeApp.dialogs.modal({ title: 'Own Escape', build: (b) => {
      const find = document.createElement('input');
      find.id = 'own-esc-find'; find.value = 'brick';
      find.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape' && find.value) { e.preventDefault(); find.value = ''; } };
      const pad = document.createElement('div');
      pad.id = 'own-esc-pad'; pad.tabIndex = 0; pad.dataset.sketching = 'yes';
      pad.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pad.dataset.sketching) { e.stopPropagation(); e.preventDefault(); delete pad.dataset.sketching; } });
      b.append(find, pad);
    } });
  });
  await page.waitForTimeout(100);
  const ownState = () => page.evaluate(() => ({ open: !!document.getElementById('own-esc-find'), find: document.getElementById('own-esc-find')?.value, sketching: document.getElementById('own-esc-pad')?.dataset.sketching || '' }));
  await page.focus('#own-esc-find');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const afterFind = await ownState();
  await page.evaluate(() => document.getElementById('own-esc-pad')?.focus()); // (gone with the dialog: the keys go to the page)
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const afterSketch = await ownState();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const afterAgain = await ownState();
  ok(afterFind.open && afterFind.find === '' && afterSketch.open && afterSketch.sketching === '' && !afterAgain.open,
    `an Escape a field uses itself leaves the dialog open: the find box emptied (open ${afterFind.open}, "${afterFind.find}"), the sketch stopped (open ${afterSketch.open}, sketching "${afterSketch.sketching}"); the next Escape closes it (open ${afterAgain.open})`);
  await closeAll();
  // Materials: a transparency typed, then Enter (and OK, where the dialog is still open)
  const matId = await page.evaluate(() => { window.opencubeApp.dialogs.materials(); return [...window.opencubeApp.doc.c.materials.keys()][0]; });
  await page.waitForTimeout(300);
  const trField = await page.$('.dialog input[type=number]');
  await trField.click({ clickCount: 3 });
  await trField.type('0.5');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const openAfterEnter = (await titles()).includes('Materials');
  if (openAfterEnter) { await page.click('.dialog .dialog-foot .btn.primary'); await page.waitForTimeout(200); }
  const transparency = await page.evaluate((id) => window.opencubeApp.doc.mat(id).transparency, matId);
  ok(transparency === 0.5, `a material's transparency typed and then Enter is kept: ${transparency} (the dialog ${openAfterEnter ? 'stayed open for OK' : 'closed on Enter'})`);
  await page.evaluate(() => window.opencubeApp.doc.undo());
  await closeAll();

  // ------------------------------------------------------------------ the same command twice
  await page.evaluate(() => { window.opencubeApp.commands.run('lineStyles'); window.opencubeApp.commands.run('lineStyles'); });
  await page.waitForTimeout(1500);
  const styles = (await titles()).filter((t) => /Line Styles/i.test(t));
  ok(styles.length === 1, `the same command twice before its dialog shows opens one dialog (${styles.length})`);
  await closeAll();

  // ------------------------------------------------------------------ two tabs, and leaving with unsaved work
  const edit = (p, note) => p.evaluate(async (n) => { const d = window.opencubeApp.doc; d.run('Edit', () => d.patchMeta('project.settings', { note: n })); await window.opencubeApp.files.autosaveNow(); return `autosave:${d.session}`; }, note);
  const key1 = await edit(page, 'first tab');
  const tab2 = await context.newPage();
  await tab2.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await tab2.goto(`${base}/index.html?nostart`);
  await tab2.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await tab2.waitForTimeout(500);
  const restoredDirty = await tab2.evaluate(() => window.opencubeApp.doc.dirty);
  const key2 = await edit(tab2, 'second tab');
  await edit(page, 'first tab again');
  const keys = await tab2.evaluate(async () => (await window.opencubeApp.files.autosaves()).map((a) => `${a.key}:${a.unsaved}`));
  ok(key1 !== key2 && keys.includes(`${key1}:true`) && keys.includes(`${key2}:true`) && restoredDirty,
    `two tabs keep an autosave each (${keys.length}: ${keys.slice(0, 3).join(', ')}); the second opened the first's unsaved work as unsaved (${restoredDirty})`);
  // a tab with unsaved work asks before it goes; one with none goes at once
  const asked = [];
  tab2.on('dialog', (d) => { asked.push(d.type()); d.accept(); });
  await tab2.click('#file-btn'); await tab2.keyboard.press('Escape'); // (a page the user has not touched is not let ask)
  await tab2.close({ runBeforeUnload: true });
  for (let i = 0; i < 30 && !tab2.isClosed(); i++) await page.waitForTimeout(100);
  const tab3 = await context.newPage();
  await tab3.goto(`${base}/index.html?nostart`);
  await tab3.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await tab3.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); window.opencubeApp.doc.markSaved(); });
  const askedClean = [];
  tab3.on('dialog', (d) => { askedClean.push(d.type()); d.accept(); });
  await tab3.click('#file-btn'); await tab3.keyboard.press('Escape');
  await tab3.close({ runBeforeUnload: true });
  for (let i = 0; i < 30 && !tab3.isClosed(); i++) await page.waitForTimeout(100);
  ok(asked.includes('beforeunload') && tab2.isClosed() && !askedClean.length && tab3.isClosed(), `a tab with unsaved work asks before it goes (${asked.join() || 'not asked'}), one with none goes at once (${askedClean.join() || 'not asked'})`);
} finally {
  await browser.close();
  server.kill();
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
