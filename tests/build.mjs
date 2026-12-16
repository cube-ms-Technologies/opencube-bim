// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The app built for a static web server (tools/build.mjs):
// - every module of the app is there as the JavaScript its importers name (doc.js for doc.ts), the
//   TypeScript with its types stripped and nothing else changed; no .ts file, test, tool or Python;
// - every relative import and every file a module names beside it (new URL('./x', import.meta.url))
//   is there, so a server that only serves files serves the whole app;
// - the page, the styles, the editions and the vendored code are copied as they are, the page with the
//   version stamped in it, and the commit where the checkout has no changes (About links its source to it);
// - the built app opens in a browser from a plain static server (no serve.py) and starts, with no
//   error and nothing it asks for missing (where Playwright is installed; else it says so).
//   node tests/build.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { pageCoverage } from './support.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const { strip } = await import('../tools/strip-types.mjs');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'opencube-build-'));
const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'tools', 'build.mjs'), out], { encoding: 'utf8' });
ok(r.status === 0, `tools/build.mjs builds the app (${(r.stdout || r.stderr).trim().split('\n').pop()})`);

const walk = (dir, base = dir, acc = []) => {
  for (const n of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walk(p, base, acc); else acc.push(path.relative(base, p).replaceAll('\\', '/'));
  }
  return acc;
};
const built = walk(out);
const sources = ['src', 'plugins'].flatMap((d) => walk(path.join(ROOT, d), ROOT)).filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts') && !/(^|\/)tests\//.test(f) && !f.startsWith('src/plugin-api/'));
const wrong = sources.filter((f) => {
  const js = path.join(out, f.replace(/\.ts$/, '.js'));
  return !fs.existsSync(js) || fs.readFileSync(js, 'utf8') !== strip(fs.readFileSync(path.join(ROOT, f), 'utf8'));
});
ok(sources.length > 440 && !wrong.length, `every module is there as the JavaScript it is imported as, its types stripped (${sources.length}; not the plugin API's types, which hold nothing to run)${wrong.length ? `: not ${wrong.slice(0, 5).join(', ')}` : ''}`);
const extra = built.filter((f) => /\.[cm]?ts$/.test(f) || /(^|\/)tests\//.test(f) || f.endsWith('.py') || f.startsWith('tools/'));
// the page's policy as a header for every file, with who may frame the page (no one): a meta tag does not reach the
// workers that read files, and cannot say who may frame it (_headers, as Netlify and Cloudflare Pages read it)
const metaPolicy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'))?.[1];
const headersFile = fs.existsSync(path.join(out, '_headers')) ? fs.readFileSync(path.join(out, '_headers'), 'utf8') : '';
ok(!!metaPolicy && headersFile === `/*\n  Content-Security-Policy: ${metaPolicy}; frame-ancestors 'none'\n`, `the build gives the page's Content Security Policy as a header for every file, with frame-ancestors 'none' (dist/_headers: ${JSON.stringify(headersFile.slice(0, 80))})`);
ok(!extra.length, `no TypeScript source, test, tool or Python is in it${extra.length ? `: ${extra.slice(0, 5).join(', ')}` : ''}`);
const same = ['styles/app.css', 'editions/open.json', 'vendor/three.module.js', 'LICENSE'].filter((f) => !fs.existsSync(path.join(out, f)) || !fs.readFileSync(path.join(out, f)).equals(fs.readFileSync(path.join(ROOT, f))));
ok(!same.length, `the styles, the editions, the vendored code and the licence are copied as they are${same.length ? `: not ${same.join(', ')}` : ''}`);
// the page: as it is, with the version and (from a checkout with no changes) the commit after the edition's meta
const builtPage = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
const stampRe = /\n<meta name="opencube-build" content="(\d+\.\d+\.\d+) \(([0-9a-f]{7})?(, modified)?,? ?(\d{4}-\d{2}-\d{2})\)">(?:\n<meta name="opencube-commit" content="([0-9a-f]{40})">)?/;
const stamped = stampRe.exec(builtPage);
const gitOut = (...a) => { const g = spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' }); return g.status === 0 ? g.stdout.trim() : null; };
const head = gitOut('rev-parse', 'HEAD'), dirty = head !== null && !!gitOut('status', '--porcelain', '--untracked-files=no');
ok(!!stamped && builtPage.replace(stampRe, '') === fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  && (head ? stamped[2] === head.slice(0, 7) && (dirty ? !!stamped[3] && !stamped[5] : !stamped[3] && stamped[5] === head) : !stamped[2] && !stamped[5]),
  `the page is copied as it is, with its version stamped${head ? ` and the commit (${dirty ? 'marked modified, with no commit link, as this checkout has changes' : head.slice(0, 7)})` : ''}: ${stamped?.[0].trim().replace(/\n/g, ' ') || 'no stamp'}`);

// every relative address a module names resolves in the built tree
const missing = [];
for (const f of built.filter((x) => x.endsWith('.js') && !x.startsWith('vendor/'))) {
  // (what the comments name is not imported: their examples are left out)
  const text = fs.readFileSync(path.join(out, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
  for (const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|new URL\(\s*)(['"])(\.{1,2}\/[^'"]+)\1/g)) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[2].split(/[?#]/)[0]));
    if (!fs.existsSync(path.join(out, target))) missing.push(`${f} -> ${m[2]}`);
  }
}
ok(!missing.length, `every relative import and file a module names is in the build${missing.length ? `: missing ${missing.slice(0, 5).join(', ')}` : ''}`);

// it does not build into a folder of the repository's own, which it would delete (the folder is made afresh),
// nor over a file: tried in a copy of a repository's outline, with the tool, so nothing here is at stake
{
  const fake = fs.mkdtempSync(path.join(os.tmpdir(), 'opencube-buildroot-'));
  for (const d of ['tools', 'src', 'plugins', 'styles', 'editions', 'vendor', 'tests']) fs.mkdirSync(path.join(fake, d));
  for (const f of ['build.mjs', 'strip-types.mjs']) fs.copyFileSync(path.join(ROOT, 'tools', f), path.join(fake, 'tools', f));
  fs.writeFileSync(path.join(fake, 'src', 'app.ts'), 'export const a: number = 1;\n');
  fs.writeFileSync(path.join(fake, 'index.html'), '<!doctype html>\n');
  const into = (dir) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(fake, 'tools', 'build.mjs'), dir], { cwd: fake, encoding: 'utf8' });
  const tried = ['src', 'plugins/build', 'tools', 'tests/out', '.git', 'index.html'].map((d) => [d, into(d).status]);
  const kept = ['src/app.ts', 'tools/build.mjs', 'plugins', 'tests', 'index.html'].every((f) => fs.existsSync(path.join(fake, f)));
  ok(tried.every(([, s]) => s === 2) && kept, `building into src, a folder inside plugins, tools, tests or .git, or over index.html is refused, and they are left as they were${tried.some(([, s]) => s !== 2) ? ` (built into: ${tried.filter(([, s]) => s !== 2).map(([d]) => d).join(', ')})` : ''}`);
  ok(into('dist').status === 0 && fs.readFileSync(path.join(fake, 'dist', 'src', 'app.js'), 'utf8') === strip('export const a: number = 1;\n') && into('dist').status === 0,
    'it builds into a folder of its own there, again and again, as before');
  // a folder that is there with files no build wrote (a mistyped path: someone's documents) is not deleted;
  // --force says to delete them, and an empty folder is built into
  const theirs = fs.mkdtempSync(path.join(os.tmpdir(), 'opencube-theirs-'));
  fs.writeFileSync(path.join(theirs, 'thesis.docx'), 'mine');
  const refusedTheirs = into(theirs);
  const keptTheirs = fs.existsSync(path.join(theirs, 'thesis.docx'));
  const forced = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(fake, 'tools', 'build.mjs'), theirs, '--force'], { cwd: fake, encoding: 'utf8' });
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'opencube-empty-'));
  ok(refusedTheirs.status === 2 && keptTheirs && /--force/.test(refusedTheirs.stderr) && forced.status === 0 && !fs.existsSync(path.join(theirs, 'thesis.docx'))
    && fs.existsSync(path.join(theirs, '.opencube-build')) && into(empty).status === 0,
    `a folder with files no build wrote is refused and left as it was (${refusedTheirs.stderr.trim().split('\n').pop()}); --force builds into it, and so does an empty one`);
  fs.rmSync(theirs, { recursive: true, force: true }); fs.rmSync(empty, { recursive: true, force: true });
  // the files an edition's branding names (its logo, its page icon) are carried, wherever they are in the folder;
  // a path that is not a file of its own is not followed, and one that is not there is said
  fs.mkdirSync(path.join(fake, 'brand'));
  fs.writeFileSync(path.join(fake, 'brand', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  fs.writeFileSync(path.join(fake, 'brand', 'icon.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(path.join(fake, 'secret.svg'), '<svg/>');
  fs.writeFileSync(path.join(fake, 'editions', 'demo.json'), JSON.stringify({ id: 'demo', plugins: [], branding: { logo: { src: 'brand/logo.svg' }, icon: 'brand/icon.png' } }));
  fs.writeFileSync(path.join(fake, 'editions', 'stray.json'), JSON.stringify({ id: 'stray', plugins: [], branding: { logo: { src: 'brand/../secret.svg' }, icon: 'brand/missing.svg' } }));
  const b = into('dist');
  const got = (f) => fs.existsSync(path.join(fake, 'dist', f)) && fs.readFileSync(path.join(fake, 'dist', f)).equals(fs.readFileSync(path.join(fake, f)));
  ok(b.status === 0 && got('brand/logo.svg') && got('brand/icon.png') && !fs.existsSync(path.join(fake, 'dist', 'secret.svg'))
    && !fs.existsSync(path.join(fake, 'dist', 'brand', 'missing.svg')) && /editions\/stray\.json names brand\/missing\.svg/.test(b.stderr) && !/secret/.test(b.stderr),
    `the files an edition's branding names (its logo and page icon) are carried into the build from wherever they are; a path out of the folder is not followed, and a file that is not there is said (${b.stderr.trim().split('\n').pop()})`);
  fs.rmSync(fake, { recursive: true, force: true });
}

// ------------------------------------------------------------------ in a browser, from a plain static server
const require = createRequire(import.meta.url);
let chromium = null;
try { ({ chromium } = require('playwright')); } catch { console.log('SKIP (the browser part) Playwright is not installed'); }
if (chromium) {
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.glb': 'model/gltf-binary' };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.join(out, rel);
    if (!file.startsWith(out) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = pageCoverage(await chromium.launch());
  const errors = [], notFound = [];
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', (res) => { if (res.status() === 404) notFound.push(new URL(res.url()).pathname); });
    await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
    await page.goto(`${base}/index.html?nostart`);
    await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 }).catch(() => {});
    const started = await page.evaluate(() => !!(window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView));
    const walls = await page.evaluate(() => window.opencubeApp?.doc?.byCat('wall').length ?? 0);
    ok(started && walls > 0 && !errors.length && !notFound.length, `the built app opens from a plain static server and starts (${walls} walls in its project; errors: ${errors.length ? errors.slice(0, 3).join(' | ') : 'none'}; not found: ${notFound.slice(0, 3).join(', ') || 'none'})`);
  } finally {
    await browser.close();
    server.close();
  }
}

fs.rmSync(out, { recursive: true, force: true });
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
