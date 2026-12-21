// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Terrain on its own: what civil-terrain does when none of the other civil plugins is loaded, and
// what becomes of the elements of their classes in a project then.
// node plugins/civil-terrain/tests/alone.mjs
import { dependants } from '../../../tests/harness.mjs';

const { plugins } = await import('../../../src/kernel/plugins.js');
const { categories, params, planKinds, sketchKinds } = await import('../../../src/kernel/api.js');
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
const civil = () => categories.keys().filter((c) => categories.get(c).civil).sort().join(',');
// (the classes of the plugins that require terrain, where an edition has them: the open edition has none;
// the edition that has them checks what they do with it)
const THEIRS = categories.keys().filter((c) => OTHERS.includes(categories.get(c).plugin));
if (THEIRS.length) console.log(`(this edition has ${THEIRS.length} classes that need terrain: they are unloaded first)`);
// stand-ins for the elements of a plugin this edition does not have: classes no plugin here registers
const FOREIGN = ['testPlatform', 'testChamber', 'testPost'];

// a project made somewhere with more plugins: terrain on a slope, and three elements of classes not here
const full = newProject({ clientId: 'aln001', user: 'Test' });
app.doc = full;
const pts = [];
for (let x = -60000; x <= 60000; x += 10000) for (let y = -60000; y <= 60000; y += 10000) pts.push([x, y, 0.05 * x]);
const ids = {};
full.run('site', () => {
  ensureCivil(full);
  const lv = full.levels()[0].id;
  ids.topo = full.addEl({ cat: 'topo', typeId: 'topo-earth', levelId: lv, points: pts, noGrading: true }).id;
  ids.a = full.addEl({ cat: FOREIGN[0], levelId: lv, offset: 500, boundary: [[-20000, -20000], [0, -20000], [0, 0], [-20000, 0]] }).id;
  ids.b = full.addEl({ cat: FOREIGN[1], typeId: 'test-chamber', p: [30000, 30000], levelId: lv, depth: 2000, mark: 'C-1' }).id;
  ids.c = full.addEl({ cat: FOREIGN[2], typeId: 'test-post', p: [40000, -40000], rot: 0, levelId: lv, offset: -1500, length: 12000 }).id;
});
const saved = JSON.parse(JSON.stringify(full.toJSON()));

// ------------------------------------------------ terrain alone
for (const id of OTHERS) await plugins.deactivate(id);
{
  ok(civil() === 'topo' && !planKinds.has('site') && terrainRegions.all().length === 0 && !sitePlanner.now && THEIRS.every((c) => !sketchKinds.has(c)) && sketchKinds.has('topo'),
    'terrain alone: one civil class, no site plan, nothing that grades a terrain');
  const civilCommands = commands.all().filter((c) => String(c.path || '').startsWith('Site & Civil'));
  ok(commands.all().filter((c) => c.plugin === 'civil-terrain').map((c) => c.id).sort().join() === 'flatSite,importPoints,topoPoints,toposolid'
    && civilCommands.every((c) => c.plugin === 'civil-terrain') && !commands.all().some((c) => OTHERS.includes(c.plugin)),
    'its commands are the terrain\'s: Terrain, Terrain from Sketch, Edit Points, Import Survey Points, and no other is on Site & Civil');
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
  // Properties: what is worked out from grading shows once a plugin brings what grades a terrain, and not before
  const GRADED = ['grading', 'gradedBy', 'cut', 'fill', 'net'];
  const rows = () => params.get('topo').instance.filter((p) => !p.when || p.when(topo, { doc, regen })).map((p) => p.key);
  const plain = rows();
  const undo = terrainRegions.add({ order: 10, of: () => [] });
  const more = rows();
  undo();
  ok(!GRADED.some((k) => plain.includes(k)) && ['levelId', 'npts', 'minRL', 'maxRL', 'mark'].every((k) => plain.includes(k)) && GRADED.every((k) => more.includes(k)) && rows().join() === plain.join(),
    `its Properties show no grading, cut or fill while nothing grades a terrain (${plain.join(', ')}), and show them where a plugin does`);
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
  const kept = FOREIGN.filter((c) => saved.elements && Object.values(saved.elements).some((e) => e.cat === c));
  let threw = '';
  const plan = [...here.c.views.values()].find((v) => v.kind === 'plan');
  let drawn = [];
  try { drawn = buildPlan(here, r2, plan).items; exportIFC(here, r2, {}); for (const id of [ids.a, ids.b, ids.c]) r2.get(id); } catch (e) { threw = e.message; }
  ok(!threw && kept.join() === FOREIGN.join() && [ids.a, ids.b, ids.c].every((id) => JSON.stringify(here.el(id)) === JSON.stringify(saved.elements[id])) && !drawn.some((it) => kept.includes(it.cat)),
    `elements of classes this edition does not have stay in the project unchanged; nothing draws them and nothing fails${threw ? ` (${threw})` : ''}`);
  const again = JSON.parse(JSON.stringify(here.toJSON()));
  ok([ids.topo, ids.a, ids.b, ids.c].every((id) => JSON.stringify(again.elements[id]) === JSON.stringify(saved.elements[id])), 'saved again, they are as they were, and so is the terrain, with the grading it was told not to take');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
