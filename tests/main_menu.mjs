// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The main menu (src/ui/mainMenu.ts) and the logo beside it: node tests/main_menu.mjs
//
//   the groups    every entry is under a heading, File first; one a plugin adds goes by its order, or under More
//                 with none, and a heading it adds makes a group
//   the button    opens the menu, closes it when pressed again, and says which it is
//   the keyboard  Down goes on, Right and Left go across to the entries beside, Escape gives the focus back
//   the theme     chosen in the menu, which stays open, and kept
//   its room      it fits the window with nothing to scroll on a laptop, in each layout; in a narrow window it is one
//                 column, all of it reached by scrolling
//   the logo      opens the start screen over the project, whose unsaved work is there on coming back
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
const is = (got, want, m) => { const g = JSON.stringify(got), w = JSON.stringify(want); ok(g === w, `${m} (${g}${g === w ? '' : `, not ${w}`})`); };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 700 } }); // (a laptop's, less the browser's own bars)
  const wrong = [];
  page.on('pageerror', (e) => wrong.push(e.message));
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await page.evaluate(() => { for (const t of document.querySelectorAll('.wn-toast, .toast')) t.remove(); });
  const shown = () => page.evaluate(() => [!!document.querySelector('.main-menu'), document.getElementById('file-btn').getAttribute('aria-expanded')]);
  const groups = () => page.$$eval('.main-menu [role=group]:has(> .mhead)', (els) => els.map((g) => [g.querySelector('.mhead').textContent, g.querySelectorAll('.mi, .mm-themes').length]));
  const focused = () => page.evaluate(() => document.activeElement?.querySelector('.mm-label')?.textContent ?? document.activeElement?.id);

  // ---------------------------------------------------------------- the groups
  await page.click('#file-btn');
  is(await groups(), [['File', 8], ['Export', 4], ['Import', 3], ['Objects', 2], ['Project', 3], ['Interface', 3], ['Help', 4]], 'its entries are in groups');
  is(await page.$$eval('.main-menu .mm-ic', (els) => els.filter((e) => !e.firstChild).length), 0, 'and each has its picture');
  await page.keyboard.press('Escape');
  const added = await page.evaluate(async () => {
    const { fileMenu } = await import('/src/kernel/api.js'), { fileMenuItems } = await import('/src/ui/fileMenu.js'), { menuGroups } = await import('/src/ui/mainMenu.js');
    const run = () => {};
    const off = [{ label: 'Kiosks to CSV', run, order: 155 }, { label: 'Placed nowhere', run }, { head: 'Kiosks', order: 300 }, { label: 'Count', run, icon: 'units', order: 305 }].map((e) => fileMenu.add(e));
    const of = (g) => menuGroups(fileMenuItems()).find((x) => x.head === g)?.rows.flat().map((x) => x.label);
    const got = [of('Export').at(-1), of('More'), of('Kiosks')];
    for (const f of off) f();
    return [...got, of('More') ?? null];
  });
  is(added, ['Kiosks to CSV', ['Placed nowhere'], ['Count'], null], 'one a plugin adds is in the group of its order, under More with none, or under its own heading');

  // ---------------------------------------------------------------- the button and the keyboard
  await page.click('#file-btn');
  const first = await shown();
  await page.click('#file-btn');
  const second = await shown();
  await page.click('#file-btn');
  is([first, second, await shown()], [[true, 'true'], [false, 'false'], [true, 'true']], 'its button opens it, closes it and opens it again');
  await page.mouse.click(1200, 500);
  is(await shown(), [false, 'false'], 'and a click elsewhere closes it');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift');
  await page.focus('#file-btn');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  const path = [await focused()];
  for (const k of ['ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) { await page.keyboard.press(k); path.push(await focused()); }
  is(path, ['Start Screen', 'New', 'PDF (Current View)', 'Opening View...', 'Opening View...', 'PDF (Current View)', 'New', 'New'], 'the arrows go down it and across it, and stop at its sides');
  await page.keyboard.press('Escape');
  is([await focused(), ...await shown()], ['file-btn', false, 'false'], 'Escape closes it and gives the focus back');

  // ---------------------------------------------------------------- the theme
  await page.click('#file-btn');
  await page.click('.mm-theme[aria-label*="Dark"]');
  const theme = await page.evaluate(() => [document.documentElement.dataset.theme, JSON.parse(localStorage.getItem('opencube.prefs')).theme, document.querySelectorAll('.mm-theme[aria-checked=true]').length, !!document.querySelector('.main-menu')]);
  is(theme, ['dark', 'dark', 1, true], 'the theme picked shows at once and is kept, and the menu stays');
  await page.click('.mm-theme[aria-label*="Light"]');
  await page.keyboard.press('Escape');

  // ---------------------------------------------------------------- its room, in each layout
  const room = () => page.evaluate(() => { const m = document.querySelector('.main-menu'), r = m.getBoundingClientRect(); return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, scrolls: m.scrollHeight > m.clientHeight + 1, cut: [...m.querySelectorAll('.mm-label')].filter((l) => l.scrollWidth > l.clientWidth).map((l) => l.textContent) }; });
  const LAYOUTS = ['full', 'minimal', 'palette'];
  for (const mode of LAYOUTS) {
    await page.evaluate((x) => window.opencubeApp.ribbon.setLayout(x), mode);
    await page.click('#file-btn');
    is(await room(), { inside: true, scrolls: false, cut: [] }, `in the ${mode} layout all of it is in a laptop's window, with nothing to scroll and no name cut off`);
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => window.opencubeApp.ribbon.setLayout('full'));
  await page.setViewportSize({ width: 390, height: 700 });
  await page.waitForTimeout(200);
  await page.click('#file-btn');
  const narrow = await room();
  await page.locator('.main-menu .mi').last().scrollIntoViewIfNeeded();
  const last = await page.evaluate(() => { const r = [...document.querySelectorAll('.main-menu .mi')].at(-1).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  ok(narrow.inside && narrow.scrolls && !narrow.cut.length && last, `in a narrow window it is one column that scrolls to its last entry (${JSON.stringify(narrow)})`);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1366, height: 700 });

  // ---------------------------------------------------------------- the logo
  await page.evaluate(() => { const { doc } = window.opencubeApp; doc.run('Rename', () => doc.setInfo?.({ name: 'Hill School' }) ?? doc.patch('views', window.opencubeApp.ui.activeView.id, { name: 'Renamed' })); });
  const state = () => page.evaluate(() => { const { doc } = window.opencubeApp; return [doc.dirty, doc.undoStack.length, doc.c.elements.size, !!document.getElementById('start-screen')]; });
  const before = await state();
  await page.click('#home-btn');
  await page.waitForSelector('#start-screen [data-do=continue]');
  is(await state(), [...before.slice(0, 3), true], 'the logo opens the start screen, and the project keeps its unsaved work');
  ok(/Not saved to a file/.test(await page.textContent('.ss-on')), 'which says that it is in no file');
  await page.click('[data-do=continue]');
  is(await state(), before, 'Back to it returns to the project as it was');
  await page.click('#home-btn');
  await page.waitForSelector('#start-screen [data-do=continue]');
  await page.keyboard.press('Escape');
  is(await state(), before, 'and so does Escape');
  is(await page.getAttribute('#home-btn', 'aria-label'), 'openCUBE BIM BIM editor: go to the start screen', 'it says where it goes');
  ok(!wrong.length, `nothing went wrong${wrong.length ? `: ${wrong.slice(0, 3).join(' | ')}` : ''}`);
} finally {
  await browser.close();
  server.kill();
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
