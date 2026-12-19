// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API, name by name: node tools/plugin-api.mjs [--write]
//
// Writes docs/PLUGIN-API.md from the modules a plugin imports (docs/PLUGINS.md, What a plugin
// imports): src/plugin.js, src/plugin/*.js and each plugin's public.js. Each name is listed with the
// file it comes from and the first sentence of the comment above it there; the core's types they offer
// (export type { ... }) are listed after the names that run, each marked as a type. Without --write it checks
// that the file is current, and exits 1 if not: a name added to or taken from one of those modules is
// a change to the plugin API, and shows in that file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const OUT = 'docs/PLUGIN-API.md';
// (a module is named by the JavaScript it is imported as, x.js, and written in TypeScript, x.ts)
const source = (rel) => { const p = path.join(ROOT, rel); return !fs.existsSync(p) && rel.endsWith('.js') ? p.replace(/\.js$/, '.ts') : p; };
// (a type-check pragma, // @ts-nocheck, is not a comment on what follows it)
const read = (rel) => fs.readFileSync(source(rel), 'utf8').replace(/^\/\/ @ts-(no)?check[ \t]*$/gm, '');
const module = (n) => /\.(js|ts)$/.test(n) && !n.endsWith('.d.ts');

/** The modules of the plugin API, as paths from the root: src/plugin.js, src/plugin/*.js, plugins/<id>/public.js. */
export function apiModules() {
  const core = fs.existsSync(path.join(ROOT, 'src', 'plugin')) ? fs.readdirSync(path.join(ROOT, 'src', 'plugin')).filter(module).map((n) => n.replace(/\.ts$/, '.js')).sort().map((n) => `src/plugin/${n}`) : [];
  const plugins = fs.readdirSync(path.join(ROOT, 'plugins')).sort().filter((p) => fs.existsSync(source(`plugins/${p}/public.js`))).map((p) => `plugins/${p}/public.js`);
  return ['src/plugin.js', ...core, ...plugins];
}

/** What a module exports: [{ name, from, type }] (from: the file a name is re-exported from, or the module itself; type: a type only, which nothing runs). */
export function exportsOf(rel) {
  const text = read(rel), out = [];
  for (const m of text.matchAll(/export\s+(type\s+)?\{([^}]*)\}\s*from\s*'([^']+)'/g)) {
    const from = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[3]));
    for (const part of m[2].split(',').map((s) => s.trim()).filter(Boolean)) out.push({ name: part.split(/\s+as\s+/).pop(), from, type: !!m[1] });
  }
  for (const m of text.matchAll(/export\s+(?:async\s+)?(?:const|let|function|class)\s+([A-Za-z_$][\w$]*)/g)) out.push({ name: m[1], from: rel });
  return out;
}

// the first sentence of the comment just above where `name` is defined in `rel`
function summary(rel, name, depth = 0) {
  let text;
  try { text = read(rel); } catch { return ''; }
  const lines = text.split('\n');
  const escaped = name.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'); // (a name may hold $, as regular expressions read it)
  const at = lines.findIndex((l) => new RegExp(`^export\\s+(?:async\\s+)?(?:const|let|function\\*?|class|interface|type)\\s+${escaped}\\b`).test(l));
  if (at < 0) {
    const re = text.match(new RegExp(`export\\s*(?:type\\s+)?\\{[^}]*\\b${escaped}\\b[^}]*\\}\\s*from\\s*'([^']+)'`)); // (a type's too)
    return re && depth < 3 ? summary(path.posix.normalize(path.posix.join(path.posix.dirname(rel), re[1])), name, depth + 1) : '';
  }
  const above = [];
  for (let i = at - 1; i >= 0; i--) {
    const l = lines[i].trim();
    if (/^\/\/\s*-{6,}/.test(l)) break; // (a line that divides the file in parts ends the comment)
    if (l.startsWith('//')) above.unshift(l.replace(/^\/\/\s?/, ''));
    else if (l.endsWith('*/')) { let j = i; while (j >= 0 && !lines[j].includes('/**') && !lines[j].includes('/*')) j--; above.unshift(...lines.slice(j, i + 1).map((x) => x.replace(/^\s*\/?\*+\/?\s?/, '').replace(/\*\/\s*$/, '').trim())); break; }
    else break;
  }
  const said = above.join(' ').replace(/\s+/g, ' ').trim();
  const first = (said.match(/^.*?[.:;](\s|$)/) || [said])[0].trim().replace(/[:;]$/, '.');
  return first.length > 160 ? `${first.slice(0, 157)}...` : first;
}

// What is promised: the `api` given to activate(), the types of src/plugin-api/ and src/plugin.js. The rest is
// provisional: what the plugins kept here use of the core and of each other. Each module's header says which part it
// is in, in these words (tests/plugin_module.mjs checks it), and the guide says the same.
export const STABLE = new Set(['src/plugin.js']);
export const PROMISE = {
  stable: 'Stable (docs/PLUGINS.md, What a plugin imports): what it exports keeps its name and its meaning, and taking a name out or changing what it means is a breaking release.',
  provisional: 'Provisional (docs/PLUGINS.md, What a plugin imports): a plugin may import what it exports, but any release may change it.',
};
// the helpers of src/core/ that hold no state, which a plugin imports from where they are (provisional)
export const HELPERS = ['src/core/geom.js', 'src/core/vec3.js', 'src/core/clip.js', 'src/core/units.js'];
// the example plugin, which the guide follows
export const EXAMPLE = 'plugins/example-kiosks';

/** What the example plugin imports from src/: [{ module, part, names }], names sorted, type-only imports marked. */
export function exampleUses(root = ROOT) {
  const dir = path.join(root, EXAMPLE), by = new Map();
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'tests') walk(p); continue; }
      if (!/\.(ts|js)$/.test(e.name) || e.name.endsWith('.d.ts')) continue;
      for (const m of fs.readFileSync(p, 'utf8').matchAll(/^import\s+(type\s+)?(?:\*\s+as\s+(\w+)|\{([^}]*)\})\s+from\s+'([^']+)'/gm)) {
        const rel = path.relative(root, path.resolve(path.dirname(p), m[4])).split(path.sep).join('/').replace(/\.ts$/, '.js');
        if (!rel.startsWith('src/')) continue;
        const names = m[2] ? ['* (all of it)'] : m[3].split(',').map((x) => x.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, '')).filter(Boolean).map((n) => (m[1] ? `${n} (type)` : n));
        if (!by.has(rel)) by.set(rel, new Set());
        for (const n of names) by.get(rel).add(n);
      }
    }
  };
  walk(dir);
  const part = (rel) => (STABLE.has(rel) || rel.startsWith('src/plugin-api/') ? 'stable' : rel.startsWith('src/plugin/') || HELPERS.includes(rel) ? 'provisional' : 'the core\'s own');
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([module, names]) => ({ module, part: part(module), names: [...names].sort() }));
}

export function apiText() {
  const out = ['# The plugin API, name by name', '',
    'What a plugin may import from this repository besides the `api` its `activate()` is given (docs/PLUGINS.md,',
    'What a plugin imports), in two parts:', '',
    '- **Stable**: `src/plugin.js`, with the `api` itself and the types of `src/plugin-api/`. Each name keeps its name',
    '  and its meaning; taking one out or changing what it means is a breaking release (CONTRIBUTING.md, Versions and',
    '  releases).',
    '- **Provisional**: the modules of `src/plugin/`, the plugins\' `public.js`, and the helpers of `src/core/` that hold',
    `  no state (${HELPERS.map((h) => `\`${path.posix.basename(h)}\``).join(', ')}), imported from where they are: what the plugins kept here use of the core`,
    '  and of each other. A plugin may import them, but any release may change them. A name moves to the stable part by a',
    '  change to `src/plugin.js`, reviewed as a change to the plugin API.', '',
    `The stable part alone does not make a plugin like the example (\`${EXAMPLE}\`): it uses provisional names`,
    'too, listed at the end.', '',
    'Written by `node tools/plugin-api.mjs --write`; tests/plugin_module.mjs checks it is current.', ''];
  for (const rel of apiModules()) {
    const names = exportsOf(rel).sort((a, b) => Number(a.type) - Number(b.type) || a.name.localeCompare(b.name));
    out.push(`## \`${rel}\` (${STABLE.has(rel) ? 'stable' : 'provisional'})`, '');
    for (const { name, from, type } of names) {
      const s = summary(from, name);
      out.push(`- \`${name}\`${type || from !== rel ? ` (${[type ? 'type' : '', from !== rel ? `\`${from}\`` : ''].filter(Boolean).join(', ')})` : ''}${s ? `: ${s}` : ''}`);
    }
    out.push('');
  }
  out.push(`## What the example plugin uses (\`${EXAMPLE}\`)`, '');
  for (const { module, part, names } of exampleUses()) out.push(`- \`${module}\` (${part}): ${names.map((n) => `\`${n.replace(/ \(type\)$/, '')}\`${n.endsWith(' (type)') ? ' (type)' : ''}`).join(', ')}`);
  out.push('');
  return out.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = apiText();
  const file = path.join(ROOT, OUT);
  if (process.argv.includes('--write')) { fs.writeFileSync(file, text); console.log(`${OUT}: ${apiModules().length} modules, ${apiModules().reduce((n, m) => n + exportsOf(m).length, 0)} names`); }
  else if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) { console.error(`${OUT} is not current: node tools/plugin-api.mjs --write`); process.exit(1); }
  else console.log(`${OUT} is current`);
}
