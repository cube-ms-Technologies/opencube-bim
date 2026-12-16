// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Roofs as a plugin: what it adds (the class with its properties, types and schedule columns, the
// geometry and parts of a roof by outline, by profile and on faces, how it draws in plans and is
// written to IFC, the sketch kind, the tools' commands, Edit, how a roof by profile moves), what a
// project keeps when it is not loaded, and that loading it again brings it all back.
// node plugins/arch-roofs/tests/alone.mjs
import { requirers, dependants } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/kernel/commands.js');
const reg = await import('../../../src/kernel/api.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { INSTANCE, FIELD_DEFS, typeParams } = await import('../../../src/model/params.js');
const { CATS, TYPE_CATS } = await import('../../../src/model/categories.js');
const { SCHEDULE_FIELDS } = await import('../../../src/model/views.js');
const { newProject } = await import('../../../src/model/template.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { moveElements, mirrorElements } = await import('../../../src/model/ops.js');
const { SketchTool, sketchKindOf } = await import('../../../src/tools/sketch.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { ROOF_TYPES } = await import('../types.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'roofs1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.toolTypes = {};
app.selection = new Set();
// what is said on the console while something is drawn (a geometry that fails says so there)
const noise = [];
const quiet = (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ')); try { return fn(); } finally { console.warn = warn; console.error = error; } };
const levels = doc.levels(), L1 = levels[0];
const plans = [...doc.c.views.values()].filter((v) => v.kind === 'plan' && v.sub === 'floor');
const plan = plans.find((v) => v.levelId === L1.id);
// the interface as the tools ask for it: a plan of the first storey is the active view; commands that run are noted
const ran = [];
app.commands = { run: (id) => { ran.push(id); } };
app.ui = {
  toast() {}, closeMenus() {}, setTool(t) { app.tool = t; }, setSelection(ids) { app.selection = new Set(ids); }, setPrompt() {}, refreshRibbon() {}, refreshOptions() {},
  toolType: (cat) => app.toolTypes[cat], activeView: { kind: 'plan', id: plan.id, view: plan, redraw() {} },
};
const items = (v) => buildPlan(doc, regen, doc.view(v.id)).items;
const all3 = () => plans.flatMap((v) => items(v));
const drawn = (cat) => all3().filter((it) => it.cat === cat).length;
const ifc = () => { const text = exportIFC(doc, regen, {}); const n = (re) => (text.match(re) || []).length; return { roofs: n(/^#\d+=IFCROOF\(/gm), bodies: n(/^#\d+=IFCSLAB\(.*\.ROOF\.\);$/gm), slabs: n(/^#\d+=IFCSLAB\(.*\.FLOOR\.\);$/gm), walls: n(/^#\d+=IFCWALL(STANDARDCASE)?\(/gm) }; };
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };

const COMMANDS = ['roof', 'roofProfile', 'roofFace', 'editRoofProfile', 'editRoofFaces'];
// (how a roof moves, turns and mirrors: the plugin's own way, and an edition's plugins may add theirs)
const T0 = reg.transforms.of('roof').length;
const all = () => CATS.roof && INSTANCE.roof && TYPE_CATS.includes('roof') && reg.regen.has('roof') && reg.solids.has('roof') && reg.planElements.has('roof') && reg.sketchKinds.has('roof') && reg.ifcExport.has('roofs')
  && !!SCHEDULE_FIELDS.roof && !!FIELD_DEFS.roofForm && !!FIELD_DEFS.slopeArea && COMMANDS.every((id) => commands.get(id)) && reg.editors.of('roof').length === 1 && reg.transforms.of('roof').length === T0;
const none = () => !CATS.roof && !INSTANCE.roof && !TYPE_CATS.includes('roof') && !reg.regen.has('roof') && !reg.solids.has('roof') && !reg.planElements.has('roof') && !reg.sketchKinds.has('roof') && !reg.ifcExport.has('roofs')
  && !SCHEDULE_FIELDS.roof && !FIELD_DEFS.roofForm && !FIELD_DEFS.slopeArea && !COMMANDS.some((id) => commands.get(id)) && !reg.editors.of('roof').length && reg.transforms.of('roof').length === T0 - 1;

// ------------------------------------------------ with the plugin
const roofs = doc.byCat('roof');
const fresh0 = newProject({ clientId: 'roofs2', user: 'Tester' });
let gable, byProfile;
{
  ok(all() && Object.keys(CATS).indexOf('roof') === Object.keys(CATS).indexOf('floor') + 1 && TYPE_CATS.indexOf('roof') > TYPE_CATS.indexOf('floor') && TYPE_CATS.indexOf('roof') < TYPE_CATS.indexOf('ceiling'),
    'the class is there, after slabs in the list, with its geometry, parts, plan graphics, IFC pass, sketch kind, columns, commands, Edit and its way of moving');
  ok(INSTANCE.roof.map((p) => p.key).slice(0, 6).join() === 'levelId,baseOffset,roomBounding,slopeAll,thickness,area' && INSTANCE.roof.findIndex((p) => p.key === 'roofForm') > INSTANCE.roof.findIndex((p) => p.key === 'comments')
    && INSTANCE.roof.some((p) => p.key === 'depth1') && INSTANCE.roof.some((p) => p.key === 'faceHost'), 'a roof has its properties in their order, then what roofs by profile and on a face add');
  const types = [...fresh0.c.types.values()];
  const runs = types.map((t) => t.cat).filter((c, i, a) => c !== a[i - 1]);
  // (the plugin's own types, from ../types.js, first of their class: an edition may add roof types of its own after them)
  ok(ROOF_TYPES.length === 3 && types.filter((t) => t.cat === 'roof').slice(0, 3).map((t) => t.id).join() === ROOF_TYPES.map((t) => t.id).join() && runs.slice(0, 4).join() === 'wall,floor,roof,ceiling' && fresh0.settings.defaults.roof === 'rt-rcc'
    && typeParams(types.find((t) => t.cat === 'roof'), fresh0).map((p) => p.key).slice(0, 3).join() === 'structure,thk,typeMark', 'a new project starts with three roof types between the slab and the ceiling types; a roof type has its build-up');
  // the sample's roof, and a gable sketched with the Roof tool
  const g0 = regen.get(roofs[0].id);
  ok(roofs.length === 1 && g0.faces.length >= 1 && g0.area > 0 && g0.T === doc.type(roofs[0].typeId).layers.reduce((s, l) => s + l.thk, 0) && partsFor(roofs[0], g0).length === 2,
    `the sample's roof has its faces (${g0.faces.length}), the thickness of its type's layers, and two parts: its top and its body`);
  const sk = new SketchTool('roof');
  sk.start();
  sk.roofOffset = 200;
  const q = [[90000, 0], [98000, 0], [98000, 6000], [90000, 6000]];
  q.forEach((a, i) => { sk.lines.push({ a, b: q[(i + 1) % 4], slope: i % 2 === 0 ? 30 : null }); });
  ok(sk.definesSlope === true && sk.overhang === 600 && sk.planeZ() === doc.elev(L1.id) + 200 && sk.options().some((o) => /Base Offset/.test(o.label || o.text || '')), 'the Roof sketch: its lines define a slope, Pick Walls has an overhang, and its base offset is the height sketched at');
  sk.finishSketch();
  gable = doc.byCat('roof').at(-1);
  const g = regen.get(gable.id);
  const ridge = Math.tan((30 * Math.PI) / 180) * 3000;
  ok(doc.byCat('roof').length === 2 && gable.baseOffset === 200 && gable.slopes.join() === '30,,30,' && gable.typeId === doc.settings.defaults.roof && g.faces.length === 2 && Math.abs(g.z1 - g.z0 - g.T / Math.cos(Math.PI / 6) - ridge) < 1
    && Math.abs(g.bottomAt([94000, 3000]) - g.z0 - ridge) < 1 && g.topAt([94000, 1000]) > g.bottomAt([94000, 1000]) + g.T && FIELD_DEFS.roofForm.get(gable) === 'Roof by Outline',
  `two edges that slope at 30 degrees make a gable: two faces meeting at a ridge ${Math.round(ridge)} mm up (its top as thick as the type square to the slope), with its underside and top at any point`);
  const ed = new SketchTool(sketchKindOf(gable), gable.id);
  ed.start();
  ok(sketchKindOf(gable) === 'roof' && ed.lines.length === 4 && ed.lines.map((l) => l.slope).join() === '30,,30,' && ed.roofOffset === 200 && reg.editors.of('roof')[0](gable, { view: app.ui.activeView }) === false,
    'Edit on a roof by outline opens its sketch, with its slopes and base offset');
  // a roof by profile: a line in a section, extruded
  doc.run('Profile', () => { byProfile = doc.addEl({ cat: 'roof', form: 'profile', typeId: 'rt-rcc', levelId: L1.id, baseOffset: 0, a: [110000, 0], d: [1, 0], pts: [[0, 0], [4000, 2000], [8000, 0]], depth0: 0, depth1: 6000 }); });
  const gp = regen.get(byProfile.id);
  ok(gp.faces.length === 2 && Math.round(gp.area / 1e6) === 48 && gp.slopeArea > gp.area && partsFor(byProfile, gp).length >= 1 && FIELD_DEFS.roofForm.get(byProfile) === 'Roof by Profile' && sketchKindOf(byProfile) === null,
    `a roof by profile is its line extruded: two faces over ${Math.round(gp.area / 1e6)} m2 of plan, a larger area on the slope, its parts made with it`);
  ran.length = 0;
  ok(reg.editors.of('roof')[0](byProfile, { view: app.ui.activeView }) === true && ran.join() === 'editRoofProfile' && [...app.selection].join() === byProfile.id, 'Edit on a roof by profile selects it and opens its profile');
  app.selection = new Set();
  doc.run('Move', () => moveElements([byProfile.id], [1000, 500]));
  const moved = doc.el(byProfile.id);
  doc.run('Mirror', () => mirrorElements([byProfile.id], [0, 0], [0, 1000], false)); // (the roof itself, not a copy)
  const mirrored = doc.el(byProfile.id);
  ok(moved.a.join() === '111000,500' && moved.d.join() === '1,0' && Math.round(mirrored.a[0]) === -111000 && Math.round(mirrored.d[0]) === -1 && mirrored.depth0 === -6000 && mirrored.depth1 === 0,
    'a roof by profile moves by its line, and a mirror turns the line and the side it runs to');
  doc.undo(); doc.undo();
  ok(doc.el(byProfile.id).a.join() === '110000,0', '(both undone)');
  const out = ifc();
  ok(out.roofs === 3 && out.bodies === 3 && drawn('roof') > 0, `the IFC file has the three roofs, each with its body; plans draw them (${drawn('roof')} items)`);
}
const roofItems = drawn('roof'), rest = all3().length - roofItems, wallItems = drawn('wall'), floorItems = drawn('floor'), ifc0 = ifc();

// ------------------------------------------------ without it
let refused = '';
try { await plugins.deactivate('arch-roofs'); } catch (err) { refused = err.message; }
const NEED = requirers('arch-roofs');
ok(/required by/.test(refused) && NEED.every((id) => refused.includes(id)) && all(), `it cannot be unloaded while plugins that require it are loaded (${refused})`);
const BACK = dependants('arch-roofs');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
await plugins.deactivate('arch-roofs');
regen.reset();
{
  ok(none() && reg.planElements.has('floor') && reg.sketchKinds.has('floor'), 'without the plugin: no such class, none of what it brought; slabs are still drawn and sketched');
  ok(project() === kept && doc.byCat('roof').length === 3, 'the project is untouched: its roofs are kept');
  ok(new Doc(JSON.parse(JSON.stringify(doc.toJSON()))).byCat('roof').length === 3, 'and they are saved and opened with it');
  let threw = '', left = [];
  try { left = quiet(all3); } catch (err) { threw = err.message; }
  ok(!threw && !noise.length && !left.some((it) => it.cat === 'roof') && left.filter((it) => it.cat === 'wall').length === wallItems && left.filter((it) => it.cat === 'floor').length === floorItems && left.length === rest,
    `the plans draw everything else as before, without roofs, and nothing throws or fails${threw || noise.length ? ` (${threw} ${noise[0] || ''})` : ''}`);
  let now = null, ifcThrew = '';
  try { now = quiet(ifc); } catch (err) { ifcThrew = err.message; }
  ok(!ifcThrew && !noise.length && now.roofs === 0 && now.bodies === 0 && now.slabs === ifc0.slabs && now.walls === ifc0.walls, `the IFC file is written with the walls and the slabs, without roofs${ifcThrew ? ` (${ifcThrew})` : ''}`);
  const fresh = newProject({ clientId: 'roofs3', user: 'Tester' });
  ok(![...fresh.c.types.values()].some((t) => t.cat === 'roof') && fresh.c.types.size === fresh0.c.types.size - [...fresh0.c.types.values()].filter((t) => t.cat === 'roof').length && fresh.settings.defaults.roof === undefined && fresh.settings.defaults.floor === 'ft-rcc150',
    'a new project has its other types, and no roof types');
  let moveThrew = '';
  try { doc.run('Move', () => moveElements([gable.id], [100, 0])); doc.undo(); } catch (err) { moveThrew = err.message; }
  ok(!moveThrew && sketchKindOf(gable) === null, `a roof can still be moved; nothing edits its outline${moveThrew ? ` (${moveThrew})` : ''}`);
}

// ------------------------------------------------ and back
await plugins.activate(['arch-roofs', ...BACK]);
regen.reset();
const back = ifc();
ok(all() && drawn('roof') === roofItems && all3().length === rest + roofItems && back.roofs === ifc0.roofs && back.bodies === ifc0.bodies && regen.get(gable.id).faces.length === 2 && Object.keys(CATS).indexOf('roof') === Object.keys(CATS).indexOf('floor') + 1,
  'loaded again, it is all back: the plans draw what they drew, and the IFC file has the roofs');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
