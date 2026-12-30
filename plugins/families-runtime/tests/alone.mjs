// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The objects' runtime as a plugin: what it adds (geometry and properties from object definitions:
// a placed object and a door made from one, their type's settings, their occurrence properties,
// the fp: columns of schedules; Custom Objects, with their definition copied, pasted and removed
// with them), what a project keeps when it is not loaded, and that loading it again brings it all
// back.
// node plugins/families-runtime/tests/alone.mjs
import { requirers, dependants } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const reg = await import('../../../src/kernel/api.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { INSTANCE, FIELD_DEFS, typeParams, TYPE_IDENT } = await import('../../../src/model/params.js');
const { CATS, catOf } = await import('../../../src/model/categories.js');
const { newProject } = await import('../../../src/model/template.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { copyElements, deleteElements } = await import('../../../src/model/ops.js');
const { pasteSnapshots } = await import('../../../src/tools/modify.js');
const { fieldsFor } = await import('../../schedules/scheduleDialog.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { makeTemplate } = await import('../templates.js');
const { loadFamilyInto } = await import('../eval.js');
const { arcToPolyline } = await import('../build.js');
const IP = await import('../inplace.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'objrt1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool() {}, setSelection() {} };
app.selection = new Set();
// what is said on the console while something is drawn (a geometry that fails says so there)
const noise = [];
const quiet = (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ')); try { return fn(); } finally { console.warn = warn; console.error = error; } };
const L1 = doc.levels()[0];
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);
const items = () => buildPlan(doc, regen, doc.view(plan.id)).items;
const ifc = () => { const text = exportIFC(doc, regen, {}); const n = (re) => (text.match(re) || []).length; return { plinth: n(/^#\d+=IFCBUILDINGELEMENTPROXY\(.*'Plinth'/gm), doors: n(/^#\d+=IFCDOOR\(/gm), furniture: n(/^#\d+=IFCFURN[A-Z]*\(/gm), walls: n(/^#\d+=IFCWALL(STANDARDCASE)?\(/gm) }; };
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };
const sq = (h) => [[-h, -h], [h, -h], [h, h], [-h, h]];

const all = () => !!reg.objectRuntime() && CATS.inplace && INSTANCE.inplace && reg.regen.has('inplace') && reg.solids.has('inplace') && reg.planDisplay.has('inplace') && reg.ifcExport.has('inplace') && reg.clips.has('inplace')
  && reg.onDelete.of('inplace').length === 1 && reg.onCopy.of('inplace').length === 1;
const none = () => !reg.objectRuntime() && !CATS.inplace && !INSTANCE.inplace && !reg.regen.has('inplace') && !reg.solids.has('inplace') && !reg.planDisplay.has('inplace') && !reg.ifcExport.has('inplace') && !reg.clips.has('inplace')
  && !reg.onDelete.of('inplace').length && !reg.onCopy.of('inplace').length;

// ------------------------------------------------ with the plugin
const types0 = newProject({ clientId: 'objrt2', user: 'Tester' }).c.types.size;
let table, tableType, door, doorType, custom, base;
{
  ok(all() && reg.objectRuntime().classes().includes('furniture') && reg.objectRuntime().classes().every((c) => CATS[c]), 'the runtime is there, with the class of custom objects, its geometry, parts, plan and IFC passes, and what goes with one');
  // a library object placed, and a door made from one
  let tableTypes, doorTypes;
  doc.run('Load', () => { tableTypes = loadFamilyInto(doc, makeTemplate('furniture')); doorTypes = loadFamilyInto(doc, makeTemplate('door')); });
  tableType = doc.type(tableTypes[0]); doorType = doc.type(doorTypes[0]);
  const host = doc.byCat('wall').find((w) => regen.get(w.id)?.L > 4000 && !regen.get(w.id).arc);
  doc.run('Place', () => {
    table = doc.addEl({ cat: 'furniture', typeId: tableType.id, levelId: L1.id, p: [80000, 0], rot: 0 });
    door = doc.addEl({ cat: 'door', typeId: doorType.id, hostId: host.id, levelId: host.baseLevel, t: 0.5, sill: 0 });
  });
  const gt = regen.get(table.id), gd = regen.get(door.id);
  ok(tableType.familyId && gt.shape === 'family' && gt.family.parts.length > 0 && partsFor(table, gt).length > 0 && regen.familyOf(tableType, table).bbox.maxZ > 0,
    `a placed object draws with its definition: ${gt.family.parts.length} parts, ${Math.round(gt.w)} x ${Math.round(gt.d)} x ${Math.round(gt.h)} mm`);
  ok(doorType.familyId && gd?.family?.parts.length > 0 && partsFor(door, gd).length > 0 && gd.hostId === host.id, 'a door made from an object draws with its definition, in its wall');
  // settings, occurrence properties, schedule columns
  const fam = doc.family(tableType.familyId);
  const tp = typeParams(tableType, doc), typeKeys = fam.params.filter((p) => !p.instance).length;
  ok(tp.length === typeKeys + TYPE_IDENT.length && tp.length > TYPE_IDENT.length && reg.objectRuntime().instanceParams(table, doc).length === fam.params.filter((p) => p.instance).length,
    `a type made from an object shows the object's ${typeKeys} type properties before the settings every type has`);
  const first = fam.params.find((p) => p.kind === 'len');
  const col = `fp:${first.name}`;
  ok(FIELD_DEFS[col]?.label === first.name && Number.isFinite(FIELD_DEFS[col].get(table, { doc, regen })) && fieldsFor('furniture').includes(col) && !fieldsFor('wall').includes(col),
    `a schedule of the class can show the object's properties (${col})`);
  // a custom object: made in the project for one element, in a class chosen first
  doc.run('Custom Object', () => {
    custom = IP.createInPlace(doc, { category: 'generic', name: 'Plinth', levelId: L1.id });
    IP.addForm(doc, custom.id, { kind: 'extrusion', name: 'Block', loops: [sq(500).map((p) => [p[0] + 85000, p[1]])], from: '0', to: '400', mat: 'm-concrete' });
  });
  base = doc.el(custom.id);
  const gc = regen.get(custom.id);
  ok(base.cat === 'inplace' && catOf(base) === 'generic' && Math.round(gc.volume / 1e6) === 400 && partsFor(base, gc).length === 1 && items().some((it) => it.id === custom.id) && ifc().plinth === 1,
    'a custom object is an element of the class chosen for it: its form is its geometry (400 litres), it is drawn in the plan and written to IFC by its name');
  // copy, paste and delete take its definition along
  const famId = IP.famOf(doc, base).id;
  let copies;
  doc.run('Copy', () => { copies = copyElements([custom.id], [3000, 0]); }); // (a map: the original's id -> the copy's)
  const copy = doc.el(copies.get(custom.id));
  ok(copy && IP.famOf(doc, copy).id !== famId && IP.famOf(doc, copy).solids.length === 1 && doc.type(copy.typeId).id !== base.typeId, 'a copy of a custom object gets a definition of its own');
  doc.undo();
  const clip = { els: [{ ...structuredClone(base), carried: reg.clips.get('inplace').carry(base, { doc }) }], levelId: L1.id };
  const nFam = doc.c.families.size;
  doc.run('Cut', () => deleteElements([custom.id]));
  ok(!doc.el(custom.id) && !doc.family(famId) && doc.c.families.size === nFam - 1, 'deleting it deletes its definition and its type');
  let pasted;
  doc.run('Paste', () => { pasted = pasteSnapshots(clip, [0, 0], L1.id); });
  ok(doc.el(pasted[0]) && IP.famOf(doc, doc.el(pasted[0]))?.solids.length === 1 && !('carried' in doc.el(pasted[0])) && Math.round(regen.get(pasted[0]).volume / 1e6) === 400,
    'pasted after it was cut, it has a definition again, from the one it carried to the clipboard');
  doc.undo(); doc.undo();
  ok(doc.el(custom.id) && doc.family(famId), '(both undone: the custom object and its definition are back)');
  // an arc of an object's plan symbol is drawn as a line of points: one turn at most, whatever its angles
  // (turns added one at a time never reached an angle of 1e300, and 1e5 radians made three quarters of a million points)
  const pts = (a0, a1) => arcToPolyline({ t: 'arc', c: [0, 0], r: 100, a0, a1 }).pts;
  const quarter = pts(0, Math.PI / 2), full = pts(0, Math.PI * 2), wide = pts(-1e5, 0), back = pts(Math.PI / 2, 0);
  const at = (p, deg) => Math.hypot(p[0] - 100 * Math.cos((deg * Math.PI) / 180), p[1] - 100 * Math.sin((deg * Math.PI) / 180)) < 1e-6;
  ok(at(quarter[0], 0) && at(quarter.at(-1), 90) && at(full.at(-1), 0) && full.length === 49 && at(back.at(-1), 360) && back.length === 37 && wide.length <= 49,
    `an object's arc is drawn as points along it, one turn at most whatever its angles (${wide.length} points for an arc from -1e5 radians)`);
}
const ours = (it) => [table.id, door.id].includes(it.id) || inPlace.has(it.id); // (the sample has custom objects too: its hedges)
const inPlace = new Set(doc.byCat('inplace').map((e) => e.id));
const drawnHere = () => items().filter(ours).length;
const drawn0 = drawnHere(), rest = items().length - drawn0, ifc0 = ifc(), families0 = doc.c.families.size;

// ------------------------------------------------ without it
let refused = '';
try { await plugins.deactivate('families-runtime'); } catch (err) { refused = err.message; }
const NEED = requirers('families-runtime');
ok(/required by/.test(refused) && NEED.every((id) => refused.includes(id)) && all(), `it cannot be unloaded while plugins that require it are loaded (${refused})`);
const BACK = dependants('families-runtime');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
await plugins.deactivate('families-runtime');
regen.reset();
{
  ok(none() && CATS.furniture && CATS.door && reg.regen.has('furniture'), 'without the plugin: no runtime and no class of custom objects; the classes that draw with objects are still there');
  ok(project() === kept && doc.c.families.size === families0 && doc.el(custom.id) && doc.type(tableType.id).familyId, 'the project is untouched: its object definitions, their types and its custom object are kept');
  ok(new Doc(JSON.parse(JSON.stringify(doc.toJSON()))).c.families.size === families0, 'and they are saved and opened with it');
  ok(regen.familyOf(tableType, table) === null && typeParams(tableType, doc).length === TYPE_IDENT.length && FIELD_DEFS['fp:Width'] === undefined && !fieldsFor('furniture').some((k) => k.startsWith('fp:')),
    'a type made from an object has no geometry of its definition, and shows only the settings every type has; schedules offer no object properties');
  let threw = '', left = [];
  try { left = quiet(items); } catch (err) { threw = err.message; }
  ok(!threw && !noise.length && inPlace.has(custom.id) && !left.some((it) => inPlace.has(it.id)) && left.length - left.filter(ours).length === rest,
    `the plan draws everything else as before, without the custom objects, and nothing throws or fails${threw || noise.length ? ` (${threw} ${noise[0] || ''})` : ''}`);
  let now = null, ifcThrew = '';
  try { now = quiet(ifc); } catch (err) { ifcThrew = err.message; }
  ok(!ifcThrew && !noise.length && now.plinth === 0 && now.walls === ifc0.walls, `the IFC file is written without the custom object${ifcThrew ? ` (${ifcThrew})` : ''}`);
  ok(newProject({ clientId: 'objrt3', user: 'Tester' }).c.types.size === types0, 'a new project starts with the same types: the runtime brings none');
}

// ------------------------------------------------ and back
await plugins.activate(['families-runtime', ...BACK]);
regen.reset();
const back = ifc();
ok(all() && drawnHere() === drawn0 && items().length === rest + drawn0 && back.plinth === 1 && back.doors === ifc0.doors && regen.get(table.id).shape === 'family' && Math.round(regen.get(custom.id).volume / 1e6) === 400,
  'loaded again, it is all back: the placed object, the door and the custom object draw with their definitions, in plans and IFC');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
