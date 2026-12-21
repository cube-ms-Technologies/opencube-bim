// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The forbidden-names check, a deny list: node tools/names-check.mjs [--all] [ref...]
//
// The forbidden names are those of what repositories built on this one keep to themselves. They are not
// published here: FORBIDDEN_NAMES holds them (a repository secret in CI), one regular expression per
// line, matched without regard to case (a line may end in /flags of its own; blank lines and lines
// starting with # are left out; a g or y flag is dropped, as it would make a pattern skip every other
// match).
//
// Every run reads the whole history reachable from the refs it is given (HEAD when none; every branch and
// tag with --all), from the first commit: not only the commits a push adds, so a name that once got in
// stays found until the history is rewritten. In that history it reads:
//   - every version of every file that any commit brought in (a name added and taken out again in one
//     push is found), with the path it had, and every path, a submodule's among them; a symbolic link's
//     target is read as its text;
//   - every commit's message, author and committer, trailers among them, and every annotated tag's, in the
//     encoding the commit names;
//   - the name of every branch and tag there is, and those REF_NAMES gives (the workflow names the
//     pushed branch or tag, and the branch of a pull request).
// A file is decoded before it is matched: UTF-8, UTF-16 (with or without a byte-order mark), Latin-1 where
// it is not UTF-8; a .gz file is unzipped first, and the name and comment in its header read; a tar and a
// ZIP are read file by file, with the names in them (and a ZIP's comments); a PNG's tEXt, zTXt and iTXt
// chunks are read. An archive that cannot be read (broken, encrypted, of another kind, or more than
// ARCHIVES_DEEP inside one another) fails the check, as what it holds is not known. Any other file with a
// NUL byte is binary and left out. Git reads the objects through one `git cat-file --batch`, not a process
// for each.
//
// A match is reported by where it is (a file's path and line and the commit that brought it in, a path or
// a ref, or a commit), with any name in that masked, never by what it matched, so the report can be read by
// anyone. A line of the list that is not a regular expression is said by its number. Exit code 1 on a match.
//
// Without FORBIDDEN_NAMES there is nothing to check. In CI (CI set) that is an error, exit code 1, so a
// missing secret cannot pass for a clean repository; on a pull request from Dependabot (FROM_DEPENDABOT=true,
// set by the workflow), whose runs get Dependabot's secrets and not the repository's, it says how a maintainer
// adds FORBIDDEN_NAMES there, and still fails. The run on a pull request from a fork, which GitHub gives no
// secrets (FROM_FORK=true, set by the workflow), passes and says so: the workflow's own job for forks, which
// has them, reads its commits. Run by hand, it says so and exits 0.
//
// Left out: a version of a file that vendor/manifest.json says is a file of a package published on npm, where
// its SHA-256 is the one the manifest records for that path, in HEAD or in the commit that brought the version
// in. tools/notices.mjs --upstream checks those files in CI, byte for byte, against that package. They are
// others' words (three.js's comments, say), which this repository cannot change without failing that check.
// Every other version of such a file is read, so a name added to one and taken out again is found, and so is
// every other file, the vendored files that are this repository's own among them.
import crypto from 'node:crypto';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MANIFEST, VENDORED, covers } from './notices.mjs';

const git = (args, input) => {
  const r = spawnSync('git', args, { input, maxBuffer: 1 << 30, ...(input === undefined ? { encoding: 'utf8' } : {}) });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${String(r.stderr).trim()}`);
  return r.stdout;
};

/** The names, as regular expressions, from the text of FORBIDDEN_NAMES. */
export function namesFrom(text) {
  return String(text || '').split(/\r?\n/).map((l, i) => [l.trim(), i + 1]).filter(([l]) => l && !l.startsWith('#')).map(([l, n]) => {
    const m = /^\/(.*)\/([a-z]*)$/.exec(l);
    const flags = m ? m[2].replace(/[gy]/g, '') : '';
    // (the engine's own error quotes the expression, so only the line's number is said)
    try { return m ? new RegExp(m[1], flags.includes('i') ? flags : `${flags}i`) : new RegExp(l, 'i'); } catch { throw new Error(`line ${n} of FORBIDDEN_NAMES is not a regular expression`); }
  });
}

/** The files of published packages, as the vendor/manifest.json of commit `at` records them: Map(path => SHA-256), empty without one. */
export function packagesFiles(at) {
  const r = spawnSync('git', ['cat-file', 'blob', `${at}:${MANIFEST}`], { encoding: 'utf8', maxBuffer: 1 << 28 });
  try {
    return new Map(JSON.parse(r.stdout).components.filter((c) => c.npm)
      .flatMap((c) => Object.entries(c.sha256 || {}).filter(([f]) => Object.keys(c.npm.files || {}).some((p) => covers(p, f)))));
  } catch { return new Map(); }
}

/** Whether a version of a file is a published package's, as the manifest of HEAD or of the commit that brought it in records it. */
function packaged() {
  const lists = new Map();
  const recorded = (at, file) => { if (!lists.has(at)) lists.set(at, packagesFiles(at)); return lists.get(at).get(file); };
  return (f, body) => {
    if (!f.mode.startsWith('100') || !VENDORED.some((d) => f.path.startsWith(`${d}/`))) return false;
    const sha = crypto.createHash('sha256').update(body).digest('hex');
    return recorded('HEAD', f.path) === sha || recorded(f.commit, f.path) === sha;
  };
}

/** `s` as the report may say it: each name masked, and a control character (a line break in a path, say) as a "?". */
const mask = (names, s) => names.reduce((t, re) => t.replace(new RegExp(re.source, `${re.flags}g`), '***'), s).replace(/\p{Cc}/gu, '?');

/** The paths that hold a name, each with the name masked: what the report may say of where it is. */
export function pathMatches(names, paths) {
  return paths.filter((p) => names.some((re) => re.test(p))).map((p) => mask(names, p));
}

/**
 * Where the names are in these texts, [[where, text, kind]] as decode() gives them: [{ where, line }], never
 * what matched; { where, line: 0, unread: true } for an archive that cannot be read.
 */
export function matches(names, texts) {
  const out = [];
  for (const [where, text, kind] of texts) {
    if (kind === 'unread') { out.push({ where, line: 0, unread: true }); continue; }
    if (kind === 'name') { if (text.split('\n').some((l) => names.some((re) => re.test(l)))) out.push({ where, line: 0 }); continue; }
    if (text.slice(0, 8000).includes('\0')) continue; // (binary)
    text.split('\n').forEach((l, i) => { if (names.some((re) => re.test(l))) out.push({ where, line: i + 1 }); });
  }
  return out;
}

const UNZIPPED_AT_MOST = 256 << 20;
/** How many archives inside one another are read. */
const ARCHIVES_DEEP = 3;
/** Text as UTF-8, or as Latin-1 where it is not UTF-8. */
const textOf = (b) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return b.toString('latin1'); } };
/** UTF-16 text (a NUL in it as another character, as matches() takes a text with one for a binary file). */
const utf16 = (b) => b.toString('utf16le').replaceAll('\0', '\ufffd');
const nulsAt = (b, from, upTo) => { let n = 0; for (let i = from; i < upTo; i += 2) if (b[i] === 0) n++; return n; };

/** A PNG's text chunks (tEXt, zTXt, iTXt), each as "keyword: text"; null where `b` is no PNG. */
export function pngTexts(b) {
  if (b.length < 8 || b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a) return null;
  const out = [];
  for (let at = 8; at + 12 <= b.length;) {
    const len = b.readUInt32BE(at), type = b.toString('latin1', at + 4, at + 8), data = b.subarray(at + 8, Math.min(b.length, at + 8 + len));
    at += 12 + len;
    const nul = data.indexOf(0);
    if (nul < 0 || !['tEXt', 'zTXt', 'iTXt'].includes(type)) { if (type === 'IEND') break; continue; }
    const key = data.toString('latin1', 0, nul);
    try {
      if (type === 'tEXt') out.push(`${key}: ${data.toString('latin1', nul + 1)}`);
      else if (type === 'zTXt') out.push(`${key}: ${zlib.inflateSync(data.subarray(nul + 2), { maxOutputLength: UNZIPPED_AT_MOST }).toString('latin1')}`);
      else {
        const zipped = data[nul + 1] === 1, lang = data.indexOf(0, nul + 3), kw = lang < 0 ? -1 : data.indexOf(0, lang + 1);
        if (kw < 0) continue;
        const body = data.subarray(kw + 1);
        out.push(`${key} ${data.toString('utf8', lang + 1, kw)}: ${(zipped ? zlib.inflateSync(body, { maxOutputLength: UNZIPPED_AT_MOST }) : body).toString('utf8')}`);
      }
    } catch { out.push(`${key}: (a chunk that does not unzip)`); }
  }
  return out;
}

/** Whether a tar begins here: by its "ustar", or (the older form has none) by its header's checksum. */
function isTar(b) {
  if (b.length < 512) return false;
  if (b.toString('latin1', 257, 262) === 'ustar') return true;
  const said = /^ *([0-7]+)[ \0]/.exec(b.toString('latin1', 148, 156));
  return !!said && Number.parseInt(said[1], 8) === b.subarray(0, 512).reduce((sum, x, i) => sum + (i >= 148 && i < 156 ? 32 : x), 0);
}

/**
 * What a tar archive holds: [[name, bytes]], a link's bytes being its target, and the longer names some
 * tars keep in entries of their own read as those entries' bytes; null where `b` is not a tar.
 */
export function tarFiles(b) {
  if (!isTar(b)) return null;
  const out = [];
  for (let at = 0; at + 512 <= b.length;) {
    const head = b.subarray(at, at + 512);
    if (head.every((x) => x === 0)) break;
    const field = (from, n) => { const f = head.subarray(from, from + n), end = f.indexOf(0); return textOf(end < 0 ? f : f.subarray(0, end)); };
    const size = Number.parseInt(field(124, 12).trim() || '0', 8) || 0;
    const name = [head.toString('latin1', 257, 262) === 'ustar' ? field(345, 155) : '', field(0, 100)].filter(Boolean).join('/');
    out.push([name, head[157] ? Buffer.from(field(157, 100)) : b.subarray(at + 512, at + 512 + size)]);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

/**
 * A gzip file's members: { heads: [the text of each header's own fields, its file name and comment], bytes },
 * the bytes unzipped, with anything after the last member. It throws where one does not unzip.
 */
function gunzip(b) {
  const heads = [], parts = [];
  let left = UNZIPPED_AT_MOST;
  while (b[0] === 0x1f && b[1] === 0x8b) {
    const flags = b[3];
    let at = 10;
    if (flags & 4) at += 2 + b.readUInt16LE(at);
    for (const bit of [8, 16]) if (flags & bit) { at = b.indexOf(0, at) + 1; if (!at) throw new Error('a header with no end'); }
    if (at > 10) heads.push(textOf(b.subarray(10, at)).replaceAll('\0', '\n'));
    if (flags & 2) at += 2;
    const { buffer, engine } = zlib.inflateRawSync(b.subarray(at), { info: true, maxOutputLength: left });
    left = Math.max(1, left - buffer.length);
    parts.push(buffer);
    b = b.subarray(at + engine.bytesWritten + 8);
  }
  return { heads, bytes: Buffer.concat([...parts, b]) };
}

/**
 * What a ZIP holds, by its central directory: { files: [[name, bytes]], comments }, the names being those the
 * directory and the entries' own headers give; null where `b` is not one. It throws where an entry cannot be
 * read: encrypted, packed otherwise than stored or deflated, past 4 GB, or broken.
 */
export function zipFiles(b) {
  if (b.length < 4 || ![0x04034b50, 0x06054b50, 0x08074b50].includes(b.readUInt32LE(0))) return null;
  const end = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw new Error('no directory');
  const files = [], comments = [textOf(b.subarray(end + 22))];
  let at = b.readUInt32LE(end + 16);
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    if (b.readUInt32LE(at) !== 0x02014b50) throw new Error('a broken directory');
    const flags = b.readUInt16LE(at + 8), method = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20), from = b.readUInt32LE(at + 42);
    const nameEnd = at + 46 + b.readUInt16LE(at + 28), extraEnd = nameEnd + b.readUInt16LE(at + 30), next = extraEnd + b.readUInt16LE(at + 32);
    const name = textOf(b.subarray(at + 46, nameEnd));
    comments.push(textOf(b.subarray(extraEnd, next)));
    if (flags & 1 || (method !== 0 && method !== 8) || size === 0xffffffff || from === 0xffffffff || b.readUInt32LE(from) !== 0x04034b50) throw new Error('an entry that cannot be read');
    const own = from + 30 + b.readUInt16LE(from + 26), data = own + b.readUInt16LE(from + 28), ownName = textOf(b.subarray(from + 30, own));
    if (data + size > b.length) throw new Error('an entry cut short');
    const packed = b.subarray(data, data + size);
    files.push([ownName === name ? name : `${name} (${ownName})`, method === 8 ? zlib.inflateRawSync(packed, { maxOutputLength: UNZIPPED_AT_MOST }) : packed]);
    at = next;
  }
  return { files, comments };
}

/** The archives known by how they begin that this does not read: 7z, xz, bzip2, Zstandard, RAR, LZ4, cabinet, and the OLE file older Office documents are. */
const OTHER_ARCHIVES = /^(?:377abcaf271c|fd377a585a00|425a683[1-9](?:314159265359|177245385090)|28b52ffd|526172211a07|04224d18|4d53434600000000|d0cf11e0a1b11ae1)/;

/**
 * The texts in a file's bytes, as [[where, text, kind]] (where is `name`, or a file inside it, whose name
 * `said` puts as it may be said): decoded from UTF-8, UTF-16 or Latin-1, unzipped, a tar and a ZIP read file
 * by file, a PNG's text chunks; nothing for a binary file. The kind is 'name' for the name of a file in an
 * archive, 'unread' for an archive that cannot be read, and none for a file's text.
 */
export function decode(name, b, depth = 0, said = (n) => n) {
  if (!b.length) return [];
  const unread = (why) => [[`${name} (${why})`, '', 'unread']];
  const inside = (files) => files.flatMap(([n, bytes]) => [[`${name}: ${said(n)} (the name of a file in it)`, n, 'name'], ...decode(`${name}: ${said(n)}`, bytes, depth + 1, said)]);
  if (OTHER_ARCHIVES.test(b.toString('hex', 0, 10))) return unread('an archive of a kind this check does not read');
  const gz = b[0] === 0x1f && b[1] === 0x8b, tar = !gz && isTar(b), zip = !gz && !tar && b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] < 9 && b[3] === b[2] + 1;
  if ((gz || tar || zip) && depth >= ARCHIVES_DEEP) return unread(`more than ${ARCHIVES_DEEP} archives inside one another`);
  if (gz) {
    let inner;
    try { inner = gunzip(b); } catch { return unread('a .gz file that does not unzip'); }
    return [...inner.heads.map((h) => [`${name} (its header)`, h, 'name']), ...decode(`${name} (unzipped)`, inner.bytes, depth + 1, said)];
  }
  if (tar) return inside(tarFiles(b));
  if (zip) {
    let z;
    try { z = zipFiles(b); } catch { return unread('a ZIP that cannot be read'); }
    if (z) return [...inside(z.files), ...z.comments.filter(Boolean).map((c) => [`${name} (a comment in it)`, c, 'name'])];
  }
  const png = pngTexts(b);
  if (png) return png.length ? [[name, png.join('\n')]] : [];
  if (b[0] === 0xff && b[1] === 0xfe) return [[name, utf16(b.subarray(2))]];
  if (b[0] === 0xfe && b[1] === 0xff) return [[name, utf16(Buffer.from(b.subarray(2, b.length - (b.length % 2))).swap16())]];
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  const head = b.subarray(0, 8000 - (Math.min(b.length, 8000) % 2));
  if (head.includes(0)) {
    // UTF-16 without a byte-order mark: many of the bytes at odd places are NUL (little-endian) or of those at
    // even ones (big-endian), and in the other half fewer than half as many (a character such as U+0100 has one there)
    const even = nulsAt(head, 0, head.length), odd = nulsAt(head, 1, head.length), half = head.length / 2;
    const even16 = b.length % 2 === 0 ? b : b.subarray(0, b.length - 1);
    if (odd >= half * 0.3 && even < odd / 2) return [[name, utf16(even16)]];
    if (even >= half * 0.3 && odd < even / 2) return [[name, utf16(Buffer.from(even16).swap16())]];
    return []; // (binary)
  }
  return [[name, textOf(b)]];
}

/** Objects by their ids, through one `git cat-file --batch`: Map(id => { type, body }). */
export function readObjects(ids) {
  const out = new Map();
  if (!ids.length) return out;
  const raw = git(['cat-file', '--batch'], `${ids.join('\n')}\n`);
  for (let at = 0; at < raw.length;) {
    const eol = raw.indexOf(10, at), head = raw.toString('latin1', at, eol).split(' ');
    if (head[1] === 'missing') { at = eol + 1; continue; }
    const size = Number(head[2]);
    out.set(head[0], { type: head[1], body: raw.subarray(eol + 1, eol + 1 + size) });
    at = eol + 1 + size + 1;
  }
  return out;
}

/** What `refs` reach: the commits, newest first, and each file version a commit brought in, [{ commit, path, blob, mode }] (a submodule's blob is null). */
export function history(refs) {
  const log = git(['log', ...refs, '--root', '-m', '-r', '--raw', '--no-renames', '--no-abbrev', '-z', '--format=%x01%H', '--']);
  const commits = [], files = [];
  const parts = log.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const t = parts[i].replace(/^\n/, '');
    if (t.startsWith('\x01')) { if (commits.at(-1) !== t.slice(1)) commits.push(t.slice(1)); continue; }
    if (!t.startsWith(':')) continue;
    const [, mode, , blob, status] = t.slice(1).split(' '), file = parts[++i];
    if (status !== 'D' && !/^0+$/.test(blob)) files.push({ commit: commits.at(-1), path: file, blob: mode === '160000' ? null : blob, mode });
  }
  return { commits, files };
}

// (a signature as git keeps one, each line behind a space where it is in a commit's header: its version or
// comment lines, which are read, then lines of base64; a block with anything else in it is no signature)
const SIGNATURE = / ?-----BEGIN (PGP|SSH) SIGNATURE-----\n((?: ?(?:Version|Comment|Hash): [^\n]*\n)*)(?: ?\n)?(?: ?[A-Za-z0-9+/]{60,76}\n)+(?: ?[A-Za-z0-9+/=]{1,76}\n){0,2} ?-----END \1 SIGNATURE-----\n?/g;
/**
 * A commit's or tag's text as git keeps it, with its signature left out (its base64 is no one's words): from a
 * commit's header, and from the end of a tag's message, where git puts them; one quoted anywhere else is read.
 * A commit whose header names an encoding is read in that and as UTF-8 too; null where that encoding is not known.
 */
export function objectText({ type, body }) {
  const gap = body.indexOf('\n\n'), cut = gap < 0 ? body.length : gap + 1;
  const encoding = /^encoding (.+)$/m.exec(body.toString('latin1', 0, cut))?.[1];
  const read = (decoded) => {
    const head = decoded(body.subarray(0, cut)).replace(/^gpgsig(?:-sha256)? [^\n]*\n(?: [^\n]*\n)*/gm, '').replace(SIGNATURE, '$2');
    const message = decoded(body.subarray(cut));
    return head + (type === 'tag' ? message.replace(new RegExp(`${SIGNATURE.source}$`), '$2') : message);
  };
  if (!encoding) return read(textOf);
  try { const d = new TextDecoder(encoding.trim()); return `${read((b) => d.decode(b))}\n${read(textOf)}`; } catch { return null; }
}

/** The names of the branches and tags there are, without refs/heads/, refs/remotes/<remote>/ or refs/tags/. */
export function refNames() {
  return git(['for-each-ref', '--format=%(refname)']).split('\n').filter(Boolean)
    .map((r) => r.replace(/^refs\/(heads|tags)\//, '').replace(/^refs\/remotes\/[^/]+\//, '')).filter((r) => r !== 'HEAD');
}

/** Check the history `refs` reach for `names`: [{ where, line, unread }] as matches() gives them, never what matched, and what was read. */
export function check(names, refs, { extraRefNames = [] } = {}) {
  const { commits, files } = history(refs);
  const tags = git(['for-each-ref', '--format=%(objectname) %(objecttype)', 'refs/tags']).split('\n').filter((l) => l.endsWith(' tag')).map((l) => l.split(' ')[0]);
  const held = files.filter((f) => f.blob);
  const objects = readObjects([...commits, ...tags, ...new Set(held.map((f) => f.blob))]);
  const isPackaged = packaged();
  const read = held.filter((f) => !(objects.has(f.blob) && isPackaged(f, objects.get(f.blob).body)));
  const found = [];
  // each version is read once, and said where it was first brought in: the oldest commit, as git log lists newest first
  const first = new Map();
  for (const f of read) first.set(f.blob, f);
  for (const [blob, f] of first) {
    const o = objects.get(blob);
    if (!o) continue;
    const at = `${mask(names, f.path)} (as commit ${f.commit.slice(0, 12)} brought it in${f.mode === '120000' ? ', the target of a symbolic link' : ''})`;
    found.push(...matches(names, decode(at, o.body, 0, (n) => mask(names, n))));
  }
  const paths = [...new Set(files.map((f) => f.path))];
  found.push(...pathMatches(names, paths).map((p) => ({ where: `path ${p}`, line: 0 })));
  for (const sha of [...commits, ...tags]) {
    const o = objects.get(sha);
    if (!o) continue;
    const text = objectText(o), what = `${o.type === 'tag' ? 'annotated tag' : 'commit'} ${sha.slice(0, 12)}`;
    if (text === null) found.push({ where: `${what} (its text is in an encoding this check does not know)`, line: 0, unread: true });
    else if (names.some((re) => text.split('\n').some((l) => re.test(l)))) found.push({ where: `${what} (its message, author or committer)`, line: 0 });
  }
  const refsSeen = [...new Set([...refNames(), ...extraRefNames.filter(Boolean)])];
  found.push(...refsSeen.filter((r) => names.some((re) => re.test(r))).map((r) => ({ where: `branch or tag name ${mask(names, r)}`, line: 0 })));
  return { found, commits: commits.length, versions: first.size, paths: paths.length, refs: refsSeen.length, leftOut: held.length - read.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let names = [];
  // (what stops the check is said with the names masked: git's own errors can quote a path or a branch)
  const stop = (e) => { console.log(`::error::The check could not be made: ${mask(names, e.message)}`); process.exit(1); };
  try { names = namesFrom(process.env.FORBIDDEN_NAMES); } catch (e) { stop(e); }
  if (!names.length) {
    if (process.env.FROM_FORK === 'true') { console.log('No FORBIDDEN_NAMES: a pull request from a fork gets no secrets. The job forbidden-names-fork, which has them, reads its commits.'); process.exit(0); }
    if (process.env.FROM_DEPENDABOT === 'true') {
      console.log('::error::FORBIDDEN_NAMES is not set for Dependabot: its pull requests get the Dependabot secrets, not the repository\'s. A maintainer adds FORBIDDEN_NAMES under Settings, Secrets and variables, Dependabot (the same list as the Actions secret; MAINTAINERS.md says how), then re-runs this check.');
      process.exit(1);
    }
    if (process.env.CI) { console.log('::error::FORBIDDEN_NAMES is not set: the repository secret holding the names is missing, so nothing was checked.'); process.exit(1); }
    console.log('No FORBIDDEN_NAMES given: nothing to check.'); process.exit(0);
  }
  const args = process.argv.slice(2);
  const refs = args.includes('--all') ? ['--all'] : args.filter((a) => !a.startsWith('--')).length ? args.filter((a) => !a.startsWith('--')) : ['HEAD'];
  let r;
  try { r = check(names, refs, { extraRefNames: String(process.env.REF_NAMES || '').split(/\s+/) }); } catch (e) { stop(e); }
  for (const m of r.found) console.log(m.unread ? `::error::Not read, so it may hold a forbidden name: ${m.where}` : `::error::Forbidden name found: ${m.where}${m.line ? `, line ${m.line}` : ''}`);
  const s = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const checked = `${s(names.length, 'name')} checked`;
  const unread = r.found.filter((m) => m.unread).length, named = r.found.length - unread;
  const failed = [named ? `Forbidden names found in ${s(named, 'place')}` : '', unread ? `${named ? 'and ' : ''}${s(unread, 'place')} could not be read` : ''].filter(Boolean).join(' ');
  console.log(r.found.length ? `${failed} (${checked}).`
    : `No forbidden names found (${checked} in ${s(r.commits, 'commit')} from the first, ${s(r.versions, 'file version')}, ${s(r.paths, 'path')} and ${s(r.refs, 'branch and tag name')}${r.leftOut ? `; ${s(r.leftOut, 'version')} of published packages' files left out, which CI checks against those packages` : ''}).`);
  process.exit(r.found.length ? 1 : 0);
}
