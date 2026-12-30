// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The forbidden-names check, tools/names-check.mjs: node tests/names_check.mjs
//
//   the list    one regular expression per line, without regard to case; # and blank lines left out;
//               /source/flags taken as written, but for g and y (which would make a pattern skip every
//               other match)
//   matches     each line that holds a name, by file and line, never by what matched; binary files
//               left out
//   decoding    UTF-8, UTF-16 with a byte-order mark either way and without one, Latin-1 where a file is
//               not UTF-8, a .gz file unzipped, a tar in it read file by file, a PNG's tEXt, zTXt and
//               iTXt chunks; any other file with a NUL byte left out
//   the tool    in repositories of its own: the whole history the ref reaches is read, from the first
//               commit, so a name in a file, a path, a commit's message, author or trailer that an old
//               commit brought in and a newer one took out still fails it; so do a symbolic link's target,
//               an annotated tag's message, a branch's or a tag's name (and one REF_NAMES gives), and with
//               --all a branch HEAD does not reach; each is said by where, never by the name. Without
//               names it passes by hand, fails in CI, fails on Dependabot saying how to add the secret,
//               and passes on a pull request from a fork and in a fork, which names.yml tells it of
//   packages    a file vendor/manifest.json says is a published package's (which CI checks against it)
//               is left out; the repository's own files in vendor/ are read
// Git runs with no global or system configuration (GIT_CONFIG_GLOBAL=/dev/null, GIT_CONFIG_NOSYSTEM=1), so
// a developer's own settings (commit signing, say) change nothing, and a git command that fails stops the
// test with what git said.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../tools/names-check.mjs', import.meta.url));
const { namesFrom, matches, decode, pngTexts } = await import(TOOL);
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

// decoding: each form a file can hold text in
const NAME = namesFrom('secret-thing\nzürich');
const text = 'line one\nmade by Secret-Thing in Zürich\n';
const le = Buffer.from(text, 'utf16le'), be = Buffer.from(le).swap16();
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]); };
const png = (...chunks) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.alloc(13)), ...chunks, chunk('IEND', Buffer.alloc(0))]);
const tar = (files) => Buffer.concat([...files.flatMap(([n, b]) => {
  const head = Buffer.alloc(512);
  head.write(n, 0, 'latin1'); head.write(`${b.length.toString(8).padStart(11, '0')}\0`, 124, 'latin1'); head.write('0', 156, 'latin1'); head.write('ustar\0', 257, 'latin1');
  return [head, b, Buffer.alloc((512 - (b.length % 512)) % 512)];
}), Buffer.alloc(1024)]);
const forms = {
  'UTF-16 little-endian with a byte-order mark': Buffer.concat([Buffer.from([0xff, 0xfe]), le]),
  'UTF-16 big-endian with a byte-order mark': Buffer.concat([Buffer.from([0xfe, 0xff]), be]),
  'UTF-16 little-endian without one': le,
  'UTF-16 big-endian without one': be,
  'Latin-1 (not UTF-8)': Buffer.from(text, 'latin1'),
  'UTF-8 with a byte-order mark': Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]),
  'a .gz file': zlib.gzipSync(Buffer.from(text)),
  'a .gz file of UTF-16': zlib.gzipSync(le),
  'a file in a .tar.gz': zlib.gzipSync(tar([['a/readme.txt', Buffer.from('nothing')], ['a/b.txt', Buffer.from(text)]])),
};
for (const [what, bytes] of Object.entries(forms)) {
  const m = matches(NAME, decode('f', bytes));
  ok(m.length === 1 && m[0].line === 2, `decoding: a name in ${what} is found, on its line (${JSON.stringify(m)})`);
}
ok(matches(NAME, decode('f', zlib.gzipSync(tar([['a/b.txt', Buffer.from(text)]]))))[0]?.where === 'f (unzipped): a/b.txt', 'a file in a tar is said by its name in the archive');
const pngs = {
  tEXt: chunk('tEXt', Buffer.from('Comment\0made by Secret-Thing', 'latin1')),
  zTXt: chunk('zTXt', Buffer.concat([Buffer.from('Comment\0\0', 'latin1'), zlib.deflateSync(Buffer.from('made by Secret-Thing', 'latin1'))])),
  iTXt: chunk('iTXt', Buffer.concat([Buffer.from('Comment\0\0\0en\0\0', 'latin1'), Buffer.from('made in Zürich')])),
  'iTXt, compressed': chunk('iTXt', Buffer.concat([Buffer.from('Comment\0\x01\0en\0\0', 'latin1'), zlib.deflateSync(Buffer.from('made in Zürich'))])),
};
for (const [what, c] of Object.entries(pngs)) ok(matches(NAME, decode('p.png', png(c))).length === 1, `decoding: a name in a PNG's ${what} chunk is found`);
ok(pngTexts(png()).length === 0 && !decode('p.png', png()).length, 'a PNG with no text chunks gives no text');
ok(!decode('x.bin', Buffer.from([1, 0, 2, 0, 0, 3, 7, 0, 0, 0, 9, 9, 0, 1])).length, 'any other file with NUL bytes is binary and left out');

// the tool, in repositories of its own
const ENV = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const dirs = [];
const repo = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'names-'));
  dirs.push(dir);
  const git = (args, env = {}) => {
    const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', env: { ...process.env, ...ENV, ...env } });
    if (r.status !== 0) { console.log(`FAIL git ${args.join(' ')} failed in a test repository: ${(r.stderr || r.error?.message || '').trim()}`); process.exit(1); }
    return r.stdout.trim();
  };
  const write = (f, body) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), body); };
  const commit = (message, env) => { git(['add', '-A']); git(['commit', '-q', '--allow-empty', '-m', message], env); return git(['rev-parse', 'HEAD']); };
  const run = (env, ...args) => spawnSync(process.execPath, [TOOL, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...ENV, CI: '', FROM_FORK: '', FROM_DEPENDABOT: '', REF_NAMES: '', ...env } });
  git(['init', '-q', '-b', 'main']); write('a.txt', 'plain\n'); commit('first');
  return { dir, git, write, commit, run };
};
const S = { FORBIDDEN_NAMES: 'secret-thing' };
const clean = (r) => !/secret-thing/i.test(r.stdout + r.stderr);

let t = repo(), r = t.run(S);
ok(r.status === 0 && /No forbidden names found \(1 name checked in 1 commit from the first, \d+ file versions?, \d+ paths? and 1 branch and tag name\)/.test(r.stdout), `a clean repository passes (${r.stdout.trim()})`);
// an old commit fails, a newer one takes the name out: the history still holds it
t.write('b.txt', 'x\nmentions Secret-Thing\n'); const old = t.commit('second');
t.write('b.txt', 'x\nclean now\n'); t.commit('third');
r = t.run(S);
ok(r.status === 1 && new RegExp(`Forbidden name found: b\\.txt \\(as commit ${old.slice(0, 12)} brought it in\\), line 2`).test(r.stdout) && /found in 1 place /.test(r.stdout) && clean(r),
  `a name an old commit brought in and a newer one took out still fails it, said by file, line and commit (${r.stdout.trim().split('\n')[0]})`);
// added and taken out again in one push, with a deleted file
t = repo(); t.write('gone.md', 'about secret-thing\n'); t.commit('add'); t.write('gone.md', ''); fs.rmSync(path.join(t.dir, 'gone.md')); t.commit('remove');
r = t.run(S);
ok(r.status === 1 && /gone\.md \(as commit [0-9a-f]{12} brought it in\), line 1/.test(r.stdout) && clean(r), 'a file with a name, added and deleted again, fails it');
// a path, now gone
t = repo(); t.write('plugins/secret-thing/index.txt', 'nothing to see\n'); t.commit('a plugin'); fs.rmSync(path.join(t.dir, 'plugins'), { recursive: true }); t.commit('plugin gone');
r = t.run(S);
ok(r.status === 1 && /Forbidden name found: path plugins\/\*\*\*\/index\.txt/.test(r.stdout) && clean(r), `a name in a path an old commit had fails it, the path said with the name masked (${r.stdout.trim().split('\n')[0]})`);
// a commit's message, its author, and a trailer, in old commits
for (const [what, msg, env] of [['message', 'about secret-thing', {}], ['author', 'plain', { GIT_AUTHOR_NAME: 'Secret-Thing Ltd' }], ['committer', 'plain', { GIT_COMMITTER_EMAIL: 'bot@secret-thing.example' }],
  ['trailer', 'plain\n\nCo-authored-by: Someone <someone@secret-thing.example>', {}]]) {
  t = repo(); const sha = t.commit(msg, env); t.commit('later, clean');
  r = t.run(S);
  ok(r.status === 1 && r.stdout.includes(`commit ${sha.slice(0, 12)} (its message, author or committer)`) && clean(r), `a name in an old commit's ${what} fails it`);
}
// the first commit itself
t = repo(); spawnSync('git', ['commit', '-q', '--amend', '-m', 'first, secret-thing'], { cwd: t.dir, env: { ...process.env, ...ENV } }); t.commit('clean');
r = t.run(S);
ok(r.status === 1 && /commit [0-9a-f]{12} \(its message/.test(r.stdout), 'a name in the first commit fails every later run');
// a symbolic link's target
t = repo(); fs.symlinkSync('../secret-thing/file', path.join(t.dir, 'link')); t.commit('a link');
r = t.run(S);
ok(r.status === 1 && /link \(as commit [0-9a-f]{12} brought it in, the target of a symbolic link\), line 1/.test(r.stdout) && clean(r), 'a name in a symbolic link\'s target fails it');
// a branch's name, a tag's name, an annotated tag's message, a name REF_NAMES gives
t = repo(); t.git(['branch', 'feature/secret-thing']); r = t.run(S);
ok(r.status === 1 && /branch or tag name feature\/\*\*\*/.test(r.stdout) && clean(r), 'a name in a branch\'s name fails it, masked');
t = repo(); t.git(['tag', 'v1-secret-thing']); r = t.run(S);
ok(r.status === 1 && /branch or tag name v1-\*\*\*/.test(r.stdout), 'a name in a tag\'s name fails it');
t = repo(); t.git(['tag', '-a', '-m', 'release for secret-thing', 'v1']); r = t.run(S);
ok(r.status === 1 && /annotated tag [0-9a-f]{12}/.test(r.stdout) && clean(r), 'a name in an annotated tag\'s message fails it');
t = repo(); r = t.run({ ...S, REF_NAMES: '12/merge secret-thing-fix' });
ok(r.status === 1 && /branch or tag name \*\*\*-fix/.test(r.stdout), 'a name in a branch REF_NAMES gives (a pull request\'s) fails it');
// --all reaches a branch HEAD does not
t = repo(); t.git(['checkout', '-q', '-b', 'side']); t.write('s.txt', 'secret-thing\n'); t.commit('side'); t.git(['checkout', '-q', 'main']);
r = t.run(S);
const rAll = t.run(S, '--all');
ok(r.status === 0 && rAll.status === 1 && /s\.txt \(as commit/.test(rAll.stdout), 'a name on another branch is not in what HEAD reaches, but --all finds it');
// the decoded forms, through the tool
t = repo(); t.write('w.txt', forms['UTF-16 little-endian with a byte-order mark']); t.write('l.txt', forms['Latin-1 (not UTF-8)']); t.write('f.json.gz', forms['a .gz file']);
t.write('i.png', png(pngs.zTXt)); t.commit('encoded');
r = t.run({ FORBIDDEN_NAMES: 'secret-thing\nzürich' });
ok(r.status === 1 && ['w.txt', 'l.txt', 'f.json.gz', 'i.png'].every((f) => r.stdout.includes(`${f} (as commit`)) && clean(r), `UTF-16, Latin-1, .gz and PNG files are read by the tool (${(r.stdout.match(/found in \d+ places?/) || [''])[0]})`);
// without names
t = repo();
r = t.run({ FORBIDDEN_NAMES: '' });
ok(r.status === 0 && /nothing to check/.test(r.stdout), 'without names, run by hand, it passes and says so');
r = t.run({ FORBIDDEN_NAMES: '', CI: 'true', FROM_FORK: 'false' });
ok(r.status === 1 && /FORBIDDEN_NAMES is not set/.test(r.stdout), 'without names in CI it fails, saying the secret is missing');
r = t.run({ FORBIDDEN_NAMES: '', CI: 'true', FROM_FORK: 'false', FROM_DEPENDABOT: 'true' });
ok(r.status === 1 && /Dependabot/.test(r.stdout) && /MAINTAINERS\.md/.test(r.stdout), 'without names on a Dependabot pull request it fails, saying how a maintainer adds the secret for Dependabot');
r = t.run({ FORBIDDEN_NAMES: '', CI: 'true', FROM_FORK: 'true' });
ok(r.status === 0 && /from a fork/.test(r.stdout), 'but on a pull request from a fork, which gets no secrets, it passes and says so');
ok(/^ +FROM_FORK: \$\{\{ github\.event\.repository\.fork \|\| \(github\.event_name == 'pull_request' && /m.test(fs.readFileSync(new URL('../.github/workflows/names.yml', import.meta.url), 'utf8')),
  'and so it does in a fork, which has no such secret: names.yml says when a run is in one');
// a package's file, as the manifest maps it, is left out; a file of the same component that is the repository's own is read
t = repo();
t.write('vendor/manifest.json', JSON.stringify({ components: [{ id: 'pkg', files: ['vendor/pkg/'], npm: { package: 'pkg@1.0.0', tarball: 'https://registry.npmjs.org/pkg/-/pkg-1.0.0.tgz', integrity: 'sha512-x', files: { 'vendor/pkg/lib.js': 'dist/lib.js' } } }] }));
t.write('vendor/pkg/lib.js', '// the package says secret-thing\n');
t.write('vendor/pkg/own.js', '// this repository says secret-thing\n');
t.commit('vendored');
r = t.run(S);
ok(r.status === 1 && /Forbidden name found: vendor\/pkg\/own\.js \(as commit [0-9a-f]{12} brought it in\), line 1/.test(r.stdout) && !/lib\.js/.test(r.stdout) && /found in 1 place /.test(r.stdout),
  `a published package's file is left out, the repository's own file beside it is read (${r.stdout.trim().split('\n').pop()})`);
for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
