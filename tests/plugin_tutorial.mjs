// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin tutorial, docs/PLUGIN-TUTORIAL.md, builds the example plugin: node tests/plugin_tutorial.mjs
//
//   the files    put together in order (a blank line between), the tutorial's blocks of each file
//                (```ts file=plugins/example-kiosks/...) are that file, and they cover every file of the
//                example but its README and its tests; so following the tutorial gives the plugin that
//                plugins/example-kiosks/tests/kiosks.mjs starts and uses
//   it compiles  those files, as the tutorial writes them, type-check with the project's TypeScript
//                (tsconfig.json) in place of the example's: what an author who follows it gets compiles,
//                and typing `app` as PluginApp, which breaks it, is found (and not advised)
//   its words    each section of docs/PLUGINS.md or CONTRIBUTING.md it names is there, and each file it
//                names exists
//   found        the reference, the example's README and the README point to it, and the README and
//                CONTRIBUTING.md send a new plugin's author to it first
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip } from './support.mjs';

const require = createRequire(import.meta.url);
let ts;
try { ts = require(process.env.TS_LIB || 'typescript'); } catch { skip('TypeScript is not installed'); }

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

// it compiles: the project's program, with the tutorial's files in place of the example's (as if on disk)
const config = ts.parseJsonConfigFileContent(ts.readConfigFile(path.join(ROOT, 'tsconfig.json'), ts.sys.readFile).config ?? {}, ts.sys, ROOT);
let program;
/** The problems TypeScript finds in the files of `text`, compiled in place of the example's. */
function problemsOf(text) {
  const files = new Map([...filesOf(text)].map(([f, t]) => [path.join(ROOT, f), t]));
  const host = ts.createCompilerHost(config.options);
  const getSourceFile = host.getSourceFile.bind(host), fileExists = host.fileExists.bind(host), readFile = host.readFile.bind(host);
  host.getSourceFile = (name, lang, ...rest) => (files.has(path.resolve(name)) ? ts.createSourceFile(name, files.get(path.resolve(name)), lang, true) : getSourceFile(name, lang, ...rest));
  host.fileExists = (name) => files.has(path.resolve(name)) || fileExists(name);
  host.readFile = (name) => files.get(path.resolve(name)) ?? readFile(name);
  const rootNames = [...new Set([...config.fileNames.map((f) => path.resolve(f)), ...files.keys()])];
  program = ts.createProgram({ rootNames, options: config.options, host, oldProgram: program });
  return [...files.keys()].flatMap((f) => ts.getPreEmitDiagnostics(program, program.getSourceFile(f)))
    .map((d) => `${path.relative(ROOT, d.file?.fileName ?? '')} TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 160)}`);
}
{
  const problems = problemsOf(tutorial);
  ok(built.size >= 6 && !problems.length, `the ${built.size} files it writes compile as it writes them, in strict mode${problems.length ? `:\n  ${problems.slice(0, 8).join('\n  ')}` : ''}`);
  // (with `app` typed as PluginApp, as the reference once said to, they do not: its doc is not the document)
  const use = "import { app } from '../../src/plugin.js';";
  const typed = "import { app as shared } from '../../src/plugin.js';\nimport type { PluginApp } from '../../src/plugin-api/index.js';\nconst app: PluginApp = shared;";
  const wrong = problemsOf(tutorial.replaceAll(use, typed));
  ok(tutorial.split(use).length > 2 && wrong.some((p) => / TS2345: /.test(p)) && wrong.some((p) => / TS2551: .*addEl/.test(p)),
    `and with \`app\` typed as PluginApp they do not (${wrong.length} problems)${wrong.length ? `: ${wrong.slice(0, 2).join('; ')}` : ''}`);
  // nor do the reference and the plugin API's own comments say to type it so
  const advice = ['docs/PLUGINS.md', ...fs.readdirSync(path.join(ROOT, 'src/plugin-api')).map((n) => `src/plugin-api/${n}`)]
    .filter((f) => /\bapp\s*:\s*PluginApp\b/.test(read(f)));
  ok(!advice.length, `and neither docs/PLUGINS.md nor src/plugin-api/ says to type \`app\` as PluginApp${advice.length ? `; these do: ${advice.join(', ')}` : ''}`);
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
// and the README's and CONTRIBUTING.md's words for a new plugin name it first, before the reference
const first = (f, from) => { const t = read(f).slice(read(f).indexOf(from)); const a = t.indexOf('docs/PLUGIN-TUTORIAL.md'), b = t.indexOf('docs/PLUGINS.md'); return read(f).includes(from) && a >= 0 && (b < 0 || a < b); };
ok(first('README.md', '## Contributing') && first('CONTRIBUTING.md', '## Where things are'), 'the README (Contributing) and CONTRIBUTING.md (Where things are) send a new plugin\'s author to it first');

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
