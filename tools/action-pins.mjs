// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Checks that each action the workflows name by a commit is the commit of the release its comment
// names: node tools/action-pins.mjs
//
// A workflow names an action by a commit, with the release in a comment (`uses: owner/repo@<40 hex> #
// v1.2.3`), so a tag moved later changes nothing here. The comment is what a reader and Dependabot go
// by, so this asks the action's repository (git ls-remote, at ACTIONS_REMOTE or https://github.com)
// which commit the release's tag is, the commit an annotated tag points at where it is one, and fails
// where it is another commit or the tag is not there. CI runs it on every pull request and each week.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

/** Each `uses:` of a workflow's text that names an action by a commit and a release:
 *  { repo: 'owner/name', action, sha, tag, line }. A local action (./) or one named otherwise is left out. */
export function pins(text) {
  const out = [];
  text.split('\n').forEach((l, i) => {
    const m = /^\s*-?\s*uses:\s*([\w.-]+\/[\w.-]+)((?:\/[\w.-]+)*)@([0-9a-f]{40})\s*#\s*(v\d+(?:\.\d+)*)\s*$/.exec(l);
    if (m) out.push({ repo: m[1], action: m[1] + m[2], sha: m[3], tag: m[4], line: i + 1 });
  });
  return out;
}

/** The commit a release's tag is in the repository at remote: the commit an annotated tag points at
 *  (the ^{} line git ls-remote gives for it), or the tag's own where it is a lightweight one; null
 *  where there is no such tag. */
export function tagCommit(remote, tag, run = (args) => execFileSync('git', args, { encoding: 'utf8', timeout: 60_000 })) {
  const refs = new Map(run(['ls-remote', '--tags', remote, `refs/tags/${tag}`, `refs/tags/${tag}^{}`])
    .split('\n').filter(Boolean).map((l) => { const [sha, ref] = l.split('\t'); return [ref, sha]; }));
  return refs.get(`refs/tags/${tag}^{}`) || refs.get(`refs/tags/${tag}`) || null;
}

/** The pins of every workflow under root whose commit is not their release's: [{ file, line, action, tag, sha, is }]. */
export function wrongPins(root = ROOT, base = process.env.ACTIONS_REMOTE || 'https://github.com') {
  const dir = path.join(root, '.github', 'workflows');
  const all = fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort()
    .flatMap((f) => pins(fs.readFileSync(path.join(dir, f), 'utf8')).map((p) => ({ ...p, file: `.github/workflows/${f}` })));
  const asked = new Map();
  const wrong = [];
  for (const p of all) {
    const key = `${p.repo}@${p.tag}`;
    if (!asked.has(key)) asked.set(key, tagCommit(`${base}/${p.repo}.git`, p.tag));
    const is = asked.get(key);
    if (is !== p.sha) wrong.push({ ...p, is });
  }
  return { all, wrong, asked: asked.size };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { all, wrong, asked } = wrongPins();
  for (const w of wrong) {
    console.log(`${process.env.CI ? '::error::' : ''}${w.file}:${w.line}: ${w.action} names ${w.sha.slice(0, 12)} as ${w.tag}, `
      + (w.is ? `but ${w.tag} is ${w.is.slice(0, 12)}` : `but ${w.repo} has no tag ${w.tag}`));
  }
  console.log(`${all.length} pinned actions, ${asked} releases asked about: ${wrong.length ? `${wrong.length} not their release's commit` : 'each is its release\'s commit'}.`);
  process.exit(wrong.length ? 1 : 0);
}
