// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Parking bays as a plugin (plugins/site-parking): node plugins/site-parking/tests/bays.mjs
//
//   brings      the open edition loads it; its plugin.json says what its index.ts says; it brings the
//               geometry, 3D part, plan pass, IFC pass, move and raise of the core's class Parking
//   geometry    a bay's painted lines on its storey plus its offset, its middle and its number; none,
//               and no error, for a record without four corners
//   moves       it moves, turns and mirrors corner by corner, and rises by its offset
//   drawing     a plan draws the bay, its three painted lines and its number, and snaps to the lines
//   ifc         it is written to IFC as an IfcBuildingElementProxy named Parking bay, with its body
//   unloaded    the core has none of it; a project keeps its bays, which draw nothing; loading the
//               plugin again draws them as before
import { requirers, dependants } from '../../../tests/harness.mjs';
import fs from 'node:fs';

const { app, actions } = await import('../../../src/plugin.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const reg = await import('../../../src/kernel/api.js');
const { newProject, planView, moveElements, rotateElements, mirrorElements, raiseElements } = await import('../../../src/plugin/model.js');
const { Regen, partsFor } = await import('../../../src/plugin/geometry.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { bayGeometry, LINE, PAINT } = await import('../bay.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ID = 'site-parking';
const near = (a, b, tol = 1e-6) => Math.abs(a - b) < tol;
const samePts = (a, b) => a.length === b.length && a.every((p, i) => near(p[0], b[i][0]) && near(p[1], b[i][1]));

const doc = newProject({ clientId: 'bays1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen; app.selection = new Set();
app.ui = { toast() {}, closeMenus() {}, setTool() {} };
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
actions.setContext(() => ({ app, doc, regen }));
const [L1] = doc.levels();
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L1.id) || planView(doc, L1.id);
const drawn = (id) => buildPlan(doc, regen, doc.view(plan.id)).items.filter((it) => it.id === id);

// ---------------------------------------------------------------- brings
const def = (await import('../index.js')).default;
const manifest = JSON.parse(fs.readFileSync(new URL('../plugin.json', import.meta.url), 'utf8'));
ok(plugins.isActive(ID), 'the open edition loads it');
ok(['id', 'version', 'schemaVersion', 'requires', 'optional'].every((k) => JSON.stringify(def[k]) === JSON.stringify(manifest[k])), 'its plugin.json says what its index.ts says: id, version, schemaVersion, requires and optional');
const all = () => reg.regen.has('parking') && reg.solids.has('parking') && reg.solids.get('parking').meshPick && !reg.solids.get('parking').cut
  && reg.planDisplay.has('parking') && reg.ifcExport.has('parking') && reg.transforms.of('parking').length === 1 && reg.raises.has('parking');
ok(all() && reg.categories.get('parking')?.plugin !== ID, 'it brings the geometry, 3D part (picked by its mesh, not cut), plan pass, IFC pass, move and raise of Parking, a class the core keeps');

// ---------------------------------------------------------------- geometry
// A 2500 x 5000 bay with its aisle side (A, B) along y = 0, its back along y = 5000.
const corners = [[0, 0], [2500, 0], [2500, 5000], [0, 5000]];
let bay = doc.run('Add Bay', () => doc.addEl({ cat: 'parking', levelId: L1.id, offset: 0, corners, mark: '12' }));
{
  const g = regen.get(bay.id);
  const z0 = doc.elev(L1.id);
  ok(g && g.z0 === z0 && g.z1 === z0 + PAINT && samePts(g.corners, corners) && samePts([g.mid], [[1250, 2500]]) && g.label === '12',
    'a bay\'s geometry: on its storey, painted 5 mm proud of it, its corners, its middle and its number');
  ok(g.lines.length === 3 && samePts(g.lines.flat(), [[0, 0], [0, 5000], [0, 5000], [2500, 5000], [2500, 5000], [2500, 0]]),
    'three painted lines: down both sides and across the back, the aisle side open');
  // each line is a strip inside the bay: its top and its four sides, 10 triangles (none under it, on the floor)
  const xs = [], ys = [];
  for (let i = 0; i < g.pos.length; i += 3) { xs.push(g.pos[i]); ys.push(g.pos[i + 1]); }
  ok(g.pos.length === 3 * 10 * 9 && Math.min(...xs) === 0 && Math.max(...xs) === 2500 && Math.min(...ys) === 0 && Math.max(...ys) === 5000
    && xs.some((x) => near(x, LINE)) && ys.some((y) => near(y, 5000 - LINE)), 'its 3D part: a 100 mm strip inside the bay along each painted line, its top and four sides (30 triangles)');
  const parts = partsFor(bay, g, 'medium');
  ok(parts.length === 1 && parts[0].mat === 'm-default' && parts[0].pos.length === g.pos.length, 'one part, in its material (the default where neither it nor its type names one)');
  const bad = [{ ...bay, corners: corners.slice(0, 3) }, { ...bay, corners: [[0, 0], [1, 1], [2, 'x'], [3, 3]] }, { ...bay, corners: undefined }];
  ok(bad.every((e) => bayGeometry(regen, e) === null), 'a record without four corners (one from a damaged file) has no geometry, and that is not an error');
}

// ---------------------------------------------------------------- moves
doc.run('Move', () => moveElements([bay.id], [1000, 500]));
bay = doc.el(bay.id);
ok(samePts(bay.corners, corners.map(([x, y]) => [x + 1000, y + 500])), 'it moves corner by corner');
doc.run('Rotate', () => rotateElements([bay.id], [1000, 500], Math.PI / 2));
bay = doc.el(bay.id);
ok(samePts(bay.corners, [[1000, 500], [1000, 3000], [-4000, 3000], [-4000, 500]]), 'it turns corner by corner');
doc.run('Mirror', () => mirrorElements([bay.id], [0, 0], [0, 1], false));
bay = doc.el(bay.id);
ok(samePts(bay.corners, [[-1000, 500], [-1000, 3000], [4000, 3000], [4000, 500]]) && regen.get(bay.id).pos.length === 3 * 10 * 9,
  'it mirrors corner by corner, and its lines are still made (the corners now run the other way round)');
doc.run('Raise', () => raiseElements([bay.id], 300));
bay = doc.el(bay.id);
ok(bay.offset === 300 && regen.get(bay.id).z0 === doc.elev(L1.id) + 300, 'it rises by its offset');
doc.undo(); doc.undo(); doc.undo(); doc.undo();
bay = doc.el(bay.id);
ok(samePts(bay.corners, corners) && !bay.offset, 'each is one undo step');

// ---------------------------------------------------------------- drawing
const items = drawn(bay.id);
{
  ok(items.some((it) => it.t === 'poly' && it.pick === 'area' && samePts(it.pts, corners)) && items.filter((it) => it.t === 'line' && it.pick === 'edge').length === 3
    && items.some((it) => it.t === 'text' && it.text === '12' && samePts([it.p], [[1250, 2500]])), `a plan draws the bay, its three painted lines and its number (${items.length} items)`);
  const { snaps } = buildPlan(doc, regen, doc.view(plan.id));
  const segs = (snaps?.segs || []).filter((s) => s.id === bay.id || s[2] === bay.id);
  ok(segs.length === 3, `it snaps to its painted lines (${segs.length})`);
  doc.run('Lower', () => doc.setEl(bay.id, { offset: -50000 }));
  ok(drawn(bay.id).length === 0, 'a bay below the plan\'s view range is not drawn');
  doc.undo();
}

// ---------------------------------------------------------------- ifc
if (actions.list().some((a) => a.id === 'io.exportIFC')) {
  const { text } = await actions.run('io.exportIFC', {});
  const proxy = (text.match(/^#\d+=IFCBUILDINGELEMENTPROXY\([^;]*\);/gm) || []).filter((l) => l.includes("'Parking bay'"));
  ok(proxy.length === 1 && proxy[0].includes("'12'") && proxy[0].includes('.NOTDEFINED.') && /IFCTRIANGULATEDFACESET|IFCPOLYGONALFACESET/.test(text) && /'Parking'/.test(text),
    'it is written to IFC as an IfcBuildingElementProxy named Parking bay, with its number, its body and its class');
} else console.log('SKIP IFC: this edition has no IFC export');

// ---------------------------------------------------------------- unloaded
if (requirers(ID).length) console.log(`SKIP unloading: ${requirers(ID).join(', ')} require it`);
else {
  const order = dependants(ID);
  for (const id of order) await plugins.deactivate(id);
  await plugins.deactivate(ID);
  const none = !reg.regen.has('parking') && !reg.solids.has('parking') && !reg.planDisplay.has('parking') && !reg.ifcExport.has('parking') && !reg.transforms.of('parking').length && !reg.raises.has('parking');
  regen.reset();
  ok(none && reg.categories.has('parking') && doc.el(bay.id) && !regen.get(bay.id)?.pos && drawn(bay.id).length === 0,
    'unloaded, the core has none of it: the class stays, the project keeps its bay, which has no geometry and draws nothing');
  await plugins.activate([ID, ...order.reverse()]);
  regen.reset();
  ok(all() && regen.get(bay.id)?.pos.length && JSON.stringify(drawn(bay.id)) === JSON.stringify(items), 'loaded again, it draws the bay as before');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
