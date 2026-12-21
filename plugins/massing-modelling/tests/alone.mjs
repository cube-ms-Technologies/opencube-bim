// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Massing on its own: what massing-modelling does when none of the plugins that require it is loaded, and
// what becomes of the elements of their classes in a project then.
// node plugins/massing-modelling/tests/alone.mjs
import { dependants } from '../../../tests/harness.mjs';

const { plugins } = await import('../../../src/kernel/plugins.js');
const { categories, params, sketchKinds } = await import('../../../src/kernel/api.js');
const { commands } = await import('../../../src/kernel/commands.js');
const { newProject } = await import('../../../src/model/template.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { app } = await import('../../../src/ctx.js');
const { ensureMassing, massingMaterials } = await import('../catalog.js');
const { settingsTabs } = await import('../settings.js');
const { applyAction } = await import('../assist.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
// (the plugins that require it, last activated first: what requires the others goes first)
const OTHERS = dependants('massing-modelling');
// (their classes, where an edition has them: the open edition has none; the edition that has them checks what they
// do with them)
const THEIRS = categories.keys().filter((c) => OTHERS.includes(categories.get(c).plugin));
if (THEIRS.length) console.log(`(this edition has ${THEIRS.length} classes that need massing: they are unloaded first)`);
// stand-ins for the elements of a plugin this edition does not have: classes no plugin here registers
const FOREIGN = ['testPlot', 'testNeighbour'];
const massing = () => categories.keys().filter((c) => categories.get(c).massing).sort().join(',');
const tabs = () => settingsTabs.all().sort((a, b) => a.order - b.order).map((t) => t.id).join(',');

// a project made somewhere with more plugins: a mass, and two elements of classes not here
const full = newProject({ clientId: 'mal001', user: 'Test' });
app.doc = full;
const ids = {};
full.run('massing', () => {
  ensureMassing(full);
  const lv = full.levels()[0].id;
  ids.a = full.addEl({ cat: FOREIGN[0], role: 'limit', levelId: lv, name: 'Plot', boundary: [[0, 0], [120000, 0], [120000, 90000], [0, 90000]], ratio: 2.5, maxHeight: 45000 }).id;
  ids.mass = full.addEl({ cat: 'mass', levelId: lv, name: 'Tower', gen: { type: 'tower', c: [60000, 45000], L: 24000, W: 24000 }, floors: 14, fn: 'residential', structure: 'timber', wwr: 0.3 }).id;
  ids.b = full.addEl({ cat: FOREIGN[1], kind: 'building', levelId: lv, boundary: [[-40000, 0], [-20000, 0], [-20000, 15000], [-40000, 15000]], height: 18000 }).id;
});
const saved = JSON.parse(JSON.stringify(full.toJSON()));

// ------------------------------------------------ modelling alone
for (const id of OTHERS) await plugins.deactivate(id);
{
  ok(massing() === 'mass' && sketchKinds.has('mass') && sketchKinds.has('lineMass') && THEIRS.every((c) => !sketchKinds.has(c)), 'modelling alone: one class, the sketches of masses');
  ok(commands.all().filter((c) => c.plugin === 'massing-modelling').map((c) => c.id).sort().join() === 'building,editStack,lineBuilding,mass,massSettings'
    && !commands.all().some((c) => OTHERS.includes(c.plugin)),
    'its commands are Mass, Line Building, Building, Floor Stack and Massing Settings, and those of the plugins that require it are gone');
  ok(tabs() === 'location,functions' && massingMaterials.all().flatMap((m) => m.materials).map((m) => m.id).join() === 'm-mass-roof', 'Massing Settings has the tabs of the location and the functions, and a project gets the material of a mass\'s roof, and no more');

  const keys = params.get('mass').instance.map((p) => p.key);
  ok(!keys.includes('structure') && !keys.includes('wwr') && ['levelId', 'typology', 'floorsTotal', 'roof', 'gfa', 'name'].every((k) => keys.includes(k)),
    `a mass's Properties ask for nothing that no plugin here uses (${keys.length} properties)`);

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
  const step = () => doc.undoStack.at(-1).name;
  const plain = step();
  applyAction(doc, { mass: 'Block', param: 'floors', number: 9, label: 'One More Floor' });
  ok(plain === 'Massing Suggestion' && step() === 'One More Floor', `its undo step has the name it is given, or says what it is ("${plain}")`);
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
  try { drawn = buildPlan(here, r2, plan).items; exportIFC(here, r2, {}); r2.get(ids.a); r2.get(ids.b); } catch (e) { threw = e.message; }
  ok(!threw && r2.get(ids.mass)?.floors.length === 14 && drawn.some((it) => it.cat === 'mass') && !drawn.some((it) => FOREIGN.includes(it.cat))
    && [ids.a, ids.b].every((id) => JSON.stringify(here.el(id)) === JSON.stringify(saved.elements[id])),
    `a project with elements of classes this edition does not have: its mass is there; they stay unchanged, are not drawn, and nothing fails${threw ? ` (${threw})` : ''}`);
  const again = JSON.parse(JSON.stringify(here.toJSON()));
  ok([ids.mass, ids.a, ids.b].every((id) => JSON.stringify(again.elements[id]) === JSON.stringify(saved.elements[id])),
    'saved again, they are as they were, and so is the mass, with the structure and the share of windows it was given');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
