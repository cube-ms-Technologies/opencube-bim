// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The check that each action's commit is its release's, tools/action-pins.mjs: node tests/action_pins.mjs
//
//   pins        a `uses:` with a commit and a release in a comment is read, an action in a folder of its
//               repository too; a local action, a tag and a commit without its release are left out
//   the tool    against repositories of its own (ACTIONS_REMOTE): a commit that is its release's passes,
//               for a lightweight tag and for an annotated one (the commit it points at, not the tag);
//               one that is another release's fails, as does a release with no tag, each by file and
//               line; each release is asked about once
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../tools/action-pins.mjs', import.meta.url));
const { pins } = await import(TOOL);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const A = 'a'.repeat(40);
const read = pins([
  `      - uses: actions/checkout@${A} # v5.1.0`,
  `      - uses: github/codeql-action/init@${A} # v4.39.5`,
  '      - uses: ./local-action',
  '      - uses: actions/setup-node@v5',
  `      - uses: actions/setup-python@${A}`,
].join('\n'));
ok(read.length === 2 && read[0].repo === 'actions/checkout' && read[0].tag === 'v5.1.0' && read[0].line === 1
  && read[1].repo === 'github/codeql-action' && read[1].action === 'github/codeql-action/init',
  'pins: a commit with its release is read, in a folder of its repository too; a local action, a tag and a bare commit are left out');

// two actions' repositories, with a lightweight tag and an annotated one
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pins-'));
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8', env });
const remote = path.join(dir, 'remote');
const commits = {};
for (const name of ['acme/one', 'acme/two']) {
  const work = path.join(dir, 'work', name);
  fs.mkdirSync(work, { recursive: true });
  git(work, 'init', '-q');
  git(work, 'commit', '-q', '--allow-empty', '-m', 'first');
  commits[`${name}@first`] = git(work, 'rev-parse', 'HEAD').stdout.trim();
  git(work, 'tag', 'v1.0.0');
  git(work, 'commit', '-q', '--allow-empty', '-m', 'second');
  commits[`${name}@second`] = git(work, 'rev-parse', 'HEAD').stdout.trim();
  git(work, 'tag', '-a', '-m', 'release two', 'v2.0.0');
  fs.mkdirSync(path.dirname(path.join(remote, name)), { recursive: true });
  git(dir, 'clone', '-q', '--bare', work, path.join(remote, `${name}.git`));
}
const repo = path.join(dir, 'repo');
fs.mkdirSync(path.join(repo, '.github', 'workflows'), { recursive: true });
const flow = (lines) => fs.writeFileSync(path.join(repo, '.github', 'workflows', 'ci.yml'), `jobs:\n  a:\n    steps:\n${lines.join('\n')}\n`);
const tool = path.join(repo, 'tools'); fs.mkdirSync(tool); fs.copyFileSync(TOOL, path.join(tool, 'action-pins.mjs'));
const runHere = () => spawnSync(process.execPath, [path.join(tool, 'action-pins.mjs')], { cwd: repo, encoding: 'utf8', env: { ...process.env, ACTIONS_REMOTE: remote, CI: '' } });

flow([
  `      - uses: acme/one@${commits['acme/one@first']} # v1.0.0`,
  `      - uses: acme/one/sub@${commits['acme/one@second']} # v2.0.0`,
  `      - uses: acme/two@${commits['acme/two@second']} # v2.0.0`,
  `      - uses: acme/two@${commits['acme/two@second']} # v2.0.0`,
]);
let r = runHere();
ok(r.status === 0 && /4 pinned actions, 3 releases asked about: each is its release's commit/.test(r.stdout),
  `the tool: commits that are their releases' pass, the commit an annotated tag points at too, and each release is asked about once (${r.stdout.trim().split('\n').pop()})`);

flow([
  `      - uses: acme/one@${commits['acme/one@first']} # v2.0.0`,
  `      - uses: acme/two@${commits['acme/two@second']} # v9.0.0`,
  `      - uses: acme/two@${commits['acme/two@first']} # v1.0.0`,
]);
r = runHere();
ok(r.status === 1 && r.stdout.includes(`ci.yml:4: acme/one names ${commits['acme/one@first'].slice(0, 12)} as v2.0.0, but v2.0.0 is ${commits['acme/one@second'].slice(0, 12)}`)
  && r.stdout.includes('ci.yml:5: acme/two names') && r.stdout.includes('but acme/two has no tag v9.0.0') && !r.stdout.includes('ci.yml:6')
  && /2 not their release's commit/.test(r.stdout),
  'the tool: a commit that is another release\'s fails, and so does a release with no tag, each by file and line');

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
