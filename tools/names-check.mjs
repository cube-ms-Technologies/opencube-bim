// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The forbidden-names check, a deny list: node tools/names-check.mjs [base commit]
//
// The forbidden names are those of what repositories built on this one keep to themselves. They are not
// published here: FORBIDDEN_NAMES holds them (a repository secret in CI), one regular expression per
// line, matched without regard to case (a line may end in /flags of its own; blank lines and lines
// starting with # are left out; a g or y flag is dropped, as it would make a pattern skip every other
// match). Every file git tracks that is text is read as UTF-8, and every path git tracks is matched too
// (a plugin's folder is where a name would be). With a base commit, the messages and the author's and
// committer's names and addresses of the commits after it are matched as well; a base of all zeros (the
// first push to a repository) means every commit there is. A match is reported by where it is (file and
// line, a path with the name masked, or commit), never by what it matched, so the report can be read by
// anyone. Exit code 1 on a match.
// Without FORBIDDEN_NAMES there is nothing to check. In CI (CI set) that is an error, exit code 1, so a
// missing secret cannot pass for a clean repository; but a pull request from a fork, which GitHub gives no
// secrets (FROM_FORK=true, set by the workflow), passes and says so: the push to main after it is merged is
// checked. Run by hand, it says so and exits 0.
//
// Left out: the files vendor/manifest.json says are files of a package published on npm, which
// tools/notices.mjs --upstream checks in CI, byte for byte, against that package. They are others' words
// (three.js's comments, say), which this repository cannot change without failing that check. Every other
// file is read, the vendored files that are this repository's own among them.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { components, upstreamOf } from './notices.mjs';

const git = (args) => {
  const r = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr.trim()}`);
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

/** The paths that hold a name, each with the name masked: what the report may say of where it is. */
export function pathMatches(names, paths) {
  return paths.filter((p) => names.some((re) => re.test(p))).map((p) => names.reduce((s, re) => s.replace(new RegExp(re.source, `${re.flags}g`), '***'), p));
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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const names = namesFrom(process.env.FORBIDDEN_NAMES);
  if (!names.length) {
    if (process.env.FROM_FORK === 'true') { console.log('No FORBIDDEN_NAMES: a pull request from a fork gets no secrets. The push to main after it is merged is checked.'); process.exit(0); }
    if (process.env.CI) { console.log('::error::FORBIDDEN_NAMES is not set: the repository secret holding the names is missing, so nothing was checked.'); process.exit(1); }
    console.log('No FORBIDDEN_NAMES given: nothing to check.'); process.exit(0);
  }
  const theirs = packagesFiles();
  const packaged = (n) => `${n} file${n === 1 ? '' : 's'} of published packages`;
  const tracked = git(['ls-files', '-z']).split('\0').filter(Boolean), files = tracked.filter((f) => !theirs.has(f));
  const texts = files.map((f) => { try { return [f, readFileSync(f, 'utf8')]; } catch { return [f, '']; } });
  const base = process.argv[2];
  // (the new commits: those after the base, or every one there is on a first push, or after a forced push
  // whose base is no longer in the history)
  const known = (sha) => spawnSync('git', ['cat-file', '-e', `${sha}^{commit}`]).status === 0;
  const commits = !base ? [] : git(['rev-list', /^0+$/.test(base) || !known(base) ? 'HEAD' : `${base}..HEAD`]).split('\n').filter(Boolean);
  for (const sha of commits) {
    const [message, ...who] = [git(['log', '-1', '--format=%B', sha]), ...git(['log', '-1', '--format=%an%n%ae%n%cn%n%ce', sha]).split('\n')];
    texts.push([`commit ${sha.slice(0, 12)}`, message], [`the author or committer of commit ${sha.slice(0, 12)}`, who.join('\n')]);
  }
  const found = [...matches(names, texts), ...pathMatches(names, tracked).map((p) => ({ where: `path ${p}`, line: 0 }))];
  for (const m of found) console.log(`::error::Forbidden name found: ${m.where}${m.line && !m.where.startsWith('commit') && !m.where.startsWith('the author') ? `, line ${m.line}` : ''}`);
  const checked = `${names.length} name${names.length === 1 ? '' : 's'} checked`;
  console.log(found.length ? `Forbidden names found in ${found.length} place${found.length === 1 ? '' : 's'} (${checked}).` : `No forbidden names found (${checked} in ${files.length} files and ${tracked.length} paths${base ? ` and ${commits.length} new commit${commits.length === 1 ? '' : 's'}` : ''}${files.length < tracked.length ? `; ${packaged(tracked.length - files.length)} left out, which CI checks against those packages` : ''}).`);
  process.exit(found.length ? 1 : 0);
}
