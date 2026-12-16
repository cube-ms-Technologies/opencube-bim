// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A test in an overlay: tests/overlay.mjs runs it with tools/run-tests.mjs, OPENCUBE_OVERLAY naming a
// copy of tests/fixtures/overlay and OPENCUBE_TEST_EDITION=overlay-demo. Its imports name this repository's
// files by the paths they would have in one folder.
import '../../../tests/harness.mjs';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { EDITION, OVERLAY, locate, list } = await import('../../../tests/harness.mjs');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands, lazy } = await import('../../../src/kernel/commands.js');
const demo = await import('../index.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

ok(OVERLAY && fileURLToPath(import.meta.url).startsWith(OVERLAY), 'this test runs from the overlay');
ok(EDITION.id === 'overlay-demo' && plugins.isActive('overlay-demo') && plugins.isActive('io-obj-export') && commands.get('overlayDemo'),
  "the edition of the overlay starts, with the overlay's plugin and the one of this repository it requires");
ok(demo.lazy === lazy && typeof demo.EXPORT_OBJ === 'object', "the plugin's imports of this repository's modules are the same modules (none loaded twice)");
ok(JSON.parse(readFileSync(demo.DATA, 'utf8')).from === 'the overlay', 'a file next to the plugin is found by its own address');
ok(locate('editions/overlay-demo.json').startsWith(OVERLAY) && list('plugins').includes('overlay-demo') && list('plugins').includes('io-obj-export'),
  "locate() and list() see the overlay's files with this repository's");
const require = createRequire(import.meta.url);
ok(typeof require('../../../vendor/clipper.js').Clipper === 'function', "require() finds this repository's files too");
const child = spawnSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(new URL('../../../src/kernel/commands.js', import.meta.url).href)}); process.stdout.write(typeof m.lazy);`], { encoding: 'utf8' });
ok(child.status === 0 && child.stdout === 'function', `a Node process this test starts resolves the same way (${child.stderr.trim().split('\n').pop() || child.stdout})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
