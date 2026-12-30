// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How the editor gets to the repository's own site (hosting/README.md): node tests/hosting_deploy.mjs
//
//   deploy   of all the workflows, only the job that uploads may ask for the deploy role. AWS gives it to any run of main,
//            and a workflow that answers a pull request or a comment can be one. That job runs nothing of the build's
//   secrets  where the site is and what its page is told come from the repository's secrets alone: the role, the region,
//            the bucket, its folder, the CDN's id, the site's address, the cookie that names whom it signed in, where
//            error reports go and the Google Analytics data stream that counts its visits. The workflow names no address
//            of its own, and a repository without DEPLOY_ROLE (a fork among them) deploys nothing; one without the last
//            three is warned of each
import fs from 'node:fs';

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const folder = new URL('../.github/workflows/', import.meta.url);
// (a comment may name what the code must not hold)
const code = (f) => fs.readFileSync(new URL(f, folder), 'utf8').split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');

const asking = fs.readdirSync(folder).filter((f) => /id-token|write-all/.test(code(f)));
const deploy = code('deploy.yml'), at = deploy.indexOf('\njobs:\n');
const jobs = deploy.slice(at).split(/\n(?= {2}[\w-]+:[ \t]*\n)/).slice(1);
// (however it is written: on a line of its own, among others in braces, or as every right there is)
const ASKS = /id-token|write-all/;
const mayAsk = [...(ASKS.test(deploy.slice(0, at)) ? ['every job'] : []), ...jobs.filter((j) => ASKS.test(j)).map((j) => j.trim().split(':')[0])];
const publish = jobs.find((j) => j.startsWith('  publish:')) || '';
ok(asking.join() === 'deploy.yml' && mayAsk.join() === 'publish' && /^ {6}id-token: write$/m.test(publish), `of all the workflows only deploy.yml's publish job may ask for the deploy role (${asking.join(', ')}: ${mayAsk.join(', ')})`);
ok(!/npm |npx |setup-node/.test(publish) && /sparse-checkout: hosting\n/.test(publish), 'and it installs and builds nothing');
ok(!/\n {4}environment:/.test(publish), 'nor does it name an environment, under whose name AWS would refuse it');

// ---------------------------------------------------------------- secrets
const build = jobs.find((j) => j.startsWith('  build:')) || '', commit = jobs.find((j) => j.startsWith('  commit:')) || '';
const from = (job, key) => new RegExp(`\\n {10}${key}: \\$\\{\\{ secrets\\.([A-Z_]+) \\}\\}\\n`).exec(job)?.[1];
const SITE = { 'role-to-assume': 'DEPLOY_ROLE', 'aws-region': 'DEPLOY_REGION', BUCKET: 'DEPLOY_BUCKET', PREFIX: 'DEPLOY_PREFIX', DISTRIBUTION: 'DEPLOY_DISTRIBUTION' };
const PAGE = { SITE_URL: 'SITE_URL', USER_COOKIE: 'USER_COOKIE', SENTRY_DSN: 'SENTRY_DSN', GA_MEASUREMENT_ID: 'GA_MEASUREMENT_ID' };
const said = [...Object.entries(SITE).map(([k, v]) => [k, v, from(publish, k)]), ...Object.entries(PAGE).map(([k, v]) => [k, v, from(build, k)])];
ok(said.every(([, want, got]) => got === want), `where the site is and what its page is told come from the secrets alone (${said.map(([k, , got]) => `${k}: ${got ?? 'not a secret'}`).join(', ')})`);
ok(/bash hosting\/publish\.sh "\$RUNNER_TEMP\/site" "\$BUCKET" "\$PREFIX" "\$DISTRIBUTION" index\.html 'chunks\/\*'\n/.test(publish) && /\n {10}node hosting\/prepare\.mjs dist\n/.test(build),
  'and the upload and the page are given them as they are');
ok(!/:\/\//.test(deploy) && !/\b[a-z]{2}-[a-z]+-\d\b/.test(deploy), 'the workflow names no address and no region of its own');
ok(/HAS_SITE: \$\{\{ secrets\.DEPLOY_ROLE != '' \}\}\n/.test(commit) && /if \[ "\$HAS_SITE" != true \]; then\n[^\n]*\n {12}if \[ "\$GITHUB_EVENT_NAME" = workflow_dispatch \]; then echo "::error::\$said"; exit 1; fi\n {12}echo "::warning::\$said"\n {12}exit 0\n/.test(commit)
  && /\n {4}if: needs\.commit\.outputs\.sha != ''\n/.test(build),
  'without DEPLOY_ROLE (a fork, say) it picks no commit, so it builds and uploads nothing, and warns; started by hand so, it fails');
const warns = (key) => new RegExp(`\\[ -n "\\$${key}" \\] \\|\\| echo "::warning::`).test(build);
const unwarned = ['SENTRY_DSN', 'USER_COOKIE', 'GA_MEASUREMENT_ID'].filter((key) => !warns(key));
ok(!unwarned.length, 'and a site with no address for reports, no cookie to name whom it signed in or no data stream to count its visits is warned of'
  + `${unwarned.length ? ` (not of ${unwarned.join(', ')})` : ''}`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
