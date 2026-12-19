// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The classes the core names that no plugin here brings: node tests/kernel_classes.mjs
//
// The core asks a class's definition what to do with its elements rather than naming classes
// (docs/PLUGINS.md). It still names some: in comparisons (el.cat === 'x'), lists of classes
// (['x', 'y'].includes(el.cat), and a new Set([...]) of names two of which are classes), the
// cases of a switch on a class (case 'x':) and doc.byCat('x'). A class the core registers itself
// (src/model/categories.js, BUILTIN_CATS) or that a plugin of the open edition registers is one a
// contributor can read; any other is a class of an edition whose plugins are not here, and code
// that names it cannot be understood from this repository.
//
// tests/kernel-classes.json holds how many places in src/ name each such class, and this fails when
// one is named in more places, or a class not in it is named: what the core does for a class goes
// on the class's definition, through the points of docs/PLUGINS.md. When the counts come down:
//
//   node tests/kernel_classes.mjs --write
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './harness.mjs';
import { OVERLAY, owner } from '../tools/overlay.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASE = path.join(ROOT, 'tests', 'kernel-classes.json');
const { CATS } = await import('../src/model/categories.js');
// names the core compares a class with that are not classes: a view's crop region, drawn as one
const NOT_CLASSES = new Set(['crop']);

// (with an overlay, its plugins' classes are loaded too, but they are not this repository's)
const theirs = (c) => !!OVERLAY && !!CATS[c].plugin && owner(`plugins/${CATS[c].plugin}`) === OVERLAY;
const known = new Set(Object.keys(CATS).filter((c) => !theirs(c)));
const named = {}; // id -> the places that name it, as file:line
const add = (id, where) => { if (!known.has(id) && !NOT_CLASSES.has(id)) { named[id] ||= []; named[id].push(where); } };
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (!/\.ts$/.test(e.name) || e.name.endsWith('.d.ts')) continue;
    const rel = path.relative(ROOT, p).split(path.sep).join('/');
    let onCat = false; // in a switch on a class
    fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
      const at = `${rel}:${i + 1}`;
      if (/^\s*(\/\/|\*)/.test(line)) return;
      const sw = line.match(/\bswitch\s*\(([^)]*)\)/);
      if (sw) onCat = /\bcat\b/.test(sw[1]);
      if (onCat) for (const m of line.matchAll(/\bcase\s+'([A-Za-z]\w*)'\s*:/g)) add(m[1], at);
      // a set of names two of which are classes is a set of classes
      for (const m of line.matchAll(/new Set\(\[((?:\s*'[A-Za-z]\w*'\s*,)+\s*'[A-Za-z]\w*'\s*,?\s*)\]/g)) {
        const names = [...m[1].matchAll(/'([A-Za-z]\w*)'/g)].map((q) => q[1]);
        if (names.filter((n) => known.has(n)).length >= 2) for (const n of names) add(n, at);
      }
      for (const m of line.matchAll(/(?<!typeof\s[\w.?]*)\bcat\s*[!=]==?\s*'([A-Za-z]\w*)'/g)) add(m[1], at);
      for (const m of line.matchAll(/'([A-Za-z]\w*)'\s*[!=]==?\s*[\w.?]*\bcat\b/g)) add(m[1], at);
      for (const m of line.matchAll(/\[([^\]]*)\]\.includes\(\s*[\w.?]*\bcat\b/g)) if (/^\s*'[A-Za-z]\w*'(?:(?:\s*,\s*|\s+)'[A-Za-z]\w*')*\s*(?:,\s*)?$/.test(m[1])) for (const q of m[1].matchAll(/'([A-Za-z]\w*)'/g)) add(q[1], at);
      for (const m of line.matchAll(/\bbyCat\(\s*'([A-Za-z]\w*)'/g)) add(m[1], at);
    });
  }
};
walk(path.join(ROOT, 'src'));
const now = Object.fromEntries(Object.entries(named).sort(([a], [b]) => a.localeCompare(b)).map(([id, w]) => [id, w.length]));

if (process.argv.includes('--write')) {
  fs.writeFileSync(BASE, `${JSON.stringify(now, null, 2)}\n`);
  console.log(`wrote ${path.relative(ROOT, BASE)}`);
  process.exit(0);
}
const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
const more = Object.keys(now).filter((id) => now[id] > (base[id] || 0)).map((id) => `${id} ${base[id] || 0} -> ${now[id]} (${named[id].slice(0, 3).join(', ')})`);
const fewer = Object.keys(base).filter((id) => (now[id] || 0) < base[id]).map((id) => `${id} ${base[id]} -> ${now[id] || 0}`);
console.log(`src/ names ${Object.keys(now).length} classes no plugin here brings, in ${Object.values(now).reduce((s, n) => s + n, 0)} places: ${Object.keys(now).join(', ')}`);
console.log(`${more.length ? 'FAIL' : 'PASS'} none is named in more places than tests/kernel-classes.json allows${more.length ? `: ${more.join('; ')}` : ''}`);
console.log(`${fewer.length ? 'FAIL' : 'PASS'} tests/kernel-classes.json is current${fewer.length ? `: ${fewer.join(', ')} (node tests/kernel_classes.mjs --write)` : ''}`);
if (more.length || fewer.length) process.exit(1);
console.log('ALL PASS');
