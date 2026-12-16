// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Run the headless tests: node tools/run-tests.mjs [filter ...]
//
// Every tests/*.mjs file (and those in the families and dxf folders an overlay may add to tests/,
// and those next to a plugin, in plugins/*/tests) is its own Node process; several run at a time. The tests/*_test.py files run
// too, each with Python 3 (python3, or python), when there is one; and the IFC files the tests write
// are validated where a Python has ifcopenshell (below). A filter keeps the files whose
// path contains it.
//
// A test that exits with 77 (SKIPPED, tests/support.mjs) skipped itself: it could not run here (a
// tool that is not installed, a feature this edition does not have), and is counted as skipped, not
// passed. Prints each failing file with the checks it says FAIL on and the end of its output (with
// --verbose, all of it), one line per skipped file with its reason, then the totals ("N passed, M
// skipped, F failed"). Exit code 1 when anything failed.
// In CI (CI set, as GitHub Actions sets it, or --strict-skips) a skip, as a whole or of a part, must be one
// tests/expected-skips.json lists for the edition (an overlay's own, with an overlay); any other fails the run
// (UNEXPECTED SKIP), so a browser or a tool that did not install is not a green run that tested nothing.
//
// A check known to fail now and then (a flaky test) is quarantined in tests/quarantine.json, with the issue
// that tracks it (CONTRIBUTING.md, Flaky tests): a test that fails only on the checks listed there for it
// (each a FAIL line it printed, its exit code 1 and nothing on its error output) is QUARANTINED, said with
// its issue, and does not fail the run. Any other failure of it does. No test is run again.
//
// With an overlay (OPENCUBE_OVERLAY, tools/overlay.mjs), its tests run too, as this repository's: a
// filter matches their path in the overlay, and every test starts with tools/overlay.mjs loaded
// (NODE_OPTIONS), so a test of the overlay imports this repository's modules by the paths it would in
// one folder. They run here (the working folder), with OPENCUBE_ROOT naming this repository.
import { readdirSync, existsSync, statSync, readFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cpus } from 'node:os';
import { FOUNDATION, OVERLAY, collisions } from './overlay.mjs';
import { SKIPPED } from '../tests/support.mjs';

const ROOT = FOUNDATION;
const NOT_TESTS = new Set(['harness.mjs', 'support.mjs']); // (modules the tests import, not tests; others sit in a folder of tests/)
const filters = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const verbose = process.argv.includes('--verbose');
const strictSkips = !!process.env.CI || process.argv.includes('--strict-skips');

function testsIn(dir, deep = false) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (deep && name !== 'node_modules' && name !== 'out' && name !== 'fixtures') out.push(...testsIn(p, true)); continue; }
    if (name.endsWith('.mjs') && !NOT_TESTS.has(name)) out.push(p);
  }
  return out;
}

const clash = collisions();
if (clash.length) { console.error(`The overlay ${OVERLAY} has paths this repository has too (an overlay only adds files):\n  ${clash.join('\n  ')}`); process.exit(1); }
const roots = OVERLAY ? [ROOT, OVERLAY] : [ROOT];
// a test's path in the folder it is in ('tests/<name>.mjs'), what a filter matches and what is printed
const named = (f) => relative(roots.find((r) => !relative(r, f).startsWith('..')), f).replaceAll('\\', '/');
const kept = (f) => !filters.length || filters.some((x) => named(f).includes(x));
const files = roots.flatMap((R) => [
  ...testsIn(join(R, 'tests')),
  ...testsIn(join(R, 'tests', 'families')),
  ...testsIn(join(R, 'tests', 'dxf')),
  ...(existsSync(join(R, 'plugins')) ? readdirSync(join(R, 'plugins')).flatMap((p) => testsIn(join(R, 'plugins', p, 'tests'), true)) : []),
]).filter(kept);
const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)']).status === 0);
const pyTests = roots.flatMap((R) => (existsSync(join(R, 'tests')) ? readdirSync(join(R, 'tests')).filter((n) => n.endsWith('_test.py')).sort().map((n) => join(R, 'tests', n)) : [])).filter(kept);
if (python) files.push(...pyTests);
else if (pyTests.length) console.log(`(no Python 3 here: ${pyTests.length} Python test files not run)`);
// The IFC files the tests write are validated (schema and rules) where IFC_PYTHON names a Python with
// ifcopenshell: one found here is used when it is not set. IFC_VALIDATE=0 leaves the validation out;
// IFC_VALIDATE=1 requires it, and stops here when there is no Python with ifcopenshell (the workflow
// sets it, so that a validator gone missing fails the run instead of every validation being skipped).
const env = { ...process.env, OPENCUBE_ROOT: ROOT };
// every test starts with tools/overlay.mjs loaded: the app's modules are TypeScript, imported by the names of
// the JavaScript they are served as (doc.js for doc.ts), and Node strips their types (said once here, not per test)
// (Node strips types by itself from 22.18; from 22.13 it does when asked)
const strips = process.features?.typescript ? '' : ' --experimental-strip-types';
env.NODE_OPTIONS = `${env.NODE_OPTIONS || ''}${strips} --import=${pathToFileURL(join(ROOT, 'tools', 'overlay.mjs')).href} --disable-warning=ExperimentalWarning`.trim();
if (OVERLAY) {
  env.OPENCUBE_OVERLAY = OVERLAY;
  // the page the browser tests open (serve.py) starts the edition the harness loads, where one is named
  if (env.OPENCUBE_TEST_EDITION && !env.OPENCUBE_EDITION) env.OPENCUBE_EDITION = env.OPENCUBE_TEST_EDITION;
}
if (!env.IFC_PYTHON && env.IFC_VALIDATE !== '0') {
  const withIfc = ['python3', 'python'].map((p) => spawnSync(p, ['-c', 'import ifcopenshell, sys; print(sys.executable)'], { encoding: 'utf8' })).find((r) => r.status === 0);
  if (withIfc) { env.IFC_PYTHON = withIfc.stdout.trim(); console.log(`(IFC files validated with ifcopenshell in ${env.IFC_PYTHON}; IFC_VALIDATE=0 leaves that out)`); }
}
if (env.IFC_VALIDATE === '1' && (!env.IFC_PYTHON || spawnSync(env.IFC_PYTHON, ['-c', 'import ifcopenshell']).status !== 0)) {
  console.error(`IFC_VALIDATE=1 requires the IFC files the tests write to be validated, and ${env.IFC_PYTHON ? `${env.IFC_PYTHON} (IFC_PYTHON) cannot import ifcopenshell` : 'no Python here has ifcopenshell'}: pip install "ifcopenshell==0.9.*", or set IFC_PYTHON.`);
  process.exit(1);
}

const run = (file) => new Promise((resolve) => {
  const t0 = Date.now();
  const child = spawn(file.endsWith('.py') ? python : process.execPath, [file], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; err += d; });
  const timer = setTimeout(() => { out += '\n(timed out after 10 minutes)'; err += 'timed out'; child.kill(); }, 600000);
  child.on('close', (code) => { clearTimeout(timer); resolve({ file, code, out, err, ms: Date.now() - t0 }); });
});

// What a failing test's output says: all of it with --verbose (as CI runs); otherwise the checks it says FAIL
// on and its last 12 lines, where a crash says why (a check that failed early is not cut off by the passes after it)
function failure(out) {
  const lines = out.trim().split('\n');
  if (verbose || lines.length <= 12) return lines;
  const failed = lines.slice(0, -12).filter((l) => /^FAIL\b/.test(l));
  const left = lines.length - 12 - failed.length;
  return [...failed, ...(left ? [`(${left} more line${left === 1 ? '' : 's'}: --verbose prints a failing test's whole output)`] : []), ...lines.slice(-12)];
}

// the checks quarantined: [test, its FAIL line as a regular expression, the issue that tracks it]; with an
// overlay, the overlay's list, as with the skips
const quarantineFile = join(OVERLAY || ROOT, 'tests', 'quarantine.json');
const quarantine = existsSync(quarantineFile) ? JSON.parse(readFileSync(quarantineFile, 'utf8')).checks.map(([test, why, issue]) => [test, new RegExp(why), issue]) : [];
/** The issues of a failed test's quarantined checks, where it failed on those alone (else null). */
function quarantined(r) {
  if (r.code !== 1 || r.err.trim()) return null;
  const fails = r.out.split('\n').filter((l) => /^FAIL\b/.test(l)).map((l) => l.replace(/^FAIL:?\s*/, ''));
  const issues = fails.map((why) => quarantine.find(([t, re]) => t === named(r.file) && re.test(why))?.[2]);
  return fails.length && issues.every(Boolean) ? [...new Set(issues)] : null;
}

const results = [];
const queue = [...files];
const workers = Array.from({ length: Math.max(2, Math.min(8, cpus().length - 2)) }, async () => {
  while (queue.length) {
    const r = await run(queue.shift());
    results.push(r);
    const name = named(r.file);
    // (the lines a test says SKIP on: the reason it skipped itself, or the parts it left out)
    r.skips = r.out.split('\n').filter((l) => /^SKIP\b/.test(l)).map((l) => l.replace(/^SKIP:?\s*/, ''));
    r.quarantined = r.code !== 0 && r.code !== SKIPPED ? quarantined(r) : null;
    if (r.code === SKIPPED) console.log(`SKIP ${name}: ${r.skips[0] || 'no reason given'}`);
    else if (r.quarantined) console.log(`QUARANTINED ${name} (${r.quarantined.join(', ')})\n${failure(r.out).map((l) => `    ${l}`).join('\n')}`);
    else if (r.code !== 0) console.log(`FAIL ${name}\n${failure(r.out).map((l) => `    ${l}`).join('\n')}`);
    else if (verbose) console.log(`ok   ${name}  (${(r.ms / 1000).toFixed(1)} s)${r.skips.length ? `, leaving out: ${r.skips.join('; ')}` : ''}`);
  }
});
await Promise.all(workers);

const skipped = results.filter((r) => r.code === SKIPPED);
const held = results.filter((r) => r.quarantined);
const failed = results.filter((r) => r.code !== 0 && r.code !== SKIPPED && !r.quarantined);
const passed = results.length - skipped.length - failed.length - held.length;
const partly = results.filter((r) => r.code === 0 && r.skips.length).length;
// the skips the edition expects: [test, its SKIP line as a regular expression]; with an overlay, the overlay's
// list (another edition: the open edition's skips, of features it does not have, would be failures there)
const skipsFile = join(OVERLAY || ROOT, 'tests', 'expected-skips.json');
const expected = existsSync(skipsFile) ? JSON.parse(readFileSync(skipsFile, 'utf8')).skips.map(([test, why]) => [test, new RegExp(why)]) : [];
const unexpected = !strictSkips ? [] : results.flatMap((r) => {
  // (what it left out: the whole test, or the parts of one that passed)
  const whys = r.code === SKIPPED ? (r.skips.length ? r.skips : ['no reason given']) : r.code === 0 ? r.skips : [];
  return whys.filter((why) => !expected.some(([t, re]) => t === named(r.file) && re.test(why))).map((why) => `${named(r.file)}: ${why}`);
});
for (const u of unexpected) console.log(`UNEXPECTED SKIP ${u}`);
console.log(`${passed} passed, ${skipped.length} skipped, ${failed.length} failed, ${held.length ? `${held.length} quarantined, ` : ''}${results.length} files${partly ? ` (${partly} of those passed left parts out: --verbose says which)` : ''}${unexpected.length ? `; ${unexpected.length} skip(s) not expected (tests/expected-skips.json)` : ''}`);
process.exit(failed.length || unexpected.length ? 1 : 0);
