// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the page loads before the app is ready, held to a budget: node tests/first_load.mjs
//
// The app is served from this folder (serve.py) and opened in headless Chromium, as a user opens it, and
// what it asks for until the app is ready (a project open in a view) is counted: the requests, and the
// bytes of their answers. tests/first-load.json is the budget, with some room above what the app loads
// now; this fails when either goes over it, so the page cannot grow much without a change to the budget,
// which a review sees. Each request is to the app itself: nothing outside it is asked for.
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
import fs from 'node:fs';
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
const BUDGET = JSON.parse(fs.readFileSync(new URL('./first-load.json', import.meta.url), 'utf8'));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());
try {
  const page = await browser.newPage();
  const asked = [], outside = [];
  let ready = false;
  page.on('request', (r) => { if (!r.url().startsWith(base)) outside.push(r.url()); });
  page.on('requestfinished', async (r) => {
    if (ready) return;
    const s = await r.sizes().catch(() => null);
    asked.push({ url: r.url().slice(base.length + 1), bytes: s ? s.responseBodySize : 0 });
  });
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html`);
  await page.click('[data-do=setup]', { timeout: 120000 }); // (a first visit begins with setting up)
  await page.click('[data-do=samples]', { timeout: 120000 }); // (the start screen's sample models)
  await page.click('[data-do^=starter]'); // (the first of them: it opens, and its view is drawn)
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 120000 });
  await page.waitForLoadState('networkidle');
  ready = true;
  const bytes = asked.reduce((a, r) => a + r.bytes, 0), mb = (n) => (n / 1e6).toFixed(2);
  const kinds = {};
  for (const r of asked) { const k = r.url.split('/')[0].split('?')[0]; kinds[k] ||= { n: 0, b: 0 }; kinds[k].n++; kinds[k].b += r.bytes; }
  const by = Object.entries(kinds).sort((a, b) => b[1].b - a[1].b).map(([k, v]) => `${k} ${v.n} (${mb(v.b)} MB)`).join(', ');
  ok(asked.length <= BUDGET.requests, `the page asks for no more than ${BUDGET.requests} files before the app is ready (${asked.length}: ${by})`);
  ok(bytes <= BUDGET.megabytes * 1e6, `and no more than ${BUDGET.megabytes} MB of them (${mb(bytes)} MB)`);
  ok(!outside.length, `and asks nothing outside the app${outside.length ? `: ${outside.slice(0, 3).join(', ')}` : ''}`);
  ok(asked.length > 1 && bytes > 0, 'what it loads is counted (a page that counted nothing would pass any budget)');
} finally { await browser.close(); }
process.exit(fails ? 1 : 0);
