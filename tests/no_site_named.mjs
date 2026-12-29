// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The repository names no site that serves the app: node tests/no_site_named.mjs
//
//   files    no file the repository tracks (but the packages in vendor/ and the licences' texts) names a host under the
//            makers' domain, in an address, written with - or _ in place of its dots, or with its dots escaped as in a
//            regular expression; nor does the path of any file: a site that serves the app is named in the secrets of the
//            repository that deploys it (hosting/README.md), never in its files. The makers' own website and mail
//            (https://cube.ms, open@cube.ms) and their account's name are no such host
// Outside a git checkout (a copy of the files) it says so and is skipped.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { skip } from './support.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const listed = spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } });
if (listed.status !== 0) skip('not a git checkout');
const files = listed.stdout.split('\0').filter((f) => f && !/^(vendor|LICENSES)\//.test(f) && f !== 'package-lock.json');
// (a host under the domain; the same with - or _ for its dots, as in a file's or a secret's name. Neither matches its own
// text here, so this file is read like any other)
const NAMES = [/\b[a-z0-9-]+\.cube\.ms\b/i, /[a-z0-9]+[_-]cube[_-]ms/i];
const names = (text) => NAMES.some((n) => n.test(text) || n.test(text.replace(/\\/g, '')));
const found = files.filter(names);
for (const f of files) {
  const file = path.join(ROOT, f);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
  const bytes = fs.readFileSync(file);
  if (bytes.includes(0)) continue; // (a binary file)
  bytes.toString('utf8').split('\n').forEach((line, i) => { if (names(line)) found.push(`${f}:${i + 1}`); });
}
const ok = !found.length && files.length > 100;
console.log(`${ok ? 'PASS' : 'FAIL'} of ${files.length} files, none names a site that serves the app${found.length ? `: ${found.slice(0, 20).join(', ')}` : ''}`);
console.log(ok ? '\nALL PASS' : '\n1 FAILING');
process.exit(ok ? 0 : 1);
