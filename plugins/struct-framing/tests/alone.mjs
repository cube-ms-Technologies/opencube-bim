// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Structural framing as a plugin: what it adds (columns, pillars, beams and braces, and Beam
// Layouts: the classes, their plan and IFC passes, what follows an edit to a layout), what a
// project keeps when it is not loaded, and that loading it again brings it all back.
// node plugins/struct-framing/tests/alone.mjs
import { requirers, dependants } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/kernel/commands.js');
const reg = await import('../../../src/kernel/api.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { INSTANCE } = await import('../../../src/model/params.js');
const { CATS } = await import('../../../src/model/categories.js');
const { settleEdit } = await import('../../../src/model/settle.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { addLayout, layoutMembers } = await import('../beamLayout.js');
const { BeamLayoutTool } = await import('../beamLayoutTool.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'sframe1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
doc.settle = (tx) => settleEdit(doc, regen, tx); // (as the shell does: what follows an edit, inside it)
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool(t) { app.tool = t; }, setSelection() {}, setPrompt() {}, refreshRibbon() {}, refreshOptions() {} };
app.selection = new Set();
const noise = [];
const quiet = (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ')); try { return fn(); } finally { console.warn = warn; console.error = error; } };
const [, L2] = doc.levels();
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L2.id);
const built = () => buildPlan(doc, regen, doc.view(plan.id));
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };

const CLASSES = ['column', 'acolumn', 'beam', 'beamLayout'];
const COMMANDS = ['acolumn', 'column', 'beam', 'brace', 'beamLayout', 'removeBeamLayout', 'selectBeamLayout'];
const PASSES = ['columns', 'framing', 'beamLayouts'];
const all = () => CLASSES.every((c) => CATS[c] && INSTANCE[c]) && COMMANDS.every((id) => commands.get(id)) && PASSES.every((k) => reg.planDisplay.has(k))
  && reg.ifcExport.has('framing') && reg.ifcExport.has('beamLayouts') && reg.ifcImport.has('columns') && reg.ifcImport.has('beams') && reg.editors.of('beamLayout').length === 1;
const none = () => !CLASSES.some((c) => CATS[c] || INSTANCE[c]) && !COMMANDS.some((id) => commands.get(id)) && !PASSES.some((k) => reg.planDisplay.has(k))
  && !reg.ifcExport.has('framing') && !reg.ifcExport.has('beamLayouts') && !reg.ifcImport.has('columns') && !reg.ifcImport.has('beams') && reg.editors.of('beamLayout').length === 0;
const steps0 = reg.settlers.all().length;
const mine = (items) => items.filter((it) => CLASSES.includes(it.cat) || CLASSES.includes(doc.el(it.id)?.cat)).length;

// ------------------------------------------------ with the plugin
let layout;
const ys = () => layoutMembers(doc, layout).map((b) => Math.round(b.a[1]));
{
  const cols = doc.byCat('column').length, beams = doc.byCat('beam').length;
  ok(all() && cols > 0 && beams > 0 && Object.keys(CATS).indexOf('beam') < Object.keys(CATS).indexOf('beamLayout'), `the four classes are there, with their commands and passes (the sample has ${cols} columns and ${beams} beams)`);
  ok(built().items.some((it) => it.cat === 'column') && /IFCCOLUMN\(/.test(exportIFC(doc, regen, {})), 'columns are drawn in a plan and written to IFC');
  // a Beam Layout: beams in a boundary by a spacing rule
  doc.run('Beam Layout', () => { layout = addLayout(doc, { levelId: L2.id, boundary: [[30000, 0], [39000, 0], [39000, 6000], [30000, 6000]], dirEdge: 0, rule: 'fixed', spacing: 1500, just: 'start' }); });
  const made = layoutMembers(doc, layout);
  ok(made.length === 3 && ys().join() === '1500,3000,4500' && made.every((b) => b.levelId === L2.id && b.hostId === layout), `a layout makes its beams: at ${ys()} across its boundary`);
  const row = INSTANCE.beam.find((p) => p.key === 'layoutOf');
  ok(INSTANCE.beam.map((p) => p.key).indexOf('layoutOf') > INSTANCE.beam.map((p) => p.key).indexOf('keynote') && row.get(made[0], { doc }) !== 'None' && row.get(doc.byCat('beam').find((b) => !b.hostId), { doc }) === 'None',
    'a beam says which Beam Layout made it, after its own properties');
  ok(built().items.some((it) => it.id === layout) && regen.get(layout)?.frame && INSTANCE.beamLayout.some((p) => p.key === 'rule'), 'the layout has its geometry and properties, and draws its outline and direction in the plan of its storey');
  // what follows an edit: a layout that changed lays its beams out again, inside that edit
  doc.run('Change Property', () => doc.setEl(layout, { spacing: 2000 }));
  ok(ys().join() === '2000,4000' && doc.undo() === 'Change Property' && ys().join() === '1500,3000,4500', 'changing its spacing lays the beams out again, and one Undo takes back both');
  const ifc = exportIFC(doc, regen, {});
  ok(/IFCELEMENTASSEMBLY\([^;]*\.BEAM_GRID\./.test(ifc) && ifc.includes('openCUBE_BeamLayout'), 'IFC: the layout is an assembly of its beams');
  // Edit on a layout starts its tool
  app.tool = null;
  const took = reg.editors.of('beamLayout')[0](doc.el(layout), { view: { kind: 'plan' } }), inSection = reg.editors.of('beamLayout')[0](doc.el(layout), { view: { kind: 'section' } });
  ok(took === true && app.tool instanceof BeamLayoutTool && inSection === false && commands.get('beamLayout').keys.includes('BY'), 'Edit on a layout in a plan starts the Beam Layout tool on it (not in a section); Beam Layout is BY');
  app.tool = null;
}
const p0 = built();
const drawn = mine(p0.items), rest = p0.items.length - drawn;
const counted = CLASSES.map((c) => doc.byCat(c).length).join();

// ------------------------------------------------ without it
let refused = '';
try { await plugins.deactivate('struct-framing'); } catch (err) { refused = err.message; }
const NEED = requirers('struct-framing');
ok(/required by/.test(refused) && NEED.every((id) => refused.includes(id)) && all(), `it cannot be unloaded while plugins that require it are loaded (${refused})`);
// (the plugins that require it, and those that require them, last activated first)
const BACK = dependants('struct-framing');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
await plugins.deactivate('struct-framing');
regen.reset();
{
  ok(none() && reg.settlers.all().length === steps0 - 1 && CATS.wall, 'without the plugin: no such classes, commands or passes, and nothing of it follows an edit');
  ok(project() === kept && CLASSES.map((c) => doc.byCat(c).length).join() === counted && doc.el(layout), 'the project is untouched: its columns, beams and the layout are kept');
  ok(new Doc(JSON.parse(JSON.stringify(doc.toJSON()))).byCat('beam').filter((b) => b.hostId === layout).length === 3, 'and they are saved and opened with it');
  let threw = '', left = null, ifc = '';
  try { left = quiet(built); ifc = quiet(() => exportIFC(doc, regen, {})); } catch (err) { threw = err.message; }
  ok(!threw && !noise.length && mine(left.items) === 0 && left.items.length === rest && !/IFCCOLUMN\(|IFCBEAM\(|BEAM_GRID/.test(ifc) && /IFCWALL/.test(ifc),
    `plans and IFC are made of everything else as before, without them, and nothing throws or fails${threw || noise.length ? ` (${threw} ${noise[0] || ''})` : ''}`);
  doc.run('Change Property', () => doc.setEl(layout, { spacing: 2000 }));
  ok(ys().join() === '1500,3000,4500', 'a change to the layout is kept, and its beams stay as they are');
  doc.undo();
}

// ------------------------------------------------ and back
await plugins.activate(['struct-framing', ...BACK]);
regen.reset();
const p1 = built();
ok(all() && reg.settlers.all().length === steps0 && mine(p1.items) === drawn && p1.items.length === p0.items.length && p1.items.map((x) => x.id).join() === p0.items.map((x) => x.id).join(),
  'loaded again, it is all back: the plan draws what it drew, in the same order');
doc.run('Change Property', () => doc.setEl(layout, { spacing: 2000 }));
ok(ys().join() === '2000,4000', 'and a layout lays its beams out again when it changes');

// ------------------------------------------------ a project saved before a layout was its beams' host
{
  const old = JSON.parse(JSON.stringify(doc.toJSON()));
  for (const el of Object.values(old.elements)) if (el.cat === 'beam' && el.hostId === layout) { el.layoutId = el.hostId; delete el.hostId; }
  const before = Object.values(old.elements).filter((el) => el.layoutId === layout).length;
  const newer = plugins.opening(old, { 'struct-framing': { schema: 1 } });
  const after = Object.values(old.elements);
  ok(before === 2 && newer.size === 0 && after.filter((el) => el.cat === 'beam' && el.hostId === layout).length === 2 && !after.some((el) => 'layoutId' in el),
    'a project saved before is brought up to date when it is opened: a beam\'s layout is its host');
}

// ------------------------------------------------ a steel type whose sizes a damaged file left out
{
  const { profileOf, beamProfile } = await import('../geom.js');
  const finite = (pts) => pts.length > 2 && pts.flat().every(Number.isFinite);
  const sizeless = ['I', 'C', 'L'].map((shape) => ({ shape }));
  ok(sizeless.every((t) => finite(profileOf(regen, t).outer) && finite(beamProfile(regen, t).outer)),
    'a steel type without its sizes is built as a small section of its shape, not as points that are not numbers');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
