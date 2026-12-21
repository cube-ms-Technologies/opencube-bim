// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How much of the app the tests run, line by line: node tools/coverage.mjs [options]
//
// Each Node process the tests start writes, where NODE_V8_COVERAGE names a folder, what of each module
// ran (V8's own count of each block, no tool between); a browser test writes what ran of the page's
// modules there too (tests/support.mjs, pageCoverage). This reads them all and counts, for each module
// of the app (src/, plugins/; not their tests), the lines of code that ran in any of them: a line of
// code is one a statement or an expression begins on (TypeScript's parser says which; types, which
// Node takes out as it reads TypeScript, leaving each character where it was, are none), and it ran
// when the block it begins in did. A module no test loads counts every line of it as not run. Needs
// TypeScript (npm ci), as the type check does.
//
//   --run          run the tests (tools/run-tests.mjs, with the arguments after --) into a new folder first
//   --dir DIR      the folder to read (tests/out/coverage by default; --run empties it first)
//   --check        fail when a part of the app (src/<folder>, plugins/<id>) runs less of its code than
//                  its floor in tests/coverage.json: what a part's tests cover only goes up; and warn of
//                  a floor that fell behind, more than a point under where the part's measure would put it
//   --summary FILE write what was measured of each part to FILE, as JSON (the workflow keeps it as the
//                  run's artifact, coverage-summary)
//   --from FILE    read what was measured from such a summary instead of from --dir
//   --write        raise tests/coverage.json's floors to what was measured, less the margin (a floor
//                  never goes down)
//   --files PART   list the modules of a part, least covered first, with the lines not run of each
//
// tests/coverage.json holds each part's floor: what CI measured of it, rounded down to a tenth, less
// MARGIN (half a point), as a test that waits on a browser can take another path through a module.
// --check fails on a part below its floor and allows nothing more. CI is the measure the floors are
// set from, as a run on another machine can take other paths: raise them from the summary of a green
// run of the workflow (download its coverage-summary artifact, then
// node tools/coverage.mjs --from coverage-summary.json --write).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire, stripTypeScriptTypes } from 'node:module';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASE = path.join(ROOT, 'tests', 'coverage.json');
export const MARGIN = 0.5;

// ------------------------------------------------------------------ the app's modules and their lines of code
/** The app's modules: src/ and plugins/, TypeScript and JavaScript, not their tests or declarations. */
export function appModules(root = ROOT) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'tests' && e.name !== 'node_modules') walk(p); continue; }
      if (/\.(ts|js|mjs)$/.test(e.name) && !e.name.endsWith('.d.ts')) out.push(path.relative(root, p).split(path.sep).join('/'));
    }
  };
  for (const top of ['src', 'plugins']) if (fs.existsSync(path.join(root, top))) walk(path.join(root, top));
  return out.sort();
}

/** The part of the app a module is in: src/<folder> (src for one directly in src/), or plugins/<id>. */
export const partOf = (rel) => { const s = rel.split('/'); return s.length > 2 ? `${s[0]}/${s[1]}` : s[0]; };

let ts = null;
/**
 * The lines of code of a module, as the offset in it of the first character of code on each (V8 counts
 * by offset): a line on which a statement or an expression begins, as TypeScript's parser reads it (not
 * one with only comments, closing brackets or the rest of a string on it). TypeScript is read as Node
 * reads it, its types taken out and each character left where it was, so a line of types alone is none.
 */
export function codeLines(source, isTs = false) {
  ts ||= createRequire(import.meta.url)(process.env.TS_LIB || 'typescript');
  let text = source, kind = ts.ScriptKind.JS;
  if (isTs) { try { text = stripTypeScriptTypes(source, { mode: 'strip' }); } catch { kind = ts.ScriptKind.TS; } } // (one Node cannot strip either)
  const sf = ts.createSourceFile('module', text, ts.ScriptTarget.Latest, true, kind);
  const first = new Map();
  const visit = (n) => {
    if (n.kind === ts.SyntaxKind.EndOfFileToken) return;
    const at = n.getStart(sf), { line } = sf.getLineAndCharacterOfPosition(at);
    if (!(first.get(line) <= at)) first.set(line, at);
    ts.forEachChild(n, visit);
  };
  ts.forEachChild(sf, visit);
  return [...first].sort((x, y) => x[0] - y[0]).map(([line, at]) => ({ line: line + 1, at }));
}

// ------------------------------------------------------------------ what ran
/** Of a module's lines of code, those that ran in one process: V8's ranges painted outer first, inner over them. */
function ranIn(functions, lines, covered) {
  const ranges = [];
  for (const f of functions) for (const r of f.ranges) ranges.push(r);
  ranges.sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  const count = new Float64Array(lines.length).fill(-1);
  const firstAt = (off) => { let lo = 0, hi = lines.length; while (lo < hi) { const m = (lo + hi) >> 1; if (lines[m].at < off) lo = m + 1; else hi = m; } return lo; };
  for (const r of ranges) for (let k = firstAt(r.startOffset); k < lines.length && lines[k].at < r.endOffset; k++) count[k] = r.count;
  for (let k = 0; k < lines.length; k++) if (count[k] > 0) covered[k] = 1;
}

/** Each module's lines of code, and which of them ran in any of the processes whose coverage is in dir. */
export function measure(dir, root = ROOT) {
  const mods = new Map();
  for (const rel of appModules(root)) {
    const lines = codeLines(fs.readFileSync(path.join(root, rel), 'utf8'), rel.endsWith('.ts'));
    mods.set(rel, { lines, covered: new Uint8Array(lines.length) });
  }
  const prefix = pathToFileURL(root).href.replace(/\/?$/, '/');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
  for (const f of files) {
    let data;
    try { data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; } // (a process stopped while it wrote)
    for (const s of data.result || []) {
      let rel = null;
      if (s.url?.startsWith(prefix)) rel = decodeURIComponent(s.url.slice(prefix.length).split(/[?#]/)[0]);
      else if (s.url?.startsWith('http')) rel = decodeURIComponent(new URL(s.url).pathname.slice(1)); // (a page's module, served from the repository's root)
      const m = rel && (mods.get(rel) || mods.get(rel.replace(/\.js$/, '.ts'))); // (a module asked for as x.js is x.ts, served stripped)
      if (m) ranIn(s.functions, m.lines, m.covered);
    }
  }
  return { mods, processes: files.length };
}

/** Lines of code and lines run, by part of the app and in all. */
export function byPart(mods) {
  const parts = {};
  let lines = 0, ran = 0;
  for (const [rel, m] of mods) {
    const part = partOf(rel);
    parts[part] ||= { lines: 0, ran: 0 };
    const p = parts[part];
    const r = m.covered.reduce((a, b) => a + b, 0);
    p.lines += m.lines.length; p.ran += r; lines += m.lines.length; ran += r;
  }
  return { parts, lines, ran };
}

export const pct = (ran, lines) => (lines ? Math.floor((1000 * ran) / lines) / 10 : 100);

/** The parts under their floor, as 'part floor -> now'. */
export function under(parts, floors) {
  return Object.keys(floors).filter((k) => pct(parts[k]?.ran || 0, parts[k]?.lines || 0) < floors[k])
    .map((k) => `${k} ${floors[k]}% -> ${pct(parts[k]?.ran || 0, parts[k]?.lines || 0)}%`);
}

/** The parts whose floor fell behind, as 'part floor -> now': what ran is more than a point above the floor and its margin. */
export function behind(parts, floors) {
  return Object.keys(floors).filter((k) => parts[k]?.lines && Math.round(10 * (pct(parts[k].ran, parts[k].lines) - floors[k] - MARGIN)) > 10)
    .map((k) => `${k} ${floors[k]}% -> ${pct(parts[k].ran, parts[k].lines)}%`);
}

/** A part's floor for what was measured of it: its percentage less MARGIN, counted in tenths (no float drift). */
export const floorFor = (p) => Math.max(0, Math.round(10 * pct(p.ran, p.lines)) - 10 * MARGIN) / 10;

/** The floors raised to what was measured less MARGIN, never lowered; a part new since is added so too. */
export function raised(parts, floors) {
  const out = { ...floors };
  for (const [k, p] of Object.entries(parts)) out[k] = Math.max(floors[k] ?? 0, floorFor(p));
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

// ------------------------------------------------------------------ a run
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const rest = argv.includes('--') ? argv.slice(argv.indexOf('--') + 1) : [];
  const own = argv.includes('--') ? argv.slice(0, argv.indexOf('--')) : argv;
  const opt = (n) => (own.includes(n) ? own[own.indexOf(n) + 1] : null);
  const dir = path.resolve(opt('--dir') || path.join(ROOT, 'tests', 'out', 'coverage'));
  let status = 0;
  if (own.includes('--run')) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'run-tests.mjs'), ...rest], { stdio: 'inherit', env: { ...process.env, NODE_V8_COVERAGE: dir } });
    status = r.status ?? 1;
  }
  const t0 = Date.now();
  const from = opt('--from');
  const summary = from ? JSON.parse(fs.readFileSync(from, 'utf8')) : null;
  const { mods, processes } = summary ? { mods: new Map(), processes: summary.processes } : measure(dir);
  const { parts, lines, ran } = summary || byPart(mods);
  if (summary) console.log(`(what was measured, from ${from})`);
  const floors = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : {};
  const files = opt('--files');
  if (files && summary) console.log('(--files needs the coverage itself, --dir: a summary has no lines)');
  else if (files) listFiles(mods, files);
  else {
    const rows = Object.entries(parts).sort(([a], [b]) => a.localeCompare(b));
    for (const [k, p] of rows) console.log(`${String(pct(p.ran, p.lines)).padStart(5)}%  ${k}  (${p.ran} of ${p.lines} lines)${floors[k] !== undefined ? `  floor ${floors[k]}%` : ''}`);
    if (!summary) console.log(`${pct(ran, lines)}% of ${lines} lines of code of ${mods.size} modules ran, in ${processes} processes (read in ${Date.now() - t0} ms)`);
  }
  const out = opt('--summary');
  if (out) { fs.writeFileSync(out, `${JSON.stringify(summaryOf(parts, lines, ran, processes), null, 2)}\n`); console.log(`wrote ${out}`); }
  if (own.includes('--write')) { fs.writeFileSync(BASE, `${JSON.stringify(raised(parts, floors), null, 2)}\n`); console.log(`wrote ${path.relative(ROOT, BASE)}`); }
  if (own.includes('--check')) {
    const low = under(parts, floors);
    const missing = Object.keys(parts).filter((k) => floors[k] === undefined);
    if (!processes) { console.log('FAIL no coverage was written: run the tests with NODE_V8_COVERAGE set (--run)'); status = 1; }
    if (low.length) {
      console.log(`FAIL less of the app runs in the tests than tests/coverage.json says it did: ${low.join(', ')}`);
      // (what ran of each of their modules, to set beside --files of a run where they did not fall)
      for (const part of Object.keys(floors).filter((k) => low.some((l) => l.startsWith(`${k} `)))) { console.log(`\n${part}:`); listFiles(mods, part); }
      status = 1;
    }
    if (missing.length) { console.log(`FAIL parts with no floor in tests/coverage.json: ${missing.join(', ')} (node tools/coverage.mjs --write)`); status = 1; }
    // (a warning, not a failure: tests added are no reason for a run to fail; on GitHub it shows on the run's page)
    const late = behind(parts, floors);
    if (late.length) console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : 'WARN '}floors in tests/coverage.json more than a point behind what the tests run: ${late.join(', ')} (raise them from a green run's coverage-summary: node tools/coverage.mjs --from coverage-summary.json --write)`);
    if (!low.length && !missing.length && processes) console.log('PASS no part of the app runs less of its code in the tests than tests/coverage.json says');
  }
  process.exit(status);
}

/** What was measured, as --summary writes it and --from reads it: the lines of code and lines run of each
 *  part and in all, with each part's percentage (rounded down to a tenth) and its floor for that. */
export function summaryOf(parts, lines, ran, processes) {
  const sorted = Object.entries(parts).sort(([a], [b]) => a.localeCompare(b));
  return {
    lines, ran, pct: pct(ran, lines), processes,
    parts: Object.fromEntries(sorted.map(([k, p]) => [k, { lines: p.lines, ran: p.ran, pct: pct(p.ran, p.lines), floor: floorFor(p) }])),
  };
}

/** Each module of a part, least run first: what share of its lines of code ran, and the lines that did not. */
function listFiles(mods, part) {
  const list = [...mods].filter(([rel]) => partOf(rel) === part).map(([rel, m]) => ({ rel, m, r: m.covered.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => a.r / (a.m.lines.length || 1) - b.r / (b.m.lines.length || 1));
  for (const { rel, m, r } of list) {
    const not = m.lines.filter((_, k) => !m.covered[k]).map((l) => l.line);
    console.log(`${String(pct(r, m.lines.length)).padStart(5)}%  ${rel}  (${r} of ${m.lines.length})${not.length ? `  not run: ${spans(not)}` : ''}`);
  }
}

/** Line numbers as spans: 3-7, 9, 12-13. */
function spans(ns) {
  const out = [];
  for (let i = 0; i < ns.length; i++) { let j = i; while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++; out.push(j > i ? `${ns[i]}-${ns[j]}` : `${ns[i]}`); i = j; }
  return out.join(', ');
}
