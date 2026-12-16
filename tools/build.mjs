// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The app for a static web server: node tools/build.mjs [outDir] [--force] [--bundle]   (default: dist/)
//
// The app is TypeScript. serve.py serves it as it is, each module with its types stripped as it is asked
// for; any other web server needs the JavaScript written out, and this writes it: what the page loads
// (index.html, src/, plugins/, styles/, editions/, vendor/) and the licences, every .ts module as the
// .js file it is imported by (tools/strip-types.mjs: the same text with its types blanked out). Not the
// tests, the tools, the docs, the plugins' tests or their server code (server.py: serve.py's, not a
// static server's), nor src/plugin-api/ (types only: nothing in it runs), nor a declaration file (.d.ts,
// .d.mts: the types of the vendored code beside it; types/, which holds the rest, is not copied). The folder is made afresh:
// a folder that is there already is deleted first only where a build made it (it holds the file MARK, which every
// build writes) or it is empty, or --force is given; any other is refused, so a mistyped path deletes nothing.
// The files an edition's branding names (its logo and page icon: docs/PLUGINS.md, Editions) are carried too,
// wherever they are in this folder; one that is not here is said, and the app shows what it would without it.
// The page is stamped with the version, and with the commit it was built from where this is a git checkout
// (meta opencube-build and opencube-commit): About shows them, and links its Source code to that commit, as
// the AGPL-3.0 asks of a program people use over a network. A checkout with changes not committed is stamped
// "modified" and gets no commit link: what runs is not what that commit holds. The stamp's date is the commit's
// (or SOURCE_DATE_EPOCH's), not the build's: the same commit builds to the same bytes, whenever it is built.
//
// --bundle (npm run build, the release) also bundles what the page loads, as esbuild (package.json pins it) bundles
// it: the page's module (src/main.js) and each plugin's (plugins/<id>/index.js, which an edition loads by its address)
// are written as bundles that share the rest in chunks/, minified, with a source map beside each, so the page loads
// a few files where it loaded hundreds, and each module of the app once, whichever bundle reaches it first. A module
// that names a file beside it (new URL('./x', import.meta.url)) names it from where its source is, as unbundled. The
// modules a worker loads stay as they are (a worker is a page of its own, and loads them itself).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { strip } from './strip-types.mjs';
import { spawnSync } from 'node:child_process';

// the first line of each bundle, kept for its licence until the bundle is written (the markers keep REUSE from
// reading a licence of this file in it)
// REUSE-IgnoreStart
const SPDX = '// SPDX-License-Identifier: ';
// REUSE-IgnoreEnd
const LICENCE_LINE = `${SPDX}(the licence of what it holds)`;

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2), FORCE = args.includes('--force'), BUNDLE = args.includes('--bundle');
const OUT = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, 'dist'));
/** The file every build writes into its folder: a folder that has it may be made afresh. */
const MARK = '.opencube-build';
if (OUT === ROOT || !path.relative(OUT, ROOT).startsWith('..') && path.relative(OUT, ROOT) !== '') {
  console.error(`build: ${OUT} is this repository or a folder above it; give a folder of its own.`);
  process.exit(2);
}

const FOLDERS = ['src', 'plugins', 'styles', 'editions', 'vendor'];
const FILES = ['index.html', 'LICENSE', 'NOTICE', 'THIRD-PARTY-NOTICES.md', 'sbom.cdx.json'];

// Nor a folder of the repository's own, or one inside it (the folder is made afresh: src would be deleted), nor a file.
const inside = path.relative(ROOT, OUT), top = inside.split(path.sep)[0].toLowerCase();
const OWN = [...FOLDERS, 'tools', 'tests', 'docs', 'types'];
if ((!inside.startsWith('..') && !path.isAbsolute(inside) && (OWN.includes(top) || top.startsWith('.'))) || (fs.existsSync(OUT) && !fs.statSync(OUT).isDirectory())) {
  console.error(`build: ${OUT} is a folder or file of this repository's own, which the build would delete; give a folder of its own.`);
  process.exit(2);
}
// a folder that is there, is not empty and was not made by a build is someone's: it is not deleted
if (fs.existsSync(OUT) && fs.readdirSync(OUT).length && !fs.existsSync(path.join(OUT, MARK)) && !FORCE) {
  console.error(`build: ${OUT} has files a build did not write (no ${MARK} in it), which the build would delete; give an empty or new folder, or add --force to delete them.`);
  process.exit(2);
}
// (what a static site does not serve: tests, Python and what it writes, and the plugin API's types, which hold nothing to run)
const skip = (rel) => /(^|\/)(tests|__pycache__|node_modules)(\/|$)|\.py$|(^|\/)\.|^src\/plugin-api(\/|$)/.test(rel);

let modules = 0, files = 0;
const write = (rel, data) => {
  const to = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, data);
};
const copy = (rel) => {
  if (skip(rel)) return;
  const from = path.join(ROOT, rel);
  if (fs.statSync(from).isDirectory()) { for (const n of fs.readdirSync(from).sort()) copy(`${rel}/${n}`); return; }
  if (/\.d\.[cm]?ts$/.test(rel)) return;
  if (rel.endsWith('.ts')) { write(rel.replace(/\.ts$/, '.js'), strip(fs.readFileSync(from, 'utf8'))); modules++; return; }
  write(rel, fs.readFileSync(from));
  files++;
};

// A file an edition's branding names: a path in the app's folder to an SVG or PNG, never an address, a path
// from the top or out of the folder, or a hidden name (the rule src/ui/brand.ts takes them by, ownFile).
const OWN_FILE = /^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(?:svg|png)$/i;
/** The files the editions' branding names, [[edition, path]], from the manifests in editions/. */
function brandFiles() {
  const dir = path.join(ROOT, 'editions'), out = [];
  for (const n of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort() : []) {
    let b = null;
    try { b = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'))?.branding; } catch { continue; }
    for (const f of [b?.logo?.src, b?.icon]) if (typeof f === 'string' && OWN_FILE.test(f.trim())) out.push([`editions/${n}`, f.trim()]);
  }
  return out;
}

fs.rmSync(OUT, { recursive: true, force: true });
for (const d of FOLDERS) copy(d);
for (const f of FILES) if (fs.existsSync(path.join(ROOT, f))) copy(f);
for (const [from, f] of brandFiles()) {
  if (fs.existsSync(path.join(OUT, f))) continue;
  if (fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).isFile()) copy(f);
  if (!fs.existsSync(path.join(OUT, f))) console.warn(`build: ${from} names ${f} in its branding, which is not a file here to carry; the app shows what it would without it.`);
}
// the version, and the commit where there is one
const brandFile = path.join(ROOT, 'src/ui/brand.ts');
const VERSION = (fs.existsSync(brandFile) && /export const VERSION = '([^']+)'/.exec(fs.readFileSync(brandFile, 'utf8'))?.[1]) || '0.0.0';
const git = (...a) => { const r = spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; };
const commit = git('rev-parse', 'HEAD');
const modified = commit !== null && !!git('status', '--porcelain', '--untracked-files=no');
// (the date is the commit's, or SOURCE_DATE_EPOCH's where it is set, as reproducible builds have it: never the
// day of the build, so the same commit builds to the same bytes on any day; tests/build_reproducible.mjs)
const epoch = Number(process.env.SOURCE_DATE_EPOCH);
const day = Number.isInteger(epoch) && epoch >= 0 && process.env.SOURCE_DATE_EPOCH?.trim() ? new Date(epoch * 1000).toISOString().slice(0, 10)
  : (commit && git('log', '-1', '--format=%cs', commit)) || new Date().toISOString().slice(0, 10);
const stamp = `${VERSION} (${commit ? `${commit.slice(0, 7)}${modified ? ', modified' : ''}, ` : ''}${day})`;
const metas = `<meta name="opencube-build" content="${stamp}">${commit && !modified ? `\n<meta name="opencube-commit" content="${commit}">` : ''}`;
const page = path.join(OUT, 'index.html');
if (fs.existsSync(page)) fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace(/(<meta name="opencube-edition"[^>]*>)/, `$1\n${metas}`));
// The page's Content Security Policy as a header for every file, with who may show it in a frame (no one), in
// the form Netlify and Cloudflare Pages read (_headers): a meta tag does not reach the workers that read files,
// and cannot say who may frame the page. Any other host should send the same header (README.md, Running it).
const policy = fs.existsSync(page) ? /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(fs.readFileSync(page, 'utf8'))?.[1] : null;
fs.writeFileSync(path.join(OUT, '_headers'), `/*\n  Content-Security-Policy: ${policy ? `${policy}; ` : ''}frame-ancestors 'none'\n`);
const bundled = BUNDLE ? await bundle() : null;
fs.writeFileSync(path.join(OUT, MARK), 'Written by tools/build.mjs: the next build deletes this folder and makes it afresh.\n');
console.log(`${path.relative(process.cwd(), OUT) || OUT}: ${modules} modules written as JavaScript, ${files} other files${bundled ? `; ${bundled}` : ''}; version ${stamp}`);

/** --bundle: the page's module and each plugin's, bundled over the modules written above (the header says how). */
async function bundle() {
  let esbuild;
  try { esbuild = await import('esbuild'); } catch (err) {
    console.error(`build: --bundle needs esbuild, as package.json pins it (npm ci): ${err.message.split('\n')[0]}`);
    process.exit(2);
  }
  const entryPoints = [{ in: 'src/main.ts', out: 'src/main' }];
  for (const id of fs.readdirSync(path.join(ROOT, 'plugins')).sort()) {
    if (fs.existsSync(path.join(ROOT, 'plugins', id, 'index.ts'))) entryPoints.push({ in: `plugins/${id}/index.ts`, out: `plugins/${id}/index` });
  }
  // A module's own address (import.meta.url) is where its source is, from the folder the page is in: a bundle is
  // somewhere else, and what a module names beside it (a vendored library, a worker, the editions) is not beside that.
  const ownAddress = {
    name: 'own-address',
    setup(b) {
      b.onLoad({ filter: /\.ts$/ }, async ({ path: file }) => {
        const text = await fs.promises.readFile(file, 'utf8');
        if (!text.includes('import.meta.url')) return undefined;
        const rel = path.relative(ROOT, file).replaceAll(path.sep, '/').replace(/\.ts$/, '.js');
        return { contents: text.replaceAll('import.meta.url', `new URL(${JSON.stringify(rel)}, document.baseURI).href`), loader: 'ts' };
      });
    },
  };
  // A name the page's import map gives a file (three) is that file, bundled with the rest: minified, and only what
  // the app uses of it (the import map stays for the modules a page loads on its own: none, in the release).
  const imports = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'))?.[1] || '{}').imports || {};
  const pageImports = {
    name: 'page-imports',
    setup(b) {
      for (const [name, to] of Object.entries(imports)) {
        b.onResolve({ filter: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }, () => ({ path: path.join(ROOT, to) }));
      }
    },
  };
  const result = await esbuild.build({
    absWorkingDir: ROOT, entryPoints, outdir: OUT, bundle: true, splitting: true, format: 'esm', platform: 'browser', target: 'es2022',
    chunkNames: 'chunks/[name]-[hash]', minify: true, keepNames: true, sourcemap: 'linked', legalComments: 'eof',
    // (the licence of what a bundle holds, on a line of its own so that it is an SPDX expression a tool can read: a
    // line kept for it here, written below from what went into each; the vendored code keeps its own notices too)
    banner: { js: `${LICENCE_LINE}\n// The source: About links it; others' code: THIRD-PARTY-NOTICES.md` },
    // (what only Node reads is not in a browser)
    external: ['node:*'], plugins: [ownAddress, pageImports], logLevel: 'silent', metafile: true,
  });
  if (result.warnings.length) {
    for (const w of result.warnings) console.error(`build: ${w.location ? `${w.location.file}:${w.location.line}: ` : ''}${w.text}`);
    process.exit(1);
  }
  // Each bundle and chunk says the licence of the files it was made from: the company's, and MIT where three.js is
  // in it, say (tools/reuse.mjs, licenceOf). The line is replaced where it stands, so the source maps stay true.
  const { licenceOf } = await import('./reuse.mjs');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor', 'manifest.json'), 'utf8'));
  for (const [f, o] of Object.entries(result.metafile.outputs)) {
    if (!f.endsWith('.js')) continue;
    const file = path.resolve(ROOT, f), text = fs.readFileSync(file, 'utf8');
    if (!text.startsWith(LICENCE_LINE)) { console.error(`build: ${f} does not start with the line for its licence`); process.exit(1); }
    const inputs = Object.keys(o.inputs).map((p) => path.relative(ROOT, path.resolve(ROOT, p)).replaceAll(path.sep, '/'));
    fs.writeFileSync(file, `${SPDX}${licenceOf(inputs, manifest)}${text.slice(LICENCE_LINE.length)}`);
  }
  const outputs = Object.keys(result.metafile.outputs).filter((f) => f.endsWith('.js'));
  const bytes = outputs.reduce((n, f) => n + result.metafile.outputs[f].bytes, 0);
  return `${entryPoints.length} bundles and ${outputs.length - entryPoints.length} chunks (${(bytes / 1e6).toFixed(2)} MB)`;
}
