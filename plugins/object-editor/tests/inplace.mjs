// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Custom Object: node plugins/object-editor/tests/inplace.mjs
// Object Class and Properties, forms (extrusion, blend, revolve, sweep, voids), Object Types
// properties, the finished element's class behaviour (Properties, schedules, Graphic Settings, plans,
// sections, 3D, IFC), Edit Custom Object as one undo step, copying, deleting, undo, save and reopen.
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { newProject } = await import('../../../src/model/template.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { buildPlan, sectionGeometry, elementShown } = await import('../../../src/views/display.js');
const { buildSection } = await import('../../views-sections/sectionView.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { scheduleRows } = await import('../../schedules/scheduleView.js');
const { scheduleView } = await import('../../../src/model/views.js');
const { fieldsFor } = await import('../../schedules/scheduleDialog.js');
const { INSTANCE, typeParams, FIELD_DEFS } = await import('../../../src/model/params.js');
const { familyInstanceParams } = await import('../../families-runtime/eval.js');
const { CATS, catOf } = await import('../../../src/model/categories.js');
const { copyElements, deleteElements, moveElements, rotateElements, raiseElements } = await import('../../../src/model/ops.js');
const { pasteSnapshots } = await import('../../../src/tools/modify.js');
const { describe } = await import('../../../src/ui/hovercard.js');
const { commands } = await import('../../../src/ui/commands.js');
const IP = await import('../../families-runtime/inplace.js');
const { FormSketchTool, profileLoops } = await import('../custom/tools.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;
const m3 = (v) => v / 1e9;
const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// the sketch tools talk to the window shell; headless, it is a stand-in that only records toasts
const toasts = [];
app.ui = { refreshOptions() {}, refreshRibbon() {}, setPrompt() {}, toast: (m) => toasts.push(m), controllers: new Map(), activeView: null };

const doc = newProject({ clientId: 'inplc1', user: 'Test' });
app.doc = doc;
const regen = new Regen(doc);
app.regen = regen;
doc.bus.on('change', (e) => regen.invalidate(e.changes));
const [L1, L2] = doc.levels();
const plan = [...doc.c.views.values()].find((x) => x.kind === 'plan' && x.sub === 'floor' && x.levelId === L1.id);

// ---------------------------------------------------------------- Object Class and Properties
const wanted = ['Built-in Furniture', 'Pillars', 'Columns', 'Beams', 'Furniture', 'System Furniture', 'Generic Objects', 'Equipment', 'Sanitary Fixtures', 'Mechanical Equipment', 'Light Fixtures', 'Walls', 'Slabs', 'Roofs', 'Ceilings', 'Site Elements', 'Vegetation', 'Parking', 'People & Vehicles'];
const labels = IP.INPLACE_CATS.map((c) => CATS[c].label);
ok(wanted.every((l) => labels.includes(l)), `the class list has the custom-object classes (${labels.length}: ${wanted.filter((l) => !labels.includes(l)).join(', ') || 'all there'})`);
ok(labels.join() === [...labels].sort((a, b) => a.localeCompare(b)).join(), 'and lists them alphabetically');
const defsOf = (c) => IP.familyParamDefs(c).map((d) => d.label);
const common = ['On Working Plane', 'Always Vertical', 'Cut by Voids When Placed', 'Shared', 'Classification Code', 'Classification Title'];
ok(common.every((l) => defsOf('generic').includes(l)), 'every class has On Working Plane, Always Vertical, Cut by Voids When Placed, Shared and Classification Code/Title');
ok(defsOf('casework').includes('Room Reference Point') && !defsOf('wall').includes('Room Reference Point'), 'Room Reference Point applies to built-in furniture, not to walls');
ok(defsOf('elecEquip').includes('Part Type') && IP.familyParamDefs('elecEquip').find((d) => d.key === 'partType').options.includes('Panelboard') && !defsOf('furniture').includes('Part Type'), 'Part Type applies to MEP categories (electrical equipment: Panelboard...), not to furniture');
ok(['column', 'beam', 'footing'].every((c) => IP.familyParamDefs(c).map((d) => d.key).join() === 'workPlaneBased,alwaysVertical,cutWithVoids,shared,structMaterial,classCode,classTitle'),
  'structural categories add Structural Material Type, and no other property');
ok(IP.familyParamDefs('generic').find((d) => d.key === 'shared').locked && IP.familyParamValues('generic', { shared: true }).shared === false, 'Shared is shown but locked off (in-place families cannot be shared)');
const kept = IP.familyParamValues('wall', { roomCalcPoint: true, classCode: '21-02 10', workPlaneBased: true });
ok(kept.classCode === '21-02 10' && kept.workPlaneBased === true && !('roomCalcPoint' in kept), 'changing category keeps the parameters that still apply and drops the rest');

// ---------------------------------------------------------------- a new custom object
let el;
doc.run('Model In-Place', () => { el = IP.createInPlace(doc, { category: 'casework', name: 'Reception Desk', levelId: L1.id, fparams: { roomCalcPoint: true, classCode: '23.40.20.00' } }); });
const t = doc.type(el.typeId);
const fam = IP.famOf(doc, el);
ok(el.cat === 'inplace' && el.category === 'casework' && catOf(el) === 'casework', 'Model In-Place makes an element of the chosen category (Casework)');
ok(fam?.inplace && fam.name === 'Reception Desk' && fam.fparams.roomCalcPoint === true && fam.fparams.classCode === '23.40.20.00', 'its in-place family keeps the name and family parameters');
ok(t.familyId === fam.id && t.name === 'Reception Desk' && t.family === 'Reception Desk' && t.cat === 'inplace', 'with one family type of the same name (the family system\'s own type records)');
let n2;
doc.run('t', () => { n2 = IP.createInPlace(doc, { category: 'generic', name: 'Reception Desk', levelId: L1.id }); });
ok(IP.famOf(doc, n2).name === 'Reception Desk 2', 'a second family of the same name is numbered');
doc.run('t', () => deleteElements([n2.id]));

// ---------------------------------------------------------------- forms
const add = (form) => { let i; doc.run('form', () => { i = IP.addForm(doc, el.id, form); }); return i; };
const geo = () => regen.get(el.id);
add({ kind: 'extrusion', loops: [sq(1000, 1000, 4000, 1700)], from: '0', to: '900', mat: 'm-wood' });
ok(near(m3(geo().volume), 3 * 0.7 * 0.9), `an extrusion of a sketched loop: ${m3(geo().volume).toFixed(3)} m³`);
ok(geo().z0 === 0 && near(geo().z1, 900) && near(geo().bbox.minX, 1000) && near(geo().bbox.maxY, 1700), 'standing on its level where it was sketched');
const vi = add({ kind: 'extrusion', void: true, loops: [sq(1300, 900, 3700, 1400)], from: '-10', to: '700' });
ok(near(m3(geo().volume), 1.89 - 2.4 * 0.4 * 0.7), `a void extrusion cuts the solid (knee space): ${m3(geo().volume).toFixed(3)} m³`);
ok(geo().voids.length === 1 && geo().parts.length === 1, 'the void leaves no geometry of its own');
doc.run('t', () => IP.updateForm(doc, el.id, vi, { void: false }));
ok(near(m3(geo().volume), 1.89 + 2.4 * 0.5 * 0.71), 'made solid again, it adds its volume');
doc.run('t', () => IP.updateForm(doc, el.id, vi, { void: true }));
add({ kind: 'extrusion', loops: [sq(5000, 3000, 7000, 5000), sq(5500, 3500, 6500, 4500)], from: '0', to: '500' });
ok(near(m3(geo().volume), 1.218 + (4 - 1) * 0.5), 'a loop inside a loop is a hole');
const bi = add({ kind: 'blend', base: sq(0, 6000, 2000, 8000), top: sq(600, 6600, 1400, 7400), from: '0', to: '2000' });
ok(near(m3(geo().volume), 1.218 + (4 - 1) * 0.5 + (2 / 3) * (4 + 0.64 + 1.6)), 'a blend between a 2 m square base and a 0.8 m square top (a frustum)');
const ri = add({ kind: 'revolve', loops: [sq(100, 0, 300, 500)], axis: [[0, 0], [0, 1]], a0: '0', a1: '360' });
const rv = Math.PI * (0.3 ** 2 - 0.1 ** 2) * 0.5;
ok(Math.abs(m3(geo().volume) - 6.878 - rv) < 0.002, 'a revolve turns a loop about an axis line (a ring)');
doc.run('t', () => IP.updateForm(doc, el.id, ri, { a1: '90' }));
ok(Math.abs(m3(geo().volume) - 6.878 - rv / 4) < 0.001, 'a quarter revolve is a quarter of it');
doc.run('t', () => IP.deleteForm(doc, el.id, ri));
const si = add({ kind: 'sweep', path: [[0, -2000], [4000, -2000], [4000, -5000]], closed: false, profile: profileLoops({ kind: 'rect', w: 300, h: 450 }), profileSpec: { kind: 'rect', w: 300, h: 450 } });
ok(near(m3(geo().volume), 6.878 + 7 * 0.3 * 0.45), 'a sweep carries a 300 x 450 profile along an L path, mitred at the corner');
doc.run('t', () => IP.deleteForm(doc, el.id, si));
ok(near(m3(geo().volume), 6.878), 'deleting a form takes it away');
doc.run('t', () => IP.deleteForm(doc, el.id, bi));
doc.run('t', () => IP.deleteForm(doc, el.id, 2));
// a form on a vertical working plane (sketched in a section or elevation): extruded into the view
const wpV = { o: [0, -3000, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, 1, 0], label: 'Section : A' };
const vv = add({ kind: 'extrusion', loops: [sq(5000, 0, 6000, 2000)], from: '0', to: '200', wp: wpV });
let fg = geo().forms.find((f) => f.index === vv);
const ys = []; for (let i = 1; i < fg.pos.length; i += 3) ys.push(fg.pos[i]);
ok(near(Math.min(...ys), -3000) && near(Math.max(...ys), -2800) && near(geo().z1, 2000), 'a form sketched on a vertical plane stands on it and goes 200 into the view');
const rvv = add({ kind: 'revolve', loops: [sq(8000, 0, 8400, 1000)], axis: [[8000, 0], [8000, 1]], a0: '0', a1: '360', wp: wpV });
fg = geo().forms.find((f) => f.index === rvv);
const xs = []; for (let i = 0; i < fg.pos.length; i += 3) xs.push(fg.pos[i]);
ok(near(Math.min(...xs), 7600, 1) && near(Math.max(...xs), 8400, 1), 'and a revolve there turns about a vertical axis (a column-like drum)');
doc.run('t', () => { IP.deleteForm(doc, el.id, rvv); IP.deleteForm(doc, el.id, vv); });
ok(near(m3(geo().volume), 1.218) && IP.famOf(doc, el).solids.length === 2, 'back to the desk with its knee space');
let threw = '';
try { doc.run('t', () => IP.addForm(doc, el.id, { kind: 'revolve', loops: [sq(-100, 0, 100, 100)], axis: [[0, 0], [0, 1]] })); } catch (err) { threw = err.message; }
const bad = geo().errors.find((e) => e.index === 2);
ok(!!bad && /one side of the axis/.test(bad.error), `a profile across the axis is reported (${bad?.error})`);
doc.run('t', () => IP.deleteForm(doc, el.id, 2));
void threw;

// sketching a form: the sketch tool's lines become the form on the working plane
const session = { doc, elId: el.id, get el() { return doc.el(el.id); }, get fam() { return IP.famOf(doc, doc.el(el.id)); }, typeValues: {} };
const sk = new FormSketchTool(session, 'extrusion', false);
sk.vkind = 'plan'; sk.wpLevel = L2.id; sk.wpOffset = 100;
for (const [a, b] of [[[0, 0], [1000, 0]], [[1000, 0], [1000, 500]], [[1000, 500], [0, 500]], [[0, 500], [0, 0]]]) sk.addLine(a, b);
let built = sk.buildForm();
ok(built.form?.kind === 'extrusion' && built.form.loops[0].length === 4 && near(built.form.wp.o[2], L2.elevation + 100) && built.form.wp.label.startsWith(L2.name), 'a sketched rectangle becomes an extrusion on the chosen working plane (storey 2 + 100)');
sk.lines.pop();
ok(/closed loops/.test(sk.buildForm().error || ''), 'an open sketch is refused with the sketch-mode message');
const sw = new FormSketchTool(session, 'sweep', true);
sw.vkind = 'plan'; sw.wpLevel = L1.id;
sw.addLine([0, 0], [2000, 0]); sw.addLine([2000, 0], [2000, 1000]);
built = sw.buildForm();
ok(built.form?.kind === 'sweep' && built.form.void && !built.form.closed && built.form.path.length === 3 && built.form.profile[0].length === 4, 'a sketched chain becomes a void sweep path with its profile');
const bl = new FormSketchTool(session, 'blend', false);
bl.vkind = 'plan'; bl.wpLevel = L1.id;
for (const [a, b] of [[[0, 0], [1000, 0]], [[1000, 0], [1000, 1000]], [[1000, 1000], [0, 1000]], [[0, 1000], [0, 0]]]) bl.addLine(a, b);
ok(/Edit Top/.test(bl.buildForm().error || ''), 'a blend asks for its top (Edit Top)');
bl.switchPhase();
ok(bl.phase === 'top' && bl.lines.length === 4, 'Edit Top starts the top as a copy of the base');
bl.lines = bl.lines.map((l) => ({ ...l, a: [l.a[0] * 0.5 + 250, l.a[1] * 0.5 + 250], b: [l.b[0] * 0.5 + 250, l.b[1] * 0.5 + 250] }));
built = bl.buildForm();
ok(built.form?.kind === 'blend' && built.form.base.length === 4 && built.form.top.length === 4 && near(built.form.top[0][0], 250), 'and Finish takes both loops');

// ---------------------------------------------------------------- Object Types: properties drive the forms
const f0 = IP.famOf(doc, el);
doc.run('Family Types', () => IP.setFamilyParams(doc, el.id, [
  { name: 'Height', kind: 'len', group: 'Dimensions', instance: false, formula: '' },
  { name: 'Top Finish', kind: 'material', group: 'Materials and Finishes', instance: true, formula: '' },
  { name: 'Has Knee Space', kind: 'bool', group: 'Construction', instance: false, formula: '' },
  { name: 'Unit Count', kind: 'num', group: 'Other', instance: false, formula: 'Height / 300' },
], { Height: 1100, 'Has Knee Space': true }));
doc.run('t', () => { IP.updateForm(doc, el.id, 0, { to: 'Height', mat: 'param:Top Finish' }); IP.updateForm(doc, el.id, 1, { visible: 'Has Knee Space' }); });
ok(near(geo().z1, 1100), 'Extrusion End = Height follows the type value (1100)');
doc.run('Type Properties', () => {
  const tp = typeParams(doc.type(el.typeId), doc);
  const hp = tp.find((p) => p.key === 'fp:Height');
  doc.patch('types', el.typeId, hp.set(1200, doc.type(el.typeId)));
});
ok(near(geo().z1, 1200), 'Type Properties shows Height and changing it reshapes the element');
doc.run('t', () => doc.patch('types', el.typeId, { values: { ...doc.type(el.typeId).values, 'Has Knee Space': false } }));
ok(near(m3(geo().volume), 3 * 0.7 * 1.2), 'a Yes/No parameter switches the void off (Visible = Has Knee Space)');
const inst = familyInstanceParams(doc.el(el.id), doc);
ok(inst.length === 1 && inst[0].label === 'Top Finish', 'the instance parameter shows in Properties');
const wood = [...doc.c.materials.values()].find((m) => m.id !== 'm-default')?.id;
doc.run('t', () => doc.setEl(el.id, inst[0].set(wood, doc.el(el.id)) || {}));
ok(!!wood && geo().parts[0].mat === wood, `and an instance value of it sets the desk's material (${doc.mat(wood)?.name})`);
// (formulas come from a plugin that turns formula editing on: without one, an edition shows a formula parameter's value as it was saved)
const { formulaEditing } = await import('../../families-runtime/formulas.js');
if (formulaEditing.on) ok(typeParams(doc.type(el.typeId), doc).some((p) => p.key === 'fp:Unit Count' && p.readonly), 'a formula parameter is read-only in Type Properties');
void f0;

// ---------------------------------------------------------------- the category's behaviour
const keys = (INSTANCE.inplace || []).map((p) => p.key);
ok(['levelId', 'offset', 'category', 'classCode', 'volume', 'mark', 'comments'].every((k) => keys.includes(k)), 'Properties: level, offset, category, classification, volume, mark and comments');
ok(INSTANCE.inplace.find((p) => p.key === 'category').get(doc.el(el.id)) === 'Built-in Furniture', 'and its Class is Built-in Furniture');
const cw = scheduleView(doc, 'casework', 'Casework Schedule');
cw.fields = ['family', 'type', 'level', 'fp:Height', 'fp:Top Finish', 'volume', 'count'];
const rows = scheduleRows(doc, regen, cw).rows;
ok(rows.length === 1 && rows[0].cells[0].text === 'Reception Desk' && rows[0].cells[3].text === '1200' && /m³/.test(rows[0].cells[5].text), `a Casework schedule lists it with its family parameters (${rows[0]?.cells.map((c) => c.text).join(' | ')})`);
ok(fieldsFor('casework').includes('fp:Height') && fieldsFor('casework').includes('fp:Top Finish') && FIELD_DEFS['fp:Height'].kind === 'len', 'Schedule Properties offers its family parameters as fields');
ok(scheduleRows(doc, regen, scheduleView(doc, 'furniture', 'F')).rows.length === 0, 'and a Furniture schedule does not list it');
const shown = (vg, temp) => elementShown({ ...plan, vg }, doc.el(el.id), temp);
ok(shown({}) && !shown({ casework: { visible: false } }) && shown({ furniture: { visible: false } }), 'Visibility/Graphics: hiding Casework hides it, hiding Furniture does not');
ok(!shown({ inplace: { visible: false } }), 'the In-Place Families row hides every in-place element');
ok(!shown({}, { hideCats: new Set(['casework']) }) && shown({}, { isoCats: new Set(['casework']) }) && !shown({}, { isoCats: new Set(['furniture']) }), 'temporary hide and isolate by category use Casework');
const items = (v) => buildPlan(doc, regen, v, {}).items.filter((i) => i.id === el.id);
let it = items(plan);
ok(it.some((i) => i.t === 'pl' && i.w === 'proj') && !it.some((i) => i.w === 'cut'), 'plan: below the cut plane (1200) it shows as projection lines');
doc.run('t', () => doc.patch('types', el.typeId, { values: { ...doc.type(el.typeId).values, Height: 1500 } }));
it = items(plan);
ok(it.some((i) => i.t === 'shapes' && i.fill) && it.some((i) => i.t === 'pl' && i.w === 'cut'), 'cut by the plane, it is drawn cut, filled with its material\'s pattern');
ok(items({ ...plan, vg: { casework: { halftone: true } } }).every((i) => i.ht), 'halftone by category in Visibility/Graphics');
const parts = partsFor(doc.el(el.id), geo());
ok(parts.length === 1 && parts[0].pos.length > 0 && parts[0].pos.every(Number.isFinite), '3D: its parts are the finished forms');
doc.run('Section', () => doc.add('views', { id: 'v-ipsec', kind: 'section', name: 'IP Section', a: [500, 1350], b: [5000, 1350], depth: 5000, scale: 50 }));
const sv = doc.view('v-ipsec');
const sec = buildSection(doc, regen, sv, sectionGeometry(doc, regen, sv), {});
ok(sec.items.some((i) => i.id === el.id && i.t === 'shapes'), 'sections cut it');
const card = describe(doc, regen, doc.el(el.id));
ok(/^\S.* \(Custom\)$/.test(card?.category || '') && /Reception Desk/.test(card.type), `hover card: ${card?.category} : ${card?.type}`);
let stats = {};
const ifc = exportIFC(doc, regen, { stats });
ok(stats.counts.IfcFurniture === 1 && ifc.includes("'Reception Desk'") && ifc.includes("'openCUBE_CustomObject'") && !ifc.includes('InPlaceFamily') && ifc.includes("'23.40.20.00'"), 'IFC: built-in furniture exports as IfcFurniture, named by its object, with its classification code (openCUBE_CustomObject)');
doc.run('Family Category and Parameters', () => IP.setCategory(doc, el.id, 'generic', IP.famOf(doc, el).fparams));
stats = {}; exportIFC(doc, regen, { stats });
ok(doc.el(el.id).category === 'generic' && stats.counts.IfcBuildingElementProxy === 1 && !stats.counts.IfcFurniture, 'changed to Generic Models it exports as IfcBuildingElementProxy');
ok(scheduleRows(doc, regen, cw).rows.length === 0 && scheduleRows(doc, regen, scheduleView(doc, 'generic', 'G')).rows.length === 1, 'and moves from the Casework schedule to Generic Models');
doc.run('t', () => IP.setCategory(doc, el.id, 'wall'));
stats = {}; exportIFC(doc, regen, { stats });
ok(stats.counts.IfcWall === 1, 'as a wall it exports as IfcWall');
doc.run('t', () => IP.setCategory(doc, el.id, 'casework'));

// ---------------------------------------------------------------- Edit Custom Object: one undo step, Cancel
const mark = IP.undoMark(doc);
const before = JSON.stringify(IP.famOf(doc, doc.el(el.id)).solids);
add({ kind: 'extrusion', loops: [sq(0, 0, 500, 500)], from: '0', to: '300' });
doc.run('t', () => IP.updateForm(doc, el.id, 0, { to: '1000' }));
doc.run('t', () => IP.renameInPlace(doc, el.id, 'Front Desk'));
ok(IP.changedSince(doc, mark), 'edits made in place are recorded');
const n0 = doc.undoStack.length;
IP.squashSince(doc, mark, 'Edit In-Place: Front Desk');
ok(doc.undoStack.length === n0 - 2 && doc.undoStack[doc.undoStack.length - 1].name === 'Edit In-Place: Front Desk', 'Finish Model makes them one undo step');
doc.undo();
ok(JSON.stringify(IP.famOf(doc, doc.el(el.id)).solids) === before && IP.famOf(doc, doc.el(el.id)).name === 'Reception Desk', 'which undoes as one');
doc.redo();
ok(IP.famOf(doc, doc.el(el.id)).name === 'Front Desk' && IP.famOf(doc, doc.el(el.id)).solids.length === 3, 'and redoes as one');
const mark2 = IP.undoMark(doc);
add({ kind: 'extrusion', loops: [sq(0, 0, 100, 100)], from: '0', to: '100' });
doc.run('t', () => IP.setCategory(doc, el.id, 'furniture'));
IP.rollbackSince(doc, mark2);
ok(IP.famOf(doc, doc.el(el.id)).solids.length === 3 && doc.el(el.id).category === 'casework' && !doc.canRedo(), 'Cancel Model puts everything back and leaves nothing to redo');

// ---------------------------------------------------------------- moving, copying, deleting
const vol0 = geo().volume, bb0 = geo().bbox;
doc.run('Move', () => moveElements([el.id], [1000, 500]));
ok(near(geo().bbox.minX, bb0.minX + 1000) && near(geo().volume, vol0, 1), 'Move moves the whole element');
doc.run('Rotate', () => rotateElements([el.id], [0, 0], Math.PI / 2));
ok(near(geo().volume, vol0, 1) && near(geo().bbox.maxX, -(bb0.minY + 500), 0.01), 'Rotate turns it about the point');
doc.run('Raise', () => raiseElements([el.id], 300));
ok(near(geo().z0, 300) && doc.el(el.id).offset === 300, 'raising it changes its offset from the level');
let map;
doc.run('Copy', () => { map = copyElements([el.id], [0, -10000]); });
const cp = doc.el(map.get(el.id));
const cpFam = IP.famOf(doc, cp);
ok(cp?.cat === 'inplace' && cpFam && cpFam.id !== IP.famOf(doc, el).id && cpFam.name === 'Front Desk 2', `a copy gets its own copy of the in-place family ("${cpFam?.name}")`);
ok(near(regen.get(cp.id).volume, vol0, 1), 'with the same forms');
doc.run('t', () => IP.deleteForm(doc, cp.id, 0));
ok(IP.famOf(doc, doc.el(el.id)).solids.length === 3 && near(geo().volume, vol0, 1), 'editing the copy leaves the original alone');
doc.undo(); doc.undo();
ok(!doc.el(cp.id) && !doc.family(cpFam.id) && !doc.type(cp.typeId), 'undo removes the copy and its family');
const famId = IP.famOf(doc, doc.el(el.id)).id, typeId = doc.el(el.id).typeId;
const clip = { els: [{ ...structuredClone(doc.el(el.id)), carried: IP.clipFamily(doc, doc.el(el.id)) }], levelId: L1.id };
doc.run('Cut', () => deleteElements([el.id]));
ok(!doc.el(el.id) && !doc.family(famId) && !doc.type(typeId), 'deleting it deletes its in-place family and type');
let pasted;
doc.run('Paste', () => { pasted = pasteSnapshots(clip, [0, 0], L1.id); });
const pe = doc.el(pasted[0]);
ok(pe?.cat === 'inplace' && IP.famOf(doc, pe)?.solids.length === 3 && near(regen.get(pe.id).volume, vol0, 1), 'cut and paste brings it back with the family it carried');
doc.undo(); doc.undo();
ok(doc.el(el.id) && doc.family(famId) && doc.type(typeId), 'undoing the delete restores the element, its family and type');

// ---------------------------------------------------------------- save and reopen
const json = JSON.parse(JSON.stringify(doc.toJSON()));
const doc2 = new Doc(json);
const regen2 = new Regen(doc2);
const e2 = doc2.el(el.id);
ok(e2?.category === 'casework' && IP.famOf(doc2, e2)?.name === 'Front Desk' && near(regen2.get(el.id).volume, geo().volume, 1), 'saved and reopened, it has its category, family, forms and volume');
ok(scheduleRows(doc2, regen2, cw).rows.length === 1, 'and is still in the Casework schedule');

// ---------------------------------------------------------------- commands and the ribbon
ok(commands.get('modelInPlace')?.label === 'Custom Object' && /Objects/.test(commands.get('modelInPlace').path) && commands.get('editInPlace')?.label === 'Edit Custom Object', 'commands: Custom Object (beside Place Object) and Edit Custom Object');
const { ribbonContextual } = await import('../../../src/kernel/api.js');
const ribbonSrc = (await import('node:fs')).readFileSync(new URL('../../../src/ui/ribbon.ts', import.meta.url), 'utf8');
ok(/const OBJECTS = \['component', 'modelInPlace'\]/.test(ribbonSrc) && (ribbonSrc.match(/\['Objects', OBJECTS\]/g) || []).length === 2 && !/split: \['component'/.test(ribbonSrc) && ribbonContextual.all().some((c) => c.kind === 'inplace' && c.panels[0][0] === 'Custom Object' && c.panels[0][1].includes('editInPlace')), 'the ribbon has Place Object and Custom Object as two buttons on Architecture and Structure, and Edit Custom Object for a selected element');

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
