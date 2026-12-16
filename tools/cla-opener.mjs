// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The check that a pull request's opener has signed the contributor licence agreement:
// node tools/cla-opener.mjs (run by .github/workflows/cla.yml, job opener)
//
// CLA Assistant (the cla job) asks the authors of a pull request's commits to sign, and goes by the names and
// addresses on those commits, which anyone can write: with the Company's address, or a signer's, on every
// commit, a pull request would pass it unsigned. This check goes by who GitHub says opened the pull request,
// which no commit can change. It passes only when:
//   - the opener has signed, as the signatures repository records it (signedContributors, by GitHub account
//     id), or is on the cla job's allowlist in cla.yml;
//   - the pull request has no more than 100 commits (GitHub lists at most that many at once);
//   - every commit that names the Company's account (its login, or the address cla.yml gives for it) as its
//     author or committer is one GitHub shows as Verified: one that is not is taken as unsigned, whoever it
//     claims to be.
// It reads the event GitHub gives the workflow (GITHUB_EVENT_PATH), the pull request's commits with
// GITHUB_TOKEN, and the signatures file with SIGNATURES_TOKEN (the token the cla job writes with; this job
// only reads). Exit code 1, with each reason, when it does not pass.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MOST_COMMITS = 100;
const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

/**
 * The cla job's settings in cla.yml: its allowlist, where the signatures are, and the Company's account (the
 * login and address its comment names: "<login> is CDBE's own account (the commits of Name <address>)").
 */
export function claSettings(text = readFileSync(path.join(ROOT, '.github', 'workflows', 'cla.yml'), 'utf8')) {
  const value = (key) => (new RegExp(`^\\s+${key}:\\s*(.+?)\\s*$`, 'm').exec(text) || [])[1] || '';
  const company = /^# (\S+) is CDBE's own account \(the commits of [^<]*<([^>]+)>/m.exec(text) || [];
  return {
    allowlist: value('allowlist').split(',').map((s) => s.trim()).filter(Boolean),
    owner: value('remote-organization-name'), repo: value('remote-repository-name'), branch: value('branch'), signatures: value('path-to-signatures'),
    company: { login: company[1] || '', email: String(company[2] || '').toLowerCase() },
  };
}

/** Whether a commit, as GitHub's API lists it, names the Company's account as its author or committer. */
export const namesCompany = (c, company) => (!!company.login && [c.author?.login, c.committer?.login].includes(company.login))
  || (!!company.email && [c.commit?.author?.email, c.commit?.committer?.email].some((e) => String(e || '').toLowerCase() === company.email));

/** Why a pull request does not pass: [] when it does. */
export function problems({ opener, commitCount, commits, signed, allowlist, company }) {
  const out = [];
  const allowed = allowlist.includes(opener.login);
  const hasSigned = signed.some((s) => (s.id != null ? Number(s.id) === Number(opener.id) : String(s.name).toLowerCase() === String(opener.login).toLowerCase()));
  if (!allowed && !hasSigned) out.push(`@${opener.login}, who opened this pull request, has not signed the contributor licence agreement: post the sentence CLA Assistant gives as a comment, then comment "recheck".`);
  if (commitCount > MOST_COMMITS) out.push(`This pull request has ${commitCount} commits, more than the ${MOST_COMMITS} the agreement check reads: squash them, or split the pull request.`);
  const unverified = commits.filter((c) => namesCompany(c, company) && !c.commit?.verification?.verified).map((c) => String(c.sha).slice(0, 12));
  const one = unverified.length === 1;
  if (unverified.length) out.push(`Commit${one ? '' : 's'} ${unverified.join(', ')} name${one ? 's' : ''} the Company's account (${company.login}) but GitHub does not show ${one ? 'it' : 'them'} as Verified, so ${one ? 'it is' : 'they are'} taken as unsigned. The Company's commits are signed; anyone else's are made under their own name.`);
  return out;
}

async function api(url, token) {
  const r = await fetch(url, { headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'node', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  if (!r.ok) throw new Error(`${r.status} from ${url.replace(/\?.*$/, '')}`);
  return r.json();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const event = JSON.parse(readFileSync(String(process.env.GITHUB_EVENT_PATH), 'utf8'));
    const pr = event.pull_request;
    if (!pr) throw new Error('the event is not a pull request\'s');
    const base = process.env.GITHUB_API_URL || 'https://api.github.com', repo = process.env.GITHUB_REPOSITORY || event.repository?.full_name;
    const s = claSettings();
    if (!s.company.login || !s.company.email) throw new Error('cla.yml does not name the Company\'s account in the form this check reads');
    const commits = pr.commits > MOST_COMMITS ? [] : await api(`${base}/repos/${repo}/pulls/${pr.number}/commits?per_page=${MOST_COMMITS}`, process.env.GITHUB_TOKEN);
    let signed = [];
    if (!s.allowlist.includes(pr.user.login)) {
      const file = await api(`${base}/repos/${s.owner}/${s.repo}/contents/${s.signatures}?ref=${encodeURIComponent(s.branch || 'main')}`, process.env.SIGNATURES_TOKEN);
      signed = JSON.parse(Buffer.from(String(file.content || ''), 'base64').toString('utf8')).signedContributors || [];
    }
    const found = problems({ opener: { login: pr.user.login, id: pr.user.id }, commitCount: pr.commits, commits, signed, allowlist: s.allowlist, company: s.company });
    for (const p of found) console.log(`::error::${p}`);
    if (!found.length) console.log(`@${pr.user.login} opened this pull request and ${s.allowlist.includes(pr.user.login) ? 'is on the allowlist' : 'has signed'}; ${pr.commits} commit${pr.commits === 1 ? '' : 's'}, none naming the Company's account unverified.`);
    process.exit(found.length ? 1 : 0);
  } catch (e) {
    console.log(`::error::The contributor licence agreement check could not run: ${e.message}`);
    process.exit(1);
  }
}
