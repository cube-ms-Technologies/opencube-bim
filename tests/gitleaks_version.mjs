// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The check that the secret scan's gitleaks is its latest release, tools/gitleaks-version.mjs:
// node tests/gitleaks_version.mjs
//
//   reading     the pinned version is read from a workflow's GITLEAKS_VERSION, quoted or not; the latest
//               release is the highest vX.Y.Z tag by number (8.10.0 above 8.9.9), a pre-release and an
//               annotated tag's ^{} line left out
//   the tool    against a repository of its own (GITLEAKS_REMOTE): a pin that is the latest release passes,
//               one behind it fails naming both versions, and so does a workflow with no pin
//   the repo    .github/workflows/secrets.yml pins a version, and advisories.yml runs the tool
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../tools/gitleaks-version.mjs', import.meta.url));
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { pinnedVersion, latestRelease, compareVersions } = await import(TOOL);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

ok(pinnedVersion('    env:\n      GITLEAKS_VERSION: 8.30.0\n      GITLEAKS_SHA256: ab\n') === '8.30.0'
  && pinnedVersion("      GITLEAKS_VERSION: '8.4.1'\n") === '8.4.1' && pinnedVersion('      OTHER: 1.2.3\n') === null,
  'reading: the pinned version is read, quoted or not, and a workflow without one gives none');
const A = 'a'.repeat(40);
ok(latestRelease([`${A}\trefs/tags/v8.9.9`, `${A}\trefs/tags/v8.10.0`, `${A}\trefs/tags/v8.10.0^{}`, `${A}\trefs/tags/v9.0.0-rc1`, `${A}\trefs/tags/nightly`].join('\n')) === '8.10.0'
  && latestRelease('') === null && compareVersions('8.30.0', '8.30.1') === -1 && compareVersions('10.0.0', '9.99.99') === 1,
  'reading: the latest release is the highest vX.Y.Z by number, a pre-release, a ^{} line and another tag left out');

// gitleaks' repository, made here, with two releases and a pre-release
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitleaks-'));
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const git = (cwd, ...a) => {
  const r = spawnSync('git', a, { cwd, encoding: 'utf8', env });
  if (r.status !== 0) { console.log(`FAIL git ${a.join(' ')}: ${r.stderr.trim()}`); process.exit(1); }
  return r;
};
const work = path.join(dir, 'work');
fs.mkdirSync(work);
git(work, 'init', '-q');
for (const t of ['v1.9.0', 'v1.10.0', 'v2.0.0-beta']) { git(work, 'commit', '-q', '--allow-empty', '-m', t); git(work, 'tag', '-a', '-m', t, t); }
const remote = path.join(dir, 'gitleaks.git');
git(dir, 'clone', '-q', '--bare', work, remote);

const repo = path.join(dir, 'repo');
fs.mkdirSync(path.join(repo, '.github', 'workflows'), { recursive: true });
fs.mkdirSync(path.join(repo, 'tools'));
fs.copyFileSync(TOOL, path.join(repo, 'tools', 'gitleaks-version.mjs'));
const pin = (text) => fs.writeFileSync(path.join(repo, '.github', 'workflows', 'secrets.yml'), text);
const run = () => spawnSync(process.execPath, [path.join(repo, 'tools', 'gitleaks-version.mjs')], { cwd: repo, encoding: 'utf8', env: { ...env, GITLEAKS_REMOTE: remote, CI: '' } });

pin('jobs:\n  g:\n    env:\n      GITLEAKS_VERSION: 1.10.0\n');
let r = run();
ok(r.status === 0 && r.stdout.includes('downloads gitleaks 1.10.0, its latest release'), `the tool: the latest release passes (${r.stdout.trim()})`);
pin('jobs:\n  g:\n    env:\n      GITLEAKS_VERSION: 1.9.0\n');
r = run();
ok(r.status === 1 && r.stdout.includes('downloads gitleaks 1.9.0, and its latest release is 1.10.0'), `the tool: a release behind the latest fails, naming both (${r.stdout.trim()})`);
pin('jobs:\n  g:\n    steps: []\n');
r = run();
ok(r.status === 1 && r.stdout.includes('gives no GITLEAKS_VERSION'), 'the tool: a workflow with no pinned version fails');
fs.rmSync(dir, { recursive: true, force: true });

const secrets = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'secrets.yml'), 'utf8');
const advisories = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'advisories.yml'), 'utf8');
ok(pinnedVersion(secrets) !== null && /^\s*run: node tools\/gitleaks-version\.mjs\s*$/m.test(advisories),
  'the repo: secrets.yml pins a gitleaks version, and advisories.yml checks it each week');

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
