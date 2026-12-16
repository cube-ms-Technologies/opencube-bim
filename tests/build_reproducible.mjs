// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The release build is reproducible (tools/build.mjs --bundle): the same tree builds to the same bytes, file for file, and
// what it stamps on the page (the version, the commit and a date) says nothing of when or where it was built.
//   same       two builds into two folders hold the same files with the same contents
//   no clock   the stamp's date is the commit's (git log %cs), or SOURCE_DATE_EPOCH's where that is set: a
//              build with SOURCE_DATE_EPOCH set to another day differs from the first in that date alone
//   no place   no built file names the folder it was built into or this checkout's
//   node tests/build_reproducible.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const build = (env = {}) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'opencube-repro-'));
  const e = { ...process.env, ...env };
  if (!('SOURCE_DATE_EPOCH' in env)) delete e.SOURCE_DATE_EPOCH;
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'tools', 'build.mjs'), out, '--bundle'], { encoding: 'utf8', env: e });
  if (r.status !== 0) { console.log(r.stdout, r.stderr); throw new Error('tools/build.mjs failed'); }
  return out;
};
const files = (dir) => {
  const list = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else list.push(path.relative(dir, p)); } };
  walk(dir);
  return list.sort();
};
const hashes = (dir) => new Map(files(dir).map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex')]));
const differ = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter((f) => a.get(f) !== b.get(f));

const one = build(), two = build();
const h1 = hashes(one), h2 = hashes(two);
const d12 = differ(h1, h2);
ok(h1.size > 400 && !d12.length, `two builds hold the same ${h1.size} files, byte for byte${d12.length ? `; these differ: ${d12.slice(0, 5).join(', ')}` : ''}`);

// the stamp: no day of its own
const page = fs.readFileSync(path.join(one, 'index.html'), 'utf8');
const stamp = /<meta name="opencube-build" content="([^"]*)">/.exec(page)?.[1] || '';
const git = (...a) => { const r = spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; };
const commit = git('rev-parse', 'HEAD');
const commitDay = commit && git('log', '-1', '--format=%cs', commit);
if (commitDay) ok(stamp.endsWith(`${commitDay})`), `the page's stamp is dated as its commit is (${stamp})`);
else console.log(`(not a git checkout: the stamp is dated as the build is, ${stamp})`);

const other = build({ SOURCE_DATE_EPOCH: '946684800' }); // 2000-01-01
const h3 = hashes(other);
const d13 = differ(h1, h3);
const stamp3 = /<meta name="opencube-build" content="([^"]*)">/.exec(fs.readFileSync(path.join(other, 'index.html'), 'utf8'))?.[1] || '';
ok(stamp3.endsWith('2000-01-01)') && d13.length === 1 && d13[0] === 'index.html', `with SOURCE_DATE_EPOCH the date is that one, and only the page differs (${stamp3}; ${d13.join(', ')})`);

// nothing names where it was built
const where = [one, ROOT].map((p) => p.replaceAll('\\', '/'));
const named = files(one).filter((f) => /\.(js|html|json|css|md|txt)$/.test(f)).filter((f) => { const t = fs.readFileSync(path.join(one, f), 'utf8'); return where.some((w) => t.includes(w)); });
ok(!named.length, `no built file names the folder it was built into, or the checkout${named.length ? `: ${named.slice(0, 5).join(', ')}` : ''}`);

for (const d of [one, two, other]) fs.rmSync(d, { recursive: true, force: true });
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
