// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An overlay: a folder laid out like this repository (plugins/<id>/, editions/<name>.json, tests/,
// vendor/...) whose files join this repository's as if they were in it. It is how plugins and editions
// made in a repository of their own run on this one: their modules import this repository's by the
// same relative paths (../../src/..., ../<plugin>/...), and this repository finds their plugins and
// editions where it looks for its own. OPENCUBE_OVERLAY names the folder.
//
// Every path of the joined tree has one owner. A path in both folders is an error: an overlay adds
// files, it never replaces one of this repository's. The overlay's own README, LICENSE and start
// scripts, the names at its top that start with a dot, and a copy of this repository inside it (where
// it keeps one) are its own, and never part of the tree. A folder may be in both (its listing is both
// folders'), but a plugin's folder belongs to one of them.
//
// Importing this module makes Node resolve modules over both folders: an import whose file is not
// where it points (a relative or file: one) is looked for as TypeScript (x.ts for x.js: the app's modules
// are TypeScript, imported by the names of the JavaScript they are served as), at the same path in the other folder, and
// the module found is named by its real path, so no module is ever loaded twice. tools/run-tests.mjs
// loads it before each test (NODE_OPTIONS=--import), and tests/harness.mjs imports it first. It also
// resolves "three" as the page's import map does. Files read with node:fs are not resolved this way:
// locate(path) and list(folder) find them.
import fs from 'node:fs';
import path from 'node:path';
import module from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const real = (p) => fs.realpathSync.native(p);
// the path of `file` inside `root` ('a/b.js', with forward slashes), or null when it is not inside it
const inside = (root, file) => {
  const r = path.relative(root, file);
  return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)) ? r.split(path.sep).join('/') : null;
};

/** This repository's folder (its real path). */
export const FOUNDATION = real(fileURLToPath(new URL('..', import.meta.url)));

/** The overlay's folder (its real path), or null when there is none. */
export const OVERLAY = (() => {
  const named = process.env.OPENCUBE_OVERLAY;
  if (!named) return null;
  const dir = path.resolve(named);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`OPENCUBE_OVERLAY names ${dir}, which is not a folder.`);
  const r = real(dir);
  if (inside(FOUNDATION, r) !== null) throw new Error(`The overlay ${r} is this repository or a folder in it: an overlay is a folder of its own.`);
  return r;
})();

// the folder of the overlay that holds a copy of this repository, if it keeps one there ('opencube')
const MOUNT = OVERLAY && inside(OVERLAY, FOUNDATION);
const OWN_TOP = /^(readme|license|licence)(\..*)?$|^start\./i;

/** Is this path of the overlay part of the joined tree? (its top-level own files and its copy of this repository are not) */
export function inTree(rel) {
  const top = rel.split('/')[0];
  return !(top.startsWith('.') || (rel === top && OWN_TOP.test(top)) || (MOUNT && (rel === MOUNT || rel.startsWith(`${MOUNT}/`))));
}

const normal = (rel) => path.posix.normalize(String(rel).replaceAll('\\', '/')).replace(/^\.\/|\/$/g, '');

/** The folder that holds this path of the joined tree (this repository's first), or null when neither does. */
export function owner(rel) {
  rel = normal(rel);
  if (fs.existsSync(path.join(FOUNDATION, rel))) return FOUNDATION;
  if (OVERLAY && rel !== '.' && inTree(rel) && fs.existsSync(path.join(OVERLAY, rel))) return OVERLAY;
  return null;
}

/** Where this path of the joined tree is on disk: the folder that holds it, or this repository's when neither does. */
export function locate(rel) {
  rel = normal(rel);
  return path.join(owner(rel) || FOUNDATION, rel === '.' ? '' : rel);
}

/** The names in this folder of the joined tree: both folders', sorted. */
export function list(dir) {
  dir = normal(dir);
  const names = new Set();
  const here = path.join(FOUNDATION, dir === '.' ? '' : dir);
  if (fs.existsSync(here) && fs.statSync(here).isDirectory()) for (const n of fs.readdirSync(here)) names.add(n);
  if (OVERLAY) {
    const there = path.join(OVERLAY, dir === '.' ? '' : dir);
    if (fs.existsSync(there) && fs.statSync(there).isDirectory()) {
      for (const n of fs.readdirSync(there)) if (inTree(dir === '.' ? n : `${dir}/${n}`)) names.add(n);
    }
  }
  return [...names].sort();
}

// what a walk of the overlay leaves out: what tests, builds and tools write
const SKIP = new Set(['node_modules', '__pycache__', 'dist-site']);
// (each edition's own lists, which the runner reads from the overlay in place of this one's)
const OWN_LISTS = new Set(['tests/expected-skips.json', 'tests/quarantine.json']);

// a module's other name: x.ts for x.js and x.js for x.ts (one module, served as x.js either way)
const twin = (rel) => (/\.js$/.test(rel) ? rel.replace(/\.js$/, '.ts') : /\.ts$/.test(rel) && !/\.d\.ts$/.test(rel) ? rel.replace(/\.ts$/, '.js') : rel);

/**
 * The overlay's paths that this repository has too: [rel]. Files only (a module counts by either name,
 * x.js or x.ts: both are served as x.js); and a plugin's folder that is in both. Empty when there is no overlay.
 * Not tests/expected-skips.json or tests/quarantine.json: each edition has its own, and the runner reads the overlay's in place of this one's.
 */
export function collisions() {
  if (!OVERLAY) return [];
  const out = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(OVERLAY, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!inTree(r) || SKIP.has(e.name) || e.name.startsWith('.') || r === 'tests/out' || OWN_LISTS.has(r)) continue;
      if (e.isDirectory()) {
        if (/^plugins\/[^/]+$/.test(r) && fs.existsSync(path.join(FOUNDATION, r))) { out.push(`${r}/`); continue; }
        walk(r);
      } else if (fs.existsSync(path.join(FOUNDATION, r)) || fs.existsSync(path.join(FOUNDATION, twin(r)))) out.push(r);
    }
  };
  walk('');
  return out.sort();
}

/** The environment for a process that runs a tree of its own (a built edition): without the overlay. */
export function treeEnv(env = process.env) {
  const out = { ...env };
  for (const k of Object.keys(out)) if (k.startsWith('OPENCUBE_')) delete out[k];
  if (out.NODE_OPTIONS) out.NODE_OPTIONS = out.NODE_OPTIONS.split(/\s+/).filter((o) => o && !o.includes('overlay.mjs')).join(' ');
  if (!out.NODE_OPTIONS) delete out.NODE_OPTIONS;
  return out;
}

/** The same path in the other folder, if the file is there: what an import that misses its file finds. */
function across(file) {
  const inF = inside(FOUNDATION, file); // (this repository first: a copy of it inside the overlay is this repository)
  if (inF !== null) {
    const o = path.join(OVERLAY, inF);
    return inF && inTree(inF) && fs.existsSync(o) ? o : null;
  }
  const inO = inside(OVERLAY, file);
  if (inO) {
    const f = path.join(FOUNDATION, inO);
    return inTree(inO) && fs.existsSync(f) ? f : null;
  }
  return null;
}

/**
 * What an import that misses its file finds: a module the app writes in TypeScript is imported by the
 * name of the JavaScript it is served as ('./doc.js' for doc.ts), here or in the other folder.
 */
function existing(file) {
  const ts = /\.js$/.test(file) ? file.replace(/\.js$/, '.ts') : null;
  if (ts && fs.existsSync(ts)) return ts;
  if (!OVERLAY) return null;
  return across(file) || (ts && across(ts));
}

const THREE = pathToFileURL(path.join(FOUNDATION, 'vendor', 'three.module.js')).href;
const RELATIVE = /^(\.{1,2}\/|\/|file:)/;

// (once, whoever imports this first: the preload, or tests/harness.mjs)
if (!globalThis.__opencubeOverlay) {
  globalThis.__opencubeOverlay = true;
  if (typeof module.registerHooks !== 'function') throw new Error(`Node ${process.versions.node} cannot run the tests: they need Node 22.15 or later (module.registerHooks).`);
  // (the app is TypeScript, run with its types stripped: Node does that from 22.18)
  if (!process.features?.typescript) throw new Error(`Node ${process.versions.node} does not strip TypeScript's types here: openCUBE BIM needs Node 22.18 or later (or 22.13 or later with --experimental-strip-types, which tools/run-tests.mjs adds).`);
  // every .ts here is an ES module, and so is every .js imported (the vendored ones: three.js, web-ifc's for the
  // browser): said, so Node need not try one as CommonJS first and warn that it had to. package.json gives no
  // "type", since web-ifc's Node build (vendor/web-ifc/node/), which the tests require(), is CommonJS. A package
  // installed from npm (node_modules: esbuild, which the release build imports) keeps the format it says it has.
  const ours = (url) => url.startsWith('file:') && !url.includes('/node_modules/');
  const typed = (r, ctx) => (ours(r.url) && r.url.endsWith('.ts') ? { ...r, format: 'module-typescript' }
    : ours(r.url) && r.url.endsWith('.js') && !ctx.conditions?.includes('require') ? { ...r, format: 'module' } : r);
  module.registerHooks({
    resolve(spec, ctx, next) {
      if (spec === 'three') return { url: THREE, format: 'module', shortCircuit: true };
      if (RELATIVE.test(spec) && ctx.parentURL?.startsWith('file:')) {
        const url = new URL(spec, ctx.parentURL);
        if (url.protocol === 'file:') {
          const file = fileURLToPath(url);
          if (!fs.existsSync(file)) {
            const other = existing(file);
            if (other) {
              const found = pathToFileURL(real(other));
              found.search = url.search; found.hash = url.hash;
              return typed({ url: found.href, shortCircuit: true }, ctx);
            }
          }
        }
      }
      return typed(next(spec, ctx), ctx);
    },
  });
}
