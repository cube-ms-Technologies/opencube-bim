// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The check that a pull request's opener has signed the contributor licence agreement, tools/cla-opener.mjs:
// node tests/cla_opener.mjs
//
//   settings    the allowlist, the signatures' place and the Company's account are read from cla.yml
//   problems    an opener who has signed (by account id) or is on the allowlist passes; one who has not fails,
//               though every commit carries a signer's or the Company's name; more than 100 commits fail; a
//               commit naming the Company's account (by login or address) that GitHub does not show as
//               Verified fails, a Verified one passes
//   the tool    against a GitHub API of the test's own: it reads the event, the commits and the signatures
//               file, passes and fails as above, and fails, saying so, when the API cannot be reached
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../tools/cla-opener.mjs', import.meta.url));
const { claSettings, problems } = await import(TOOL);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const s = claSettings();
ok(s.allowlist.includes(s.company.login) && s.owner && s.repo && /^signatures\/individual-v\d+\.json$/.test(s.signatures) && /@/.test(s.company.email),
  `settings: the allowlist, the signatures file and the Company's account are read from cla.yml (${s.owner}/${s.repo}, ${s.signatures}, ${s.company.login})`);

const company = { login: 'acme-bot', email: 'bot@acme.example' };
const signed = [{ name: 'alice', id: 11 }, { name: 'bob', id: 12 }];
const commit = (sha, { login = null, email = 'x@example.com', verified = false } = {}) => ({ sha, author: login ? { login } : null, committer: null, commit: { author: { email }, committer: { email }, verification: { verified } } });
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
p = problems({ ...base, opener: { login: 'mallory', id: 66 }, commits: [commit('f'.repeat(40), { email: 'bot@acme.example' })] });
ok(p.length === 2, 'the Company\'s address on an unsigned opener\'s commits fails twice over');

// the tool, against an API of the test's own
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cla-'));
const sigs = Buffer.from(JSON.stringify({ signedContributors: [{ name: 'alice', id: 11 }] })).toString('base64');
let commitsBody = [commit('1'.repeat(40))];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('content-type', 'application/json');
  if (url.pathname === '/repos/o/r/pulls/5/commits' && req.headers.authorization === 'Bearer gh') return res.end(JSON.stringify(commitsBody));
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
server.close();
fs.rmSync(dir, { recursive: true, force: true });

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
