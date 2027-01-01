// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Setting up the interface (src/ui/setup.ts), the tool palette (src/ui/ribbon.ts) and how the mouse and the
// keyboard work (src/ui/controls.ts): node tests/interface_setup.mjs
//
//   a first visit  begins with the choices in a dialog, made already: Done goes on, and they are not asked again
//   later          File > Set Up the Interface shows them as they are, and each takes effect as it is made
//   the palette    the tools of the tab at the left, a plugin's tab too, and the editing tools above; the arrows move in it
//   the mouse      which way the wheel button, Shift and the wheel go, in a plan and in 3D
//   the keyboard   Enter, two letters or one; what the tips name; a field and the command line keep their letters
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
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
async function visitor(size = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport: size, colorScheme: 'light' });
  await context.route((url) => !url.href.startsWith(base), (route) => route.abort());
  return async (query) => {
    const page = await context.newPage();
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await page.goto(`${base}/index.html${query}`);
    return page;
  };
}
const chosen = (page) => page.$$eval('.su input[type=radio]:checked', (els) => els.map((e) => e.value));
const prefs = (page) => page.evaluate(() => { const p = window.opencubeApp.prefs; return [p.uiMode, p.theme, p.mouse, !!p.oneLetter, !!p.cmdlineInstant]; });
const tool = (page) => page.evaluate(() => window.opencubeApp.tool?.name);

try {
  // ---------------------------------------------------------------- a first project
  const started = (page) => page.waitForSelector('#start-screen .ss-main:not([aria-busy])', { timeout: 60000 });
  /** A new project from the start screen or the File menu, its name as it is offered. */
  const make = async (page, how) => { await how(); await page.waitForSelector('.dialog input'); await page.click('.dialog-foot .primary'); await page.waitForFunction(() => window.opencubeApp?.doc && !document.getElementById('start-screen'), null, { timeout: 60000 }); };
  const asked = async (page) => { await page.waitForTimeout(600); return !!(await page.$('.su')); };
  {
    const visit = await visitor();
    let page = await visit('');
    await started(page);
    ok(!(await asked(page)), 'a first visit starts on the start screen, with nothing over it');
    await make(page, () => page.click('[data-do=new]'));
    await page.waitForSelector('.su', { timeout: 60000 });
    is(await chosen(page), ['palette', 'system', 'shown', 'pan', 'typed'], 'the first project made asks, with the first of the layouts chosen already');
    ok(await page.$eval('.su input[type=radio]', (e) => e.checked) && await page.isVisible('#palette [data-cmd=wall]'), 'which is the first listed, and the one in use behind it');
    ok(await page.isChecked('[name=su-names]') && await page.isVisible('#palette [data-cmd=wall] > span'), 'with the names of its tools, for someone new');
    await page.waitForTimeout(100);
    ok(await page.evaluate(() => document.activeElement?.value === 'palette' && !!document.querySelector('.dialog .su') && !!window.opencubeApp.doc), 'in a dialog over the project, with the focus on what is chosen');
    is(await page.$$eval('.su legend', (els) => els.map((e) => e.firstChild.textContent)), ['Layout', 'Light or dark', 'Command line', 'Mouse', 'Shortcuts'], 'five questions');
    const picture = () => page.$eval('.su-view', (v) => v.innerHTML);
    await page.click('.su input[value=full]');
    const seen = new Set([await picture()]);
    for (const press of ['input[value=minimal]', '[name=su-names]', 'input[value=hidden]', 'input[value=shown]', '[name=su-names]', 'input[value=full]']) { await page.click(`.su ${press}`); seen.add(await picture()); }
    is([await page.$$eval('.su-pic', (els) => els.length), seen.size], [1, 4], 'and one picture, which shows the layout, the names and the command line as they are chosen');
    await page.check('.su input[value=dark]');
    ok(await page.evaluate(() => document.documentElement.dataset.theme === 'dark' || document.body.dataset.theme === 'dark' || document.documentElement.classList.contains('dark')), 'a choice shows as it is made');
    await page.check('.su input[value=palette]');
    await page.check('.su input[value=orbit]');
    await page.check('.su input[value=single]');
    await page.click('[data-do=setup]');
    await page.waitForSelector('.su', { state: 'detached' });
    ok(await page.isVisible('#palette [data-cmd=wall]'), 'Done goes to the project, set up so');
    await page.evaluate(() => window.opencubeApp.files.autosaveNow());
    await page.close();
    page = await visit('');
    await started(page);
    await make(page, () => page.click('[data-do=new]'));
    ok(!(await asked(page)), 'the next project does not ask again');
    is(await prefs(page), ['palette', 'dark', 'orbit', true, false], 'and has what was chosen');
    await page.close();
  }
  {
    // a file, once one could be opened
    const visit = await visitor();
    const page = await visit('');
    await started(page);
    await page.evaluate(() => window.opencubeApp.files.newProject('Mine'));
    const file = await page.evaluate(async () => { const { files } = window.opencubeApp; return { text: (await files.projectText()).text, ext: files.saveFormat().ext }; });
    await page.evaluate(() => { window.opencubeApp.doc.markSaved(); });
    const open = (text, name) => page.evaluate(([t, n]) => window.opencubeApp.files.openFile(new File([t], n)), [text, name]);
    await open('not a project', `broken${file.ext}`).catch(() => {});
    ok(!(await asked(page)), 'a file that could not be opened does not ask');
    await open(file.text, `mine${file.ext}`);
    ok(await asked(page), 'the first file opened does');
    await page.close();
  }
  {
    const page = await (await visitor())('');
    await started(page);
    await page.click('[data-do=samples]');
    await page.click('[data-do="starter:sample"]');
    await page.waitForSelector('.su', { timeout: 60000 });
    ok(await page.evaluate(() => document.querySelectorAll('.modal-back').length === 1 && window.opencubeApp.doc.c.elements.size > 100), 'and so does the first sample, once its own dialog has gone');
    const said = () => page.$$eval('.toast', (els) => els.map((e) => e.textContent.slice(0, 13)));
    const first = await said();
    await page.keyboard.press('Escape');
    await page.waitForSelector('.su', { state: 'detached' });
    is([first, await said()], [[], ['Sample office']], 'what is said of the sample waits until it is closed');
    is(await page.evaluate(() => window.opencubeApp.cmdline.lines.filter((l) => /^Sample office/.test(l.text)).length), 1, 'and the command line has it once');
    await page.close();
  }
  {
    // the first visit was left before anything was opened, and someone from before the setup, who never chose a layout
    const visit = await visitor();
    let page = await visit('');
    await started(page);
    await page.close();
    page = await visit('');
    await started(page);
    is((await prefs(page))[0], 'palette', 'someone new who comes back before setting up still starts in the first layout');
    await page.evaluate(() => { const p = window.opencubeApp.prefs; delete p.uiMode; delete p.toolNames; delete p.setUp; });
    await page.close({ runBeforeUnload: true });
    await page.waitForEvent('close').catch(() => {});
    page = await visit('');
    await started(page);
    await make(page, () => page.click('[data-do=new]'));
    await page.waitForSelector('.su', { timeout: 60000 });
    is([(await chosen(page))[0], (await prefs(page))[0] ?? null], ['full', null], 'someone who has used the app without choosing keeps the ribbon, and is asked with that chosen');
    await page.check('.su input[value=palette]');
    ok(!(await page.isChecked('[name=su-names]')), 'and the palette has only icons for them, as before');
    await page.close();
  }
  // ---------------------------------------------------------------- later, over a project
  const visit = await visitor();
  const page = await visit('?nostart');
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { document.querySelectorAll('.modal-back, .wn-toast, .toast, .wn').forEach((t) => { t.remove(); }); });
  const run = (id) => page.evaluate((c) => window.opencubeApp.commands.run(c), id);
  const choose = async (...values) => {
    await run('setupUI');
    await page.waitForSelector('.dialog .su');
    for (const v of values) await page.check(`.su input[value=${v}]`);
    await page.click('.dialog button:has-text("Done")');
    await page.waitForSelector('.modal-back', { state: 'detached' });
    await page.evaluate(() => document.activeElement?.blur());
  };
  await page.click('#file-btn');
  await page.click('[role=menu] [role=menuitem]:has-text("Set Up the Interface")');
  await page.waitForSelector('.dialog .su');
  is(await chosen(page), ['full', 'system', 'shown', 'pan', 'typed'], 'File > Set Up the Interface shows the choices as they are');
  await page.keyboard.press('Escape');

  // ---------------------------------------------------------------- the tool palette
  await choose('palette');
  const side = () => page.evaluate(() => { const mid = innerWidth / 2, at = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return !r.width ? 'closed' : r.left > mid ? 'right' : 'left'; }; return [at('properties'), at('browser')]; });
  is(await side(), ['right', 'right'], 'with the palette, only the tools are at the left: Properties and the Project Explorer are at the right');
  await choose('full');
  is(await side(), ['left', 'left'], 'with the ribbon, both are at the left again');
  await page.evaluate(() => { window.opencubeApp.ui.win.close('browser'); });
  await choose('palette');
  is(await side(), ['right', 'closed'], 'Properties goes over with the other closed, which stays so');
  await page.evaluate(() => { window.opencubeApp.ui.win.show('browser'); });
  is(await side(), ['right', 'right'], 'and a panel opened after goes to the right too');
  await choose('full');
  is(await side(), ['left', 'left'], 'going back, they share the left');
  // the other panels go with them, each as it was; one put somewhere else stays there
  const tabs = () => page.evaluate(() => { const L = window.opencubeApp.ui.win.L; return L.rings.map((r) => [r.side, Math.round(r.size), ...r.lines.flatMap((l) => l.frames.map((f) => `${L.frames[f].tabs}:${L.frames[f].active}`))].join(' ')); });
  await page.evaluate(() => { const w = window.opencubeApp.ui.win; w.reset(); w.show('tree'); w.show('categories'); w.show('browser'); w.L.rings[0].size = 333; w.save(true); });
  const atLeft = await tabs();
  await choose('palette');
  is(await tabs(), atLeft.map((r) => r.replace('left', 'right')), 'the panels keep their order, their front tab and their width');
  await choose('full');
  is(await tabs(), atLeft, 'and are back as they were with the ribbon');
  await page.evaluate(() => { const w = window.opencubeApp.ui.win; w.reset(); });
  const dock = (id, side) => page.evaluate(async ([i, s]) => { const M = await import('/src/ui/layout/model.js'), w = window.opencubeApp.ui.win; w.commit(M.move(w.L, [i], i, s === 'float' ? { type: 'float', x: 40, y: 40 } : { type: 'dock', side: s }), { edit: true }); }, [id, side]);
  await dock('properties', 'float');
  await choose('palette');
  is(await page.evaluate(() => { const L = window.opencubeApp.ui.win.L; return [L.floats.length, ...L.rings.map((r) => r.side)]; }), [1, 'right'], 'a floating panel stays, and the others do not go into it');
  // a layout kept before the panels were at the right with the palette: they go there once, and one put back at the left stays
  await page.evaluate(() => { window.opencubeApp.ui.win.reset(); });
  await dock('browser', 'left');
  is(await side(), ['right', 'left'], 'the Project Explorer can be put at the left');
  const again = async (old) => {
    await page.evaluate((o) => {
      const w = window.opencubeApp.ui.win; w.save(true);
      const key = Object.keys(localStorage).find((k) => { try { return JSON.parse(localStorage[k]).layout?.rings; } catch { return false; } });
      const s = JSON.parse(localStorage[key]); if (o) delete s.side;
      w.save = () => {}; localStorage[key] = JSON.stringify(s);
    }, old);
    await page.reload();
    await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
    await page.waitForTimeout(500);
    return side();
  };
  is(await again(false), ['right', 'left'], 'where it is after a reload');
  is(await again(true), ['right', 'right'], 'but a layout kept by an earlier build, which had it there by itself, is brought over');
  await page.evaluate(() => { window.opencubeApp.ui.win.reset(); });
  await choose('full');
  await choose('palette');
  const palette = () => page.$$eval('#palette [data-cmd]', (els) => els.map((e) => e.dataset.cmd));
  const row = () => page.$$eval('#ribbon [data-cmd], #ribbon-tabs [data-cmd]', (els) => els.map((e) => e.dataset.cmd));
  let left = await palette(), top = await row();
  ok(['select', 'wall', 'door', 'window'].every((c) => left.includes(c)) && top.includes('move') && !top.includes('wall'), `the drawing tools are at the left (${left.length}), the editing tools above (${top.length})`);
  ok((await page.$$eval('#palette button', (els) => els.every((b) => b.getAttribute('aria-label') || b.title || b.textContent.trim()))), 'each tool in it has a name');
  is(await page.$$eval('#palette button', (els) => els.filter((b) => b.tabIndex === 0).length), 1, 'it is one stop of the Tab key');
  await page.focus('#palette button[tabindex="0"]');
  const at = () => page.evaluate(() => document.activeElement?.dataset.cmd);
  const from = await at();
  await page.keyboard.press('ArrowDown');
  const next = await at();
  await page.keyboard.press('Home');
  ok(next && next !== from && (await at()) === left[0], `the arrows move in it (${from}, ${next}), and Home goes to its first`);
  await page.click('#palette [data-cmd=wall]');
  is(await tool(page), 'wall', 'a press starts the tool');
  ok(await page.$eval('#palette [data-cmd=wall]', (b) => b.classList.contains('on') || b.classList.contains('active') || b.getAttribute('aria-pressed') === 'true'), 'which stays lit while it runs');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.evaluate(() => { const app = window.opencubeApp; app.ui.setSelection([app.doc.byCat('wall')[0].id]); });
  await page.waitForTimeout(200);
  ok((await palette()).includes('wall') && (await row()).includes('move'), 'with a wall selected, the drawing tools stay and the editing tools are above');
  await page.evaluate(() => window.opencubeApp.ui.setSelection([]));
  await page.evaluate(async () => {
    const { ribbonTabs } = await import('/src/kernel/api.js'), { commands } = await import('/src/kernel/commands.js');
    commands.register('testKite', { label: 'Kite', icon: 'wall', run() { window.kite = 1; } });
    ribbonTabs.add({ id: 'testkites', label: 'Kites', panels: [['Kites', ['testKite']]], mode: 'build' });
    window.opencubeApp.ribbon.setTab('testkites');
  });
  left = await palette();
  ok(left.includes('testKite') && !left.includes('wall'), "a plugin's tab is in it as in the ribbon");
  await page.click('#palette [data-cmd=testKite]');
  ok(await page.evaluate(() => window.kite === 1), 'and works');
  await page.evaluate(() => window.opencubeApp.ribbon.setTab('architecture'));
  await choose('minimal');
  is([(await palette()).length, (await row()).includes('wall')], [0, true], 'Minimal has them on one row, and no palette');
  await run('minimalUI');
  ok((await palette()).length > 0, 'the Minimal UI command goes back to the layout there was');
  await choose('full');
  is([(await palette()).length, (await row()).includes('wall')], [0, true], 'the ribbon has none either');

  // ---------------------------------------------------------------- the tools' names
  const named = () => page.evaluate(() => {
    const seen = (at) => { const s = document.querySelector(`${at} [data-cmd=wall] > span`); return !!s && s.getClientRects().length > 0; };
    return seen('#palette') || seen('#ribbon') || seen('#ribbon-tabs');
  });
  const names = async (layout, on) => {
    await run('setupUI');
    await page.waitForSelector('.dialog .su');
    await page.check(`.su input[value=${layout}]`);
    const was = await page.isChecked('[name=su-names]');
    await page.setChecked('[name=su-names]', on);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.modal-back', { state: 'detached' });
    return [was, await named()];
  };
  is([await names('full', false), await names('palette', true), await names('minimal', true)], [[true, false], [false, true], [false, true]], 'each layout can show the names or only the icons: the ribbon starts with them, the others without');
  await choose('full');
  ok(!(await named()) && await page.$eval('#ribbon [data-cmd=wall]', (b) => b.getAttribute('aria-label') === 'Wall'), 'each keeps its own, and an icon alone still has its name for a screen reader');
  await run('toolNames');
  ok(await named(), 'the Tool Names command turns them on and off');
  await choose('minimal');
  await page.setViewportSize({ width: 900, height: 900 });
  await page.waitForTimeout(300);
  await page.hover('.rmin-tools [data-cmd=door]');
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(200);
  ok(await page.$eval('.rmin-tools', (t) => t.scrollLeft > 0 && t.classList.contains('more-left')), 'where the row is wider than the window, the wheel scrolls it and its edges say there is more');
  const arrows = () => page.$$eval('.row-arrow', (els) => els.map((e) => !e.hidden));
  const along = (at) => page.$eval(at, (t) => Math.round(t.scrollLeft));
  await page.$eval('.rmin-tools', (t) => { t.scrollLeft = 0; });
  await page.hover('.rmin-tools');
  await page.waitForTimeout(100);
  is(await arrows(), [false, true], 'with the mouse over it, an arrow is at the edge that has more');
  await page.click('.row-arrow.on');
  await page.waitForTimeout(700);
  const gone = await along('.rmin-tools');
  ok(gone > 100 && (await arrows())[0], `a press on it scrolls the row on (${gone}), and there is one to go back`);
  const last = await page.evaluate(() => { const t = document.querySelector('.rmin-tools').getBoundingClientRect(); return [...document.querySelectorAll('.rmin-tools [data-cmd]')].find((b) => { const r = b.getBoundingClientRect(); return r.left > t.left + 60 && r.right < t.right - 60; }).dataset.cmd; });
  await page.click(`.rmin-tools [data-cmd=${last}]`);
  await page.waitForTimeout(200);
  await page.evaluate(() => window.opencubeApp.ui.setTool(null));
  await page.waitForTimeout(200);
  is([await tool(page), await along('.rmin-tools')], ['select', gone], `after a tool reached so (${last}), the row is where it was`);
  await page.mouse.move(450, 600);
  await page.waitForTimeout(100);
  is(await arrows(), [false, false], 'away from the row the arrows go');
  await choose('full');
  await page.hover('#ribbon');
  await page.waitForTimeout(100);
  await page.click('.row-arrow.on');
  await page.waitForTimeout(700);
  ok(await along('#ribbon') > 100, 'the ribbon has them too');
  await page.setViewportSize({ width: 1440, height: 900 });
  await names('minimal', false);
  await choose('full');

  // ---------------------------------------------------------------- the mouse
  const plan = () => page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return [v.cx, v.cy, v.k]; });
  const cam = () => page.evaluate(() => { const v = window.opencubeApp.ui.activeView, d = v.target.clone().sub(v.camPos).normalize(); return { dir: [d.x, d.y, d.z], at: v.target.toArray(), size: v.size }; });
  const centre = () => page.evaluate(() => { const r = window.opencubeApp.ui.activeView.over.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  const far = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  const drag = async (shift = false) => {
    const [x, y] = await centre();
    await page.waitForTimeout(450); // (two presses close together are a double-click)
    await page.mouse.move(x, y);
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.down({ button: 'middle' }); await page.mouse.move(x + 60, y + 30, { steps: 3 }); await page.mouse.up({ button: 'middle' });
    if (shift) await page.keyboard.up('Shift');
  };
  const turn = async (dx, dy, key) => {
    const [x, y] = await centre();
    await page.mouse.move(x, y);
    if (key) await page.keyboard.down(key);
    await page.mouse.wheel(dx, dy);
    await page.waitForTimeout(150);
    if (key) await page.keyboard.up(key);
  };
  /** What an action did to the 3D view. */
  const did = async (act) => {
    const a = await cam(); await act(); const b = await cam();
    return [far(a.dir, b.dir) > 1e-3 && 'orbit', far(a.dir, b.dir) <= 1e-3 && Math.abs(a.size - b.size) < 1e-6 && far(a.at, b.at) > 1e-3 && 'pan', Math.abs(a.size - b.size) > 1e-6 && 'zoom'].filter(Boolean).join(' ');
  };
  const didPlan = async (act) => {
    const a = await plan(); await act(); const b = await plan();
    return a[2] !== b[2] ? 'zoom' : far(a, b) > 1 ? 'pan' : '';
  };
  const ways = async () => [await did(() => drag()), await did(() => drag(true)), await did(() => turn(0, 100))];
  const planWays = async () => [await didPlan(() => drag()), await didPlan(() => turn(0, 100))];
  const planView = await page.evaluate(() => window.opencubeApp.ui.activeView.id);
  const to3d = async () => { await run('view3d'); await page.waitForFunction(() => window.opencubeApp.ui.activeView?.kind === '3d'); await page.waitForTimeout(600); await page.evaluate(() => { const v = window.opencubeApp.ui.activeView; if (v.view) v.view.persp = false; }); };
  const toPlan = async () => { await page.evaluate((id) => window.opencubeApp.ui.openView(id), planView); await page.waitForTimeout(400); };
  is(await planWays(), ['pan', 'zoom'], 'a plan: the wheel button pans and the wheel zooms');
  await to3d();
  is(await ways(), ['pan', 'orbit', 'zoom'], '3D, as before: the wheel button pans, with Shift it orbits, and the wheel zooms');
  await choose('orbit');
  is(await ways(), ['orbit', 'pan', 'zoom'], 'the other way round: it orbits, and with Shift it pans');
  ok(await page.evaluate(() => [...document.querySelectorAll('[title^="Orbit ("]')].some((b) => /; middle mouse always orbits/.test(b.title))), "and the Orbit button's tip says so");
  await toPlan();
  is(await planWays(), ['pan', 'zoom'], 'a plan, where nothing orbits, pans as ever');
  await choose('trackpad');
  is([await didPlan(() => turn(30, 40)), await didPlan(() => turn(0, -8, 'Control'))], ['pan', 'zoom'], 'a trackpad in a plan: two fingers pan, a pinch zooms');
  await to3d();
  is([await did(() => turn(30, 40)), await did(() => turn(30, 40, 'Shift')), await did(() => turn(0, -8, 'Control'))], ['pan', 'orbit', 'zoom'], 'and in 3D, with Shift they orbit');
  await choose('pan');
  await toPlan();

  // ---------------------------------------------------------------- the keyboard
  const type = async (keys) => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.type(keys); await page.waitForTimeout(80); return tool(page); };
  const stop = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.evaluate(() => { const i = document.querySelector('#cmdline input'); if (i) i.value = ''; window.opencubeApp.ui.setTool(null); document.activeElement?.blur(); }); };
  const tip = () => page.$eval('#ribbon [data-cmd=wall]', (b) => b.title);
  is(await type('wa'), 'select', 'typed: two letters wait');
  await page.keyboard.press('Enter');
  is(await tool(page), 'wall', 'for Enter');
  await stop();
  await choose('pairs');
  is(await type('wa'), 'wall', 'two letters: they start the tool at once');
  await stop();
  await choose('single');
  is(await type('w'), 'wall', 'one letter: W starts a wall');
  is(await type('d'), 'door', 'and D goes from it to a door');
  await stop();
  is(await type('j'), 'select', 'a letter with no tool starts none');
  ok(/\(W\)/.test(await tip()), `the tips name the letter (${await tip()})`);
  is(await page.evaluate(async () => { const { LETTERS } = await import('/src/ui/controls.js'); return Object.entries(LETTERS).filter(([, id]) => !window.opencubeApp.commands.get(id)).map(([l]) => l); }), [], 'every letter has its command here');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('wd');
  is([await tool(page), await page.inputValue('#search')], ['select', 'wd'], 'a field keeps its letters');
  await page.fill('#search', '');
  await page.keyboard.type('wall', { delay: 40 });
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(250);
  is(await page.evaluate(() => [document.getElementById('search').value, document.activeElement?.getAttribute('role')]), ['wall', 'menuitem'], 'the command search takes a whole word, and Down goes into what it found');
  await page.keyboard.press('Escape');
  await page.fill('#search', '');
  await page.keyboard.press('Escape');
  await run('shortcuts');
  await page.waitForSelector('.dialog table.grid');
  ok(await page.$$eval('.dialog table.grid tr td:nth-child(2)', (els) => els.length > 15 && els.every((e) => /^(([A-Z]|F\d+|Ctrl\+(Shift\+)?[A-Z])\+?)+$/.test(e.textContent)) && els.some((e) => e.textContent === 'W+')), 'Keyboard Shortcuts lists the letters, each with a + to add one');
  await page.keyboard.press('Escape');
  await choose('typed');
  ok(/\(WA\)/.test(await tip()), 'and typed again, the tips name two');
  await stop();

  // the command line
  await choose('hidden');
  ok(!(await page.isVisible('#cmdline')), 'the command line can be hidden');
  await run('setupUI');
  await page.waitForSelector('.dialog .su');
  is((await chosen(page)).filter((_, i) => i === 2 || i === 4), ['hidden', 'pairs'], 'shortcuts then run at two letters');
  await page.check('.su input[value=typed]');
  is((await chosen(page)).filter((_, i) => i === 2 || i === 4), ['shown', 'typed'], 'and typing them with Enter brings it back');
  await page.keyboard.press('Escape');
  ok(await page.isVisible('#cmdline'), 'under the views');

  // ---------------------------------------------------------------- a small window
  {
    const small = await (await visitor({ width: 390, height: 740 }))('');
    await started(small);
    await make(small, () => small.click('[data-do=new]'));
    await small.waitForSelector('.su', { timeout: 60000 });
    ok(await small.evaluate(() => { const m = document.querySelector('.dialog-body'); return m.scrollWidth <= m.clientWidth && [...document.querySelectorAll('.su label')].every((l) => { const r = l.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && l.scrollWidth <= l.clientWidth + 1; }); }), 'in a narrow window nothing is cut off');
  }
  is(wrong, [], 'nothing went wrong in the pages');
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
