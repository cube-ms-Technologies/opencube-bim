// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Type Settings (typeProperties in src/ui/dialogs.js) with a plugin's type rows that read the context a
// row is given, { doc, regen }: in its get, its set and its when, as Properties gives it to an
// element's rows.   node tests/dialogs_type_settings.mjs
//
// The app is served from this folder (serve.py) and opened in headless Chromium; a plugin loaded
// there brings a class whose types have such rows. It needs Playwright with Chromium, and Python 3;
// without them it says so and is skipped.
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
  // a plugin's class of kiosks: its types' rows read the project and its geometry from the context
  await page.evaluate(async () => {
    const { plugins } = await import('/src/kernel/plugins.js');
    plugins.register({
      id: 'test-kiosks', name: 'Kiosks', version: '1.0.0',
      activate(api) {
        api.categories.register('kiosk', { label: 'Kiosks', one: 'Kiosk', group: 'model', typed: true });
        api.params.register('kiosk', {
          type: () => [
            { key: 'storeys', label: 'Storeys in the Project', group: 'Identification', kind: 'ro', readonly: true, get: (_t, c) => String(c.doc.levels().length), when: (_t, c) => !!c.doc && !!c.regen },
            { key: 'side', label: 'Side', group: 'Dimensions', kind: 'len', get: (t, c) => (c.regen ? t.side ?? 2000 : 0), set: (v, _t, c) => (c.doc ? { side: v } : null) },
          ],
        });
      },
    });
    await plugins.activate(['test-kiosks']);
    window.opencubeApp.doc.run('Kiosk Type', () => window.opencubeApp.doc.add('types', { id: 'kiosk-small', cat: 'kiosk', family: 'Kiosk', name: 'Small' }));
  });
  const opened = await page.evaluate(() => { try { window.opencubeApp.dialogs.typeProperties('kiosk-small'); return null; } catch (e) { return e.message; } });
  await page.waitForTimeout(200);
  const rows = await page.evaluate(() => [...document.querySelectorAll('.ts-dlg .ps-row')].map((r) => [r.querySelector('.ps-label')?.textContent, r.querySelector('input')?.value ?? r.querySelector('.ro')?.textContent]));
  const levels = await page.evaluate(() => window.opencubeApp.doc.levels().length);
  const row = (label) => rows.find(([l]) => l === label)?.[1];
  ok(!opened && !errors.length, `Type Settings opens on a type whose rows read the context (${opened || errors[0] || 'no error'})`);
  ok(row('Storeys in the Project') === String(levels), `a row shown when its when reads the context, its value read from it (${row('Storeys in the Project')} of ${levels} storeys)`);
  ok(/2000/.test(row('Side') || ''), `a row's value read with the context (${row('Side')})`);
  // a change, made with set given the context, is applied on OK
  await page.evaluate(() => {
    const r = [...document.querySelectorAll('.ts-dlg .ps-row')].find((x) => x.querySelector('.ps-label')?.textContent === 'Side');
    const i = r?.querySelector('input');
    if (!i) return;
    i.value = '2500';
    i.dispatchEvent(new Event('change'));
  });
  await page.evaluate(() => [...document.querySelectorAll('.ts-dlg button')].find((b) => b.textContent === 'OK')?.click());
  const side = await page.evaluate(() => window.opencubeApp.doc.type('kiosk-small').side);
  ok(side === 2500 && !errors.length, `the value set with the context is the type's on OK (${side}${errors.length ? `; ${errors[0]}` : ''})`);
} finally {
  await browser.close();
  server.kill();
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
