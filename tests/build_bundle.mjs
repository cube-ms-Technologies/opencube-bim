// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The release build (tools/build.mjs --bundle, npm run build), opened from a plain static server:
// - the page's module and each plugin's are bundles that share chunks/, each with its source map;
// - each bundle and chunk starts with the licence of the files it was made from, as its source map names them:
//   the company's, and MIT where three.js is in it (tools/reuse.mjs, licenceOf);
// - it opens and starts, with no error and nothing it asks for missing;
// - until it is ready it loads only the bundles, their chunks, the vendored code, the styles, the edition and
//   what the page names: no module of the app on its own, so none is loaded twice (once in a bundle, once
//   by its own address), which would make two of what the app keeps one of;
// - what it loads until it is ready keeps to the release's budget (tests/first-load.json, "bundled"):
//   its requests and its megabytes.
// It needs esbuild (npm ci); its browser part, Playwright with Chromium. Without them it says so and is skipped.
//   node tests/build_bundle.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip } from './support.mjs';

const require = createRequire(import.meta.url);
try { require.resolve('esbuild'); } catch { skip('esbuild is not installed (npm ci)'); }
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BUDGET = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'first-load.json'), 'utf8')).bundled;
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'opencube-bundle-'));
const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'tools', 'build.mjs'), out, '--bundle'], { encoding: 'utf8' });
ok(r.status === 0, `tools/build.mjs --bundle builds the app (${(r.stdout || r.stderr).trim().split('\n').pop()})`);

const plugins = fs.readdirSync(path.join(ROOT, 'plugins')).filter((id) => fs.existsSync(path.join(ROOT, 'plugins', id, 'index.ts'))).sort();
const entries = ['src/main.js', ...plugins.map((id) => `plugins/${id}/index.js`)];
// (REUSE reads no licence of this file in the banner looked for: the markers)
// REUSE-IgnoreStart
const SPDX = '// SPDX-License-Identifier: ';
// REUSE-IgnoreEnd
const isBundle = (f) => { const t = fs.existsSync(path.join(out, f)) ? fs.readFileSync(path.join(out, f), 'utf8') : ''; return /^[^\n]+\n\/\/ The source: About links it/.test(t) && t.startsWith(SPDX) && /\n\/\/# sourceMappingURL=\S+\.js\.map\n?$/.test(t); };
const notBundles = entries.filter((f) => !isBundle(f) || !fs.existsSync(path.join(out, `${f}.map`)));
const chunks = fs.existsSync(path.join(out, 'chunks')) ? fs.readdirSync(path.join(out, 'chunks')).filter((f) => f.endsWith('.js')) : [];
ok(!notBundles.length && chunks.length > 0, `the page's module and each of the ${plugins.length} plugins' are bundles with their source maps, sharing ${chunks.length} chunks${notBundles.length ? `; not: ${notBundles.slice(0, 4).join(', ')}` : ''}`);

// the licence each bundle and chunk says, against the files its source map names
const { licenceOf } = await import('../tools/reuse.mjs');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor', 'manifest.json'), 'utf8'));
const said = new Map(), wrong = [];
for (const f of [...entries, ...chunks.map((c) => `chunks/${c}`)].filter((x) => fs.existsSync(path.join(out, `${x}.map`)))) {
  const map = JSON.parse(fs.readFileSync(path.join(out, `${f}.map`), 'utf8'));
  const sources = map.sources.map((s) => path.relative(ROOT, path.resolve(path.dirname(path.join(out, f)), s)).replaceAll(path.sep, '/'));
  const line = fs.readFileSync(path.join(out, f), 'utf8').split('\n', 1)[0];
  said.set(f, { line, sources });
  if (line !== `${SPDX}${licenceOf(sources, manifest)}`) wrong.push(`${f}: ${line.slice(SPDX.length)}`);
}
const withThree = [...said].filter(([, v]) => v.sources.some((x) => x.startsWith('vendor/three')));
const ours = [...said].filter(([, v]) => v.sources.length && v.sources.every((x) => /^(src|plugins)\//.test(x) && x !== 'src/geometry/csg.ts'));
ok(said.size === entries.length + chunks.length && !wrong.length && withThree.length > 0 && withThree.every(([, v]) => /\bMIT\b/.test(v.line))
  && ours.length > 0 && ours.every(([, v]) => v.line === `${SPDX}AGPL-3.0-only`) && said.get('src/main.js')?.line === `${SPDX}AGPL-3.0-only`,
  `each of the ${said.size} bundles and chunks says the licence of what it was made from: MIT in the ${withThree.length} with three.js, the company's alone in the ${ours.length} of only its own code${wrong.length ? `; not: ${wrong.slice(0, 4).join(', ')}` : ''}`);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.map': 'application/json' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.join(out, rel);
  if (!file.startsWith(out) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
// (not counted for coverage, as the other browser tests are: what runs here is minified, and the bundles stand where
// modules would, so their lines would be counted as those modules' lines)
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [], notFound = [], asked = [];
  let ready = false;
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (res) => { if (res.status() === 404) notFound.push(new URL(res.url()).pathname); });
  page.on('requestfinished', async (q) => {
    if (ready) return;
    const s = await q.sizes().catch(() => null);
    asked.push({ url: new URL(q.url()).pathname.slice(1), bytes: s ? s.responseBodySize : 0 });
  });
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html`);
  await page.click('[data-do=setup]', { timeout: 120000 }).catch(() => {}); // (a first visit begins with setting up)
  await page.click('[data-do=samples]', { timeout: 120000 }).catch(() => {}); // (the start screen's sample models, and the first of them)
  await page.click('[data-do^=starter]').catch(() => {});
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 120000 }).catch(() => {});
  await page.waitForLoadState('networkidle');
  ready = true;
  const started = await page.evaluate(() => !!(window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView));
  const walls = await page.evaluate(() => window.opencubeApp?.doc?.byCat('wall').length ?? 0);
  ok(started && walls > 0 && !errors.length && !notFound.length, `the release opens from a plain static server and starts (${walls} walls; errors: ${errors.length ? errors.slice(0, 3).join(' | ') : 'none'}; missing: ${notFound.length ? notFound.slice(0, 3).join(', ') : 'none'})`);

  // what of the app it loads is bundles and chunks: a module loaded by its own address would be a second copy
  const own = asked.map((q) => q.url).filter((u) => /^(src|plugins)\/.*\.js$/.test(u) && !entries.includes(u));
  ok(asked.length > 0 && !own.length, `of the app it loads only bundles and chunks, so each module once${own.length ? `; also: ${own.slice(0, 5).join(', ')}` : ''}`);

  const bytes = asked.reduce((n, q) => n + q.bytes, 0), mb = (n) => (n / 1e6).toFixed(2);
  const kinds = {};
  for (const q of asked) { const k = q.url.split('/')[0] || 'index.html'; kinds[k] ||= { n: 0, b: 0 }; kinds[k].n++; kinds[k].b += q.bytes; }
  const by = Object.entries(kinds).sort((a, b) => b[1].b - a[1].b).map(([k, v]) => `${k} ${v.n} (${mb(v.b)} MB)`).join(', ');
  ok(asked.length <= BUDGET.requests, `it asks for no more than ${BUDGET.requests} files before it is ready (${asked.length}: ${by})`);
  ok(bytes <= BUDGET.megabytes * 1e6, `and no more than ${BUDGET.megabytes} MB of them (${mb(bytes)} MB)`);
} finally {
  await browser.close();
  server.close();
  fs.rmSync(out, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
