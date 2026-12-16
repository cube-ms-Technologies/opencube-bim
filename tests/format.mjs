// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The layout of the repository's files: node tests/format.mjs
//
// tools/format.mjs says how each text file is laid out (.editorconfig: UTF-8, line feeds, one at the end, no
// space at a line's end, no tab in an indent; JSON as JSON.stringify writes it; the stylesheets as Biome
// formats them). This checks that rule on a few made-up files, so a change to it is seen, and then that every
// file the repository holds keeps it. A file that does not: node tools/format.mjs --write lays it out.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { laidOut } from '../tools/format.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const lay = (rel, text) => laidOut(rel, Buffer.from(text, 'utf8'));

// the rule, on made-up files
ok(lay('a.ts', 'const a = 1;\n').problems.length === 0, 'a file laid out as it should be has nothing said of it');
let r = lay('a.ts', 'const a = 1;  \n');
ok(r.problems.some((p) => p.includes('space at the end of line 1')) && r.text === 'const a = 1;\n', 'space at a line\'s end is found, and taken away');
r = lay('a.ts', 'if (a) {\n\tb();\n}\n');
ok(r.problems.some((p) => p.includes('tab')) && r.text === 'if (a) {\n  b();\n}\n', 'a tab in an indent is found, and made two spaces');
r = lay('a.ts', 'a();\r\nb();\r\n');
ok(r.problems.some((p) => p.includes('carriage return')) && r.text === 'a();\nb();\n', 'a carriage return is found, and lines end in a line feed');
r = lay('a.ts', 'a();');
ok(r.problems.some((p) => p.includes('does not end')) && r.text === 'a();\n', 'a file without its last line feed is found, and given one');
r = lay('a.ts', 'a();\n\n\n');
ok(r.problems.some((p) => p.includes('blank lines')) && r.text === 'a();\n', 'blank lines at the end are found, and taken away');
r = lay('a.md', 'one line  \nthe next\n');
ok(r.problems.length === 0, 'in Markdown, two spaces at a line\'s end are a line break and are kept');
r = lay('a.bat', '@echo off\nexit\n');
ok(r.problems.length === 1 && r.text === '@echo off\r\nexit\r\n', 'a .bat file\'s lines end in a carriage return and a line feed, as Windows reads it');
r = lay('a.json', '{"a": [1,2]}\n');
ok(r.problems.some((p) => p.includes('JSON.stringify')) && r.text === '{\n  "a": [\n    1,\n    2\n  ]\n}\n', 'JSON is laid out as JSON.stringify(value, null, 2) writes it');
ok(lay('tsconfig.json', '{ "a": 1 } // comment\n').problems.length === 0, 'tsconfig.json, which has comments, is not read as JSON');
ok(laidOut('a.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])) === null, 'a file that is not text (a picture) is not looked at');
ok(lay('a.ts', '﻿a();\n').problems.length === 0 && laidOut('a.ts', Buffer.from([0x61, 0xff, 0x0a])).problems[0] === 'is not UTF-8', 'a file that is not UTF-8 is found');

// the repository's files
const run = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'format.mjs')], { cwd: ROOT, encoding: 'utf8' });
const said = (run.stdout + run.stderr).trim().split('\n');
ok(run.status === 0, `every file the repository holds is laid out as it should be (${run.status === 0 ? said.pop() : `${said.slice(0, 12).join('; ')}: node tools/format.mjs --write`})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
