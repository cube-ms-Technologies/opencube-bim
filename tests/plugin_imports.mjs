// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What this repository's plugins import besides the plugin API: node tests/plugin_imports.mjs
//
// docs/PLUGINS.md (What a plugin imports) says a plugin imports src/plugin.js, src/plugin/*.js,
// src/plugin-api/, another plugin's public.js and four helpers of src/core/, and names a core module in
// a `declare module` only to add to the record fields (src/model/fields.js) or to the app
// (src/ctx.js). The plugins kept here do not all keep to that yet: they also import the core's own
// modules and other plugins' own files. tests/plugin-imports.json holds how many such imports each
// plugin has: in its files (every import, export-from, dynamic import and type-only import, and a
// `declare module` of any other core module), and in its tests, counted apart. This test fails when
// one has more: a name a plugin needs goes into the plugin API instead (docs/PLUGINS.md says how).
// When the counts come down, write them so they stay down:
//
//   node tests/plugin_imports.mjs --write
//
// A plugin that is not in the file may have none.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASE = path.join(ROOT, 'tests', 'plugin-imports.json');
const API = /^src\/(plugin\.js|plugin\/|plugin-api\/|core\/(geom|vec3|clip|units)\.js$)/;
const IMPORT = /(?:^|[\s;])(?:import|export)\s[^'";]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s+['"]([^'"]+)['"]|^\s*declare\s+module\s+['"]([^'"]+)['"]/gm;
// the core modules a plugin adds to with `declare module`, as the guide says: the record fields and the app
const DECLARED = new Set(['src/model/fields.js', 'src/ctx.js']);
const KINDS = ['core', 'otherPlugins', 'tests'];

/** For each plugin: imports of the core's own modules and of other plugins' own files, and those of its tests. */
export function count() {
  const out = {};
  for (const id of fs.readdirSync(path.join(ROOT, 'plugins')).sort()) {
    const dir = path.join(ROOT, 'plugins', id);
    if (!fs.statSync(dir).isDirectory()) continue;
    const c = { core: 0, otherPlugins: 0, tests: 0 };
    const walk = (d, inTests) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { walk(p, inTests || e.name === 'tests'); continue; }
        if (!/\.(ts|js|mjs)$/.test(e.name) || e.name.endsWith('.d.ts')) continue;
        for (const m of fs.readFileSync(p, 'utf8').matchAll(IMPORT)) {
          const spec = m[1] || m[2] || m[3] || m[4];
          if (!spec.startsWith('.')) continue;
          const rel = path.relative(ROOT, path.resolve(path.dirname(p), spec)).split(path.sep).join('/').replace(/\.ts$/, '.js');
          let off = false;
          if (rel.startsWith('src/')) off = m[4] ? !DECLARED.has(rel) : !API.test(rel);
          else if (rel.startsWith('plugins/')) { const [, other, file] = rel.split('/'); off = other !== id && file !== 'public.js'; }
          if (!off) continue;
          if (inTests) c.tests++;
          else if (rel.startsWith('src/')) c.core++;
          else c.otherPlugins++;
        }
      }
    };
    walk(dir, false);
    if (KINDS.some((k) => c[k])) out[id] = c;
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const now = count();
  if (process.argv.includes('--write')) {
    fs.writeFileSync(BASE, `${JSON.stringify(now, null, 2)}\n`);
    console.log(`wrote ${path.relative(ROOT, BASE)}`);
    process.exit(0);
  }
  const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
  const more = [], fewer = [];
  for (const id of new Set([...Object.keys(now), ...Object.keys(base)])) {
    for (const k of KINDS) {
      const n = now[id]?.[k] || 0, b = base[id]?.[k] || 0;
      if (n > b) more.push(`${id} ${k} ${b} -> ${n}`);
      else if (n < b) fewer.push(`${id} ${k} ${b} -> ${n}`);
    }
  }
  const sum = (o, k) => Object.values(o).reduce((s, c) => s + (c[k] || 0), 0);
  console.log(`${Object.keys(now).length} plugins import ${sum(now, 'core')} times from the core's own modules and ${sum(now, 'otherPlugins')} times from other plugins' own files, and their tests ${sum(now, 'tests')} times`);
  console.log(`${more.length ? 'FAIL' : 'PASS'} no plugin imports more of them than tests/plugin-imports.json allows${more.length ? `: ${more.join(', ')} (offer the name in the plugin API instead)` : ''}`);
  console.log(`${fewer.length ? 'FAIL' : 'PASS'} tests/plugin-imports.json is current${fewer.length ? `: ${fewer.join(', ')} (node tests/plugin_imports.mjs --write)` : ''}`);
  if (more.length || fewer.length) process.exit(1);
  console.log('ALL PASS');
}
