// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How the editor gets to open.cube.ms (hosting/open.cube.ms/README.md): node tests/hosting_open_cube_ms.mjs
//
//   deploy   of all the workflows, only the job that uploads may ask for the deploy role. AWS gives it to any run of main,
//            and a workflow that answers a pull request or a comment can be one. That job runs nothing of the build's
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

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
