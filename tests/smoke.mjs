// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Headless smoke test: builds the in-app sample project and exercises regen, plan and
// section display lists, 3D parts, schedules and IFC export.   node tests/smoke.mjs
import './harness.mjs';

const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const { Regen } = await import('../src/geometry/regen.js');
const { buildPlan, sectionGeometry } = await import('../src/views/display.js');
const { buildSection } = await import('../plugins/views-sections/sectionView.js');
const { partsFor } = await import('../src/geometry/solids.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
const { scheduleRows } = await import('../plugins/schedules/scheduleView.js');

let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };
const t0 = performance.now();
const doc = buildSampleProject({ clientId: 'smoke1', user: 'Smoke' });
const regen = new Regen(doc);
console.log(`sample built in ${Math.round(performance.now() - t0)} ms: ${doc.c.elements.size} elements, ${doc.c.views.size} views`);

const counts = {};
for (const e of doc.elements()) {
  counts[e.cat] = (counts[e.cat] || 0) + 1;
  if (['level', 'grid', 'tag', 'dim', 'text', 'refplane'].includes(e.cat)) continue;
  let g;
  try { g = regen.get(e.id); } catch (err) { fail(`regen ${e.cat} ${e.id}: ${err.message}`); continue; }
  if (!g) { fail(`regen returned null for ${e.cat} ${e.id}`); continue; }
  try {
    const parts = partsFor(e, g, 'medium');
    for (const p of parts) for (const v of p.pos) if (!Number.isFinite(v)) { fail(`non-finite vertex in ${e.cat} ${e.id}`); break; }
  } catch (err) { fail(`parts ${e.cat} ${e.id}: ${err.stack}`); }
}
console.log('counts', JSON.stringify(counts));
for (const r of doc.byCat('room')) { const g = regen.get(r.id); console.log(`room ${r.number} ${r.name}: ${g.enclosed ? `${(g.area / 1e6).toFixed(2)} m2` : 'NOT ENCLOSED'}`); }

for (const v of doc.c.views.values()) {
  const t = performance.now();
  try {
    if (v.kind === 'plan') {
      const dl = buildPlan(doc, regen, v, {});
      if (!Number.isFinite(dl.bounds?.minX + dl.bounds?.maxY)) fail(`plan ${v.name} has non-finite bounds`);
      console.log(`plan ${v.sub} ${v.name}: ${dl.items.length} items, ${dl.snaps.pts.length} snap pts, ${Math.round(performance.now() - t)} ms`);
    } else if (v.kind === 'section') {
      const geo = sectionGeometry(doc, regen, v);
      const dl = buildSection(doc, regen, v, geo, {});
      console.log(`section ${v.name}: ${dl.items.length} items (${dl.items.filter((i) => i.t === 'shapes').length} caps), ${Math.round(performance.now() - t)} ms`);
    } else if (v.kind === 'schedule') {
      const r = scheduleRows(doc, regen, v);
      console.log(`schedule ${v.name}: ${r.rows.length} rows, ${r.columns.length} cols`);
    }
  } catch (err) { fail(`view ${v.kind} ${v.name}: ${err.stack}`); }
}
const s = performance.now();
const ifc = exportIFC(doc, regen, {});
console.log(`IFC ${(ifc.length / 1024).toFixed(0)} KB in ${Math.round(performance.now() - s)} ms`);
const st = regen.get(doc.byCat('stair')[0].id);
console.log(`stair: N=${st.N} R=${st.R.toFixed(1)} actual=${st.actualRisers} runs=${st.runs.map((r) => r.n).join('+')} landings=${st.landings.length}`);

// ---------------------------------------------------------------- a project saved with the old built-in names
{
  const { Doc } = await import('../src/model/doc.js');
  const { newProject } = await import('../src/model/template.js');
  const check = (c, msg) => { if (!c) fail(`migration: ${msg}`); };
  const fresh = newProject({ clientId: 'mig0', user: 'Smoke' });
  check(fresh.levels().map((l) => l.name).join() === 'Storey 1,Storey 2', 'a new project starts with Storey 1 and Storey 2');
  check(fresh.type('wt-gen200').family === 'Wall' && fresh.type('wt-cw2').family === 'Glazed Facade' && fresh.type('st-rcc').family === 'Concrete Stair', 'a new project has the new type names');
  check([...fresh.c.views.values()].some((v) => v.kind === '3d' && v.name === '3D View'), 'a new project\'s 3D view is "3D View"');
  const json = JSON.parse(JSON.stringify(fresh.toJSON())); // a copy: the document's own records are not to be changed
  const T = json.types;
  T['wt-gen200'].family = 'Basic Wall';
  T['wt-cw2'] = { ...T['wt-cw2'], family: 'Curtain Wall', name: 'Curtain Wall - 1200 x 3000' };
  T['fd-wall600'] = { ...T['fd-wall600'], family: 'Wall Foundation', name: 'Bearing Footing - 600 x 300' };
  T['fd-wall900'] = { ...T['fd-wall900'], family: 'Wall Foundation', name: 'Strip under the north wall' }; // renamed by the user
  T['sc-300x450'].family = 'Concrete-Rectangular-Column';
  T['mt-arial300'].family = 'Model Text';
  T['t-dup'] = { ...T['wt-cw2'], id: 't-dup', name: 'Curtain Wall - lobby' }; // a duplicate the user named
  T['t-lib'] = { id: 't-lib', cat: 'furniture', family: 'Curtain Wall', name: 'Type 1', familyId: 'f-lib', values: {} }; // a library object the user called that
  json.families = { 'f-lib': { id: 'f-lib', name: 'Curtain Wall', cat: 'furniture', category: 'Casework', params: [{ name: 'Finish', kind: 'material', group: 'Materials and Finishes' }, { name: 'Shelves', kind: 'num', group: 'Joinery' }], solids: [], types: [] } };
  json.materials['m-stud'].name = 'Metal Stud Layer';
  const v3 = Object.values(json.views).find((v) => v.kind === '3d');
  v3.name = '{3D}';
  json.views['v-mine'] = { ...v3, id: 'v-mine', name: 'Lobby {3D}' };
  const lv = Object.values(json.elements).filter((e) => e.cat === 'level');
  lv[0].name = 'Level 1'; lv[1].name = 'Level 2';
  const old = new Doc(JSON.parse(JSON.stringify(json)), { clientId: 'mig1', user: 'Smoke' });
  check(old.type('wt-gen200').family === 'Wall' && old.type('wt-cw2').family === 'Glazed Facade' && old.type('wt-cw2').name === 'Glazed Facade - 1200 x 3000', 'built-in wall types are renamed on open');
  check(old.type('fd-wall600').family === 'Strip Footing' && old.type('fd-wall600').name === '600 x 300mm', 'a built-in footing type is renamed on open');
  check(old.type('fd-wall900').family === 'Strip Footing' && old.type('fd-wall900').name === 'Strip under the north wall', 'a type name the user gave is kept (its object name follows)');
  check(old.type('sc-300x450').family === 'Concrete Column - Rectangular' && old.type('mt-arial300').family === '3D Text', 'column and 3D text object names are renamed');
  check(old.type('t-dup').family === 'Glazed Facade' && old.type('t-dup').name === 'Curtain Wall - lobby', 'a duplicated type keeps the name the user gave it');
  check(old.type('t-lib').family === 'Curtain Wall' && old.family('f-lib').name === 'Curtain Wall', 'a library object the user named keeps its name');
  check(old.family('f-lib').category === 'Built-in Furniture', 'a library object\'s old class label is renamed');
  check(old.family('f-lib').params.map((p) => p.group).join() === 'Materials,Joinery', 'its built-in property group is renamed, a group the user made is kept');
  check(old.mat('m-stud').name === 'Metal Studs', 'a built-in material is renamed');
  check(old.view(v3.id).name === '3D View' && old.view('v-mine').name === 'Lobby {3D}', 'the starting 3D view is renamed, a 3D view the user named is not');
  check(old.levels().map((l) => l.name).join() === 'Level 1,Level 2', 'storey names are the user\'s: kept');
  check(!old.dirty && old.undoStack.length === 0, 'opening it is not an edit');
}
const fs = await import('node:fs');
fs.mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('./out/sample_office.ifc', import.meta.url), ifc);
console.log(failures ? `${failures} FAILURES` : 'ALL OK');
process.exit(failures ? 1 : 0);
