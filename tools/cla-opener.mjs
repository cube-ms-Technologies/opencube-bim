// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The check that a pull request's opener and co-authors have signed the contributor licence agreement:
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
//     author or committer is one GitHub shows as Verified, and both made and committed by that account as
//     GitHub knows it: one that is not is taken as unsigned, whoever it claims to be;
//   - every commit CLA Assistant would take as an account on the allowlist (it goes by the commit's GitHub
//     accounts, and where it has none by the name written on it, which anyone can write) is that account's:
//     made by it as GitHub knows it, committed by it and Verified. A commit GitHub itself committed (web-flow, as
//     on the website or by an app) is that account's only in a pull request the account itself opened. A commit
//     the Company's account committed and another GitHub account made is that account's, who must sign;
//   - every co-author a commit message names in a Co-authored-by: line has signed, or is an account on the
//     allowlist. The address of the line says which account it is when it is a GitHub noreply address
//     (<id>+<login>@users.noreply.github.com, or <login>@ alone for older accounts, whose id GitHub is asked
//     for). Any other address cannot be tied to an account: the check fails and asks a maintainer to confirm.
// It reads the event GitHub gives the workflow (GITHUB_EVENT_PATH), the pull request's commits and the
// accounts of co-authors with GITHUB_TOKEN, and the signatures file with SIGNATURES_TOKEN, which needs only
// to read it. Exit code 1, with each reason, when it does not pass.
//
// node tools/cla-opener.mjs --record (job record, on a comment): CLA Assistant records the signing sentence
// only from the authors of a pull request's commits, so the person who opened it without writing a commit, or
// a co-author named in a Co-authored-by: line, could post it and never be recorded. This records anyone who
// posts the sentence on a pull request and made no commit of it (those CLA Assistant records itself, and two
// writers of one signature would race), as CLA Assistant records a signature, in the same file, so here
// SIGNATURES_TOKEN must be able to write (the token the cla job writes with). A comment
// "recheck" then runs both checks again.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MOST_COMMITS = 100;
/** The most co-authors read: each may take a request to GitHub, whose requests an hour the workflows share. */
export const MOST_CO_AUTHORS = 100;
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

/**
 * The account CLA Assistant takes a commit as, as it does (contributor-assistant/github-action, graphql.ts): the
 * GitHub account of its author, else of its committer, else the author's written name, else the committer's.
 */
export const claIdentity = (c) => c.author?.login || c.committer?.login || c.commit?.author?.name || c.commit?.committer?.name || '';

/**
 * Whether a commit that claims the allowlisted account `who` is that account's: made and committed by it as
 * GitHub knows it, and Verified. One GitHub itself committed (web-flow: made on the website, or by an app) is
 * taken as the account's only in a pull request that account opened, which no commit can claim.
 */
export const isAccounts = (c, who, opener = '') => c.author?.login === who
  && (c.committer?.login === who || (c.committer?.login === 'web-flow' && opener === who))
  && !!c.commit?.verification?.verified;

/**
 * Whether a commit names the Company's account only as the account that committed someone else's work: made by
 * another GitHub account (whom CLA Assistant asks to sign), committed by the Company's and Verified as its.
 */
export const committedByCompany = (c, company) => !!c.author?.login && c.author.login !== company.login
  && String(c.commit?.author?.email || '').toLowerCase() !== company.email
  && c.committer?.login === company.login && !!c.commit?.verification?.verified;

/**
 * The co-authors the commits' messages name in Co-authored-by: lines, each address once: the name written, the
 * commits, and the GitHub account its address says (id, login), where it is a GitHub noreply address. A line
 * that is not "name <address>" is a co-author with no account.
 */
export function coAuthors(commits) {
  const found = new Map();
  for (const c of commits) {
    for (const [, line] of String(c.commit?.message || '').matchAll(/^[ \t]*co-authored-by[ \t]*:(.*)$/gim)) {
      const text = line.trim(), [, name, email] = /^([^<>]*)<([^<>]+)>$/.exec(text) || [null, text, ''];
      const key = email ? email.trim().toLowerCase() : `line: ${text}`;
      const [, id, login] = /^(?:(\d{1,15})\+)?([\w-]+(?:\[bot\])?)@users\.noreply\.github\.com$/i.exec(email.trim()) || [];
      if (!found.has(key)) found.set(key, { name: name.trim(), id: id ? Number(id) : null, login: login || '', commits: [] });
      const at = found.get(key).commits;
      if (!at.includes(c.sha)) at.push(c.sha);
    }
  }
  return [...found.values()];
}

/** Whether the signatures hold one of an account: by its id, or by its login where a signature has no id. */
const hasSigned = (signed, who) => signed.some((s) => (s.id != null ? Number(s.id) === Number(who.id) : String(s.name).toLowerCase() === String(who.login).toLowerCase()));

/** Why a pull request does not pass: [] when it does. (coauthors: as coAuthors gives them, then findAccounts) */
export function problems({ opener, commitCount, commits, signed, allowlist, company, coauthors = [], sentence = signSentence() }) {
  const out = [];
  const allowed = allowlist.includes(opener.login);
  if (!allowed && !hasSigned(signed, opener)) {
    // (CLA Assistant asks, and gives the sentence to, only those it takes the commits as)
    const wrote = commitCount > MOST_COMMITS || commits.some((c) => claIdentity(c).toLowerCase() === String(opener.login).toLowerCase());
    out.push(`@${opener.login}, who opened this pull request, has not signed the contributor licence agreement${wrote ? ': post the sentence CLA Assistant gives as a comment, then comment "recheck".'
      : `. None of its commits is by @${opener.login}, so CLA Assistant does not ask them, but whoever opens a pull request signs too: post this sentence as a comment, from that account, then comment "recheck": ${sentence}`}`);
  }
  if (coauthors.length > MOST_CO_AUTHORS) out.push(`This pull request names ${coauthors.length} co-authors, more than the ${MOST_CO_AUTHORS} the agreement check reads: split the pull request.`);
  else for (const a of coauthors) {
    const at = `commit${a.commits.length === 1 ? '' : 's'} ${a.commits.map((x) => String(x).slice(0, 12)).join(', ')}`;
    if (a.id == null) out.push(`${a.name || 'Someone'}, named as a co-author in ${at}, cannot be matched to a GitHub account, so this check cannot tell whether they have signed the contributor licence agreement. A maintainer must confirm that they have before this is merged. To let the check see it, give their GitHub noreply address (ID+login@users.noreply.github.com) in the Co-authored-by: line.`);
    else if (!a.allowed && !hasSigned(signed, a)) out.push(`@${a.login}, named as a co-author in ${at}, has not signed the contributor licence agreement: they post this sentence as a comment themselves, from their own account, then comment "recheck": ${sentence}`);
  }
  if (commitCount > MOST_COMMITS) out.push(`This pull request has ${commitCount} commits, more than the ${MOST_COMMITS} the agreement check reads: squash them, or split the pull request.`);
  const short = (c) => String(c.sha).slice(0, 12);
  const unverified = commits.filter((c) => namesCompany(c, company) && !isAccounts(c, company.login, opener.login) && !committedByCompany(c, company)).map(short);
  const one = unverified.length === 1;
  if (unverified.length) out.push(`Commit${one ? '' : 's'} ${unverified.join(', ')} name${one ? 's' : ''} the Company's account (${company.login}) but GitHub does not show ${one ? 'it' : 'them'} as Verified and made and committed by that account, so ${one ? 'it is' : 'they are'} taken as unsigned. The Company's commits are signed; anyone else's are made under their own name.`);
  const lower = allowlist.map((a) => a.toLowerCase());
  const posing = commits.filter((c) => !namesCompany(c, company) && lower.includes(claIdentity(c).toLowerCase()) && !isAccounts(c, allowlist[lower.indexOf(claIdentity(c).toLowerCase())], opener.login));
  for (const c of posing) out.push(`Commit ${short(c)} would be taken as ${claIdentity(c)}, which need not sign, but GitHub does not show it as Verified and made by that account, so it is taken as unsigned: make it under your own name.`);
  return out;
}

async function api(url, token, init = {}) {
  const r = await fetch(url, { ...init, headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'node', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.body ? { 'content-type': 'application/json' } : {}) } });
  if (!r.ok) throw Object.assign(new Error(`${r.status} from ${url.replace(/\?.*$/, '')}`), { status: r.status });
  return r.json();
}

/**
 * Asks GitHub for the account of each co-author whose address does not settle it: one with a login and no id,
 * which is given its id (or none, where no account has the login), and one with the login of an account on the
 * allowlist, which is allowed only when the id is that account's too, as anyone can write the login.
 */
async function findAccounts(coauthors, allowlist, base) {
  const lower = allowlist.map((a) => a.toLowerCase());
  for (const a of coauthors) {
    const listed = lower.includes(a.login.toLowerCase());
    if (!a.login || (a.id != null && !listed)) continue;
    let user = null;
    try { user = await api(`${base}/users/${encodeURIComponent(a.login)}`, process.env.GITHUB_TOKEN); }
    catch (e) { if (e.status !== 404) throw e; }
    a.id ??= user?.id ?? null;
    a.allowed = listed && user?.id != null && Number(user.id) === a.id;
  }
}

/** The signing sentence cla.yml gives CLA Assistant (custom-pr-sign-comment). */
export function signSentence(text = readFileSync(path.join(ROOT, '.github', 'workflows', 'cla.yml'), 'utf8')) {
  return (/^\s+custom-pr-sign-comment:\s*(.+?)\s*$/m.exec(text) || [])[1] || '';
}

/**
 * The signature to add for a comment, as CLA Assistant writes one, or null: the comment must be the sentence
 * (CLA Assistant's own test: trimmed, in any case), on a pull request, from a person not yet recorded.
 */
export function signatureFor(event, sentence, signed) {
  const c = event.comment, who = c?.user;
  if (!event.issue?.pull_request || !c || !who || !sentence) return null;
  if (String(c.body || '').trim().toLowerCase() !== sentence.toLowerCase()) return null;
  if (who.type === 'Bot' || String(who.login).endsWith('[bot]')) return null;
  if (signed.some((x) => Number(x.id) === Number(who.id))) return null;
  return { name: who.login, id: who.id, comment_id: c.id, created_at: c.created_at, repoId: event.repository?.id, pullRequestNo: event.issue.number };
}

/** Whether the commenter made or committed one of the pull request's commits (CLA Assistant records those). */
async function wroteCommits(event, base, who) {
  const commits = await api(`${base}/repos/${event.repository?.full_name}/pulls/${event.issue.number}/commits?per_page=${MOST_COMMITS}`, process.env.GITHUB_TOKEN);
  return commits.some((c) => [c.author, c.committer].some((a) => a && (Number(a.id) === Number(who.id) || a.login === who.name)));
}

async function record(event, s, base) {
  const url = `${base}/repos/${s.owner}/${s.repo}/contents/${s.signatures}`, ref = encodeURIComponent(s.branch || 'main');
  // (CLA Assistant may write the same file at the same moment: a write over a changed file is refused, and read again)
  for (let tries = 0; ; tries++) {
    const file = await api(`${url}?ref=${ref}`, process.env.SIGNATURES_TOKEN);
    const content = JSON.parse(Buffer.from(String(file.content || ''), 'base64').toString('utf8'));
    content.signedContributors ||= [];
    const add = signatureFor(event, signSentence(), content.signedContributors);
    if (!add) return console.log('Nothing to record: not the signing sentence, or already recorded.');
    if (tries === 0 && await wroteCommits(event, base, add)) return console.log(`@${add.name} made or committed a commit of this pull request: CLA Assistant records the signature.`);
    content.signedContributors.push(add);
    try {
      await api(url, process.env.SIGNATURES_TOKEN, { method: 'PUT', body: JSON.stringify({ message: `@${add.name} has signed the CLA in ${event.repository?.full_name}#${add.pullRequestNo}`, content: Buffer.from(JSON.stringify(content, null, 2)).toString('base64'), sha: file.sha, branch: s.branch || 'main' }) });
      return console.log(`Recorded the signature of @${add.name}. Comment "recheck" to run the checks again.`);
    } catch (e) {
      if (!(e.status === 409 || e.status === 422) || tries >= 4) throw e;
      await new Promise((r) => setTimeout(r, 500 * (tries + 1)));
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.includes('--record')) {
      const event = JSON.parse(readFileSync(String(process.env.GITHUB_EVENT_PATH), 'utf8'));
      await record(event, claSettings(), process.env.GITHUB_API_URL || 'https://api.github.com');
      process.exit(0);
    }
    const event = JSON.parse(readFileSync(String(process.env.GITHUB_EVENT_PATH), 'utf8'));
    const pr = event.pull_request;
    if (!pr) throw new Error('the event is not a pull request\'s');
    const base = process.env.GITHUB_API_URL || 'https://api.github.com', repo = process.env.GITHUB_REPOSITORY || event.repository?.full_name;
    const s = claSettings();
    if (!s.company.login || !s.company.email) throw new Error('cla.yml does not name the Company\'s account in the form this check reads');
    const commits = pr.commits > MOST_COMMITS ? [] : await api(`${base}/repos/${repo}/pulls/${pr.number}/commits?per_page=${MOST_COMMITS}`, process.env.GITHUB_TOKEN);
    const coauthors = coAuthors(commits);
    if (coauthors.length <= MOST_CO_AUTHORS) await findAccounts(coauthors, s.allowlist, base);
    let signed = [];
    // (not read where nobody needs a signature: a pull request Dependabot opens is given no secrets)
    if (!s.allowlist.includes(pr.user.login) || coauthors.some((a) => a.id != null && !a.allowed)) {
      if (!process.env.SIGNATURES_TOKEN) throw new Error('it was given no token to read the signatures with (the secret CLA_SIGNATURES_READ_TOKEN)');
      const file = await api(`${base}/repos/${s.owner}/${s.repo}/contents/${s.signatures}?ref=${encodeURIComponent(s.branch || 'main')}`, process.env.SIGNATURES_TOKEN);
      signed = JSON.parse(Buffer.from(String(file.content || ''), 'base64').toString('utf8')).signedContributors || [];
    }
    const found = problems({ opener: { login: pr.user.login, id: pr.user.id }, commitCount: pr.commits, commits, signed, allowlist: s.allowlist, company: s.company, coauthors });
    // (a % is written as the workflow commands read one: a co-author's name can hold any text)
    for (const p of found) console.log(`::error::${p.replaceAll('%', '%25')}`);
    if (!found.length) console.log(`@${pr.user.login} opened this pull request and ${s.allowlist.includes(pr.user.login) ? 'is on the allowlist' : 'has signed'}; ${pr.commits} commit${pr.commits === 1 ? '' : 's'}, none naming the Company's account unverified${coauthors.length ? `; every co-author named (${coauthors.length}) has signed or is on the allowlist` : ''}.`);
    process.exit(found.length ? 1 : 0);
  } catch (e) {
    console.log(`::error::The contributor licence agreement check could not run: ${e.message}`);
    process.exit(1);
  }
}
