// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Slabs, ceilings and shafts as a plugin: what it adds (the three classes with their properties,
// types and schedule columns, their geometry and parts, how they draw in plans and are written to
// IFC, their sketch kinds, Edit Shape and the commands; edge profiles along a slab's edges), what
// a project keeps when it is not loaded, and that loading it again brings it all back.
// node plugins/arch-slabs/tests/alone.mjs
import { requirers, dependants } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/kernel/commands.js');
const reg = await import('../../../src/kernel/api.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { INSTANCE, FIELD_DEFS, typeParams } = await import('../../../src/model/params.js');
const { CATS, TYPE_CATS } = await import('../../../src/model/categories.js');
const { SCHEDULE_FIELDS, scheduleView } = await import('../../../src/model/views.js');
const { newProject } = await import('../../../src/model/template.js');
const { partsFor, soupVolume } = await import('../../../src/geometry/solids.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { tagContent } = await import('../../../src/views/annotations.js');
const { SketchTool, sketchKindOf } = await import('../../../src/tools/sketch.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { setShapePoint } = await import('../shape.js');
const { edgeRef } = await import('../edgeProfile.js');
const { ensureEnvelopeKit } = await import('../../profiles/profiles.js');
const { SLAB_TYPES, CEILING_TYPES } = await import('../types.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'slabs1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.toolTypes = {};
app.commands = commands;
app.selection = new Set();
// what is said on the console while something is drawn (a geometry that fails says so there)
const noise = [];
const quiet = (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ')); try { return fn(); } finally { console.warn = warn; console.error = error; } };
const L1 = doc.levels()[0];
const plans = [...doc.c.views.values()].filter((v) => v.kind === 'plan' && v.levelId === L1.id);
const plan = plans.find((v) => v.sub === 'floor'), rcp = plans.find((v) => v.sub === 'ceiling');
// the interface as the tools ask for it: a plan of the first storey is the active view
app.ui = {
  toast() {}, closeMenus() {}, setTool(t) { app.tool = t; }, setSelection() {}, setPrompt() {}, refreshRibbon() {}, refreshOptions() {},
  toolType: (cat) => app.toolTypes[cat], activeView: { kind: 'plan', id: plan.id, view: plan, redraw() {} },
};
const built = (v = plan) => buildPlan(doc, regen, doc.view(v.id));
const items = (v = plan) => built(v).items;
const drawn = (cat, v = plan) => items(v).filter((it) => it.cat === cat).length;
const ifc = () => { const text = exportIFC(doc, regen, {}); const n = (re) => (text.match(re) || []).length; return { slabs: n(/^#\d+=IFCSLAB\(.*\.FLOOR\.\);$/gm), coverings: n(/^#\d+=IFCCOVERING\(/gm), roofs: n(/^#\d+=IFCROOF\(/gm), walls: n(/^#\d+=IFCWALL(STANDARDCASE)?\(/gm), edges: n(/^#\d+=IFCBUILDINGELEMENTPROXY\(.*'Edge Profile'/gm) }; };
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };

const CLASSES = ['floor', 'ceiling', 'shaft'];
const COMMANDS = ['floor', 'ceiling', 'shaft', 'sfloor', 'slabShape', 'slabShapeReset', 'edgeProfile', 'editEdgeProfile'];
const all = () => CLASSES.every((c) => CATS[c] && INSTANCE[c] && reg.regen.has(c) && reg.planElements.has(c) && reg.sketchKinds.has(c)) && reg.solids.has('floor') && reg.solids.has('ceiling')
  && TYPE_CATS.includes('floor') && TYPE_CATS.includes('ceiling') && reg.ifcExport.has('slabs') && reg.ifcImport.has('slabs') && !!SCHEDULE_FIELDS.floor && COMMANDS.every((id) => commands.get(id))
  && CATS.slabEdge && INSTANCE.slabEdge && TYPE_CATS.includes('slabEdge') && reg.regen.has('slabEdge') && reg.solids.has('slabEdge') && reg.planDisplay.has('slabEdge') && reg.ifcExport.has('slabEdges') && !!FIELD_DEFS.edgeAt && reg.editors.of('slabEdge').length === 1;
const none = () => ![...CLASSES, 'slabEdge'].some((c) => CATS[c] || INSTANCE[c] || reg.regen.has(c) || reg.planElements.has(c) || reg.sketchKinds.has(c) || reg.solids.has(c) || TYPE_CATS.includes(c))
  && !reg.ifcExport.has('slabs') && !reg.ifcImport.has('slabs') && !SCHEDULE_FIELDS.floor && !COMMANDS.some((id) => commands.get(id))
  && !reg.planDisplay.has('slabEdge') && !reg.ifcExport.has('slabEdges') && !FIELD_DEFS.edgeAt && !SCHEDULE_FIELDS.slabEdge && !reg.editors.of('slabEdge').length;

// ------------------------------------------------ with the plugin
const floors = doc.byCat('floor'), ceilings = doc.byCat('ceiling');
const fresh0 = newProject({ clientId: 'slabs2', user: 'Tester' });
let shaft, sketched, edge, recess;
{
  ok(all() && Object.keys(CATS).indexOf('floor') === 4 && Object.keys(CATS).indexOf('ceiling') > Object.keys(CATS).indexOf('roof') && TYPE_CATS.indexOf('floor') === 3,
    'the three classes are there, in their places in the list, with their geometry, parts, plan graphics, IFC pass, sketch kinds, columns and commands');
  ok(INSTANCE.floor.map((p) => p.key).slice(0, 8).join() === 'levelId,offset,roomBounding,structural,thickness,perimeter,area,volume' && INSTANCE.ceiling.map((p) => p.key).slice(0, 3).join() === 'levelId,offset,area'
    && INSTANCE.shaft.map((p) => p.key).slice(0, 4).join() === 'baseLevel,baseOffset,topLevel,topOffset', 'a slab, a ceiling and a shaft have their properties in their order');
  const types = [...fresh0.c.types.values()];
  const keys = (cat) => typeParams(types.find((t) => t.cat === cat), fresh0).map((p) => p.key).join();
  ok(keys('floor').startsWith('structure,thk,structural,typeMark') && keys('ceiling').startsWith('structure,thk,grid,typeMark') && keys('roof').startsWith('structure,thk,typeMark'),
    'a slab type has its build-up and whether it is structural, a ceiling type its grid; a roof type keeps its own');
  const runs = types.map((t) => t.cat).filter((c, i, a) => c !== a[i - 1]);
  // (the plugin's own types, from ../types.js, first of their class: an edition may add types of its own after them)
  const first = (cat, own) => types.filter((t) => t.cat === cat).slice(0, own.length).map((t) => t.id).join() === own.map((t) => t.id).join();
  ok(SLAB_TYPES.length === 5 && CEILING_TYPES.length === 2 && first('floor', SLAB_TYPES) && first('ceiling', CEILING_TYPES) && runs.slice(0, 4).join() === 'wall,floor,roof,ceiling'
    && fresh0.settings.defaults.floor === 'ft-rcc150' && fresh0.settings.defaults.ceiling === 'ct-gyp' && scheduleView(fresh0, 'floor', 'Slabs').totals === true,
  'a new project starts with five slab types after the wall types and two ceiling types after the roof types; a schedule of slabs starts with totals');
  // geometry, parts, the tag
  const f = floors[0], g = regen.get(f.id);
  const outline = Math.abs(f.boundary.reduce((s, p, i) => { const q = f.boundary[(i + 1) % f.boundary.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  ok(Math.abs(g.area - outline) < 1 && g.T === doc.type(f.typeId).layers.reduce((s, l) => s + l.thk, 0) && g.z1 === doc.elev(f.levelId) + (f.offset || 0) && partsFor(f, g).length === doc.type(f.typeId).layers.length && partsFor(f, g, 'coarse').length === 1,
    `a slab has its outline's area (${Math.round(g.area / 1e6)} m2), the thickness of its type's layers, and a part for each layer`);
  ok(tagContent(doc, regen, { cat: 'tag', hostId: f.id, viewId: plan.id }).lines[0] === doc.type(f.typeId).name, 'a slab\'s tag reads the name of its type');
  // a shaft cuts the slabs it passes through
  const c = [(g.bbox.minX + g.bbox.maxX) / 2, (g.bbox.minY + g.bbox.maxY) / 2];
  doc.run('Shaft', () => { shaft = doc.addEl({ cat: 'shaft', baseLevel: L1.id, baseOffset: -1000, topLevel: null, topOffset: 0, height: 9000, boundary: [[c[0], c[1]], [c[0] + 1000, c[1]], [c[0] + 1000, c[1] + 1000], [c[0], c[1] + 1000]] }); });
  ok(Math.abs(g.area - regen.get(f.id).area - 1e6) < 1 && regen.get(f.id).shapes[0].holes.length === 1 && drawn('shaft') === 3, 'a shaft cuts its hole in the slab, and is drawn in the plan as its outline, crossed');
  doc.run('Grow', () => doc.patch('elements', shaft.id, { boundary: [[c[0], c[1]], [c[0] + 2000, c[1]], [c[0] + 2000, c[1] + 1000], [c[0], c[1] + 1000]] }));
  ok(Math.abs(g.area - regen.get(f.id).area - 2e6) < 1, 'the slab follows the shaft when the shaft changes');
  doc.undo();
  // a shaped top
  doc.run('Shape', () => setShapePoint(doc, f.id, f.boundary[0], -40));
  const shaped = regen.get(f.id);
  ok(shaped.shape && Math.round(shaped.topAt(f.boundary[0]) - shaped.z1) === -40 && shaped.zMin < g.zMin && partsFor(f, shaped).every((p) => p.pos.length > 36), 'Edit Shape lowers the slab\'s top at a corner: its geometry and its parts follow');
  app.selection = new Set([f.id]);
  commands.run('slabShapeReset');
  app.selection = new Set();
  ok(!doc.el(f.id).spts && !regen.get(f.id).shape, 'Reset Shape makes it flat again');
  const here = floors.filter((f) => f.levelId === plan.levelId && !(f.offset < 0)), ids = new Set(items().map((it) => it.id)); // (the ground and the paving are below what a plan shows)
  ok(here.length && here.every((f) => ids.has(f.id)) && drawn('ceiling') === 0 && drawn('ceiling', rcp) > 0 && drawn('floor', rcp) === 0, 'a floor plan draws the slabs and not the ceilings; a ceiling plan the ceilings and not the slabs');
  const out = ifc();
  ok(out.slabs === floors.length && out.coverings === ceilings.length && out.roofs === 1, `the IFC file has the slabs (${out.slabs}) and the ceilings (${out.coverings}), before the roof`);
  // the sketch kinds: what the outline becomes, the settings on the tool, Edit
  const sk = new SketchTool('floor');
  sk.start();
  sk.floorOffset = 100;
  for (const [a, b] of [[[90000, 0], [94000, 0]], [[94000, 0], [94000, 3000]], [[94000, 3000], [90000, 3000]], [[90000, 3000], [90000, 0]]]) sk.lines.push({ a, b, slope: null });
  const n0 = doc.byCat('floor').length;
  sk.finishSketch();
  sketched = doc.byCat('floor').at(-1);
  ok(doc.byCat('floor').length === n0 + 1 && sketched.offset === 100 && sketched.typeId === doc.settings.defaults.floor && sketched.levelId === L1.id && sk.planeZ() === doc.elev(L1.id) + 100,
    'the Slab sketch makes a slab of the default type on the plan\'s storey, at the tool\'s Height Offset');
  const ed = new SketchTool(sketchKindOf(sketched), sketched.id);
  ed.start();
  ok(sketchKindOf(sketched) === 'floor' && sketchKindOf(ceilings[0]) === 'ceiling' && sketchKindOf(shaft) === 'shaft' && !['floor', 'ceiling', 'shaft'].includes(sketchKindOf(doc.byCat('roof')[0])) && ed.lines.length === 4 && ed.floorOffset === 100,
    'Edit finds the kind that edits a slab, a ceiling or a shaft, and loads its outline and settings');
  const ce = new SketchTool('ceiling'), sh = new SketchTool('shaft');
  ce.start(); sh.start();
  ok(ce.mode === 'room' && ce.ceilingHeight === 2700 && /room/.test(ce.prompt) && sh.mode === 'line' && sh.topLevel === doc.levelAbove(L1.id).id, 'a new ceiling starts by picking a room; a new shaft\'s top is the storey above');
  commands.run('sfloor');
  ok(app.tool?.kind === 'floor' && app.tool.structural === true && commands.get('floor').creates === 'floor' && commands.get('ceiling').creates === 'ceiling', 'Structural Slab starts the Slab sketch as structural; Slab and Ceiling say the class they make');
  app.tool = null;
  // edge profiles: a section swept along edges of the slab, from the kit a project loads when it first needs it
  ensureEnvelopeKit(doc);
  const slab = doc.el(sketched.id), v0 = regen.get(slab.id).area * regen.get(slab.id).T;
  doc.run('Edges', () => {
    edge = doc.addEl({ cat: 'slabEdge', typeId: 'ep-upstand', hostId: slab.id, edges: [edgeRef(slab, -1, 0), edgeRef(slab, -1, 1)] });
    recess = doc.addEl({ cat: 'slabEdge', typeId: 'ep-recess', hostId: slab.id, edges: [edgeRef(slab, -1, 2)] });
  });
  const eg = regen.get(edge.id);
  ok(Math.round(eg.length) === 7000 && eg.shape.name === 'Upstand 150 x 300mm' && partsFor(edge, eg).length >= 1 && Math.abs(eg.volume - eg.area * (7000 - 150)) < 1000 && eg.area === 150 * 300 && drawn('slabEdge') > 0,
    `an edge profile runs along the two edges picked (${Math.round(eg.length)} mm), mitred at the corner (its volume is its section's along them, less the mitre), and is drawn in the plan`);
  const cutVolume = partsFor(slab, regen.get(slab.id)).reduce((sum, p) => sum + Math.abs(soupVolume(p.pos)), 0);
  ok(regen.get(recess.id).cut && regen.get(slab.id).cuts?.length === 1 && partsFor(recess, regen.get(recess.id)).length === 0 && v0 - cutVolume > 1e7 && v0 - cutVolume < 3e7,
    `a recess is cut out of its slab (${Math.round((v0 - cutVolume) / 1e6)} litres less), and has no parts of its own`);
  ok(typeParams(doc.type('ep-upstand'), doc).map((p) => p.key).slice(0, 4).join() === 'profile,at,cut,mat' && INSTANCE.slabEdge.map((p) => p.key).slice(0, 4).join() === 'host,level,at,hOff' && FIELD_DEFS.edgeSection.get(edge, { doc, regen }) === 'Upstand 150 x 300mm'
    && SCHEDULE_FIELDS.slabEdge.includes('edgeAt'), 'an edge profile has its properties, its type its settings, and a schedule of them its columns');
  const was = regen.get(edge.id).sweeps?.[0]?.path?.[0]?.join() ?? JSON.stringify(regen.get(edge.id).bbox);
  doc.run('Move', () => doc.patch('elements', slab.id, { boundary: slab.boundary.map((p) => [p[0] + 500, p[1]]) }));
  ok((regen.get(edge.id).sweeps?.[0]?.path?.[0]?.join() ?? JSON.stringify(regen.get(edge.id).bbox)) !== was && Math.round(regen.get(edge.id).length) === 7000, 'an edge profile follows its slab when the slab moves');
  doc.undo();
  app.selection = new Set([edge.id]);
  const handled = reg.editors.of('slabEdge')[0](edge, { view: app.ui.activeView });
  ok(handled === true && app.tool?.name === 'edgeProfile' && app.tool.editId === edge.id, 'Edit on an edge profile picks its edges again');
  app.tool = null; app.selection = new Set();
}
const floorItems = drawn('floor'), shaftItems = drawn('shaft'), edgeItems = drawn('slabEdge'), ceilingItems = drawn('ceiling', rcp), wallItems = drawn('wall'), roofItems = drawn('roof');
const rest = items().length - floorItems - shaftItems - edgeItems, snaps0 = built().snaps.pts.length, ifc0 = ifc();
ok(ifc0.edges === 1, 'the IFC file has the edge profile as a proxy; the recess is in its slab\'s body');

// ------------------------------------------------ without it
let refused = '';
try { await plugins.deactivate('arch-slabs'); } catch (err) { refused = err.message; }
const NEED = requirers('arch-slabs');
ok(/required by/.test(refused) && NEED.every((id) => refused.includes(id)) && all(), `it cannot be unloaded while plugins that require it are loaded (${refused})`);
const BACK = dependants('arch-slabs');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
await plugins.deactivate('arch-slabs');
regen.reset();
{
  ok(none() && reg.planElements.has('roof') && reg.sketchKinds.has('roof'), 'without the plugin: no such classes, none of what it brought; roofs are still drawn and sketched');
  ok(project() === kept && doc.byCat('floor').length === floors.length + 1 && doc.byCat('ceiling').length === ceilings.length && doc.el(shaft.id) && doc.byCat('slabEdge').length === 2 && doc.type('ep-upstand'),
    'the project is untouched: its slabs, ceilings, shafts and edge profiles are kept, with their types');
  ok(new Doc(JSON.parse(JSON.stringify(doc.toJSON()))).byCat('floor').length === floors.length + 1, 'and they are saved and opened with it');
  let threw = '', left = [], leftRcp = [];
  try { left = quiet(items); leftRcp = quiet(() => items(rcp)); } catch (err) { threw = err.message; }
  ok(!threw && !noise.length && !left.some((it) => CLASSES.includes(it.cat) || it.cat === 'slabEdge') && !leftRcp.some((it) => CLASSES.includes(it.cat)) && left.filter((it) => it.cat === 'wall').length === wallItems && left.filter((it) => it.cat === 'roof').length === roofItems && left.length === rest,
    `the plans draw everything else as before, without slabs, ceilings, shafts and edge profiles, and nothing throws or fails${threw || noise.length ? ` (${threw} ${noise[0] || ''})` : ''}`);
  let now = null, ifcThrew = '';
  try { now = quiet(ifc); } catch (err) { ifcThrew = err.message; }
  ok(!ifcThrew && !noise.length && now.slabs === 0 && now.coverings === 0 && now.edges === 0 && now.roofs === ifc0.roofs && now.walls === ifc0.walls, `the IFC file is written with the walls and the roof, without slabs, ceilings and edge profiles${ifcThrew ? ` (${ifcThrew})` : ''}`);
  const fresh = newProject({ clientId: 'slabs3', user: 'Tester' });
  ok(![...fresh.c.types.values()].some((t) => t.cat === 'floor' || t.cat === 'ceiling') && fresh.c.types.size === fresh0.c.types.size - [...fresh0.c.types.values()].filter((t) => t.cat === 'floor' || t.cat === 'ceiling').length && fresh.settings.defaults.floor === undefined && fresh.settings.defaults.roof === 'rt-rcc',
    'a new project has its other types, and no slab or ceiling types');
  ok(sketchKindOf(sketched) === null && typeParams(doc.type(floors[0].typeId), doc).length > 0, 'nothing edits a slab\'s outline; its type still shows the settings every type has');
}

// ------------------------------------------------ and back
await plugins.activate(['arch-slabs', ...BACK]);
regen.reset();
const back = ifc();
ok(all() && drawn('floor') === floorItems && drawn('shaft') === shaftItems && drawn('slabEdge') === edgeItems && drawn('ceiling', rcp) === ceilingItems && items().length === rest + floorItems + shaftItems + edgeItems && built().snaps.pts.length === snaps0
  && back.slabs === ifc0.slabs && back.coverings === ifc0.coverings && back.edges === ifc0.edges && Object.keys(CATS).indexOf('floor') === 4 && regen.get(sketched.id).cuts?.length === 1,
'loaded again, it is all back: the plans draw what they drew, and the IFC file has the slabs, ceilings and edge profiles');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
