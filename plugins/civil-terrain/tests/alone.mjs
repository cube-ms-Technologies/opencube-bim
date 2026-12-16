// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Terrain on its own: what civil-terrain does when none of the other civil plugins is loaded, and
// what becomes of the elements of their classes in a project then.
// node plugins/civil-terrain/tests/alone.mjs
import { dependants } from '../../../tests/harness.mjs';

const { plugins } = await import('../../../src/kernel/plugins.js');
const { categories, planKinds, sketchKinds } = await import('../../../src/kernel/api.js');
const { commands } = await import('../../../src/kernel/commands.js');
const { newProject } = await import('../../../src/model/template.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { app } = await import('../../../src/ctx.js');
const { ensureCivil, civilTypes, civilMaterials } = await import('../catalog.js');
const { sitePlanner } = await import('../tools.js');
const { terrainRegions } = await import('../terrain.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t = 1) => a != null && Math.abs(a - b) <= t;
const OTHERS = dependants('civil-terrain'); // (the plugins that require it, last activated first)
const CLASSES = ['pad', 'road', 'kerb', 'manhole', 'sewer', 'pile', 'pier'];
const civil = () => categories.keys().filter((c) => categories.get(c).civil).sort().join(',');
// (an edition without the other civil classes, the open one, is terrain alone from the start: what needs
// them is checked where they are)
const EVERY = CLASSES.every((c) => categories.get(c));
// (the plugins that bring the pad, the sewer structure and the pile, where the edition has them)
const WRITERS = EVERY ? ['pad', 'manhole', 'pile'].map((c) => categories.get(c).plugin) : [];
if (!EVERY) console.log('(this edition has terrain alone: the checks with every civil plugin are left out)');

// a project made with every civil plugin: terrain on a slope, a pad, a road, drainage, a pile
const full = newProject({ clientId: 'aln001', user: 'Test' });
app.doc = full;
const pts = [];
for (let x = -60000; x <= 60000; x += 10000) for (let y = -60000; y <= 60000; y += 10000) pts.push([x, y, 0.05 * x]);
const ids = {};
full.run('site', () => {
  ensureCivil(full);
  const lv = full.levels()[0].id;
  ids.topo = full.addEl({ cat: 'topo', typeId: 'topo-earth', levelId: lv, points: pts }).id;
  ids.pad = full.addEl({ cat: 'pad', levelId: lv, offset: 500, boundary: [[-20000, -20000], [0, -20000], [0, 0], [-20000, 0]] }).id;
  ids.mh = full.addEl({ cat: 'manhole', typeId: 'mh-1200', p: [30000, 30000], levelId: lv, depth: 2000, mark: 'MH-1' }).id;
  ids.pile = full.addEl({ cat: 'pile', typeId: 'pl-bored600', p: [40000, -40000], rot: 0, levelId: lv, offset: -1500, length: 12000 }).id;
});
if (EVERY) {
  const regen = new Regen(full);
  ok(civil() === 'kerb,manhole,pad,pier,pile,road,sewer,topo' && planKinds.has('site') && regen.get(ids.topo).regions.length === 1 && terrainRegions.all().length === 2 && !!sitePlanner.now,
    'with every civil plugin: eight classes, the site plan, a terrain graded to its pad');
}
const saved = JSON.parse(JSON.stringify(full.toJSON()));

// ------------------------------------------------ terrain alone
for (const id of OTHERS) await plugins.deactivate(id);
{
  ok(civil() === 'topo' && !planKinds.has('site') && terrainRegions.all().length === 0 && !sitePlanner.now && !sketchKinds.has('pad') && !sketchKinds.has('road') && sketchKinds.has('topo'),
    'terrain alone: one civil class, no site plan, nothing that grades a terrain');
  ok(['toposolid', 'flatSite', 'topoPoints', 'importPoints'].every((c) => commands.get(c)) && ['gradedRegion', 'cutFill', 'road', 'kerb', 'manhole', 'sewer', 'pile', 'pileCap', 'pier', 'sitePlan'].every((c) => !commands.get(c)),
    'its commands are the terrain\'s: Terrain, Terrain from Sketch, Edit Points, Import Survey Points');
  ok(civilTypes().map((t) => t.id).join() === 'topo-earth' && civilMaterials().map((m) => m.id).join() === 'm-grass', 'a project gets the terrain type and its material, and no more');

  // a new project: a terrain is made, drawn, cut, exported
  const doc = newProject({ clientId: 'aln002', user: 'Test' });
  app.doc = doc;
  let topo;
  doc.run('terrain', () => { ensureCivil(doc); topo = doc.addEl({ cat: 'topo', typeId: 'topo-earth', levelId: doc.levels()[0].id, points: pts }); });
  const regen = new Regen(doc);
  app.regen = regen;
  const g = regen.get(topo.id);
  ok(g?.tin.tris.length > 200 && g.contours.length > 5 && near(regen.groundZ(12345, -6789), 0.05 * 12345) && partsFor(topo, g, 'medium').length > 0, `a terrain: ${g?.tin.tris.length} triangles, ${g?.contours.length} contour levels, the ground under a point, a solid body`);
  const view = [...doc.c.views.values()].find((v) => v.kind === 'plan');
  const items = buildPlan(doc, regen, view).items;
  let ifc = '';
  try { ifc = exportIFC(doc, regen, {}); } catch (e) { ifc = `ERROR ${e.message}`; }
  ok(items.some((it) => it.cat === 'topo') && /IFCGEOGRAPHICELEMENT/.test(ifc), 'it draws in plans and is written to IFC');

  // the project made with every plugin, opened here: the terrain works, the rest is kept untouched
  const here = new Doc(JSON.parse(JSON.stringify(saved)));
  app.doc = here;
  const r2 = new Regen(here);
  app.regen = r2;
  const g2 = r2.get(ids.topo);
  ok(g2?.tin.tris.length > 200 && g2.regions.length === 0, 'a project with other civil work: its terrain is there, as the ground was before grading');
  const kept = CLASSES.filter((c) => saved.elements && Object.values(saved.elements).some((e) => e.cat === c));
  let threw = '';
  const plan = [...here.c.views.values()].find((v) => v.kind === 'plan');
  let drawn = [];
  try { drawn = buildPlan(here, r2, plan).items; exportIFC(here, r2, {}); for (const id of [ids.pad, ids.mh, ids.pile]) r2.get(id); } catch (e) { threw = e.message; }
  ok(!threw && kept.join() === 'pad,manhole,pile' && [ids.pad, ids.mh, ids.pile].every((id) => JSON.stringify(here.el(id)) === JSON.stringify(saved.elements[id])) && !drawn.some((it) => kept.includes(it.cat)),
    `the pad, the sewer structure and the pile stay in the project unchanged; nothing draws them and nothing fails${threw ? ` (${threw})` : ''}`);
  const again = JSON.parse(JSON.stringify(here.toJSON()));
  ok([ids.pad, ids.mh, ids.pile].every((id) => JSON.stringify(again.elements[id]) === JSON.stringify(saved.elements[id])) && WRITERS.every((id) => again.meta.plugins.by[id] && JSON.stringify(again.meta.plugins.by[id]) === JSON.stringify(saved.meta.plugins.by[id])),
    `saved again, they are as they were${EVERY ? ', and the project still says which plugins wrote them' : ''}`);
}

// ------------------------------------------------ and back
if (EVERY) {
  await plugins.activate(OTHERS);
  const here = new Doc(JSON.parse(JSON.stringify(saved)));
  const regen = new Regen(here);
  ok(civil() === 'kerb,manhole,pad,pier,pile,road,sewer,topo' && planKinds.has('site') && regen.get(ids.topo).regions.length === 1 && regen.get(ids.mh)?.rim != null && regen.get(ids.pile)?.z0 != null,
    'with the plugins loaded again the terrain is graded to its pad, and the structure and the pile have their geometry');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
