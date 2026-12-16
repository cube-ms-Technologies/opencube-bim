// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Datums as a plugin: what it adds (grids, reference lines and 3D lines as classes, with their
// plan and section graphics and IFC; the Storey tool and storeys in sections; the working plane
// of views), what a project keeps when it is not loaded, and that loading it again brings it all
// back.
// node plugins/datums/tests/alone.mjs
import { requirers, dependants } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/kernel/commands.js');
const reg = await import('../../../src/kernel/api.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { INSTANCE, viewParams } = await import('../../../src/model/params.js');
const { CATS } = await import('../../../src/model/categories.js');
const { newProject } = await import('../../../src/model/template.js');
const { buildPlan, sectionGeometry } = await import('../../../src/views/display.js');
const { buildSection } = await import('../../views-sections/sectionView.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { GridTool, LevelTool } = await import('../tools.js');
const { setWorkPlane } = await import('../workPlane.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'datum1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.selection = new Set();
// what is said on the console while something is drawn (a geometry that fails says so there)
const noise = [];
const quiet = (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ')); try { return fn(); } finally { console.warn = warn; console.error = error; } };
const L1 = doc.levels()[0];
const views = [...doc.c.views.values()];
const plan = views.find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);
const sec = views.find((v) => v.kind === 'section');
// the interface as the tools ask for it: a section is the active view
app.ui = { toast() {}, closeMenus() {}, setTool(t) { app.tool = t; }, setSelection() {}, setPrompt() {}, refreshRibbon() {}, refreshOptions() {}, activeView: { kind: 'section', id: sec.id, view: sec, redraw() {} } };
const planItems = () => buildPlan(doc, regen, doc.view(plan.id));
const secItems = () => { const v = doc.view(sec.id); return buildSection(doc, regen, v, sectionGeometry(doc, regen, v)).items; };
const count = (items, cat) => items.filter((it) => it.cat === cat).length;
const ifc = () => { const text = exportIFC(doc, regen, {}); const n = (re) => (text.match(re) || []).length; return { grids: n(/^#\d+=IFCGRID\(/gm), axes: n(/^#\d+=IFCGRIDAXIS\(/gm), storeys: n(/^#\d+=IFCBUILDINGSTOREY\(/gm), walls: n(/^#\d+=IFCWALL(STANDARDCASE)?\(/gm) }; };
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };
const ctrl = (v) => ({ kind: v.kind, id: v.id, view: doc.view(v.id) });

const CLASSES = ['grid', 'refplane', 'modelLine'];
const COMMANDS = ['grid', 'refplane', 'modelLine', 'level', 'workPlane', 'pickWorkPlane', 'showWorkPlane'];
const all = () => CLASSES.every((c) => CATS[c] && INSTANCE[c]) && reg.regen.has('modelLine') && reg.solids.has('modelLine') && reg.planDisplay.has('datums') && reg.sectionDisplay.has('levels') && reg.sectionDisplay.has('grids')
  && reg.ifcExport.has('grids') && !!reg.viewWorkPlane() && COMMANDS.every((id) => commands.get(id));
const none = () => !CLASSES.some((c) => CATS[c] || INSTANCE[c]) && !reg.regen.has('modelLine') && !reg.solids.has('modelLine') && !reg.planDisplay.has('datums') && !reg.sectionDisplay.has('levels') && !reg.sectionDisplay.has('grids')
  && !reg.ifcExport.has('grids') && !reg.viewWorkPlane() && !COMMANDS.some((id) => commands.get(id));

// ------------------------------------------------ with the plugin
const grids = doc.byCat('grid');
let ref, line, storey;
{
  ok(all() && CATS.level && Object.keys(CATS).indexOf('grid') < Object.keys(CATS).indexOf('level') && Object.keys(CATS).indexOf('level') < Object.keys(CATS).indexOf('refplane'),
    'the three classes are there, around storeys in the list, with their plan and section graphics, IFC pass, the working plane and the commands');
  ok(INSTANCE.grid.map((p) => p.key).slice(0, 4).join() === 'name,bubbleA,bubbleB,length' && INSTANCE.refplane[0].key === 'name' && INSTANCE.modelLine.map((p) => p.key).slice(0, 2).join() === 'lineStyle,length',
    'a grid, a reference line and a 3D line have their properties in their order');
  // grids: in plans, in sections, in IFC
  const p0 = planItems(), s0 = secItems(), out = ifc();
  ok(grids.length === 7 && count(p0.items, 'grid') >= grids.length * 3 && p0.snaps.segs.some((s) => s.id === grids[0].id) && count(s0, 'grid') > 0 && out.grids === 1 && out.axes === grids.length,
    `the sample's ${grids.length} grids are drawn in the plan with their bubbles (${count(p0.items, 'grid')} items) and where they cross the section, and written to IFC as one grid of ${out.axes} axes`);
  ok(count(s0, 'level') >= doc.levels().length * 3 && out.storeys === doc.levels().length, `the section draws the storeys, each a line with its name and elevation (${count(s0, 'level')} items)`);
  // a reference line and a 3D line
  doc.run('Lines', () => {
    ref = doc.addEl({ cat: 'refplane', name: 'Axis', a: [80000, 0], b: [86000, 0] });
    line = doc.addEl({ cat: 'modelLine', levelId: L1.id, a: [80000, 2000], b: [84000, 2000], offA: 0, offB: 3000 });
  });
  const p1 = planItems(), g = regen.get(line.id);
  ok(p1.items.filter((it) => it.id === ref.id).length === 2 && p1.items.some((it) => it.id === ref.id && it.text === 'Axis') && p1.items.some((it) => it.id === line.id) && p1.snaps.pts.some((s) => s.id === line.id && s.kind === 'mid')
    && Math.round(g.L) === 5000 && g.z1 - g.z0 === 3000, 'a reference line is drawn with its name; a 3D line is drawn on its storey, and is 5000 long from its foot to its head 3000 up');
  // the tools
  const gt = new GridTool();
  ok(gt.chain === false && /grid/.test(gt.firstPrompt()) && commands.get('grid').creates === 'grid' && commands.get('level').creates === 'level', 'the Grid tool draws one grid at a time and says the name the next one gets');
  const n0 = doc.levels().length, v0 = doc.c.views.size;
  const lt = new LevelTool();
  lt.start();
  lt.onDown({ p: [0, 12004] }); lt.onDown({ p: [5000, 12004] });
  storey = doc.levels().find((l) => l.elevation === 12000);
  ok(doc.levels().length === n0 + 1 && storey && doc.c.views.size === v0 + 3 && [...doc.c.views.values()].filter((v) => v.levelId === storey.id).length === 3,
    'the Storey tool, in a section, adds a storey at the height clicked (to the nearest 10), with its three plans');
  // the working plane of views
  const wp = reg.viewWorkPlane();
  ok(wp.frame(ctrl(plan)).set === false && wp.z(ctrl(plan)) === null && wp.place(ctrl(plan), L1.id).offset === 0 && viewParams(doc.view(plan.id)).some((p) => p.key === 'wpLabel'),
    'a view with no working plane set works on its storey; its Properties have the working plane\'s rows');
  setWorkPlane(doc, plan.id, { kind: 'storey', levelId: L1.id, offset: 600 });
  const F = wp.frame(ctrl(plan));
  ok(F.set && F.horizontal && wp.z(ctrl(plan)) === L1.elevation + 600 && wp.place(ctrl(plan), L1.id).offset === 600 && /600/.test(F.label), `Set Working Plane: a storey plane 600 up ("${F.label}") is where things placed in the view go`);
  setWorkPlane(doc, plan.id, { kind: 'refline', id: ref.id, levelId: L1.id });
  const V = wp.frame(ctrl(plan));
  ok(V.set && V.vertical && V.refId === ref.id && wp.z(ctrl(plan)) === null, 'a reference line gives an upright working plane through it');
  doc.undo(); doc.undo();
  ok(!doc.view(plan.id).wp, '(both undone)');
}
const pItems = planItems().items, sItems = secItems();
const drawn = { grid: count(pItems, 'grid'), ref: count(pItems, 'refplane'), line: count(pItems, 'modelLine'), sGrid: count(sItems, 'grid'), sLevel: count(sItems, 'level') };
const restPlan = pItems.length - drawn.grid - drawn.ref - drawn.line, restSec = sItems.length - drawn.sGrid - drawn.sLevel, ifc0 = ifc();

// ------------------------------------------------ without it
let refused = '';
try { await plugins.deactivate('datums'); } catch (err) { refused = err.message; }
const NEED = requirers('datums');
ok(/required by/.test(refused) && NEED.every((id) => refused.includes(id)) && all(), `it cannot be unloaded while plugins that require it are loaded (${refused})`);
const BACK = dependants('datums');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
await plugins.deactivate('datums');
regen.reset();
{
  ok(none() && CATS.level && INSTANCE.level && doc.levels().length === 4, 'without the plugin: no such classes, tools or working plane; storeys are still the document\'s');
  ok(project() === kept && doc.byCat('grid').length === grids.length && doc.el(ref.id) && doc.el(line.id) && doc.el(storey.id), 'the project is untouched: its grids, lines and storeys are kept');
  ok(new Doc(JSON.parse(JSON.stringify(doc.toJSON()))).byCat('grid').length === grids.length, 'and they are saved and opened with it');
  let threw = '', left = [], leftSec = [];
  try { left = quiet(() => planItems().items); leftSec = quiet(secItems); } catch (err) { threw = err.message; }
  ok(!threw && !noise.length && !left.some((it) => CLASSES.includes(it.cat)) && left.length === restPlan && !leftSec.some((it) => it.cat === 'grid' || it.cat === 'level') && leftSec.length === restSec,
    `plans and sections draw everything else as before, without grids, lines and storey lines, and nothing throws or fails${threw || noise.length ? ` (${threw} ${noise[0] || ''})` : ''}`);
  let now = null, ifcThrew = '';
  try { now = quiet(ifc); } catch (err) { ifcThrew = err.message; }
  ok(!ifcThrew && !noise.length && now.grids === 0 && now.axes === 0 && now.storeys === ifc0.storeys && now.walls === ifc0.walls, `the IFC file is written with its storeys and without the grid${ifcThrew ? ` (${ifcThrew})` : ''}`);
  ok(!viewParams(doc.view(plan.id)).some((p) => p.key === 'wpLabel') && !viewParams(doc.view(sec.id)).some((p) => p.key === 'wpLabel') && viewParams(doc.view(plan.id)).some((p) => p.key === 'name'),
    'a view\'s Properties have no working plane rows, and the rest of them');
  const fresh = newProject({ clientId: 'datum3', user: 'Tester' });
  ok(fresh.levels().length >= 2 && [...fresh.c.views.values()].some((v) => v.kind === 'plan'), 'a new project still has its storeys and their plans');
}

// ------------------------------------------------ and back
await plugins.activate(['datums', ...BACK]);
regen.reset();
const back = ifc(), pBack = planItems().items, sBack = secItems();
ok(all() && count(pBack, 'grid') === drawn.grid && count(pBack, 'refplane') === drawn.ref && count(pBack, 'modelLine') === drawn.line && pBack.length === pItems.length && count(sBack, 'level') === drawn.sLevel && sBack.length === sItems.length
  && back.grids === ifc0.grids && back.axes === ifc0.axes, 'loaded again, it is all back: plans and sections draw what they drew, and the IFC file has the grid');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
