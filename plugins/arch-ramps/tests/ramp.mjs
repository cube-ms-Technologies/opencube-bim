// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Ramps: types, the Ramp tool (runs, max slope, maximum incline length, landings, railings),
// slope and length, solids, plans (outline, UP/DN arrow, cut line), sections, railings on the
// slope, Edit Sketch, modify tools, save/reopen, schedules and IFC (IfcRamp + IfcRampFlight).
// Run: node plugins/arch-ramps/tests/ramp.mjs     (set IFC_PYTHON to a Python with ifcopenshell to validate the IFC)
import { ROOT } from '../../../tests/harness.mjs';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const G = await import('../../../src/core/geom.js');
const { app } = await import('../../../src/ctx.js');
const { newProject } = await import('../../../src/model/template.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { buildPlan, sectionGeometry } = await import('../../../src/views/display.js');
const { spotElevation } = await import('../../annotate-dimensions/draw.js');
const { buildSection } = await import('../../views-sections/sectionView.js');
const { sectionView, scheduleView } = await import('../../../src/model/views.js');
const { scheduleRows } = await import('../../schedules/scheduleView.js');
const { withGhosts } = await import('../../../src/views/ghost3d.js');
const { RampTool, ensureRampTypes } = await import('../tool.js');
const { INSTANCE, typeParams, FIELD_DEFS } = await import('../../../src/model/params.js');
const { moveElements, copyElements, rotateElements, mirrorElements, deleteElements } = await import('../../../src/model/ops.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { CATS, TYPE_CATS } = await import('../../../src/model/categories.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t = 0.5) => a != null && Math.abs(a - b) <= t;
const r0 = (x) => Math.round(x);

// ------------------------------------------------ setup: a project, its Level 1 plan, a stand-in UI
const doc = newProject({ clientId: 'ramp01', user: 'Test' });
app.doc = doc;
const regen = new Regen(doc);
app.regen = regen;
doc.bus.on('change', (e) => app.regen.invalidate(e.changes));
const [L1, L2] = doc.levels();
const planOf = (lv) => [...doc.c.views.values()].find((x) => x.kind === 'plan' && x.sub === 'floor' && x.levelId === lv);
const pv = { kind: 'plan', view: planOf(L1.id), cursor: null, k: 0.05, schedule() {} };
let prompt = '';
const toasts = [];
let selection = [];
app.toolTypes = {};
app.ui = {
  activeView: pv, toast: (m) => toasts.push(m), setPrompt: (t) => { prompt = t; }, refreshOptions() {}, refreshRibbon() {},
  toolType: (cat) => app.toolTypes[cat] || doc.defaultType(cat)?.id, setTool() {}, setSelection: (ids) => { selection = ids; },
};

// ------------------------------------------------ category and types
ok(CATS.ramp?.ifc === 'IfcRamp' && TYPE_CATS.includes('ramp'), 'Ramps are a model category with types (IfcRamp)');
ok(doc.typesOf('ramp').length === 3 && doc.defaultType('ramp')?.id === 'rp-c12', `new projects have ${doc.typesOf('ramp').length} ramp types, Ramp - Concrete 1:12 by default`);
const tc = doc.type('rp-c12'), te = doc.type('rp-ext15');
ok(tc.maxSlope === 12 && tc.shape === 'thick' && te.maxSlope === 15 && te.shape === 'solid' && te.function === 'Exterior', 'a 1:12 Thick concrete type and a 1:15 Solid exterior accessible type');
const tp = typeParams(tc, doc).map((p) => p.label);
ok(['Shape', 'Thickness', 'Function', 'Ramp Material', 'Maximum Run Length', 'Maximum Slope (1 : x)', 'Railings on Both Sides'].every((l) => tp.includes(l)), 'Type Properties: Shape, Thickness, Function, Ramp Material, Maximum Run Length, Maximum Slope (1 : x), railings');
const old = newProject({ clientId: 'ramp00', user: 'Test' });
old.run('strip', () => { for (const t of old.typesOf('ramp')) old.remove('types', t.id); const d = { ...old.settings.defaults }; delete d.ramp; old.patch('meta', 'settings', { defaults: d }); });
ensureRampTypes(old);
ok(old.typesOf('ramp').length === 3 && old.settings.defaults.ramp === 'rp-c12', 'a project from before ramps gets the ramp types when the tool starts');

// ------------------------------------------------ the tool: Level 1 to Level 2 (3000) at 1:12, runs of up to 9000
const tool = new RampTool();
tool.start();
const n = tool.needs();
ok(tool.levelId === L1.id && tool.topLevel === L2.id && near(n.H, 3000) && near(n.need, 36000) && n.maxRun === 9000, `draws from the plan's level to the level above: ${r0(n.H)} rise needs ${r0(n.need)} of run, runs up to ${n.maxRun}`);
ok(/needs 36000/.test(prompt), `the prompt says how much run is needed ("${prompt}")`);
tool.onDown({ p: [0, 0] });
pv.cursor = [20000, 0];
ok(near(G.dist(tool.start0, tool.runEnd(tool.start0, pv.cursor)), 9000), 'a run stops at the Maximum Incline Length');
tool.onDown({ p: [20000, 0] });
ok(tool.runs.length === 1 && near(tool.runs[0].b[0], 9000) && /9000 of 36000 placed, 27000 remaining/.test(prompt), `the run is 9000 long and the prompt counts what is placed ("${prompt}")`);
// the 3D preview climbs at 1:12 as far as the runs go
tool.onDown({ p: [10500, 0] });
pv.cursor = [16500, 0];
const gh = tool.ghosts(pv);
const gRegen = new Regen(withGhosts(doc, gh));
const gg = gRegen.get('__ramp');
ok(gh.length === 3 && gg && near(gg.z1, (9000 + 6000) / 12, 1) && gRegen.get(gh[1].id)?.path?.length >= 2, `the preview rises ${r0(gg?.z1)} over the 15000 drawn, with its railings`);
tool.onDown({ p: [30000, 0] });
tool.onDown({ p: [21000, 0] });
tool.onDown({ p: [40000, 0] });
tool.onDown({ p: [31500, 0] });
tool.onDown({ p: [45000, 0] });
const ramp = doc.byCat('ramp')[0];
ok(ramp && ramp.runs.length === 4, 'the fourth run reaches the top and the ramp is made');
let g = regen.get(ramp.id);
ok(near(g.total, 36000) && near(g.slope, 1 / 12, 1e-9) && near(g.z0, 0) && near(g.z1, 3000), `slope 1 : ${r0(1 / g.slope)} over ${r0(g.total)}, from ${r0(g.z0)} to ${r0(g.z1)}`);
ok(g.landings.length === 3 && g.landings.every((l, i) => near(l.z, 750 * (i + 1)) && near(l.area, 1500 * 1200, 1)), `three 1500 x 1200 landings at ${g.landings.map((l) => r0(l.z)).join(', ')}`);
const rails = doc.byCat('railing').filter((r) => r.hostId === ramp.id);
ok(rails.length === 2 && rails.map((r) => r.side).sort().join() === 'left,right', 'the type puts railings on both sides');
const rg = regen.get(rails[0].id);
ok(rg && near(rg.path[0][2], 0) && near(rg.path[rg.path.length - 1][2], 3000) && rg.path.every((p) => Math.abs(Math.abs(p[1]) - 550) < 1), 'the railings follow the slope, 50 in from the edges, straight on across the landings');
const ip = INSTANCE.ramp.map((p) => p.label);
ok(['Base Storey', 'Base Offset', 'Top Storey', 'Top Offset', 'Text (Up)', 'Text (Down)', 'Width', 'Slope', 'Sloped Length'].every((l) => ip.includes(l)), 'Properties: base and top storey and offset, Text (Up)/(Down), Width, Slope and Sloped Length');
const ctx = { doc, regen };
ok(INSTANCE.ramp.find((p) => p.key === 'slope').get(ramp, ctx) === '1 : 12 (8.3%)' && near(INSTANCE.ramp.find((p) => p.key === 'length').get(ramp, ctx), 36000), 'Properties show the slope and incline length');

// ------------------------------------------------ geometry: thick and solid shapes
const parts = partsFor(ramp, g);
ok(parts.length === 7 && parts.every((p) => p.pos.length && p.pos.every(Number.isFinite)), `a solid per run and landing (${parts.length})`);
const zs = parts.flatMap((p) => p.pos.filter((_, i) => i % 3 === 2));
ok(near(Math.min(...zs), 0) && near(Math.max(...zs), 3000), 'the solids span the rise and never dip below the base');
// one 7200 run up 600 (1:12): Thick is the slab meeting the floor where it starts; Solid is the wedge
let one;
doc.run('t', () => { one = doc.addEl({ cat: 'ramp', typeId: 'rp-c12', baseLevel: L1.id, baseOffset: 0, topLevel: null, height: 600, runs: [{ a: [0, -10000], b: [7200, -10000] }] }); });
g = regen.get(one.id);
const tv = 150 * Math.sqrt(1 + 1 / 144);
const uk = tv * 12;
const thickA = (7200 * 600) / 2 - ((7200 - uk) * (600 - tv)) / 2;
ok(near(g.volume, thickA * 1200, 1e3) && near(g.area, 7200 * 1200), `Thick: ${(g.volume / 1e9).toFixed(3)} m³ (a 150 slab on the slope)`);
doc.run('t', () => doc.setEl(one.id, { typeId: 'rp-ext15' }));
g = regen.get(one.id);
ok(g.shape === 'solid' && near(g.width, 1500) && near(g.volume, ((7200 * 600) / 2) * 1500, 1e3), `Solid (exterior type): ${(g.volume / 1e9).toFixed(3)} m³, the type's 1500 width`);
ok(near(1 / g.slope, 12, 1e-6) && g.x === 15, 'the drawn runs keep their slope (1:12) when the type allows only 1:15 (Model Checks flag it)');
doc.run('t', () => doc.setEl(one.id, { typeId: 'rp-c12', height: 450 }));
g = regen.get(one.id);
ok(near(g.z1, 450) && near(1 / g.slope, 16, 1e-6), 'a lower Unconnected Height makes a gentler slope over the same run (1:16)');

// ------------------------------------------------ a half-turn ramp (U) with a turning landing
const t2 = new RampTool();
t2.start();
t2.topLevel = ''; t2.height = 600; t2.width = 1200;
t2.onDown({ p: [0, 5000] }); t2.onDown({ p: [3600, 5000] });
t2.onDown({ p: [3600, 6600] }); t2.onDown({ p: [-5000, 6600] });
const u = doc.byCat('ramp').slice(-1)[0];
g = regen.get(u.id);
ok(u.runs.length === 2 && near(G.dist(u.runs[1].a, u.runs[1].b), 3600) && near(g.z1, 600), 'the second run takes what is left (3600) and the ramp reaches 600');
const land = g.landings[0];
const lb = G.bbox(land.poly);
ok(land.turn && near(lb.minX, 3600) && near(lb.maxX, 4800) && near(lb.minY, 4400) && near(lb.maxY, 7200) && near(land.z, 300), `the turning landing is a run width deep and spans both runs (${r0(lb.maxX - lb.minX)} x ${r0(lb.maxY - lb.minY)} at ${r0(land.z)})`);
const uRails = doc.byCat('railing').filter((r) => r.hostId === u.id).map((r) => ({ side: r.side, g: regen.get(r.id) }));
const outer = uRails.find((r) => r.side === 'right').g, inner = uRails.find((r) => r.side === 'left').g;
ok(outer.path.some((p) => near(p[0], 4750) && near(p[2], 300)) && !inner.path.some((p) => p[0] > 3601), 'the outside railing goes round the landing (50 in), the inside one cuts across');

// ------------------------------------------------ plans
const plan1 = buildPlan(doc, regen, planOf(L1.id), {});
const items = plan1.items.filter((i) => i.id === ramp.id);
const xs = items.flatMap((i) => (i.pts || [i.a, i.b, i.p].filter(Boolean)).map((p) => p[0]));
ok(items.some((i) => i.t === 'text' && i.text === 'UP') && items.some((i) => i.t === 'poly' && i.fill), 'Level 1 plan: the run arrow with UP');
ok(Math.max(...xs) < 10500 + 5400 + 200 && Math.max(...xs) > 10500 + 5400 - 200, `the ramp is drawn up to where the cut plane (1200) crosses its second run (x ${r0(Math.max(...xs))})`);
ok(items.filter((i) => i.t === 'pl' && i.pts.length === 4 && i.z === 44 && i.w === 'proj').length === 1, 'with a break line at the cut');
ok(items.filter((i) => i.t === 'pl' && i.closed).length === 1, 'and the landing below the cut');
ok(plan1.snaps.pts.some((s) => s.id === ramp.id && near(s.p[0], 0) && near(s.p[1], 600)), 'its corners snap');
const plan2 = buildPlan(doc, regen, planOf(L2.id), {});
const items2 = plan2.items.filter((i) => i.id === ramp.id);
const txt2 = items2.find((i) => i.t === 'text');
ok(txt2?.text === 'DN' && near(txt2.p[0], 40500) && items2.filter((i) => i.t === 'pl' && i.closed).length === 3, 'Level 2 plan (where it arrives): the whole ramp, DN from the top');
doc.run('t', () => doc.setEl(ramp.id, { textUp: 'UP 1:12' }));
ok(buildPlan(doc, regen, planOf(L1.id), {}).items.some((i) => i.id === ramp.id && i.text === 'UP 1:12'), 'Text (Up) changes the label');
ok(near(spotElevation(doc, regen, [4500, 0], planOf(L1.id)), 375), 'a spot elevation on the ramp reads its sloped surface (375 halfway up the first run)');

// ------------------------------------------------ sections
const sv = sectionView(doc, [-2000, 0], [45000, 0], 'Ramp Section', { depth: 2000 });
const sec = buildSection(doc, regen, sv, sectionGeometry(doc, regen, sv), {});
const caps = sec.items.filter((i) => i.id === ramp.id && i.t === 'shapes');
const capZ = caps.flatMap((c) => c.shapes.flatMap((s) => s.outer.map((p) => p[1])));
ok(caps.length > 0 && near(Math.max(...capZ), 3000, 1) && near(Math.min(...capZ), 0, 1), `a section along the ramp cuts its sloped solid (${caps.length} cut shapes, 0 to ${r0(Math.max(...capZ))})`);

// ------------------------------------------------ editing
doc.run('t', () => doc.setEl(ramp.id, { topOffset: -600 }));
g = regen.get(ramp.id);
ok(near(g.z1, 2400) && near(1 / g.slope, 15, 1e-6) && near(regen.get(rails[0].id).path.slice(-1)[0][2], 2400), 'a lower Top Offset makes it gentler (1:15) and the railings follow');
doc.run('t', () => doc.setEl(ramp.id, { topOffset: 0, width: 1500 }));
g = regen.get(ramp.id);
ok(near(g.width, 1500) && near(G.bbox(g.landings[0].poly).maxY - G.bbox(g.landings[0].poly).minY, 1500) && regen.get(rails[0].id).path.every((p) => Math.abs(Math.abs(p[1]) - 700) < 1), 'Width widens the runs, landings and moves the railings');
// Edit Sketch: the runs load; Esc takes the last two off; two new runs turn the ramp north
const ed = new RampTool(ramp.id);
ed.start();
ok(ed.runs.length === 4 && ed.railings === true && /reaches the top/.test(prompt), 'Edit Sketch loads the runs and the railings setting');
ed.escape(); ed.escape();
ok(ed.runs.length === 2 && near(ed.needs().remaining, 18000), 'Esc takes runs off (18000 left to place)');
ok(ed.ghosts(pv)[0].replaces === ramp.id && ed.ghosts(pv)[1].replaces === rails[0].id, 'its 3D preview stands in for the ramp and its railings');
ed.onDown({ p: [20250, 750] }); ed.onDown({ p: [20250, 20000] });
ed.onDown({ p: [20250, 11250] }); ed.onDown({ p: [20250, 30000] });
const er = doc.el(ramp.id);
g = regen.get(ramp.id);
ok(er.runs.length === 4 && near(er.runs[3].b[1], 20250) && near(g.z1, 3000) && g.landings[1].turn && doc.byCat('railing').filter((r) => r.hostId === ramp.id).length === 2 && selection[0] === ramp.id, 'Finish puts the new runs on the same ramp (now turning north), keeps its railings and selects it');
ok(near(G.bbox(g.landings[1].poly).maxX - G.bbox(g.landings[1].poly).minX, 1500), 'the quarter-turn landing is square to the 1500 width');
// run end grips edit the run; the slope follows
doc.run('Drag Run End', () => doc.setEl(ramp.id, { runs: er.runs.map((q, j) => (j === 3 ? { ...q, b: [q.b[0], q.b[1] + 4500] } : q)) }));
g = regen.get(ramp.id);
ok(near(g.total, 40500) && near(1 / g.slope, 13.5, 1e-6), 'lengthening a run makes the ramp gentler (1:13.5)');
doc.undo();
ok(near(regen.get(ramp.id).total, 36000), 'undo puts the run back');

// ------------------------------------------------ modify tools
const before = JSON.stringify(doc.el(ramp.id).runs);
doc.run('Move', () => moveElements([ramp.id], [1000, 2000]));
ok(near(doc.el(ramp.id).runs[0].a[0], 1000) && near(doc.el(ramp.id).runs[0].a[1], 2000) && near(regen.get(rails[0].id).path[0][1] - 2000, 700, 1), 'Move moves the runs, and the railings come along');
doc.undo();
ok(JSON.stringify(doc.el(ramp.id).runs) === before, 'Undo restores it');
const nRamps = doc.byCat('ramp').length, nRails = doc.byCat('railing').length;
let map;
doc.run('Copy', () => { map = copyElements([ramp.id], [0, -30000]); });
const copy = doc.el(map.get(ramp.id));
ok(copy && doc.byCat('ramp').length === nRamps + 1 && doc.byCat('railing').length === nRails + 2 && doc.byCat('railing').filter((r) => r.hostId === copy.id).length === 2 && near(copy.runs[0].a[1], -30000), 'Copy copies the ramp with its railings');
doc.run('Rotate', () => rotateElements([copy.id], [0, -30000], Math.PI / 2));
ok(near(doc.el(copy.id).runs[0].b[0], 0) && near(doc.el(copy.id).runs[0].b[1], -21000) && near(regen.get(copy.id).total, 36000), 'Rotate turns its runs');
doc.run('Mirror', () => mirrorElements([copy.id], [-5000, 0], [-5000, 1], false));
ok(near(doc.el(copy.id).runs[0].a[0], -10000) && near(regen.get(copy.id).z1, 3000), 'Mirror reflects it');
doc.run('Delete', () => deleteElements([copy.id]));
ok(!doc.el(copy.id) && doc.byCat('railing').length === nRails, 'Delete removes it and its railings');
doc.undo();
ok(doc.el(copy.id) && doc.byCat('railing').length === nRails + 2, 'and undo brings both back');

// ------------------------------------------------ save and reopen
const json = JSON.parse(JSON.stringify(doc.toJSON()));
const back = new Doc(json, { clientId: 'ramp02', user: 'Test' });
const regen2 = new Regen(back);
ok(back.byCat('ramp').length === doc.byCat('ramp').length && regen2.get(ramp.id).sig === regen.get(ramp.id).sig && back.byCat('railing').filter((r) => r.hostId === ramp.id).length === 2, 'saved and reopened, the ramps and their railings are the same');

// ------------------------------------------------ schedules
const sch = scheduleView(doc, 'ramp', 'Ramp Schedule');
const rows = scheduleRows(doc, regen, sch);
const slopeCol = rows.columns.findIndex((c) => c.key === 'rampSlope');
ok(rows.rows.length === doc.byCat('ramp').length && slopeCol >= 0 && FIELD_DEFS.rampSlope.get(ramp, ctx) === '1 : 12 (8.3%)', `a ramp schedule lists ${rows.rows.length} ramps with their slope, rise, length and width`);

// ------------------------------------------------ IFC
const require = createRequire(import.meta.url);
const W = require('../../../vendor/web-ifc/node/web-ifc-api-node.js');
const api = new W.IfcAPI();
api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', ROOT)), true);
await api.Init();
const stats = {};
const text = exportIFC(doc, regen, { stats });
const OUT = new URL('tests/out/', ROOT);
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
const file = fileURLToPath(new URL('ramps.ifc', OUT));
writeFileSync(file, text);
const m = api.OpenModel(new TextEncoder().encode(text));
const ids = (code) => { const v = api.GetLineIDsWithType(m, code); return [...Array(v.size()).keys()].map((i) => v.get(i)); };
const lines = (code) => ids(code).map((id) => api.GetLine(m, id));
const nRuns = doc.byCat('ramp').reduce((s, e) => s + regen.get(e.id).runs.length, 0);
const nLand = doc.byCat('ramp').reduce((s, e) => s + regen.get(e.id).landings.length, 0);
ok(ids(W.IFCRAMP).length === doc.byCat('ramp').length && ids(W.IFCRAMPFLIGHT).length === nRuns, `IfcRamp x${ids(W.IFCRAMP).length} with IfcRampFlight x${ids(W.IFCRAMPFLIGHT).length} (one per run)`);
ok(lines(W.IFCSLAB).filter((s) => s.PredefinedType?.value === 'LANDING').length === nLand, `landings as IfcSlab LANDING (${nLand})`);
const kinds = lines(W.IFCRAMP).map((r) => r.PredefinedType?.value);
ok(kinds.includes('STRAIGHT_RUN_RAMP') && kinds.includes('HALF_TURN_RAMP'), `predefined types: ${[...new Set(kinds)].join(', ')}`);
const aggs = lines(W.IFCRELAGGREGATES);
const rampIds = new Set(ids(W.IFCRAMP));
ok(aggs.filter((a) => rampIds.has(a.RelatingObject.value)).length === doc.byCat('ramp').length, 'each ramp aggregates its flights and landings');
const flight = lines(W.IFCRAMPFLIGHT)[0];
ok(flight.PredefinedType?.value === 'STRAIGHT' && flight.Representation, 'flights are STRAIGHT with their sloped body');
ok(ids(W.IFCRAMPTYPE).length === 1 && /Pset_RampCommon/.test(text) && /Pset_RampFlightCommon/.test(text) && /Qto_RampFlightBaseQuantities/.test(text), 'ramp types, Pset_RampCommon, Pset_RampFlightCommon and flight quantities');
ok(ids(W.IFCRAILING).length === doc.byCat('railing').length, 'the railings on ramps export as IfcRailing');
api.CloseModel(m);
const PY = (await import('../../../tests/support.mjs')).ifcPython() || '';
if (PY && existsSync(PY)) {
  const r = spawnSync(PY, ['-I', fileURLToPath(new URL('tests/validate_ifc.py', ROOT)), file], { encoding: 'utf8', timeout: 300000 });
  for (const l of `${r.stdout}`.split(/\r?\n/).filter((x) => /^(Validation|Products|Geometry|GlobalIds|RESULT)/.test(x))) console.log(`  ${l}`);
  ok(r.status === 0, 'ifcopenshell validates ramps.ifc');
} else console.log('  (ifcopenshell validation skipped: set IFC_PYTHON)');

console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
