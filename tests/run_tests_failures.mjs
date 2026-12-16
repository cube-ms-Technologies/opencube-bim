// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the test runner prints of a test that fails: node tests/run_tests_failures.mjs
//
//   the checks the test says FAIL on, however early, and the end of its output, where a crash says why,
//   with how many lines were left out; with --verbose (as CI runs it), all of its output
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { treeEnv } from '../tools/overlay.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// a test that fails its second check and then passes 30 more, in an overlay of its own (an overlay is a
// folder outside this repository, and its tests run as this repository's)
const overlay = fs.mkdtempSync(path.join(os.tmpdir(), 'opencube-failing-'));
try {
  fs.mkdirSync(path.join(overlay, 'tests'));
  fs.writeFileSync(path.join(overlay, 'tests', 'fails_early.mjs'), [
    "console.log('PASS the first check');",
    "console.log('FAIL the second check');",
    "for (let i = 1; i <= 30; i++) console.log('PASS check ' + i + ' after it');",
    "console.log('\\n1 FAILING');",
    'process.exit(1);',
  ].join('\n'));
  const runner = (args) => spawnSync(process.execPath, ['tools/run-tests.mjs', ...args, 'fails_early'], { cwd: ROOT, encoding: 'utf8', env: { ...treeEnv(), NODE_OPTIONS: '', CI: '', OPENCUBE_OVERLAY: overlay } });

  const short = runner([]);
  const said = short.stdout.split('\n');
  ok(short.status === 1 && said.includes('FAIL tests/fails_early.mjs') && said.includes('    FAIL the second check')
    && said.includes('    PASS check 30 after it') && said.includes('    1 FAILING'),
  `a failing test is named with the check it failed early and the end of its output (exit ${short.status})`);
  ok(!said.includes('    PASS the first check') && !said.includes('    PASS check 5 after it') && said.includes("    (21 more lines: --verbose prints a failing test's whole output)"),
  `the passes before the end are left out, and it says how many: ${said.find((l) => / more lines?:/.test(l))?.trim()}`);

  const all = runner(['--verbose']);
  const told = all.stdout.split('\n');
  ok(all.status === 1 && ['PASS the first check', 'FAIL the second check', 'PASS check 5 after it', '1 FAILING'].every((l) => told.includes(`    ${l}`))
    && !told.some((l) => / more lines?:/.test(l)),
  `with --verbose, as CI runs it, all of a failing test's output (exit ${all.status})`);
} finally {
  fs.rmSync(overlay, { recursive: true, force: true });
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
