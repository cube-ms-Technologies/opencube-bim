// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What an edition's earlier builds kept in the browser carries over (src/kernel/namespace.js), in
// Chromium: node tests/storage_carryover.mjs
//
// The open edition's manifest is served with "formerly" naming a made-up earlier namespace, and the
// browser holds what such a build kept: its settings (theme, name) and, in its database, a recent
// project in its format. The app starts with those settings, reads the recent project through from the
// old database and opens it, saved as opencube-bim; a key it deletes stays deleted (the old value does not
// come back), and the old keys are left as they were. The same browser with the manifest as it is
// carries nothing over.
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { skip, pageCoverage } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');
await import('./harness.mjs');
const { newProject } = await import('../src/model/template.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OLD = 'earlier-app'; // (a namespace made up for the test)
const project = { ...newProject({ clientId: 'carry1', user: 'Asha' }, { name: 'Carried Project' }).toJSON(), format: OLD };
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'editions', 'open.json'), 'utf8'));

const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
// (the open edition alone, as this test serves its manifest: not an overlay's, nor the edition a test run names)
const { treeEnv } = await import('../tools/overlay.mjs');
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore', env: treeEnv(process.env) });
process.on('exit', () => server.kill()); // (however the test ends: a skip, a failure, an error)
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());

// A fresh browser holding what the earlier build kept; the app started in it, with the manifest naming
// the earlier namespace or as it is. What the page then holds, read in it.
async function startWith(formerly) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' });
  const page = await context.newPage();
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.route(`${base}/editions/open.json`, (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(formerly ? { ...manifest, kernel: { ...manifest.kernel, formerly } } : manifest) }));
  // (a page of this origin that is not the app: where the earlier build's storage is put)
  await page.goto(`${base}/tests/no-such-page`);
  await page.evaluate(async ({ OLD, project }) => {
    localStorage.setItem(`${OLD}.prefs`, JSON.stringify({ theme: 'dark', user: 'Asha', clientId: 'asha01' }));
    localStorage.setItem(`${OLD}.whatsnew`, JSON.stringify({ seen: 'x' }));
    await new Promise((resolve, reject) => {
      const req = indexedDB.open(OLD, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put([{ name: 'Carried Project', json: JSON.stringify(project), time: 1 }], 'recent');
        tx.objectStore('kv').put('kept', 'scratch');
        tx.oncomplete = () => { req.result.close(); resolve(); };
      };
    });
  }, { OLD, project });
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  const seen = await page.evaluate(async (OLD) => {
    const files = await import('/src/ui/files.js');
    const recent = await files.store.kv.get('recent');
    const before = { theme: document.documentElement.dataset.theme, user: window.opencubeApp.identity.user, clientId: window.opencubeApp.identity.clientId, prefs: localStorage.getItem('opencube.prefs'), whatsnew: localStorage.getItem('opencube.whatsnew'), oldPrefs: localStorage.getItem(`${OLD}.prefs`), recent: Array.isArray(recent) ? recent.map((r) => r.name) : recent };
    let opened = null;
    if (Array.isArray(recent) && recent[0]) {
      await window.opencubeApp.files.loadText(recent[0].json, recent[0].name);
      opened = { name: window.opencubeApp.doc.info.name, format: window.opencubeApp.doc.toJSON().format };
      const { recentEntries, recentText } = await import('/src/ui/recent.js'); // (kept again as it opened, in this build's way)
      const now = await recentEntries(files.store.kv);
      opened.again = [now.length, now[0]?.name, typeof (now[0] && await recentText(files.store.kv, now[0])), 'json' in ((await files.store.kv.get('recent'))[0] ?? {})];
    }
    await files.store.kv.delete('scratch');
    const scratch = await files.store.kv.get('scratch');
    return { ...before, opened, scratch };
  }, OLD);
  await context.close();
  return seen;
}

try {
  const carried = await startWith(OLD);
  ok(carried.theme === 'dark' && carried.user === 'Asha', `with the manifest naming the earlier namespace, the app starts with that build's settings (theme ${carried.theme}, name ${carried.user})`);
  // the id an earlier version kept in the settings is dropped: ids are made afresh each time the app starts (README, Privacy)
  ok(/^[0-9a-z]{6}$/.test(carried.clientId || '') && carried.clientId !== 'asha01' && !('clientId' in JSON.parse(carried.prefs || '{}')),
    `but not the id it kept: this start has one of its own (${carried.clientId}), and the settings keep none`);
  ok(JSON.parse(carried.prefs || '{}').user === 'Asha' && carried.whatsnew === '{"seen":"x"}' && JSON.parse(carried.oldPrefs || '{}').user === 'Asha', 'copied to opencube.* keys, the old keys left as they were');
  ok(carried.recent?.[0] === 'Carried Project' && carried.opened?.name === 'Carried Project' && carried.opened?.format === 'opencube-bim', `its recent project is read from the old database and opens, saved as opencube-bim (${JSON.stringify(carried.opened)})`);
  ok(JSON.stringify(carried.opened?.again) === '[1,"Carried Project","string",false]', `and is kept in the new one, its text beside the list (${JSON.stringify(carried.opened?.again)})`);
  ok(carried.scratch === null, 'a key deleted from the new database stays deleted: the old value does not show through');
  const plain = await startWith(null);
  ok(plain.theme !== 'dark' && plain.user !== 'Asha' && plain.whatsnew !== '{"seen":"x"}' && plain.recent == null && plain.opened === null,
    `with the manifest as it is, nothing carries over (theme ${plain.theme}, recent ${JSON.stringify(plain.recent)})`);
} finally {
  await browser.close();
  server.kill();
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
