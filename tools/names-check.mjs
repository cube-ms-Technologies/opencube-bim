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
//     push is found), with the path it had, and every path; a symbolic link's target is read as its text;
//   - every commit's message, author and committer, trailers among them, and every annotated tag's;
//   - the name of every branch and tag there is, and those REF_NAMES gives (the workflow names the
//     pushed branch or tag, and the branch of a pull request).
// A file is decoded before it is matched: UTF-8, UTF-16 (with or without a byte-order mark), Latin-1 where
// it is not UTF-8; a .gz file is unzipped first (and a tar inside it read file by file); a PNG's tEXt,
// zTXt and iTXt chunks are read. Any other file with a NUL byte is binary and left out. Git reads the
// objects through one `git cat-file --batch`, not a process for each.
//
// A match is reported by where it is (a file's path and line and the commit that brought it in, a path or
// a ref with the name masked, or a commit), never by what it matched, so the report can be read by anyone.
// Exit code 1 on a match.
//
// Without FORBIDDEN_NAMES there is nothing to check. In CI (CI set) that is an error, exit code 1, so a
// missing secret cannot pass for a clean repository; on a pull request from Dependabot (FROM_DEPENDABOT=true,
// set by the workflow), whose runs get Dependabot's secrets and not the repository's, it says how a maintainer
// adds FORBIDDEN_NAMES there, and still fails. A pull request from a fork, which GitHub gives no secrets, and
// a run in a fork, which has none of its own (FROM_FORK=true, set by the workflow, for both), pass and say so:
// the push after a pull request is merged is checked. Run by hand, it says so and exits 0.
//
// Left out: the files vendor/manifest.json says are files of a package published on npm, at the paths it
// gives them, in every version the history has. tools/notices.mjs --upstream checks them in CI, byte for
// byte, against that package, as it did each version when it was current. They are others' words (three.js's
// comments, say), which this repository cannot change without failing that check. Every other file is read,
// the vendored files that are this repository's own among them.
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { components, upstreamOf } from './notices.mjs';

const git = (args, input) => {
  const r = spawnSync('git', args, { input, maxBuffer: 1 << 30, ...(input === undefined ? { encoding: 'utf8' } : {}) });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${String(r.stderr).trim()}`);
  return r.stdout;
};

/** The names, as regular expressions, from the text of FORBIDDEN_NAMES. */
export function namesFrom(text) {
  return String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => {
    const m = /^\/(.*)\/([a-z]*)$/.exec(l);
    const flags = m ? m[2].replace(/[gy]/g, '') : '';
    return m ? new RegExp(m[1], flags.includes('i') ? flags : `${flags}i`) : new RegExp(l, 'i');
  });
}

/** The files of published packages that the repository at `root` carries, as its vendor/manifest.json maps them (none without one). */
export function packagesFiles(root = process.cwd()) {
  let list;
  try { list = components(root); } catch { return new Set(); }
  return new Set(list.filter((c) => c.npm).flatMap((c) => Object.keys(upstreamOf(c, root).from)));
}

const mask = (names, s) => names.reduce((t, re) => t.replace(new RegExp(re.source, `${re.flags}g`), '***'), s);

/** The paths that hold a name, each with the name masked: what the report may say of where it is. */
export function pathMatches(names, paths) {
  return paths.filter((p) => names.some((re) => re.test(p))).map((p) => mask(names, p));
}

/** Where the names are in these texts: [{ where, line }], never what matched. */
export function matches(names, texts) {
  const out = [];
  for (const [where, text] of texts) {
    if (text.slice(0, 8000).includes('\0')) continue; // (binary)
    text.split('\n').forEach((l, i) => { if (names.some((re) => re.test(l))) out.push({ where, line: i + 1 }); });
  }
  return out;
}

const UNZIPPED_AT_MOST = 256 << 20;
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

/** The files of a tar archive: [[name, bytes]]; null where `b` is not one. */
export function tarFiles(b) {
  if (b.length < 512 || b.toString('latin1', 257, 262) !== 'ustar') return null;
  const out = [];
  for (let at = 0; at + 512 <= b.length;) {
    const head = b.subarray(at, at + 512);
    if (head.every((x) => x === 0)) break;
    const field = (from, n) => head.toString('latin1', from, from + n).replace(/\0.*$/s, '');
    const size = Number.parseInt(field(124, 12).trim() || '0', 8) || 0, type = field(156, 1) || '0';
    const name = [field(345, 155), field(0, 100)].filter(Boolean).join('/');
    if (type === '0' || type === '\0' || type === '') out.push([name, b.subarray(at + 512, at + 512 + size)]);
    else if (type === '2') out.push([name, Buffer.from(field(157, 100))]); // (a link: its target)
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

/**
 * The texts in a file's bytes, as [[where, text]] (where is `name`, or a file inside it): decoded from UTF-8,
 * UTF-16 or Latin-1, unzipped, a tar read file by file, a PNG's text chunks; nothing for a binary file.
 */
export function decode(name, b, depth = 0) {
  if (!b.length) return [];
  if (b[0] === 0x1f && b[1] === 0x8b && depth < 3) {
    let inner;
    try { inner = zlib.gunzipSync(b, { maxOutputLength: UNZIPPED_AT_MOST }); } catch { return [[name, '(a .gz file that does not unzip)']]; }
    return decode(`${name} (unzipped)`, inner, depth + 1);
  }
  const tar = depth < 3 ? tarFiles(b) : null;
  if (tar) return tar.flatMap(([n, bytes]) => decode(`${name}: ${n}`, bytes, depth + 1));
  const png = pngTexts(b);
  if (png) return png.length ? [[name, png.join('\n')]] : [];
  if (b[0] === 0xff && b[1] === 0xfe) return [[name, b.subarray(2).toString('utf16le')]];
  if (b[0] === 0xfe && b[1] === 0xff) return [[name, Buffer.from(b.subarray(2)).swap16().toString('utf16le')]];
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  const head = b.subarray(0, 8000 - (Math.min(b.length, 8000) % 2));
  if (head.includes(0)) {
    // UTF-16 without a byte-order mark: the text's NULs are all at odd places (little-endian) or all at even ones
    const even = nulsAt(head, 0, head.length), odd = nulsAt(head, 1, head.length), half = head.length / 2;
    const even16 = b.length % 2 === 0 ? b : b.subarray(0, b.length - 1);
    if (odd >= half * 0.3 && even === 0) return [[name, even16.toString('utf16le')]];
    if (even >= half * 0.3 && odd === 0) return [[name, Buffer.from(even16).swap16().toString('utf16le')]];
    return []; // (binary)
  }
  try { return [[name, new TextDecoder('utf-8', { fatal: true }).decode(b)]]; } catch { return [[name, b.toString('latin1')]]; }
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

/** What `refs` reach: the commits, newest first, and each file version a commit brought in, [{ commit, path, blob, mode }]. */
export function history(refs) {
  const log = git(['log', ...refs, '--root', '-m', '-r', '--raw', '--no-renames', '--no-abbrev', '-z', '--format=%x01%H', '--']);
  const commits = [], files = [];
  const parts = log.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const t = parts[i].replace(/^\n/, '');
    if (t.startsWith('\x01')) { if (commits.at(-1) !== t.slice(1)) commits.push(t.slice(1)); continue; }
    if (!t.startsWith(':')) continue;
    const [, mode, , blob, status] = t.slice(1).split(' '), file = parts[++i];
    if (status !== 'D' && mode !== '160000' && !/^0+$/.test(blob)) files.push({ commit: commits.at(-1), path: file, blob, mode });
  }
  return { commits, files };
}

/** A commit's or tag's text as git keeps it, with any signature left out (its base64 is no one's words). */
const objectText = (body) => body.toString('utf8').replace(/^gpgsig(?:-sha256)? [^\n]*\n(?: [^\n]*\n)*/m, '').replace(/-----BEGIN (?:PGP|SSH) SIGNATURE-----[\s\S]*?-----END (?:PGP|SSH) SIGNATURE-----\n?/g, '');

/** The names of the branches and tags there are, without refs/heads/, refs/remotes/<remote>/ or refs/tags/. */
export function refNames() {
  return git(['for-each-ref', '--format=%(refname)']).split('\n').filter(Boolean)
    .map((r) => r.replace(/^refs\/(heads|tags)\//, '').replace(/^refs\/remotes\/[^/]+\//, '')).filter((r) => r !== 'HEAD');
}

/** Check the history `refs` reach for `names`: [{ where, line }], never what matched, and what was read. */
export function check(names, refs, { leaveOut = new Set(), extraRefNames = [] } = {}) {
  const { commits, files } = history(refs);
  const tags = git(['for-each-ref', '--format=%(objectname) %(objecttype)', 'refs/tags']).split('\n').filter((l) => l.endsWith(' tag')).map((l) => l.split(' ')[0]);
  const read = files.filter((f) => !leaveOut.has(f.path));
  const blobs = [...new Set(read.map((f) => f.blob))];
  const objects = readObjects([...commits, ...tags, ...blobs]);
  const found = [];
  // each version is read once, and said where it was first brought in: the oldest commit, as git log lists newest first
  const first = new Map();
  for (const f of read) first.set(f.blob, f);
  for (const [blob, f] of first) {
    const o = objects.get(blob);
    if (!o) continue;
    const at = `${f.path} (as commit ${f.commit.slice(0, 12)} brought it in${f.mode === '120000' ? ', the target of a symbolic link' : ''})`;
    found.push(...matches(names, decode(at, o.body)));
  }
  const paths = [...new Set(files.map((f) => f.path))];
  found.push(...pathMatches(names, paths).map((p) => ({ where: `path ${p}`, line: 0 })));
  for (const sha of [...commits, ...tags]) {
    const o = objects.get(sha);
    if (o && names.some((re) => objectText(o.body).split('\n').some((l) => re.test(l)))) found.push({ where: `${o.type === 'tag' ? 'annotated tag' : 'commit'} ${sha.slice(0, 12)} (its message, author or committer)`, line: 0 });
  }
  const refsSeen = [...new Set([...refNames(), ...extraRefNames.filter(Boolean)])];
  found.push(...refsSeen.filter((r) => names.some((re) => re.test(r))).map((r) => ({ where: `branch or tag name ${mask(names, r)}`, line: 0 })));
  return { found, commits: commits.length, versions: first.size, paths: paths.length, refs: refsSeen.length, leftOut: files.length - read.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const names = namesFrom(process.env.FORBIDDEN_NAMES);
  if (!names.length) {
    if (process.env.FROM_FORK === 'true') { console.log('No FORBIDDEN_NAMES: a fork has none, and a pull request from a fork gets no secrets. The push after it is merged is checked.'); process.exit(0); }
    if (process.env.FROM_DEPENDABOT === 'true') {
      console.log('::error::FORBIDDEN_NAMES is not set for Dependabot: its pull requests get the Dependabot secrets, not the repository\'s. A maintainer adds FORBIDDEN_NAMES under Settings, Secrets and variables, Dependabot (the same list as the Actions secret; MAINTAINERS.md says how), then re-runs this check.');
      process.exit(1);
    }
    if (process.env.CI) { console.log('::error::FORBIDDEN_NAMES is not set: the repository secret holding the names is missing, so nothing was checked.'); process.exit(1); }
    console.log('No FORBIDDEN_NAMES given: nothing to check.'); process.exit(0);
  }
  const args = process.argv.slice(2);
  const refs = args.includes('--all') ? ['--all'] : args.filter((a) => !a.startsWith('--')).length ? args.filter((a) => !a.startsWith('--')) : ['HEAD'];
  const r = check(names, refs, { leaveOut: packagesFiles(), extraRefNames: String(process.env.REF_NAMES || '').split(/\s+/) });
  for (const m of r.found) console.log(`::error::Forbidden name found: ${m.where}${m.line ? `, line ${m.line}` : ''}`);
  const s = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const checked = `${s(names.length, 'name')} checked`;
  console.log(r.found.length ? `Forbidden names found in ${s(r.found.length, 'place')} (${checked}).`
    : `No forbidden names found (${checked} in ${s(r.commits, 'commit')} from the first, ${s(r.versions, 'file version')}, ${s(r.paths, 'path')} and ${s(r.refs, 'branch and tag name')}${r.leftOut ? `; ${s(r.leftOut, 'version')} of published packages' files left out, which CI checks against those packages` : ''}).`);
  process.exit(r.found.length ? 1 : 0);
}
