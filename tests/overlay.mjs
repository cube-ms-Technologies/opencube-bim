// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An overlay (tools/overlay.mjs): a folder laid out like this repository whose files join its own.
//   node tests/overlay.mjs
//
//   runs        tools/run-tests.mjs with OPENCUBE_OVERLAY naming a copy of tests/fixtures/overlay runs
//               the overlay's test, which starts the overlay's edition with its plugin (see its checks)
//   one owner   an overlay with a file or a plugin folder this repository has is refused, and says which
//   its own     in an overlay that keeps a copy of this repository (as a submodule), the copy, its README
//               and its dot-names are not part of the tree; imports go both ways, each module loaded once
//   refused     an overlay that is this repository or a folder in it; a built tree's environment has no
//               overlay
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURE = path.join(ROOT, 'tests', 'fixtures', 'overlay');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const clean = { ...process.env };
for (const k of Object.keys(clean)) if (k.startsWith('OPENCUBE_')) delete clean[k];
delete clean.NODE_OPTIONS;
const node = (args, env = {}, cwd = ROOT) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env: { ...clean, ...env }, maxBuffer: 1 << 26 });

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-'));
try {
  // ---------------------------------------------------------------- the runner runs the overlay's test
  const overlay = path.join(work, 'overlay');
  fs.cpSync(FIXTURE, overlay, { recursive: true });
  let r = node(['tools/run-tests.mjs', 'overlay-demo'], { OPENCUBE_OVERLAY: overlay, OPENCUBE_TEST_EDITION: 'overlay-demo' });
  ok(r.status === 0 && /^1 passed, 0 skipped, 0 failed, 1 files$/m.test(r.stdout), `the runner runs the overlay's test, and it passes (${r.stdout.trim().split('\n').pop()})`);
  r = node(['tools/run-tests.mjs', 'overlay-demo'], {});
  ok(r.status === 0 && /^0 passed, 0 skipped, 0 failed, 0 files$/m.test(r.stdout), 'without the overlay there is no such test');

  // ---------------------------------------------------------------- one owner per path
  const clash = path.join(work, 'clash');
  fs.cpSync(FIXTURE, clash, { recursive: true });
  fs.mkdirSync(path.join(clash, 'src'), { recursive: true });
  fs.writeFileSync(path.join(clash, 'src', 'main.js'), '// not this repository\'s\n');
  fs.mkdirSync(path.join(clash, 'plugins', 'io-obj-export'), { recursive: true });
  fs.writeFileSync(path.join(clash, 'plugins', 'io-obj-export', 'extra.js'), '');
  r = node(['tools/run-tests.mjs', 'overlay-demo'], { OPENCUBE_OVERLAY: clash });
  ok(r.status === 1 && r.stderr.includes('src/main.js') && r.stderr.includes('plugins/io-obj-export/') && !/passed/.test(r.stdout),
    `an overlay with a file of this repository, or a plugin's folder of it, is refused and named (${r.stderr.trim().split('\n').slice(1).map((l) => l.trim()).join(', ')})`);

  // ---------------------------------------------------------------- an overlay that keeps a copy of this repository
  // (a small one: tools/overlay.mjs as this repository's, two plugins on each side, the copy at opencube/)
  const mono = path.join(work, 'mono');
  const base = path.join(mono, 'opencube');
  const put = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
  fs.mkdirSync(path.join(base, 'tools'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'tools', 'overlay.mjs'), path.join(base, 'tools', 'overlay.mjs'));
  put(path.join(base, 'vendor', 'three.module.js'), 'export const THREE = 1;\n');
  put(path.join(base, 'src', 'a.js'), 'export const token = {};\n');
  put(path.join(base, 'plugins', 'p', 'index.js'), "export { b } from '../q/b.js';\nexport { token } from '../../src/a.js';\n");
  put(path.join(base, 'README.md'), 'the repository\n');
  put(path.join(mono, 'plugins', 'q', 'index.js'), "export { token } from '../../src/a.js';\nexport * as p from '../p/index.js';\nexport * as three from 'three';\n");
  put(path.join(mono, 'plugins', 'q', 'b.js'), 'export const b = 2;\n');
  put(path.join(mono, 'plugins', 'q', 'c.cjs'), "module.exports = require('../../src/c.cjs');\n");
  put(path.join(base, 'src', 'c.cjs'), 'module.exports = { c: 3 };\n');
  put(path.join(mono, 'editions', 'mono.json'), '{}\n');
  put(path.join(mono, 'README.md'), 'the overlay\n');
  put(path.join(mono, '.github', 'x.yml'), '');
  put(path.join(base, 'tests', 'expected-skips.json'), '{ "skips": [] }\n');
  put(path.join(mono, 'tests', 'expected-skips.json'), '{ "skips": [] }\n');
  const probe = `
    const o = await import(${JSON.stringify(pathToFileURL(path.join(base, 'tools', 'overlay.mjs')).href)});
    const q = await import(${JSON.stringify(pathToFileURL(path.join(base, 'plugins', 'q', 'index.js')).href)});
    const a = await import(${JSON.stringify(pathToFileURL(path.join(base, 'src', 'a.js')).href)});
    const { createRequire } = await import('node:module');
    const req = createRequire(${JSON.stringify(pathToFileURL(path.join(mono, 'plugins', 'q', 'x.js')).href)});
    console.log(JSON.stringify({
      mount: o.inTree('opencube/src/a.js'), readme: o.inTree('README.md'), dot: o.inTree('.github/x.yml'), plugin: o.inTree('plugins/q/b.js'),
      plugins: o.list('plugins'), top: o.list('.'), owner: o.owner('plugins/q/b.js') === o.OVERLAY, ownerP: o.owner('plugins/p/index.js') === o.FOUNDATION,
      locateReadme: o.locate('README.md') === ${JSON.stringify(fs.realpathSync(path.join(base, 'README.md')))},
      collisions: o.collisions(), same: q.token === a.token && q.p.token === a.token, b: q.p.b, three: q.three.THREE, c: req('./c.cjs').c,
      tree: o.treeEnv({ OPENCUBE_OVERLAY: 'x', OPENCUBE_EDITION: 'y', NODE_OPTIONS: '--import=file:///r/tools/overlay.mjs --max-old-space-size=99', KEEP: '1' }),
    }));`;
  r = node(['--input-type=module', '-e', probe], { OPENCUBE_OVERLAY: mono });
  let got = {};
  try { got = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* reported below */ }
  ok(r.status === 0 && got.mount === false && got.readme === false && got.dot === false && got.plugin === true,
    `the copy of this repository in the overlay, the overlay's README and its dot-names are not part of the tree; its plugin is${r.status ? ` (${r.stderr.trim().split('\n').pop()})` : ''}`);
  ok(JSON.stringify(got.plugins) === '["p","q"]' && !got.top?.includes('opencube') && got.top?.includes('editions') && got.owner && got.ownerP && got.locateReadme && got.collisions?.length === 0,
    `list(), owner() and locate() join both folders, the repository's own first; the copy, and the overlay's own skip list, are no collision (${JSON.stringify(got.plugins)}, ${JSON.stringify(got.top)})`);
  ok(got.same === true && got.b === 2 && got.three === 1 && got.c === 3,
    "imports go both ways (the overlay's plugin to this repository's module and plugin, and back), each module is loaded once, 'three' and require() resolve too");
  ok(got.tree && !('OPENCUBE_OVERLAY' in got.tree) && !('OPENCUBE_EDITION' in got.tree) && got.tree.NODE_OPTIONS === '--max-old-space-size=99' && got.tree.KEEP === '1',
    "a built tree's environment has no overlay, and keeps the rest");

  // ---------------------------------------------------------------- refused
  r = node(['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'tools', 'overlay.mjs')).href)})`], { OPENCUBE_OVERLAY: path.join(ROOT, 'tests') });
  ok(r.status !== 0 && /a folder of its own/.test(r.stderr), 'an overlay inside this repository is refused');
  r = node(['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'tools', 'overlay.mjs')).href)})`], { OPENCUBE_OVERLAY: path.join(work, 'none') });
  ok(r.status !== 0 && /not a folder/.test(r.stderr), 'an overlay that is not there is refused');
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
