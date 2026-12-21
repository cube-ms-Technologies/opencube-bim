// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the test runner makes of a quarantined check (a flaky test): node tests/run_tests_quarantine.mjs
//
//   the runner   a test that fails only on checks tests/quarantine.json lists for it is QUARANTINED, with
//                its issue, and the run passes; one that also fails another check, or that crashes, fails
//                the run as before; a check listed for another test is not held for this one; nothing is
//                run again
//   the list     tests/quarantine.json: each entry names a test that is there, a regular expression that
//                compiles and names one check (it matches no empty line and none of a few that say nothing
//                of a check), and the address of an issue in this repository
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { treeEnv } from '../tools/overlay.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ISSUE = 'https://github.com/cube-ms-Technologies/opencube-bim/issues/';

// tests of their own, in an overlay of their own, with the overlay's quarantine list
const overlay = fs.mkdtempSync(path.join(os.tmpdir(), 'opencube-quarantine-'));
try {
  fs.mkdirSync(path.join(overlay, 'tests'));
  const test = (name, lines) => fs.writeFileSync(path.join(overlay, 'tests', `${name}.mjs`), `${lines.join('\n')}\n`);
  const counter = path.join(overlay, 'runs.txt');
  test('flaky_one', [
    "import fs from 'node:fs';",
    `fs.appendFileSync(${JSON.stringify(counter)}, 'x');`,
    "console.log('PASS the first check');",
    "console.log('FAIL the timing check (took 12 ms)');",
    'process.exit(1);',
  ]);
  test('flaky_two', ["console.log('FAIL the timing check (took 12 ms)');", "console.log('FAIL another check');", 'process.exit(1);']);
  test('flaky_crash', ["console.log('FAIL the timing check (took 12 ms)');", "throw new Error('broken');"]);
  test('flaky_other', ["console.log('FAIL the timing check (took 12 ms)');", 'process.exit(1);']);
  fs.writeFileSync(path.join(overlay, 'tests', 'quarantine.json'), JSON.stringify({ checks: [
    ['tests/flaky_one.mjs', '^the timing check \\(took \\d+ ms\\)$', `${ISSUE}1`],
    ['tests/flaky_two.mjs', '^the timing check', `${ISSUE}2`],
    ['tests/flaky_crash.mjs', '^the timing check', `${ISSUE}3`],
  ] }));
  const runner = (name) => spawnSync(process.execPath, ['tools/run-tests.mjs', name], { cwd: ROOT, encoding: 'utf8', env: { ...treeEnv(), NODE_OPTIONS: '', CI: 'true', OPENCUBE_OVERLAY: overlay } });

  const one = runner('flaky_one');
  ok(one.status === 0 && one.stdout.includes(`QUARANTINED tests/flaky_one.mjs (${ISSUE}1)`) && one.stdout.includes('    FAIL the timing check (took 12 ms)')
    && /0 passed, 0 skipped, 0 failed, 1 quarantined, 1 files/.test(one.stdout),
    `a test that fails only on its quarantined check is QUARANTINED, with its issue and its FAIL line, and the run passes (exit ${one.status})`);
  ok(fs.readFileSync(counter, 'utf8') === 'x', 'and it was run once, not again');
  const two = runner('flaky_two');
  ok(two.status === 1 && two.stdout.includes('FAIL tests/flaky_two.mjs') && !two.stdout.includes('QUARANTINED'),
    `a test that also fails a check not listed fails the run (exit ${two.status})`);
  const crash = runner('flaky_crash');
  ok(crash.status === 1 && crash.stdout.includes('FAIL tests/flaky_crash.mjs'), `a test that crashes fails the run, its quarantined check aside (exit ${crash.status})`);
  const other = runner('flaky_other');
  ok(other.status === 1 && other.stdout.includes('FAIL tests/flaky_other.mjs'), `a check listed for another test is not held for this one (exit ${other.status})`);
} finally {
  fs.rmSync(overlay, { recursive: true, force: true });
}

// lines that say nothing of a check: an expression that matches one would hold more than the check it is for
const ANY_LINE = ['', ' ', 'x', 'X', '0', '1', '-', '(', 'a check', 'the check', 'PASS', 'FAIL', '1 FAILING', 'ALL PASS', 'it is 12 of 34 (5.6 ms)', 'true, false, null, undefined',
  'the quick brown fox jumps over the lazy dog', 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG', '0123456789', '{"a":[1,2]}: "b" \'c\' `d`; e/f.g?'];
const wrongIn = (checks) => (Array.isArray(checks) ? checks : [null]).filter((e) => {
  if (!Array.isArray(e) || e.length !== 3 || !fs.existsSync(path.join(ROOT, e[0]))) return true;
  try { const re = new RegExp(e[1]); if (typeof e[1] !== 'string' || ANY_LINE.some((l) => re.test(l))) return true; } catch { return true; }
  return !/^https:\/\/github\.com\/cube-ms-Technologies\/opencube-bim\/issues\/\d+$/.test(e[2]);
});
{
  const entry = (re) => ['tests/run_tests_quarantine.mjs', re, `${ISSUE}1`];
  const loose = ['', '.*', '.', '^', '$', 'x', 'x*', '\\w+', '\\d', '^.{20,}$', '[a-z ]+', '(the timing check)?', 'the timing check|', 'the', 'check$', '(', null];
  const passed = loose.filter((re) => !wrongIn([entry(re)]).length);
  ok(!passed.length, `an expression that matches an empty line, or one that could be any check's, is refused (${loose.length} tried${passed.length ? `; not refused: ${JSON.stringify(passed)}` : ''})`);
  const held = ['^the timing check \\(took \\d+ ms\\)$', '^before the 3D view draws the second project, a garbage collection takes the first'];
  ok(!wrongIn(held.map(entry)).length, 'and one that names a check is taken');
}

// the repository's own list
const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'quarantine.json'), 'utf8'));
const bad = wrongIn(list.checks);
ok(!bad.length, `tests/quarantine.json: each entry names a test that is there, a regular expression for one check and its issue (${list.checks?.length ?? 0} entries${bad.length ? `; wrong: ${JSON.stringify(bad)}` : ''})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
