// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A schedule's Function column (src/model/params.js FIELD_DEFS.function) shows what Properties shows for
// the type: a wall type with no function of its own is Exterior there, a ramp type's Interior, and so in
// the column, where it was blank; a type's own function is shown as it is.
// Run:  node tests/schedule_function.mjs
import './harness.mjs';

const { FIELD_DEFS, typeParams } = await import('../src/model/params.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const doc = newProject({ clientId: 'sfun01', user: 'Tester' });
const c = { doc, regen: new Regen(doc) };
for (const cat of ['wall', 'ramp']) {
  const t0 = doc.typesOf(cat).find((t) => !t.curtain);
  if (!t0) { console.log(`(no ${cat} types in this edition)`); continue; }
  let t;
  doc.run('Type', () => { const { function: _f, id: _id, ...rest } = t0; t = doc.add('types', { ...rest, name: `${t0.name} - no function` }); }); // (as one made elsewhere may be)
  const shown = typeParams(t, doc).find((p) => p.key === 'function')?.get(t, c);
  const column = FIELD_DEFS.function.get({ id: 'x', cat, typeId: t.id }, c);
  ok(shown && column === shown, `a ${cat} type with no function: the column shows what Properties does ("${column}", "${shown}")`);
  ok(FIELD_DEFS.function.get({ id: 'y', cat, typeId: t0.id }, c) === t0.function, `one with its own shows it ("${t0.function}")`);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
