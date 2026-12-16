// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The types an IFC import finds and makes (Importer.getType): a file with a type for each of its walls,
// as the test-data generator writes one (tools/make-big-ifc.mjs), is imported without sorting the
// project's types again for each type it makes (with thousands of types, that sorting would be most of
// the import's time). What it makes: a type for each wall named as the file names it, the same types
// taken again when the file is imported again, and new ones named apart ("Name (2)") when the types
// there no longer match.
// Run:  node plugins/io-ifc-import/tests/ifc_types.mjs
import { ROOT } from '../../../tests/harness.mjs';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { newProject } = await import('../../../src/plugin/model.js');
const { importIFC } = await import('../ifcImport.js');
const { writeIFC } = await import('../../../tools/make-big-ifc.mjs');

const require = createRequire(import.meta.url);
const W = require('../../../vendor/web-ifc/node/web-ifc-api-node.js');
const api = new W.IfcAPI();
api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', ROOT)), true);
await api.Init();

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const OUT = fileURLToPath(new URL('tests/out/', ROOT));
mkdirSync(OUT, { recursive: true });
const out = `${OUT}types-architecture.ifc`;
await writeIFC({ discipline: 'architecture', mb: 1, out, seed: 5 });
const bytes = new Uint8Array(readFileSync(out));
const doc = newProject({ clientId: 'ty0001', user: 'Types Test' }, { name: 'Types', levels: [] });

// how many times a list of the project's types is sorted while fn runs
async function sortsIn(fn) {
  const sort = Array.prototype.sort;
  let n = 0;
  Array.prototype.sort = function (...a) {
    if (this.length > 1 && this.every((x) => x && doc.c.types.get(x.id) === x)) n++;
    return sort.apply(this, a);
  };
  try { return { ret: await fn(), sorts: n }; } finally { Array.prototype.sort = sort; }
}

// ---------------------------------------------------------------- a type for each wall, without sorting for each
const template = new Set(doc.c.types.keys());
const wallTypes = () => [...doc.c.types.values()].filter((t) => t.cat === 'wall' && !template.has(t.id));
const { ret: res, sorts } = await sortsIn(() => importIFC(bytes, doc, { api, W }));
const made = res.created['type:wall'] || 0;
ok(made >= 40 && made === res.created.wall && wallTypes().length === made, `the file's ${made} walls take ${made} types of their own (${doc.c.types.size - template.size} types made in all)`);
ok(sorts <= 2, `making them, the import sorted the project's types ${sorts} time(s), not twice for each type it made`);
const walls = doc.byCat('wall').filter((w) => !template.has(w.typeId));
ok(walls.length === made && new Set(walls.map((w) => w.typeId)).size === made, 'each of those walls has its own type');
const names = wallTypes().map((t) => t.name);
ok(names.every((n) => /^\d+$/.test(n)), `each named as the file names it (${names.slice(0, 3).join(', ')}, ...)`);
const listed = doc.typesOf('wall').filter((t) => !template.has(t.id)).map((t) => Number(t.name));
ok(listed.every((n, i) => !i || listed[i - 1] < n), 'typesOf lists them by their numbers ("59" before "120")');

// ---------------------------------------------------------------- again: the same types are taken
{
  const { ret: again } = await sortsIn(() => importIFC(bytes, doc, { api, W }));
  ok(again.created.wall === made && !again.created['type:wall'] && wallTypes().length === made, `imported again, its ${again.created.wall} walls take the types made the first time`);
}

// ---------------------------------------------------------------- types that no longer match: new ones, named apart
{
  doc.run('Thicker', () => { for (const t of wallTypes()) doc.patch('types', t.id, { layers: t.layers.map((l) => ({ ...l, thk: l.thk + 7 })) }); });
  const { ret: third, sorts: sorts3 } = await sortsIn(() => importIFC(bytes, doc, { api, W }));
  const all = wallTypes().map((t) => t.name);
  ok(third.created['type:wall'] === made && names.every((n) => all.includes(`${n} (2)`)), `once their layers differ, a type is made again for each wall, named apart (${names[0]} (2), ...)`);
  ok(sorts3 <= 2, `and still without sorting for each (${sorts3})`);
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
