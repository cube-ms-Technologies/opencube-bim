// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the test runner makes of a test that skips: node tests/run_tests_skips.mjs
//
//   in CI (CI set, or --strict-skips) a skip that tests/expected-skips.json lists for the edition is a skip,
//   and any other fails the run, named (UNEXPECTED SKIP): a tool that did not install is not a green run
//   that tested nothing; outside CI a skip is only counted
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { treeEnv } from '../tools/overlay.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
// (the runner run as CI runs it, on one test of this repository alone: no overlay, whose editions expect
// skips of their own; NODE_OPTIONS as a shell would give it, not as this test was started)
const runner = (args, env = {}) => spawnSync(process.execPath, ['tools/run-tests.mjs', ...args], { cwd: ROOT, encoding: 'utf8', env: { ...treeEnv(), NODE_OPTIONS: '', CI: '', ...env } });

// a test made to skip for a reason no edition expects: TypeScript not found (TS_LIB names none)
const notFound = { TS_LIB: '/nowhere/typescript' };
const strict = runner(['--strict-skips', 'tests/code_health.mjs'], notFound);
ok(strict.status === 1 && /UNEXPECTED SKIP tests\/code_health\.mjs: TypeScript is not installed/.test(strict.stdout) && /1 skip\(s\) not expected/.test(strict.stdout),
  `in CI, a skip the edition does not expect fails the run, and says which (exit ${strict.status}: ${strict.stdout.trim().split('\n').pop()})`);
const ci = runner(['tests/code_health.mjs'], { ...notFound, CI: 'true' });
ok(ci.status === 1 && /UNEXPECTED SKIP/.test(ci.stdout), `CI set (as GitHub Actions sets it) is CI (exit ${ci.status})`);
const local = runner(['tests/code_health.mjs'], notFound);
ok(local.status === 0 && /0 passed, 1 skipped, 0 failed/.test(local.stdout) && !/UNEXPECTED/.test(local.stdout), `outside CI the same skip is counted, not failed (exit ${local.status})`);

// a skip the edition expects, as a whole and of a part, passes in CI (where the edition has the feature, the test runs instead)
const expected = runner(['--strict-skips', 'tests/group_foreign.mjs', 'tests/ifc_import.mjs']);
ok(expected.status === 0 && !/UNEXPECTED/.test(expected.stdout), `in CI, the skips tests/expected-skips.json lists pass (exit ${expected.status}: ${expected.stdout.trim().split('\n').pop()})`);

console.log(fails ? `\n${fails} check(s) failed` : '\nALL PASS');
process.exit(fails ? 1 : 0);
