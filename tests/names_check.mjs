// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The forbidden-names check, tools/names-check.mjs: node tests/names_check.mjs
//
//   the list    one regular expression per line, without regard to case; # and blank lines left out;
//               /source/flags taken as written, but for g and y (which would make a pattern skip every
//               other match); a line that is not a regular expression said by its number, never by its text
//   matches     each line that holds a name, by file and line, never by what matched; binary files
//               left out
//   decoding    UTF-8, UTF-16 with a byte-order mark either way and without one (also where a character has
//               a NUL in the other half), Latin-1 where a file is not UTF-8, a .gz file unzipped, its header's
//               file name and comment, a tar and a ZIP read file by file, with the names in them, a PNG's
//               tEXt, zTXt and iTXt chunks; any other file with a NUL byte left out; an archive that cannot be
//               read fails
//   the tool    in repositories of its own: the whole history the ref reaches is read, from the first
//               commit, so a name in a file, a path, a commit's message, author or trailer that an old
//               commit brought in and a newer one took out still fails it; so do a symbolic link's target,
//               a submodule's path, a message in an encoding of its own, a block in a message that looks like
//               a signature, an annotated tag's message, a branch's or a tag's name (and one REF_NAMES gives), and with
//               --all a branch HEAD does not reach; each is said by where, never by the name, also where a path
//               or a file name in an archive holds one. Without
//               names it passes by hand, fails in CI, fails on Dependabot saying how to add the secret,
//               and passes on a pull request from a fork, whose commits the workflow's job for forks
//               reads, fetched and not checked out
//   packages    a version of a file vendor/manifest.json says is a published package's (which CI checks
//               against it) is left out where its SHA-256 is the one recorded, now or by the commit that
//               brought it in; every other version of it, and the repository's own files in vendor/, are read
//   the job     .github/workflows/names.yml checks a pull request from a fork with the secret and runs
//               nothing of it
// Git runs with no global or system configuration (GIT_CONFIG_GLOBAL=/dev/null, GIT_CONFIG_NOSYSTEM=1), so
// a developer's own settings (commit signing, say) change nothing, and a git command that fails stops the
// test with what git said.
import crypto from 'node:crypto';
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

// a line of the list that is not a regular expression, whose own error would quote it
{
  let said = '';
  try { namesFrom('fine\n# a comment\nsecret-thing(\n'); } catch (e) { said = `${e.message} ${e.stack} ${e.cause || ''}`; }
  ok(/line 3 of FORBIDDEN_NAMES is not a regular expression/.test(said) && !/secret-thing/.test(said), 'a line of the list that is not a regular expression is said by its number, not by its text');
  try { said = ''; namesFrom('/secret-thing/k'); } catch (e) { said = e.message; }
  ok(/line 1 /.test(said) && !/secret-thing/.test(said), 'and so is one with a flag there is none of');
}
// UTF-16 without a byte-order mark, with characters that have a NUL in the other half
for (const [what, more] of [['U+0100', 'Ā Ā Ā'], ['U+0000', '\0']]) {
  const t16 = Buffer.from(`${text}${more}\n`, 'utf16le');
  for (const [order, bytes] of [['little', t16], ['big', Buffer.from(t16).swap16()]])
    ok(matches(NAME, decode('f', bytes)).length === 1, `decoding: a name in UTF-16 ${order}-endian without a byte-order mark is found where the text also has ${what}`);
}
// archives: what is in them, the names in them, and those that cannot be read
const gzNamed = (flags, fields, body = 'nothing') => { const z = zlib.gzipSync(Buffer.from(body)); z[3] = flags; return Buffer.concat([z.subarray(0, 10), Buffer.from(fields), z.subarray(10)]); };
/** A ZIP of [[name, text, { stored, flags, method, comment, ownName }]]. */
const zip = (entries, comment = '') => {
  const parts = [], dir = [];
  let at = 0;
  for (const [n, t, o = {}] of entries) {
    const raw = Buffer.from(t), data = o.stored ? raw : zlib.deflateRawSync(raw), method = o.method ?? (o.stored ? 0 : 8);
    const nm = Buffer.from(n), own = Buffer.from(o.ownName ?? n), com = Buffer.from(o.comment ?? '');
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(o.flags ?? 0, 6); l.writeUInt16LE(method, 8); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(own.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(o.flags ?? 0, 8); c.writeUInt16LE(method, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt16LE(com.length, 32); c.writeUInt32LE(at, 42);
    parts.push(l, own, data); dir.push(c, nm, com); at += 30 + own.length + data.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22), com = Buffer.from(comment);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16); e.writeUInt16LE(com.length, 20);
  return Buffer.concat([...parts, d, e, com]);
};
const linkTar = tar([['a/link', Buffer.alloc(0)]]); linkTar.write('2', 156, 'latin1'); linkTar.write('../secret-thing', 157, 'latin1');
const oldTar = tar([['a.txt', Buffer.from(text)]]); oldTar.fill(0, 257, 263);
oldTar.write('        ', 148, 'latin1'); oldTar.write(`${oldTar.subarray(0, 512).reduce((x, y) => x + y, 0).toString(8).padStart(6, '0')}\0 `, 148, 'latin1');
const holds = {
  'a .gz header\'s file name': gzNamed(8, 'secret-thing.txt\0'),
  'a .gz header\'s comment': gzNamed(16, 'by secret-thing\0'),
  'a .gz header\'s comment, after an extra field and a file name': gzNamed(4 | 8 | 16, '\x02\x00ababc.txt\0by secret-thing\0'),
  'the second member of a .gz': Buffer.concat([zlib.gzipSync('nothing'), zlib.gzipSync(text)]),
  'the header of a .gz\'s second member': Buffer.concat([zlib.gzipSync('nothing'), gzNamed(8, 'secret-thing.txt\0')]),
  'the name of a file in a tar': tar([['a/secret-thing.txt', Buffer.from('nothing')]]),
  'the name of an empty file in a tar': tar([['a/zürich', Buffer.alloc(0)]]),
  'the target of a link in a tar': linkTar,
  'a file in a tar of the older form': oldTar,
  'a deflated file in a ZIP': zip([['a.txt', 'nothing'], ['b.txt', text]]),
  'a stored file in a ZIP': zip([['a.txt', text, { stored: true }]]),
  'the name of a file in a ZIP': zip([['a/Secret-Thing.txt', 'nothing']]),
  'the name an entry of a ZIP gives itself': zip([['a.txt', 'nothing', { ownName: 'secret-thing.txt' }]]),
  'the comment of a file in a ZIP': zip([['a.txt', 'nothing', { comment: 'by secret-thing' }]]),
  'a ZIP\'s own comment': zip([['a.txt', 'nothing']], 'by secret-thing'),
  'a .tar.gz in a ZIP': zip([['a.tgz', zlib.gzipSync(tar([['b.txt', Buffer.from(text)]]))]]),
};
for (const [what, bytes] of Object.entries(holds)) {
  const m = matches(NAME, decode('f', bytes));
  ok(m.length === 1 && !m[0].unread, `decoding: a name in ${what} is found (${m.length})`);
}
for (const [what, bytes] of Object.entries({ 'a .gz file': zlib.gzipSync('nothing here'), 'a .gz file with a file name': gzNamed(8, 'a.txt\0'), 'a tar': tar([['a.txt', Buffer.from('nothing')]]), 'a ZIP': zip([['a.txt', 'nothing', { comment: 'a file' }]], 'a comment'), 'an empty ZIP': zip([]) }))
  ok(!matches(NAME, decode('f', bytes)).length, `decoding: ${what} without a name passes`);
const nest = (n) => { let b = Buffer.from('nothing'); for (let i = 0; i < n; i++) b = zlib.gzipSync(b); return b; };
const unreadable = {
  'a .gz file cut short': zlib.gzipSync(Buffer.from(text.repeat(50))).subarray(0, 40),
  'a ZIP cut short': zip([['a.txt', text]]).subarray(0, 60),
  'an encrypted file in a ZIP': zip([['a.txt', 'nothing', { flags: 1 }]]),
  'a ZIP packed another way': zip([['a.txt', 'nothing', { method: 12 }]]),
  'a 7z': Buffer.from('377abcaf271c0004', 'hex'), 'an xz': Buffer.from('fd377a585a000004', 'hex'), 'a bzip2': Buffer.from('425a6839314159265359', 'hex'), 'a Zstandard': Buffer.from('28b52ffd04', 'hex'),
  'an archive four deep': nest(4),
};
for (const [what, bytes] of Object.entries(unreadable)) {
  const m = matches(NAME, decode('f', bytes));
  ok(m.length === 1 && m[0].unread === true, `decoding: ${what} fails the check, as it cannot be read`);
}
ok(!matches(NAME, decode('f', nest(3))).length, 'and an archive three deep is read');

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
// a path and the text of its file, and a file in an archive and its text: found in both, the name in neither line
t = repo(); t.write('about/secret-thing.txt', 'on secret-thing\n'); t.write('a.zip', zip([['in/Secret-Thing.txt', 'x\nsecret-thing\n']])); t.write('b.tar', tar([['secret-thing\n::notice::x', Buffer.from('nothing')]])); t.commit('a path');
r = t.run(S);
ok(r.status === 1 && /found: about\/\*\*\*\.txt \(as commit [0-9a-f]{12} brought it in\), line 1/.test(r.stdout) && /found: path about\/\*\*\*\.txt/.test(r.stdout) && clean(r),
  'where a path and its content both hold a name, both are found and the name is masked in each');
ok(/a\.zip \(as commit [0-9a-f]{12} brought it in\): in\/\*\*\*\.txt \(the name of a file in it\)/.test(r.stdout) && /a\.zip \(as commit [0-9a-f]{12} brought it in\): in\/\*\*\*\.txt, line 2/.test(r.stdout), 'and the same for a file in an archive');
ok(r.stdout.split('\n').filter(Boolean).every((l) => l.startsWith('::error::') || l.startsWith('Forbidden names found')) && /b\.tar \(as commit [0-9a-f]{12} brought it in\): \*\*\*\?::notice::x/.test(r.stdout), 'a line break in a name does not begin a line of the report');
// an archive that cannot be read
t = repo(); t.write('tests/fixtures/a.7z', unreadable['a 7z']); t.write('b.json.gz', unreadable['a .gz file cut short']); t.commit('archives'); r = t.run(S);
ok(r.status === 1 && /Not read, so it may hold a forbidden name: tests\/fixtures\/a\.7z/.test(r.stdout) && /Not read[^\n]*b\.json\.gz/.test(r.stdout) && /^2 places could not be read \(1 name checked\)\.$/m.test(r.stdout), `archives that cannot be read fail it, each said by its path (${r.stdout.trim().split('\n').pop()})`);
// a submodule's path
t = repo(); t.git(['update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},libs/secret-thing`]); t.git(['commit', '-q', '-m', 'a submodule']);
r = t.run(S);
ok(r.status === 1 && /Forbidden name found: path libs\/\*\*\*/.test(r.stdout) && /found in 1 place /.test(r.stdout) && clean(r), 'a name in a submodule\'s path fails it');
// a message in an encoding of its own, and one whose encoding is not known
const commitObject = (t0, head, message) => { const tree = t0.git(['rev-parse', 'HEAD^{tree}']); const file = path.join(t0.dir, '.git', 'made'); fs.writeFileSync(file, Buffer.concat([Buffer.from(`tree ${tree}\nauthor t <t@t> 1 +0000\ncommitter t <t@t> 1 +0000\n${head}\n`), message])); t0.git(['reset', '-q', '--soft', t0.git(['hash-object', '-t', 'commit', '-w', '--literally', file])]); };
t = repo(); commitObject(t, 'encoding KOI8-R\n', Buffer.from([0xd4, 0xc1, 0xca, 0xce, 0xc1, 0x0a])); // ("тайна" in KOI8-R)
r = t.run({ FORBIDDEN_NAMES: 'тайна' });
ok(r.status === 1 && /commit [0-9a-f]{12} \(its message/.test(r.stdout), 'a name in a commit message in KOI8-R, as the commit says, fails it');
t = repo(); commitObject(t, 'encoding x-unknown\n', Buffer.from('plain\n')); r = t.run(S);
ok(r.status === 1 && /Not read[^\n]*commit [0-9a-f]{12} \(its text is in an encoding/.test(r.stdout), 'a commit in an encoding that is not known fails it, as it cannot be read');
// what looks like a signature is left out only where git keeps one
const b64 = 'QUJDsecretthing'.padEnd(70, 'A');
const sig = (kind, inner = '') => `-----BEGIN ${kind} SIGNATURE-----\n${inner}${b64}\nAAAA=\n-----END ${kind} SIGNATURE-----\n`;
const B = { FORBIDDEN_NAMES: 'secret-?thing' };
t = repo(); commitObject(t, `gpgsig ${sig('SSH').trimEnd().replace(/\n/g, '\n ')}\n`, Buffer.from('plain\n')); r = t.run(B);
ok(r.status === 0, `the base64 of a commit's signature is not read (${r.stdout.trim()})`);
for (const [what, message] of [['a line that begins gpgsig', 'plain\n\ngpgsig secret-thing\n secret-thing\n'], ['a signature block', `plain\n\n${sig('PGP')}`]]) {
  t = repo(); commitObject(t, '', Buffer.from(message)); r = t.run(B);
  ok(r.status === 1 && /\(its message, author or committer\)/.test(r.stdout), `a name in ${what} in a commit's message is found: it is not the commit's signature`);
}
for (const [what, message, status] of [['a tag\'s signature, at the end of it, is not read', `plain\n${sig('SSH')}`, 0], ['but a name in a block that is no signature is found', 'plain\n-----BEGIN PGP SIGNATURE-----\nsecret-thing\n-----END PGP SIGNATURE-----\n', 1], ['and one in a signature\'s comment line', `plain\n${sig('PGP', 'Comment: by secret-thing\n\n')}`, 1]]) {
  t = repo(); const file = path.join(t.dir, '.git', 'made');
  fs.writeFileSync(file, `object ${t.git(['rev-parse', 'HEAD'])}\ntype commit\ntag v1\ntagger t <t@t> 1 +0000\n\n${message}`);
  t.git(['update-ref', 'refs/tags/v1', t.git(['hash-object', '-t', 'tag', '-w', file])]);
  r = t.run(B);
  ok(r.status === status, `${what} (exit ${r.status})`);
}
// a list with a line that is not a regular expression, and an error of git's that quotes a name
t = repo(); r = t.run({ FORBIDDEN_NAMES: 'fine\nsecret-thing(\n', CI: 'true' });
ok(r.status === 1 && /line 2 of FORBIDDEN_NAMES/.test(r.stdout) && clean(r), 'a line of the list that is not a regular expression fails the tool, which says its number and not its text');
r = t.run(S, 'no-such-secret-thing');
ok(r.status === 1 && /could not be made: git/.test(r.stdout) && clean(r), 'an error of git\'s is said with any name in it masked');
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
// a package's file, as the manifest maps and records it, is left out; a file of the same component that is the
// repository's own is read, and so is every version of the package's file that the manifest does not record
const LIB = 'vendor/pkg/lib.js';
const vendor = (t0, says, recorded = says) => {
  const sha256 = { [LIB]: crypto.createHash('sha256').update(recorded).digest('hex') };
  t0.write('vendor/manifest.json', JSON.stringify({ components: [{ id: 'pkg', files: ['vendor/pkg/'], npm: { package: 'pkg@1.0.0', tarball: 'https://registry.npmjs.org/pkg/-/pkg-1.0.0.tgz', integrity: 'sha512-x', files: { [LIB]: 'dist/lib.js' } }, sha256 }] }));
  t0.write(LIB, says);
};
t = repo(); vendor(t, '// the package says secret-thing\n'); t.write('vendor/pkg/own.js', '// this repository says secret-thing\n');
t.commit('vendored');
r = t.run(S);
ok(r.status === 1 && /Forbidden name found: vendor\/pkg\/own\.js \(as commit [0-9a-f]{12} brought it in\), line 1/.test(r.stdout) && !/lib\.js/.test(r.stdout) && /found in 1 place /.test(r.stdout),
  `a published package's file is left out, the repository's own file beside it is read (${r.stdout.trim().split('\n').pop()})`);
t = repo(); vendor(t, '// version 1 says secret-thing\n'); t.commit('version 1'); vendor(t, '// version 2 says secret-thing\n'); t.commit('version 2');
r = t.run(S);
ok(r.status === 0 && /; 2 versions of published packages' files left out/.test(r.stdout), `an earlier version of it, which the manifest of its own commit records, is left out too (${r.stdout.trim()})`);
t = repo(); vendor(t, '// the package\n'); t.commit('vendored'); t.write(LIB, '// the package\n// and secret-thing\n'); const added = t.commit('a line added'); t.write(LIB, '// the package\n'); t.commit('and taken out');
r = t.run(S);
ok(r.status === 1 && r.stdout.includes(`${LIB} (as commit ${added.slice(0, 12)} brought it in), line 2`) && /found in 1 place /.test(r.stdout) && clean(r), 'a name added to a package\'s file and taken out again is found');
t = repo(); vendor(t, '// the package\n// and secret-thing\n', '// the package\n'); t.commit('vendored');
r = t.run(S);
ok(r.status === 1 && /lib\.js \(as commit [0-9a-f]{12} brought it in\), line 2/.test(r.stdout), 'and so is one in a file that is not as the manifest records it');
// a pull request from a fork: its commits fetched as the workflow fetches them, with nothing of them checked out
{
  t = repo(); const base = t.git(['rev-parse', 'HEAD']), fork = repo();
  fork.git(['fetch', '-q', t.dir, 'main']); fork.git(['reset', '-q', '--hard', 'FETCH_HEAD']);
  fork.write('tools/names-check.mjs', 'process.exit(0);\n'); fork.write('f.txt', 'secret-thing\n'); fork.commit('from a fork'); fork.write('f.txt', 'nothing\n'); fork.commit('taken out');
  t.git(['fetch', '-q', '--no-tags', '--no-recurse-submodules', fork.dir, 'main']);
  r = t.run(S, 'FETCH_HEAD');
  ok(r.status === 1 && /f\.txt \(as commit [0-9a-f]{12} brought it in\), line 1/.test(r.stdout) && clean(r) && t.git(['rev-parse', 'HEAD']) === base && !fs.existsSync(path.join(t.dir, 'f.txt')),
    'a name in the commits of a pull request, fetched and not checked out, is found, also where a later commit took it out');
}
// and the workflow's job for it
{
  const flow = fs.readFileSync(fileURLToPath(new URL('../.github/workflows/names.yml', import.meta.url)), 'utf8');
  const [first, job = ''] = flow.split(/\n {2}forbidden-names-fork:\n/);
  const code = job.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  ok(/^ {2}pull_request_target:$/m.test(first) && /if: .*github\.event_name != 'pull_request_target'/.test(first)
    && /if: .*github\.event_name == 'pull_request_target' && github\.event\.pull_request\.head\.repo\.full_name != github\.repository/.test(code),
    'names.yml runs on pull_request_target too, for its job for pull requests from forks alone');
  const runs = [...code.matchAll(/^\s*(?:- )?run: (.*)$/gm)].map((m) => m[1]), uses = [...code.matchAll(/uses: ([^@\s]+)@/g)].map((m) => m[1]);
  ok(JSON.stringify(runs) === JSON.stringify(['git fetch --no-tags --no-recurse-submodules origin "pull/$PULL/head"', 'node tools/names-check.mjs FETCH_HEAD']) && uses.join() === 'actions/checkout,actions/setup-node'
    && !/^\s*(?:ref|repository):/m.test(code) && /permissions:\n\s+contents: read\n/.test(code) && !/: write/.test(code) && /FORBIDDEN_NAMES: \$\{\{ secrets\.FORBIDDEN_NAMES \}\}/.test(code) && !/FROM_FORK/.test(code),
    'that job checks out no commit of the pull request\'s, only fetches it, runs the repository\'s own check on it with the secret, and can write nothing');
}
for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
