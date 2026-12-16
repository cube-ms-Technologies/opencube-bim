// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Massing on its own: what massing-modelling does when none of the other massing plugins is loaded,
// and what becomes of sites and context in a project then.
// node plugins/massing-modelling/tests/alone.mjs
import { dependants } from '../../../tests/harness.mjs';

const { plugins } = await import('../../../src/kernel/plugins.js');
const { categories, sketchKinds } = await import('../../../src/kernel/api.js');
const { commands } = await import('../../../src/kernel/commands.js');
const { newProject } = await import('../../../src/model/template.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { app } = await import('../../../src/ctx.js');
const { ensureMassing, massingMaterials } = await import('../catalog.js');
const { settingsTabs, settingsRows } = await import('../settings.js');
const { applyAction } = await import('../assist.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
// (the plugins that require it, last activated first: what requires the others goes first)
const OTHERS = dependants('massing-modelling');
const massing = () => categories.keys().filter((c) => categories.get(c).massing).sort().join(',');
const tabs = () => settingsTabs.all().sort((a, b) => a.order - b.order).map((t) => t.id).join(',');
// (an edition without the other massing classes, the open one, has modelling alone from the start: what
// needs them is checked where they are)
const EVERY = ['site', 'context'].every((c) => categories.get(c));
// (the plugins that bring the site and the context, where the edition has them)
const WRITERS = EVERY ? ['site', 'context'].map((c) => categories.get(c).plugin) : [];
if (!EVERY) console.log('(this edition has modelling alone: the checks with every massing plugin are left out)');
const rowsOf = (tab) => settingsRows.all().filter((r) => r.tab === tab).length;

// a project made with every massing plugin: a site with its zoning, a mass, a context building
const full = newProject({ clientId: 'mal001', user: 'Test' });
app.doc = full;
const ids = {};
full.run('massing', () => {
  ensureMassing(full);
  const lv = full.levels()[0].id;
  ids.site = full.addEl({ cat: 'site', role: 'limit', levelId: lv, name: 'Plot', boundary: [[0, 0], [120000, 0], [120000, 90000], [0, 90000]], far: 2.5, maxHeight: 45000, setback: 6000 }).id;
  ids.mass = full.addEl({ cat: 'mass', levelId: lv, name: 'Tower', gen: { type: 'tower', c: [60000, 45000], L: 24000, W: 24000 }, floors: 14, fn: 'residential' }).id;
  ids.ctx = full.addEl({ cat: 'context', kind: 'building', levelId: lv, boundary: [[-40000, 0], [-20000, 0], [-20000, 15000], [-40000, 15000]], height: 18000, source: 'drawn' }).id;
});
if (EVERY) {
  const regen = new Regen(full);
  ok(massing() === 'context,mass,site' && tabs() === 'location,energy,functions,units' && rowsOf('location') === 4 && regen.get(ids.site)?.buildable?.length === 1 && regen.get(ids.ctx)?.kind === 'building',
    'with every massing plugin: three classes, four tabs of settings, a site with its buildable area, a context building');
}
const saved = JSON.parse(JSON.stringify(full.toJSON()));

// ------------------------------------------------ modelling alone
for (const id of OTHERS) await plugins.deactivate(id);
{
  ok(massing() === 'mass' && sketchKinds.has('mass') && sketchKinds.has('lineMass') && !sketchKinds.has('site') && !sketchKinds.has('ctxBuilding'), 'modelling alone: one class, the sketches of masses');
  ok(['mass', 'lineBuilding', 'building', 'editStack', 'massSettings'].every((c) => commands.get(c))
    && ['siteLimit', 'siteZone', 'parkingZone', 'zoning', 'metricsPanel', 'massSchedule', 'exportMetrics', 'importContext', 'ctxBuilding', 'tree', 'explore', 'saveProposal', 'proposals', 'compareProposals', 'buildingFromMass', 'aiBrief', 'aiReview', 'aiAsk'].every((c) => !commands.get(c)),
    'its commands are Mass, Line Building, Building, Floor Stack and Massing Settings');
  ok(tabs() === 'location,functions' && massingMaterials.all().flatMap((m) => m.materials).map((m) => m.id).join() === 'm-mass-roof', 'Massing Settings has no Units & Metrics tab, and a project gets no site or context materials');

  // a new project: a mass is made, changed, drawn and exported
  const doc = newProject({ clientId: 'mal002', user: 'Test' });
  app.doc = doc;
  let mass;
  doc.run('mass', () => { ensureMassing(doc); mass = doc.addEl({ cat: 'mass', levelId: doc.levels()[0].id, name: 'Block', gen: { type: 'box', c: [0, 0], L: 30000, W: 15000 }, stack: [{ fn: 'retail', n: 1, h: 4500 }, { fn: 'office', n: 5, h: 3600 }] }); });
  const regen = new Regen(doc);
  app.regen = regen;
  doc.bus.on('change', (e) => regen.invalidate(e.changes));
  const g = regen.get(mass.id);
  ok(g?.floors.length === 6 && Math.round(g.gfa / 1e6) === 2700 && partsFor(mass, g, 'medium').length > 0, `a mass: ${g?.floors.length} floors, ${Math.round((g?.gfa || 0) / 1e6)} m² gross`);
  ok(applyAction(doc, { mass: 'Block', param: 'floors', number: 8 }) === mass.id && regen.get(mass.id).floors.length === 8, 'a change to its floors is applied');
  const view = [...doc.c.views.values()].find((v) => v.kind === 'plan');
  let ifc = '';
  try { ifc = exportIFC(doc, regen, {}); } catch (e) { ifc = `ERROR ${e.message}`; }
  ok(buildPlan(doc, regen, view).items.some((it) => it.cat === 'mass') && /'Mass'/.test(ifc) && !/^ERROR/.test(ifc), 'it draws in plans and is written to IFC');

  // the project made with every plugin, opened here
  const here = new Doc(JSON.parse(JSON.stringify(saved)));
  app.doc = here;
  const r2 = new Regen(here);
  app.regen = r2;
  let threw = '', drawn = [];
  const plan = [...here.c.views.values()].find((v) => v.kind === 'plan');
  try { drawn = buildPlan(here, r2, plan).items; exportIFC(here, r2, {}); r2.get(ids.site); r2.get(ids.ctx); } catch (e) { threw = e.message; }
  ok(!threw && r2.get(ids.mass)?.floors.length === 14 && drawn.some((it) => it.cat === 'mass') && !drawn.some((it) => it.cat === 'site' || it.cat === 'context')
    && [ids.site, ids.ctx].every((id) => JSON.stringify(here.el(id)) === JSON.stringify(saved.elements[id])),
    `a project with a site and context: its mass is there; the site and the context building stay unchanged, are not drawn, and nothing fails${threw ? ` (${threw})` : ''}`);
  const again = JSON.parse(JSON.stringify(here.toJSON()));
  ok([ids.site, ids.ctx].every((id) => JSON.stringify(again.elements[id]) === JSON.stringify(saved.elements[id])) && WRITERS.every((id) => again.meta.plugins.by[id] && JSON.stringify(again.meta.plugins.by[id]) === JSON.stringify(saved.meta.plugins.by[id])),
    `saved again, they are as they were${EVERY ? ', and the project still says which plugins wrote them' : ''}`);
}

// ------------------------------------------------ and back
if (EVERY) {
  await plugins.activate(OTHERS);
  const here = new Doc(JSON.parse(JSON.stringify(saved)));
  const regen = new Regen(here);
  ok(massing() === 'context,mass,site' && tabs() === 'location,energy,functions,units' && regen.get(ids.site)?.buildable?.length === 1 && regen.get(ids.ctx)?.kind === 'building' && commands.get('explore') && commands.get('zoning'),
    'with the plugins loaded again the site and the context have their geometry, and the commands are back');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
