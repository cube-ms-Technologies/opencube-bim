// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The check that a pull request's opener and co-authors have signed the contributor licence agreement, tools/cla-opener.mjs:
// node tests/cla_opener.mjs
//
//   settings    the allowlist, the signatures' place and the Company's account are read from cla.yml
//   problems    an opener who has signed (by account id) or is on the allowlist passes; one who has not fails,
//               though every commit carries a signer's or the Company's name; more than 100 commits fail; a
//               commit naming the Company's account (by login or address) that GitHub does not show as
//               Verified fails, and so does a Verified one made or committed by another account; a commit CLA
//               Assistant takes as an allowlisted account by its written name alone fails; a commit GitHub
//               committed for an allowlisted account passes only in that account's own pull request; one the
//               Company committed for another GitHub account passes; an opener who wrote none of the commits is
//               given the sentence itself
//   co-authors  Co-authored-by: lines are read from every commit's message; one with a GitHub noreply address
//               must have signed, or be on the allowlist as GitHub knows the account; any other address fails,
//               asking a maintainer; more than 100 fail
//   the token   the opener job is given the token that can only read the signatures
//   record      the signing sentence from an opener or co-author is recorded as CLA Assistant records one, once;
//               other comments, bots, those already recorded and those who made a commit of it are not
//   the tool    against a GitHub API of the test's own: it reads the event, the commits and the signatures
//               file, passes and fails as above, and fails, saying so, when the API cannot be reached
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../tools/cla-opener.mjs', import.meta.url));
const { claSettings, coAuthors, problems, signatureFor, signSentence } = await import(TOOL);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const s = claSettings();
ok(s.allowlist.includes(s.company.login) && s.owner && s.repo && /^signatures\/individual-v\d+\.json$/.test(s.signatures) && /@/.test(s.company.email),
  `settings: the allowlist, the signatures file and the Company's account are read from cla.yml (${s.owner}/${s.repo}, ${s.signatures}, ${s.company.login})`);

const company = { login: 'acme-bot', email: 'bot@acme.example' };
const signed = [{ name: 'alice', id: 11 }, { name: 'bob', id: 12 }];
const commit = (sha, { login = null, committer = login, email = 'x@example.com', name = 'X', verified = false, message = 'A change' } = {}) => ({ sha, author: login ? { login } : null, committer: committer ? { login: committer } : null, commit: { author: { email, name }, committer: { email, name }, verification: { verified }, message } });
const base = { opener: { login: 'alice', id: 11 }, commitCount: 1, commits: [commit('a'.repeat(40))], signed, allowlist: ['acme-bot', 'dependabot[bot]'], company };
ok(!problems(base).length, 'an opener who has signed passes');
ok(!problems({ ...base, opener: { login: 'dependabot[bot]', id: 99 } }).length, 'an opener on the allowlist passes');
ok(problems({ ...base, opener: { login: 'alice', id: 77 } }).length === 1, 'a signature is matched by account id: another account that took the login fails');
let p = problems({ ...base, opener: { login: 'mallory', id: 66 }, commits: [commit('b'.repeat(40), { login: 'bob', email: 'bob@example.com' })] });
ok(p.length === 1 && /@mallory, who opened this pull request, has not signed/.test(p[0]), 'an opener who has not signed fails, though the commits carry a signer\'s name');
p = problems({ ...base, commitCount: 101, commits: [] });
ok(p.length === 1 && /101 commits, more than the 100/.test(p[0]), 'more than 100 commits fail');
ok(!problems({ ...base, commitCount: 100 }).length, 'and 100 pass');
p = problems({ ...base, commits: [commit('c'.repeat(40), { email: 'BOT@acme.example' }), commit('d'.repeat(40), { login: 'acme-bot' }), commit('e'.repeat(40), { login: 'acme-bot', verified: true })] });
ok(p.length === 1 && /Commits cccccccccccc, dddddddddddd name the Company's account/.test(p[0]) && !/eeeeeeeeeeee/.test(p[0]),
  'commits naming the Company\'s account by address or login that are not Verified fail; a Verified one passes');
p = problems({ ...base, commits: [commit('1'.repeat(40), { login: 'acme-bot', committer: 'mallory', verified: true }), commit('2'.repeat(40), { email: 'bot@acme.example', committer: 'mallory', verified: true })] });
ok(p.length === 1 && /111111111111, 222222222222/.test(p[0]), 'a Verified commit naming the Company\'s account but committed (and signed) by another account fails');
p = problems({ ...base, commits: [commit('3'.repeat(40), { name: 'acme-bot' }), commit('4'.repeat(40), { name: 'Dependabot[bot]', email: 'm@example.com' })] });
ok(p.length === 2 && /333333333333 would be taken as acme-bot/.test(p[0]) && /444444444444 would be taken as Dependabot\[bot\]/.test(p[1]), 'a commit with an allowlisted account\'s name written on it, and no account, fails');
const viaGitHub = (sha, login) => commit(sha, { login, committer: 'web-flow', verified: true });
ok(!problems({ ...base, opener: { login: 'dependabot[bot]', id: 99 }, commits: [viaGitHub('5'.repeat(40), 'dependabot[bot]')] }).length
  && !problems({ ...base, opener: { login: 'acme-bot', id: 98 }, commits: [viaGitHub('5'.repeat(40), 'acme-bot')] }).length,
  'a Verified commit GitHub committed for an allowlisted account (a bot, or the Company on the website) passes in a pull request that account opened');
p = problems({ ...base, commits: [viaGitHub('7'.repeat(40), 'dependabot[bot]'), viaGitHub('8'.repeat(40), 'acme-bot')] });
ok(p.length === 2, 'and fails in anyone else\'s');
ok(!problems({ ...base, commits: [commit('9'.repeat(40), { login: 'bob', committer: 'acme-bot', email: 'bob@example.com', verified: true })] }).length,
  'a commit another account made and the Company\'s account committed, Verified, passes (CLA Assistant asks that account to sign)');
p = problems({ ...base, commits: [commit('0'.repeat(40), { committer: 'acme-bot', email: 'bob@example.com', verified: true }), commit('a1'.repeat(20), { login: 'bob', committer: 'acme-bot', email: 'bob@example.com' })] });
ok(p.length === 1 && /000000000000, a1a1a1a1a1a1/.test(p[0]), 'but not when its maker has no GitHub account (CLA Assistant would take it as the Company\'s), or it is not Verified');
ok(problems({ ...base, commits: [commit('6'.repeat(40), { login: 'dependabot[bot]', committer: 'mallory', verified: true })] }).length === 1, 'a commit by a bot\'s account committed by someone else fails');
p = problems({ ...base, opener: { login: 'mallory', id: 66 }, commits: [commit('f'.repeat(40), { email: 'bot@acme.example' })] });
ok(p.length === 2, 'the Company\'s address on an unsigned opener\'s commits fails twice over');

const sentence = signSentence();
ok(p[0].includes(sentence) && /None of its commits is by @mallory/.test(p[0]) && !/sentence CLA Assistant gives/.test(p[0]), 'an opener who wrote none of the commits is told so, and given the sentence to post');
p = problems({ ...base, opener: { login: 'mallory', id: 66 }, commits: [commit('f'.repeat(40), { login: 'Mallory' })] });
ok(p.length === 1 && /post the sentence CLA Assistant gives/.test(p[0]), 'one who wrote a commit is sent to the sentence CLA Assistant gives');

const NOREPLY = 'users.noreply.github.com';
const by = (sha, ...lines) => commit(sha.repeat(40), { message: `A change\n\nWhy it is made.\n\n${lines.join('\n')}` });
const co = coAuthors([by('1', `Co-authored-by: Bob B <12+bob@${NOREPLY}>`, `CO-AUTHORED-BY:carol <Carol@${NOREPLY}>\r`), by('2', `co-authored-by: Bob <12+BOB@${NOREPLY}>`, 'Co-authored-by: Dan <dan@example.com>', 'Co-authored-by: Erin'), commit('3'.repeat(40), { message: 'Says Co-authored-by: in passing' })]);
ok(co.length === 4 && co[0].id === 12 && co[0].login === 'bob' && co[0].commits.length === 2 && co[1].id === null && co[1].login === 'Carol' && co[2].name === 'Dan' && !co[2].login && co[3].name === 'Erin' && !co[3].login,
  'co-authors: the lines of every commit are read, in any case, each address once, with the account a noreply address says');
ok(!coAuthors([by('1', `Co-authored-by: Bob <12+bob@${NOREPLY}.example.com>`, `Co-authored-by: Bob <x@12+bob@${NOREPLY}>`)]).some((a) => a.id != null || a.login), 'co-authors: an address that only holds GitHub\'s says no account');
const withCo = (...lines) => { const commits = [by('1', ...lines)]; return problems({ ...base, commits, coauthors: coAuthors(commits) }); };
ok(!withCo(`Co-authored-by: Bob <12+bob@${NOREPLY}>`).length, 'co-authors: one who has signed passes');
p = withCo(`Co-authored-by: Bob <77+bob@${NOREPLY}>`);
ok(p.length === 1 && /^@bob, named as a co-author in commit 111111111111, has not signed/.test(p[0]) && p[0].includes(sentence), 'co-authors: one who has not signed fails, by account id, and is given the sentence');
p = withCo('Co-authored-by: Dan <dan@example.com>', 'Co-authored-by: Erin');
ok(p.length === 2 && p.every((x) => /cannot be matched to a GitHub account.*A maintainer must confirm/.test(x)) && /^Dan,/.test(p[0]) && /^Erin,/.test(p[1]) && !/dan@example/.test(p[0]), 'co-authors: one whose address says no account, or with none, fails, asking a maintainer to confirm, without the address');
p = withCo(...Array.from({ length: 101 }, (_, i) => `Co-authored-by: Bob <${i + 1000}+bob@${NOREPLY}>`));
ok(p.length === 1 && /101 co-authors, more than the 100/.test(p[0]), 'co-authors: more than 100 fail, said once');

const jobs = Object.fromEntries(fs.readFileSync(fileURLToPath(new URL('../.github/workflows/cla.yml', import.meta.url)), 'utf8').split(/^jobs:\n/m)[1].split(/^ {2}(?=\w+:\n)/m).filter((x) => /^\w+:/.test(x)).map((x) => [x.slice(0, x.indexOf(':')), x]));
ok(/SIGNATURES_TOKEN: \$\{\{ secrets\.CLA_SIGNATURES_READ_TOKEN \}\}/.test(jobs.opener) && !/CLA_SIGNATURES_TOKEN/.test(jobs.opener) && !/: write/.test(jobs.opener),
  'the token: the opener job is given only the token that reads the signatures, and no permission to write');
ok(/hereby sign it\.$/.test(sentence), `record: the signing sentence is read from cla.yml (${sentence})`);
const ev = (body, user = { login: 'carol', id: 13, type: 'User' }, pr = true) => ({ issue: { number: 9, ...(pr ? { pull_request: {} } : {}) }, repository: { id: 4, full_name: 'o/r' }, comment: { id: 77, body, created_at: '2026-12-18T00:00:00Z', user } });
const sig = signatureFor(ev(`  ${sentence.toUpperCase()}\n`), sentence, signed);
ok(sig && sig.name === 'carol' && sig.id === 13 && sig.comment_id === 77 && sig.pullRequestNo === 9 && sig.repoId === 4 && sig.created_at, 'record: the sentence (trimmed, in any case) from a person who has not signed is recorded as CLA Assistant records it');
ok(!signatureFor(ev(`${sentence} please`), sentence, signed) && !signatureFor(ev(sentence, undefined, false), sentence, signed)
  && !signatureFor(ev(sentence, { login: 'x[bot]', id: 5, type: 'Bot' }), sentence, signed) && !signatureFor(ev(sentence, { login: 'alice', id: 11, type: 'User' }), sentence, signed),
  'record: another comment, a comment on an issue, a bot, and someone already recorded are not');

// the tool, against an API of the test's own
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cla-'));
const sigs = Buffer.from(JSON.stringify({ signedContributors: [{ name: 'alice', id: 11 }] })).toString('base64');
let commitsBody = [commit('1'.repeat(40))];
const asked = [];
let sigFile = { signedContributors: [{ name: 'alice', id: 11 }] }, sigSha = 's1', puts = 0, refuseNext = false;
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('content-type', 'application/json');
  if (req.method === 'PUT' && url.pathname === `/repos/${s.owner}/${s.repo}/contents/${s.signatures}` && req.headers.authorization === 'Bearer sig') {
    let body = ''; for await (const d of req) body += d;
    const b = JSON.parse(body); puts++;
    // (the first write is refused, as when CLA Assistant has just written the file: the tool reads it again)
    if (refuseNext || b.sha !== sigSha) { refuseNext = false; sigSha = `s${puts + 1}`; res.statusCode = 409; return res.end('{}'); }
    sigFile = JSON.parse(Buffer.from(b.content, 'base64').toString('utf8')); sigSha = `s${puts + 1}`;
    return res.end('{}');
  }
  if (url.pathname === `/repos/${s.owner}/${s.repo}/contents/${s.signatures}` && url.searchParams.has('ref') && process.env.CLA_TEST_RECORD) return res.end(JSON.stringify({ sha: sigSha, content: Buffer.from(JSON.stringify(sigFile)).toString('base64') }));
  if (url.pathname.startsWith('/users/') && req.headers.authorization === 'Bearer gh') {
    const login = decodeURIComponent(url.pathname.slice(7)), id = { alice: 11, carol: 13, [s.company.login]: 98 }[login];
    asked.push(login);
    res.statusCode = id ? 200 : 404;
    return res.end(JSON.stringify(id ? { login, id } : {}));
  }
  if (url.pathname === '/repos/o/r/pulls/5/commits' && req.headers.authorization === 'Bearer gh') return res.end(JSON.stringify(commitsBody));
  if (url.pathname === '/repos/o/r/pulls/9/commits' && req.headers.authorization === 'Bearer gh') return res.end(JSON.stringify([commit('d1'.repeat(20), { login: 'dave' })]));
  if (url.pathname === `/repos/${s.owner}/${s.repo}/contents/${s.signatures}` && req.headers.authorization === 'Bearer sig') return res.end(JSON.stringify({ content: sigs }));
  res.statusCode = 404; res.end('{}');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const api = `http://127.0.0.1:${server.address().port}`;
const run = (user, n = 1, env = {}) => {
  const ev = path.join(dir, 'event.json');
  fs.writeFileSync(ev, JSON.stringify({ pull_request: { number: 5, commits: n, user } }));
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [TOOL], { env: { ...process.env, GITHUB_EVENT_PATH: ev, GITHUB_API_URL: api, GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 'gh', SIGNATURES_TOKEN: 'sig', ...env } });
    let out = ''; c.stdout.on('data', (d) => { out += d; }); c.on('close', (status) => resolve({ status, out }));
  });
};
let r = await run({ login: 'alice', id: 11 });
ok(r.status === 0 && /has signed/.test(r.out), `the tool: a signer's pull request passes (${r.out.trim()})`);
r = await run({ login: 'mallory', id: 66 });
ok(r.status === 1 && /@mallory, who opened this pull request, has not signed/.test(r.out), 'the tool: an unsigned opener fails');
commitsBody = [commit('2'.repeat(40), { email: s.company.email })];
r = await run({ login: 'alice', id: 11 });
ok(r.status === 1 && /222222222222 names the Company's account/.test(r.out), 'the tool: an unverified commit with the Company\'s address fails');
r = await run({ login: 'alice', id: 11 }, 150);
ok(r.status === 1 && /150 commits/.test(r.out), 'the tool: a pull request of 150 commits fails');
r = await run({ login: 'alice', id: 11 }, 1, { SIGNATURES_TOKEN: 'wrong' });
ok(r.status === 1 && /could not run: 404/.test(r.out) && !/wrong|sig\b/.test(r.out), 'the tool: when the signatures cannot be read it fails, saying so, without the token');
r = await run({ login: 'alice', id: 11 }, 1, { SIGNATURES_TOKEN: '' });
ok(r.status === 1 && /could not run: .*CLA_SIGNATURES_READ_TOKEN/.test(r.out), 'the tool: with no token to read the signatures it fails, naming the secret');
commitsBody = [by('4', `Co-authored-by: Alice <alice@${NOREPLY}>`, `Co-authored-by: CUBE <98+${s.company.login}@${NOREPLY}>`)];
r = await run({ login: 'alice', id: 11 });
ok(r.status === 0 && /every co-author named \(2\)/.test(r.out) && asked.join() === `alice,${s.company.login}`, `the tool: a co-author named by login alone is looked up and has signed, and the Company's account need not (${r.out.trim()})`);
commitsBody = [by('5', `Co-authored-by: Carol <carol@${NOREPLY}>`, `Co-authored-by: Gone <gone@${NOREPLY}>`, `Co-authored-by: X <66+${s.company.login}@${NOREPLY}>`, 'Co-authored-by: 50%0A <x@example.com>')];
r = await run({ login: s.company.login, id: 98 });
const said = r.out.trim().split('\n');
ok(r.status === 1 && said.length === 4 && /@carol, named as a co-author in commit 555555555555, has not signed/.test(said[0]) && /Gone, .*cannot be matched/.test(said[1]) && said[2].includes(`@${s.company.login}, named as a co-author`) && /50%250A,/.test(said[3]),
  'the tool: unsigned co-authors fail in the Company\'s own pull request too: one looked up, a login no account has, another account\'s id under the Company\'s login, and an address that is not GitHub\'s');
commitsBody = [commit('6'.repeat(40))];
r = await run({ login: s.company.login, id: 98 }, 1, { SIGNATURES_TOKEN: '' });
ok(r.status === 0, 'the tool: where nobody needs a signature, the token is not needed');
process.env.CLA_TEST_RECORD = '1';
const recordRun = (event) => {
  const evp = path.join(dir, 'comment.json');
  fs.writeFileSync(evp, JSON.stringify(event));
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [TOOL, '--record'], { env: { ...process.env, GITHUB_EVENT_PATH: evp, GITHUB_API_URL: api, GITHUB_TOKEN: 'gh', SIGNATURES_TOKEN: 'sig' } });
    let out = ''; c.stdout.on('data', (d) => { out += d; }); c.on('close', (status) => resolve({ status, out }));
  });
};
refuseNext = true;
r = await recordRun(ev(sentence));
ok(r.status === 0 && /Recorded the signature of @carol/.test(r.out) && sigFile.signedContributors.length === 2 && sigFile.signedContributors[1].id === 13 && puts === 2,
  `the tool --record: an opener's signature is written to the signatures file, read again when the first write is refused (${r.out.trim()})`);
r = await recordRun(ev(sentence));
ok(r.status === 0 && /Nothing to record/.test(r.out) && sigFile.signedContributors.length === 2, 'the tool --record: the same person is not recorded twice');
r = await recordRun(ev(sentence, { login: 'dave', id: 14, type: 'User' }));
ok(r.status === 0 && /CLA Assistant records the signature/.test(r.out) && sigFile.signedContributors.length === 2, 'the tool --record: one who made a commit of the pull request is left to CLA Assistant, which records them');
server.close();
fs.rmSync(dir, { recursive: true, force: true });

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
