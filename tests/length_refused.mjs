// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A length that is not read is refused with the reason: node tests/length_refused.mjs
//
// "1,500" could be 1500 or 1.5, so parseLen does not read it, and lengthProblem says why (tests/units.mjs).
// Here it is typed, in a project in millimetres, where a field goes back to the value it had: the Tool
// Options, a layer's thickness, a profile's size and point, a railing's intermediate rail and an option of
// the command line. Each says so, once, and keeps its value; 1500 is taken, with nothing said.
// The app is served from this folder (serve.py) and opened in headless Chromium. It needs Playwright with
// Chromium, and Python 3; without them it says so and is skipped.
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
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); });
  const said = () => page.evaluate(() => { const t = [...document.querySelectorAll('.toast')].map((x) => x.textContent); document.querySelectorAll('.toast').forEach((x) => { x.remove(); }); return t; });
  const WHY = /^"1,500" could mean 1500 or 1\.5/;
  // types a value in a field and leaves it with a key; gives what the app said and what the field shows
  const type = async (field, text, key) => {
    await said();
    await field.fill(text);
    await field.press(key);
    await page.waitForTimeout(80);
    return { said: await said(), shows: await field.inputValue().catch(() => null) };
  };
  const refuses = async (what, find, { key = 'Tab', negative = null } = {}) => {
    const field = find();
    const was = await field.inputValue();
    const no = await type(field, '1,500', key);
    ok(no.said.length === 1 && WHY.test(no.said[0]) && no.shows === was, `${what}: 1,500 is refused with the reason, once, and ${was} stays (${no.said.join(' | ') || 'nothing said'}; ${no.shows})`);
    const word = await type(find(), 'wide', key);
    ok(word.said.length === 1 && word.said[0] === '"wide" is not a length.' && word.shows === was, `${what}: a word is refused too (${word.said.join(' | ') || 'nothing said'})`);
    if (negative) {
      const n = await type(find(), '-20', key);
      ok(n.said.length === 1 && negative.test(n.said[0]) && n.shows === was, `${what}: a length below zero is refused with the reason (${n.said.join(' | ') || 'nothing said'})`);
    }
    const yes = await type(find(), '1500', key);
    ok(!yes.said.length && (await find().inputValue()) === '1500', `${what}: 1500 is taken, with nothing said (${yes.said.join(' | ') || 'nothing said'}; ${await find().inputValue()})`);
  };
  // (a dialog gives its first field the focus a moment after it opens: nothing is typed before)
  const settled = () => page.waitForFunction(() => document.querySelector('.dialog')?.contains(document.activeElement));
  const closeAll = () => page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); });

  // the Tool Options of a running tool, by Enter and by leaving the field
  await page.evaluate(() => { window.refusedTest = { len: 300 }; const t = window.opencubeApp.tool; t.options = () => [{ kind: 'len', label: 'Offset:', value: window.refusedTest.len, onChange: (v) => { window.refusedTest.len = v; } }]; window.opencubeApp.ui.refreshOptions(); });
  const option = () => page.locator('#optionsbar input[type=text]').first();
  await refuses('the Tool Options, on Enter', option, { key: 'Enter' });
  await page.evaluate(() => { window.refusedTest.len = 300; window.opencubeApp.ui.refreshOptions(); });
  await refuses('the Tool Options, on Tab', option);

  // Edit Build-up: a layer's thickness
  await page.evaluate(() => { const d = window.opencubeApp.dialogs; d.editStructure('', window.opencubeApp.doc.typesOf('wall').find((t) => t.layers?.length), () => {}); });
  await settled();
  await refuses('a layer\'s thickness', () => page.locator('.dialog table.grid input[type=text]').first(), { negative: /less than zero/ });
  await closeAll();

  // the Profile Editor: a size of the shape started from, and a point of the outline
  await page.evaluate(async () => { const m = await import('/plugins/profiles/ui.js'); m.newProfile(); });
  await settled();
  await page.locator('.dialog select', { has: page.locator('option[value=rect]') }).selectOption('rect');
  await refuses('a profile\'s width', () => page.locator('.pe-params input').first(), { negative: /Width cannot be less than zero/ });
  await refuses('a profile\'s point', () => page.locator('.pe-pts input').first());
  await closeAll();

  // Intermediate Rails: a rail's height
  await page.evaluate(async () => { const m = await import('/plugins/arch-railings/railsDialog.js'); m.editRailsDialog({ name: 'Test', height: 1100, rails: [{ name: 'Rail 1', h: 600, off: 0 }] }, () => {}); });
  await settled();
  await refuses('a rail\'s height', () => page.locator('.dialog table.grid tr:nth-child(2) td:nth-child(2) input'));
  await closeAll();

  // the command line: an option that is a choice or a length
  const line = await page.evaluate(async () => {
    const { CommandLine } = await import('/src/ui/cmdline.js');
    const told = [], taken = [];
    const as = Object.create(CommandLine.prototype);
    Object.assign(as, { say: (t) => told.push(t), log() {}, remember() {} });
    const ask = () => { as.sub = { kind: 'select', k: { name: 'Height' }, item: {}, choices: [{ name: 'Fixed', value: 'fixed' }], companion: { kind: 'len', onChange: (v) => taken.push(v) } }; };
    ask(); as.answer('1,500', null); ask(); as.answer('wide', null); ask(); as.answer('1500', null);
    return { told, taken };
  });
  ok(line.told.length === 2 && WHY.test(line.told[0]) && line.told[1] === '"wide" is not one of the choices.' && line.taken.join() === '1500',
    `an option of the command line that takes a length says why 1,500 is not one (${line.told.join(' | ')}; took ${line.taken})`);
  ok(!errors.length, `nothing failed on the page (${errors.join(' | ') || 'no error'})`);
} finally { await browser.close(); }

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
