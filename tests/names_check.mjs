// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The forbidden-names check, tools/names-check.mjs: node tests/names_check.mjs
//
//   the list    one regular expression per line, without regard to case; # and blank lines left out;
//               /source/flags taken as written, but for g and y (which would make a pattern skip every
//               other match)
//   matches     each line that holds a name, by file and line, never by what matched; binary files
//               left out
//   the tool    in a repository of its own: a name in a file and one in a new commit's message fail it,
//               and say where without saying the name; so do a name in a path (masked where it is
//               said), in a new commit's author or committer, in a file read as UTF-8, and on a first
//               push (a base of all zeros) in any commit's message; without names it passes and says so
//   packages    a file vendor/manifest.json says is a published package's (which CI checks against it)
//               is left out; the repository's own files in vendor/ are read
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../tools/names-check.mjs', import.meta.url));
const { namesFrom, matches } = await import(TOOL);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const names = namesFrom('# a comment\nsecret-thing\n\n/Exact/\n');
ok(names.length === 2 && names.every((re) => re.flags.includes('i')), 'the list: two names, comments and blank lines left out, each without regard to case');
const found = matches(names, [['a.js', 'one\nthe SECRET-THING here\nexact'], ['b.bin', '\0secret-thing'], ['c.md', 'nothing']]);
ok(JSON.stringify(found) === JSON.stringify([{ where: 'a.js', line: 2 }, { where: 'a.js', line: 3 }]), 'matches: each line by file and line; a binary file is left out');
const global = namesFrom('/secret-thing/g\n/zürich/y');
ok(global.every((re) => !re.global && !re.sticky && re.flags.includes('i')) && matches(global, [['a.js', 'secret-thing\nsecret-thing\nsecret-thing']]).length === 3,
  'a g or y flag is dropped, so a name on lines one after another is found on each');
ok(matches(namesFrom('zürich'), [['a.md', 'made in Zürich']]).length === 1, 'a name written with letters past ASCII is found in a file of UTF-8 text');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'names-'));
const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
git('init', '-q'); fs.writeFileSync(path.join(dir, 'a.txt'), 'plain\n'); git('add', '.'); git('commit', '-q', '-m', 'first');
const base = git('rev-parse', 'HEAD').stdout.trim();
const run = (env, ...args) => spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } });
let r = run({ FORBIDDEN_NAMES: 'secret-thing' }, base);
ok(r.status === 0 && /No forbidden names found \(1 name checked in \d+ files and \d+ paths and 0 new commits\)/.test(r.stdout), `a clean repository passes (${r.stdout.trim()})`);
fs.writeFileSync(path.join(dir, 'b.txt'), 'x\nmentions Secret-Thing\n'); git('add', '.'); git('commit', '-q', '-m', 'second, about secret-thing');
r = run({ FORBIDDEN_NAMES: 'secret-thing' }, base);
ok(r.status === 1 && /Forbidden name found: b\.txt, line 2/.test(r.stdout) && /Forbidden names found in 2 places/.test(r.stdout) && /commit [0-9a-f]{12}/.test(r.stdout) && !/secret-thing/i.test(r.stdout), 'a name in a file and in a new commit fail it, said by where, never by the name');
// a name in a path, in an author's name, in a UTF-8 file, and on a first push in the first commit's message
fs.rmSync(path.join(dir, 'b.txt')); git('add', '-A'); git('commit', '-q', '-m', 'b gone');
const step = git('rev-parse', 'HEAD').stdout.trim();
fs.mkdirSync(path.join(dir, 'plugins', 'secret-thing'), { recursive: true });
fs.writeFileSync(path.join(dir, 'plugins', 'secret-thing', 'index.txt'), 'nothing to see\n'); git('add', '.'); git('commit', '-q', '-m', 'a plugin');
r = run({ FORBIDDEN_NAMES: 'secret-thing' }, step);
ok(r.status === 1 && /Forbidden name found: path plugins\/\*\*\*\/index\.txt/.test(r.stdout) && !/secret-thing/i.test(r.stdout), `a name in a path fails it, the path said with the name masked (${r.stdout.trim().split('\n')[0]})`);
fs.rmSync(path.join(dir, 'plugins'), { recursive: true }); git('add', '-A'); git('commit', '-q', '-m', 'plugin gone');
const step2 = git('rev-parse', 'HEAD').stdout.trim();
spawnSync('git', ['commit', '-q', '--allow-empty', '-m', 'plain'], { cwd: dir, env: { ...process.env, GIT_AUTHOR_NAME: 'Secret-Thing Ltd', GIT_AUTHOR_EMAIL: 'a@a', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
r = run({ FORBIDDEN_NAMES: 'secret-thing' }, step2);
ok(r.status === 1 && /the author or committer of commit [0-9a-f]{12}/.test(r.stdout) && !/secret-thing/i.test(r.stdout), 'a name in a new commit\'s author fails it');
fs.writeFileSync(path.join(dir, 'u.md'), 'Trüffel inside\n'); git('add', '.'); git('commit', '-q', '-m', 'utf-8');
r = run({ FORBIDDEN_NAMES: 'trüffel' });
ok(r.status === 1 && /u\.md, line 1/.test(r.stdout), 'a name past ASCII is found in a UTF-8 file');
fs.rmSync(path.join(dir, 'u.md')); git('add', '-A'); git('commit', '-q', '-m', 'utf-8 gone');
r = run({ FORBIDDEN_NAMES: 'secret-thing' }, '0000000000000000000000000000000000000000');
ok(r.status === 1 && /commit [0-9a-f]{12}/.test(r.stdout) && /the author or committer of commit/.test(r.stdout), `on a first push (a base of all zeros), every commit's message and author are read (${r.stdout.trim().split('\n').pop()})`);
r = run({ FORBIDDEN_NAMES: '', CI: '', FROM_FORK: '' }, base);
ok(r.status === 0 && /nothing to check/.test(r.stdout), 'without names, run by hand, it passes and says so');
r = run({ FORBIDDEN_NAMES: '', CI: 'true', FROM_FORK: 'false' }, base);
ok(r.status === 1 && /FORBIDDEN_NAMES is not set/.test(r.stdout), 'without names in CI it fails, saying the secret is missing');
r = run({ FORBIDDEN_NAMES: '', CI: 'true', FROM_FORK: 'true' }, base);
ok(r.status === 0 && /from a fork/.test(r.stdout), 'but on a pull request from a fork, which gets no secrets, it passes and says so');
// a package's file, as the manifest maps it, is left out; a file of the same component that is the repository's own is read
fs.mkdirSync(path.join(dir, 'vendor', 'pkg'), { recursive: true });
fs.writeFileSync(path.join(dir, 'vendor', 'manifest.json'), JSON.stringify({ components: [{ id: 'pkg', files: ['vendor/pkg/'], npm: { package: 'pkg@1.0.0', tarball: 'https://registry.npmjs.org/pkg/-/pkg-1.0.0.tgz', integrity: 'sha512-x', files: { 'vendor/pkg/lib.js': 'dist/lib.js' } } }] }));
fs.writeFileSync(path.join(dir, 'vendor', 'pkg', 'lib.js'), '// the package says secret-thing\n');
fs.writeFileSync(path.join(dir, 'vendor', 'pkg', 'own.js'), '// this repository says secret-thing\n');
git('add', '-A'); git('commit', '-q', '-m', 'vendored');
r = run({ FORBIDDEN_NAMES: 'secret-thing' });
ok(r.status === 1 && /Forbidden name found: vendor\/pkg\/own\.js, line 1/.test(r.stdout) && !/lib\.js/.test(r.stdout) && /found in 1 place /.test(r.stdout),
  `a published package's file is left out, the repository's own file beside it is read (${r.stdout.trim().split('\n').pop()})`);
fs.rmSync(path.join(dir, 'vendor', 'pkg', 'own.js')); git('add', '-A'); git('commit', '-q', '-m', 'own file gone');
r = run({ FORBIDDEN_NAMES: 'secret-thing' });
ok(r.status === 0 && /1 file of published packages left out/.test(r.stdout), `and the report says how many it left out (${r.stdout.trim()})`);
fs.rmSync(dir, { recursive: true, force: true });

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
