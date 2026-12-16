// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The modules a plugin imports (docs/PLUGINS.md, What a plugin imports): node tests/plugin_module.mjs
//
//   the list     docs/PLUGIN-API.md lists every name of src/plugin.js, src/plugin/*.js and each plugin's
//                public.js, and is current (tools/plugin-api.mjs): a name added or taken out shows there
//   loaded       each of those modules loads, and every name it offers is defined
//   their own    src/plugin.js's names are the core's own objects (the app a plugin reads is the one the
//                core fills); src/plugin/*.js take names from src/ only, a plugin's public.js from its own
//                folder only
//   the helpers  those of src/core/ a plugin may import hold no state of their own (no module-level let or var)
//   promised     the guide's examples import only the stable part, which is what is promised: src/plugin.js and src/plugin-api/
//   one promise  each module's header says which part it is in, in the words the list uses, and the guide
//                says the same of each part; the list ends with what the example plugin uses of each
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import './harness.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const TOOL = path.join(ROOT, 'tools', 'plugin-api.mjs');
const { apiModules, exportsOf, STABLE, PROMISE, exampleUses } = await import(TOOL);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const mods = apiModules();
const r = spawnSync(process.execPath, [TOOL], { encoding: 'utf8' });
ok(r.status === 0, `docs/PLUGIN-API.md lists the names of the ${mods.length} modules and is current${r.status ? ` (${r.stderr.trim()})` : ''}`);

// one promise: each module's header says which part it is in, in the same words, and so does the guide
{
  const header = (rel) => {
    const ts = path.join(ROOT, rel.replace(/\.js$/, '.ts'));
    const lines = fs.readFileSync(fs.existsSync(ts) ? ts : path.join(ROOT, rel), 'utf8').split('\n');
    return lines.slice(0, lines.findIndex((l) => l.trim() && !l.startsWith('//'))).map((l) => l.replace(/^\/\/\s?/, '')).join(' ').replace(/\s+/g, ' ');
  };
  const off = mods.filter((rel) => !header(rel).includes(STABLE.has(rel) ? PROMISE.stable : PROMISE.provisional) || /stays, with the same meaning|kept stable/.test(header(rel)));
  const guide = fs.readFileSync(path.join(ROOT, 'docs', 'PLUGINS.md'), 'utf8').replace(/\s+/g, ' ');
  ok(!off.length && guide.includes('taking a name out or changing what it means is a breaking release') && guide.includes('A plugin may import them, but any release may change them')
    && guide.includes('helpers of `src/core/` that hold no state') && !/what the examples in this guide use is stable/.test(guide),
    `each of the ${mods.length} modules says in its header which part of the plugin API it is in, in the same words, and the guide says the same${off.length ? `; not: ${off.join(', ')}` : ''}`);
  const uses = exampleUses();
  const list = fs.readFileSync(path.join(ROOT, 'docs', 'PLUGIN-API.md'), 'utf8');
  ok(uses.some((u) => u.part === 'provisional') && uses.every((u) => u.part !== "the core's own") && list.includes('## What the example plugin uses'),
    `docs/PLUGIN-API.md says what the example plugin uses of each part (${uses.map((u) => `${u.module}: ${u.part}`).join('; ')}), and it uses nothing outside the plugin API`);
}

// what docs/PLUGINS.md's examples import from this repository: only what is promised
{
  const guide = fs.readFileSync(path.join(ROOT, 'docs', 'PLUGINS.md'), 'utf8');
  const from = [...guide.matchAll(/import\s[^'"\n]*?from\s*'\.\.\/\.\.\/(src\/[^']+)'/g)].map((m) => m[1]);
  const off = [...new Set(from.filter((f) => !STABLE.has(f) && !f.startsWith('src/plugin-api/')))];
  ok(from.length > 3 && !off.length, `the guide's examples import only the stable part of the plugin API (${from.length} imports${off.length ? `; not stable: ${off.join(', ')}` : ''})`);
}

const undefinedNames = [];
for (const rel of mods) {
  const m = await import(path.join(ROOT, rel));
  for (const { name, type } of exportsOf(rel)) if (!type && m[name] === undefined) undefinedNames.push(`${rel}: ${name}`);
}
ok(!undefinedNames.length, `each loads, and every name it offers is defined${undefinedNames.length ? `; not: ${undefinedNames.slice(0, 5).join(', ')}` : ''}`);

const strays = mods.flatMap((rel) => exportsOf(rel).filter(({ from }) => from !== rel && (rel.startsWith('src/') ? !from.startsWith('src/') : !from.startsWith(`${path.posix.dirname(rel)}/`))).map(({ name, from }) => `${rel}: ${name} from ${from}`));
ok(!strays.length, `src/plugin/*.js take their names from src/ only, a plugin's public.js from its own folder only${strays.length ? `; not: ${strays.slice(0, 5).join(', ')}` : ''}`);

const mod = await import('../src/plugin.js');
const { app } = await import('../src/ctx.js');
const { actions, checkSchema } = await import('../src/kernel/actions.js');
const { commands, lazy, lazyTool } = await import('../src/kernel/commands.js');
ok(mod.app === app && mod.actions === actions && mod.checkSchema === checkSchema && mod.commands === commands && mod.lazy === lazy && mod.lazyTool === lazyTool,
  "src/plugin.js's names are the core's own (the app a plugin reads is the one the core fills)");

const HELPERS = ['geom.js', 'vec3.js', 'clip.js', 'units.js'];
const doc = fs.readFileSync(path.join(ROOT, 'docs', 'PLUGINS.md'), 'utf8');
// (each is written as TypeScript: geom.js is geom.ts)
const stateful = HELPERS.filter((f) => /^(export\s+)?(let|var)\s/m.test(fs.readFileSync(path.join(ROOT, 'src', 'core', f.replace(/\.js$/, '.ts')), 'utf8')));
ok(!stateful.length && HELPERS.every((f) => doc.includes(`\`${f}\``)), `the helpers a plugin may import (${HELPERS.join(', ')}) hold no state, and docs/PLUGINS.md names them${stateful.length ? `; not: ${stateful.join(', ')}` : ''}`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
