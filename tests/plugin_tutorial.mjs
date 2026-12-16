// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin tutorial, docs/PLUGIN-TUTORIAL.md, builds the example plugin: node tests/plugin_tutorial.mjs
//
//   the files    put together in order (a blank line between), the tutorial's blocks of each file
//                (```ts file=plugins/example-kiosks/...) are that file, and they cover every file of the
//                example but its README and its tests; so following the tutorial gives the plugin that
//                plugins/example-kiosks/tests/kiosks.mjs starts and uses
//   its words    each section of docs/PLUGINS.md or CONTRIBUTING.md it names is there, and each file it
//                names exists
//   found        the reference, the example's README and the README point to it
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const EXAMPLE = 'plugins/example-kiosks';
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const tutorial = read('docs/PLUGIN-TUTORIAL.md');
/** The tutorial's blocks of each file, put together: Map(path -> text). */
export function filesOf(text) {
  const by = new Map();
  for (const m of text.matchAll(/^```\w+ file=(\S+)\n([\s\S]*?)^```$/gm)) {
    if (!by.has(m[1])) by.set(m[1], []);
    by.get(m[1]).push(m[2]);
  }
  return new Map([...by].map(([f, parts]) => [f, parts.join('\n')]));
}
const built = filesOf(tutorial);
const example = [];
const walk = (d) => { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const r = `${d}/${e.name}`; if (e.isDirectory()) { if (e.name !== 'tests') walk(r); } else if (e.name !== 'README.md') example.push(r); } };
walk(EXAMPLE);
const differ = example.filter((f) => built.get(f) !== read(f));
const strays = [...built.keys()].filter((f) => !example.includes(f));
ok(example.length >= 6 && !differ.length && !strays.length,
  `the tutorial's blocks of each file, put together, are the example plugin's ${example.length} files${differ.length ? `; not: ${differ.join(', ')}` : ''}${strays.length ? `; and it writes files the example has not: ${strays.join(', ')}` : ''}`);
// (and a change to one block shows: the check is not of the files against themselves)
{
  const changed = filesOf(tutorial.replace('const CANOPY = 300;', 'const CANOPY = 400;'));
  ok(changed.get(`${EXAMPLE}/kiosk.ts`) !== read(`${EXAMPLE}/kiosk.ts`), 'a block that differs from the example is found');
}

// what it names
const headings = (f) => new Set([...read(f).matchAll(/^#{2,3} (.+)$/gm)].map((m) => m[1].trim()));
const sections = { 'docs/PLUGINS.md': headings('docs/PLUGINS.md'), 'CONTRIBUTING.md': headings('CONTRIBUTING.md') };
const named = [...tutorial.matchAll(/\(`(docs\/PLUGINS\.md|CONTRIBUTING\.md)`, ([^)]+)\)/g)].map((m) => [m[1], m[2].replace(/\s+/g, ' ').replace(/;.*$/, '').trim()]);
const missing = named.filter(([f, s]) => !sections[f].has(s)).map(([f, s]) => `${f}: ${s}`);
ok(named.length >= 10 && !missing.length, `each of the ${named.length} sections it names is there${missing.length ? `; not: ${missing.join(', ')}` : ''}`);
const files = [...new Set([...tutorial.matchAll(/`((?:docs|plugins|src|types|tools|tests|editions)\/[\w./-]+\.(?:md|ts|js|mjs|json))`/g)].map((m) => m[1]))];
const gone = files.filter((f) => !fs.existsSync(path.join(ROOT, f)) && !fs.existsSync(path.join(ROOT, f.replace(/\.js$/, '.ts'))));
ok(files.length >= 8 && !gone.length, `each of the ${files.length} files it names exists${gone.length ? `; not: ${gone.join(', ')}` : ''}`);

// where it is found
ok(read('docs/PLUGINS.md').includes('docs/PLUGIN-TUTORIAL.md') && read(`${EXAMPLE}/README.md`).includes('docs/PLUGIN-TUTORIAL.md') && read('README.md').includes('docs/PLUGIN-TUTORIAL.md'),
  'the reference (docs/PLUGINS.md), the example\'s README and the README point to it');

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
