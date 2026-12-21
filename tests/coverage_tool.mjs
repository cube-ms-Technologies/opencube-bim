// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// tools/coverage.mjs, what it counts and how its floors move: node tests/coverage_tool.mjs
//
//   lines of code    a line with only comments, types or closing brackets is not one; TypeScript is read
//                    as Node reads it, so a line's offset is where V8 counts it
//   what ran         V8's ranges, the inner over the outer: a branch not taken in a function that ran is
//                    not run, and what ran in any process ran
//   the floors       a part under its floor fails --check, by a tenth too; a floor is what was measured less
//                    the margin; --write raises a floor, never lowers one, and adds a new part so; --check
//                    warns of one that fell more than a point behind, and passes
//   the summary      --summary writes each part's measure and floor; --from reads one, and --check fails
//                    on what it says ran less
//   the run          a module run in a process of its own, and one asked for as .js that is .ts, are counted
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const C = await import('../tools/coverage.mjs');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// ------------------------------------------------------------------ lines of code
{
  const src = [
    '// a comment',
    'interface Box { w: number; h: number }',
    'export function area(b: Box): number {',
    '  /* a comment',
    '     over two lines */',
    '  if (b.w < 0) {',
    '    return 0;',
    '  }',
    '  return b.w * b.h; // the area',
    '}',
    '',
    'type Id = string;',
  ].join('\n');
  const lines = C.codeLines(src, true).map((l) => l.line);
  ok(lines.join() === '3,6,7,9', `lines of code: a function, its branch and returns, not comments, types or brackets (${lines.join(', ')})`);
  const at = C.codeLines('const a = 1;\n  let b = 2;', false);
  ok(at[0].at === 0 && at[1].at === 15, `each line's offset is its first character of code (${at.map((l) => l.at).join(', ')})`);
}

// ------------------------------------------------------------------ a run, in processes of their own
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-tool-'));
try {
  const root = path.join(dir, 'repo'), cov = path.join(dir, 'cov');
  fs.mkdirSync(path.join(root, 'src', 'core'), { recursive: true });
  fs.mkdirSync(path.join(root, 'plugins', 'p'), { recursive: true });
  fs.mkdirSync(cov);
  fs.writeFileSync(path.join(root, 'src', 'core', 'm.ts'), [
    'export function f(x: number): number {',
    '  if (x > 0) {',
    '    return x;',
    '  }',
    '  return -x;',
    '}',
    'export function never(): number {',
    '  return 1;',
    '}',
  ].join('\n'));
  fs.writeFileSync(path.join(root, 'plugins', 'p', 'unused.ts'), 'export const a = 1;\nexport const b = 2;\n');
  const run = (arg) => spawnSync(process.execPath, ['-e', `import(${JSON.stringify(pathToFileURL(path.join(root, 'src', 'core', 'm.ts')).href)}).then((m) => m.f(${arg}))`],
    { env: { ...process.env, NODE_V8_COVERAGE: cov, NODE_OPTIONS: '' } });
  run(1);
  let { mods, processes } = C.measure(cov, root);
  const m = mods.get('src/core/m.ts');
  const ran = (line) => m.covered[m.lines.findIndex((l) => l.line === line)] === 1;
  ok(processes === 1 && ran(1) && ran(2) && ran(3) && !ran(5) && !ran(8), `a branch not taken and a function not called are not run (${m.lines.filter((_, k) => m.covered[k]).map((l) => l.line).join(', ')} of ${m.lines.map((l) => l.line).join(', ')})`);
  run(-1);
  ({ mods, processes } = C.measure(cov, root));
  const m2 = mods.get('src/core/m.ts');
  ok(processes === 2 && m2.covered[m2.lines.findIndex((l) => l.line === 5)] === 1, 'what ran in any process ran: the other branch, from a second process');
  const { parts } = C.byPart(mods);
  ok(parts['plugins/p'].lines === 2 && parts['plugins/p'].ran === 0, 'a module no test loads counts each of its lines as not run');
  // a page's module, asked for as .js and served stripped from .ts
  const page = { result: [{ url: 'http://127.0.0.1:8000/plugins/p/unused.js', functions: [{ ranges: [{ startOffset: 0, endOffset: 40, count: 1 }] }] }] };
  fs.writeFileSync(path.join(cov, 'coverage-page-1-0.json'), JSON.stringify(page));
  ({ mods } = C.measure(cov, root));
  ok(C.byPart(mods).parts['plugins/p'].ran === 2, 'a page\'s module asked for as x.js is counted as x.ts');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

// ------------------------------------------------------------------ the floors
{
  const parts = { 'src/a': { lines: 1000, ran: 800 }, 'src/b': { lines: 200, ran: 100 }, 'plugins/new': { lines: 10, ran: 3 } };
  ok(C.pct(800, 1000) === 80 && C.pct(1, 3) === 33.3 && C.pct(0, 0) === 100, 'a percentage is rounded down to a tenth');
  const floors = { 'src/a': 80, 'src/b': 50.1, 'src/c': 70 };
  const at = { ...parts, 'src/c': { lines: 1000, ran: 700 } };
  ok(C.under(at, floors).join() === 'src/b 50.1% -> 50%', `under its floor fails, by a tenth too; at it does not (${C.under(at, floors).join('; ')})`);
  ok(C.MARGIN === 0.5 && C.floorFor({ lines: 1000, ran: 703 }) === 69.8 && C.floorFor({ lines: 10, ran: 0 }) === 0 && C.floorFor({ lines: 0, ran: 0 }) === 99.5,
    'a floor is what was measured less the margin, in whole tenths');
  const late = C.behind({ 'src/a': { lines: 1000, ran: 816 }, 'src/b': { lines: 1000, ran: 815 }, 'src/c': { lines: 1000, ran: 700 }, 'src/d': { lines: 0, ran: 0 } }, { 'src/a': 80, 'src/b': 80, 'src/c': 80, 'src/d': 80, 'src/gone': 10 });
  ok(late.join() === 'src/a 80% -> 81.6%', `a floor is behind when what ran is more than a point above it and its margin, not at a point (${late.join('; ')})`);
  const up = C.raised(parts, { 'src/a': 80.4, 'src/b': 51 });
  ok(up['src/a'] === 80.4 && up['src/b'] === 51 && up['plugins/new'] === 29.5, 'raised: a floor never goes down, and a new part is added at what it has less the margin');
  ok(C.raised({ 'src/a': { lines: 10, ran: 9 } }, floors)['src/a'] === 89.5, 'raised: a part that runs more of its code raises its floor, to that less the margin');
  const sum = C.summaryOf(parts, 1210, 903, 7);
  ok(sum.pct === 74.6 && sum.processes === 7 && Object.keys(sum.parts).join() === 'plugins/new,src/a,src/b'
    && sum.parts['src/a'].pct === 80 && sum.parts['src/a'].floor === 79.5 && sum.parts['src/b'].ran === 100,
    'the summary: each part\'s lines, lines run, percentage and floor, sorted, with the whole');
}

// ------------------------------------------------------------------ --summary and --from, as the workflow and a maintainer run them
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cov-summary-'));
  try {
    const file = path.join(tmp, 'coverage-summary.json');
    const parts = Object.fromEntries([...new Set(C.appModules().map(C.partOf))].map((k) => [k, { lines: 100, ran: 0 }]));
    fs.writeFileSync(file, JSON.stringify(C.summaryOf(parts, 100 * Object.keys(parts).length, 0, 3)));
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/coverage.mjs', import.meta.url)), '--from', file, '--check'], { encoding: 'utf8' });
    ok(r.status === 1 && r.stdout.includes(`from ${file}`) && r.stdout.includes('FAIL less of the app runs in the tests than tests/coverage.json says')
      && r.stdout.includes('src/core '), '--from reads a summary, and --check fails on what it says ran less');
    const all = Object.fromEntries(Object.keys(parts).map((k) => [k, { lines: 100, ran: 100 }]));
    fs.writeFileSync(file, JSON.stringify(C.summaryOf(all, 100 * Object.keys(all).length, 100 * Object.keys(all).length, 3)));
    const check = (env) => spawnSync(process.execPath, [fileURLToPath(new URL('../tools/coverage.mjs', import.meta.url)), '--from', file, '--check'], { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '', ...env } });
    const w = check({}), hub = check({ GITHUB_ACTIONS: 'true' });
    ok(w.status === 0 && /^WARN floors in tests\/coverage\.json more than a point behind [^\n]*src\/ui /m.test(w.stdout) && /^PASS /m.test(w.stdout) && hub.status === 0 && /^::warning::floors /m.test(hub.stdout),
      '--check warns of the floors that fell behind, on GitHub as a warning of the run, and passes');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ------------------------------------------------------------------ the repository's floors
{
  const floors = JSON.parse(fs.readFileSync(new URL('./coverage.json', import.meta.url), 'utf8'));
  const parts = new Set(C.appModules().map(C.partOf));
  const stale = Object.keys(floors).filter((k) => !parts.has(k));
  const missing = [...parts].filter((k) => floors[k] === undefined);
  ok(!stale.length && !missing.length, `tests/coverage.json has a floor for each part of the app and no other${stale.length ? ` (no such part: ${stale.join(', ')})` : ''}${missing.length ? ` (no floor: ${missing.join(', ')})` : ''}`);
}

process.exit(fails ? 1 : 0);
