// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// tools/coverage.mjs, what it counts and how its floors move: node tests/coverage_tool.mjs
//
//   lines of code    a line with only comments, types or closing brackets is not one; TypeScript is read
//                    as Node reads it, so a line's offset is where V8 counts it
//   what ran         V8's ranges, the inner over the outer: a branch not taken in a function that ran is
//                    not run, and what ran in any process ran
//   the floors       a part under its floor (less the slack) fails --check; --write raises a floor, never
//                    lowers one, and adds a new part at what it has
//   the run          a module run in a process of its own, and one asked for as .js that is .ts, are counted
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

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
  const floors = { 'src/a': 80.4, 'src/b': 51 };
  ok(C.under(parts, floors).join() === 'src/b 51% -> 50%', `under its floor less ${C.SLACK} fails; within it does not (${C.under(parts, floors).join('; ')})`);
  const up = C.raised(parts, floors);
  ok(up['src/a'] === 80.4 && up['src/b'] === 51 && up['plugins/new'] === 30, 'raised: a floor never goes down, and a new part is added at what it has');
  ok(C.raised({ 'src/a': { lines: 10, ran: 9 } }, floors)['src/a'] === 90, 'raised: a part that runs more of its code raises its floor');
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
