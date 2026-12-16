// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Temporary dimensions of a selected element in 3D views (and the point-element ones shared
// with plans): where they are drawn, their values and what editing them does:
// node tests/tempdims3d.mjs
import './harness.mjs';

const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { app } = await import('../src/ctx.js');
const { ensureMEP } = await import('../plugins/mep-core/catalog.js');
const { tempDims, tempDims3d } = await import('../src/tools/select.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t = 1) => a != null && Math.abs(a - b) <= t;

const doc = newProject({ clientId: 'tdim3d', user: 'Test' });
app.doc = doc;
ensureMEP(doc);
app.ui = { toast() {} };
const [L1, L2] = doc.levels();
const wt = doc.defaultType('wall').id;
const ids = {};
doc.run('setup', () => {
  const W = (a, b) => doc.addEl({ cat: 'wall', typeId: wt, a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', roomBounding: true }).id;
  ids.front = W([0, 0], [8000, 0]); ids.right = W([8000, 0], [8000, 6000]); ids.back = W([8000, 6000], [0, 6000]); ids.left = W([0, 6000], [0, 0]);
  ids.win = doc.addEl({ cat: 'window', typeId: doc.defaultType('window').id, hostId: ids.front, t: 3000, sill: 900, flipFacing: false, flipHand: false }).id;
  ids.col = doc.addEl({ cat: 'column', typeId: doc.defaultType('column').id, p: [2500, 2500], rot: 0, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0 }).id;
  ids.at = doc.addEl({ cat: 'airTerminal', typeId: 'at-sd600', levelId: L1.id, p: [5000, 3500], rot: 0, offset: 2400 }).id;
  ids.duct = doc.addEl({ cat: 'duct', typeId: 'dut-rect', levelId: L1.id, a: [1000, 4500], b: [7000, 4500], offA: 2700, offB: 2700, w: 400, h: 300, system: 'sys-sa' }).id;
  ids.pipe = doc.addEl({ cat: 'pipe', typeId: 'pt-steel', levelId: L1.id, a: [1000, 5000], b: [7000, 5000], offA: 2900, offB: 2800, d: 50, system: 'sys-dcw' }).id;
  ids.beam = doc.addEl({ cat: 'beam', typeId: doc.defaultType('beam').id, a: [0, 3000], b: [8000, 3000], levelId: L2.id, offA: -150, offB: -150, usage: 'girder' }).id;
  doc.addEl({ cat: 'grid', a: [-2000, 2000], b: [10000, 2000], name: 'A' });
  ids.brace = doc.addEl({ cat: 'beam', typeId: doc.defaultType('beam').id, a: [0, 8000], b: [3000, 8000], levelId: L1.id, levelB: L2.id, offA: 0, offB: 0, usage: 'brace' }).id;
  const box = [[0, 10000], [4000, 10000], [4000, 13000], [0, 13000]];
  ids.floor = doc.addEl({ cat: 'floor', typeId: doc.defaultType('floor').id, levelId: L1.id, offset: 450, boundary: box, holes: [] }).id;
  ids.ceil = doc.addEl({ cat: 'ceiling', typeId: doc.defaultType('ceiling').id, levelId: L1.id, offset: 2700, boundary: box, holes: [] }).id;
  ids.roof = doc.addEl({ cat: 'roof', typeId: doc.defaultType('roof').id, levelId: L2.id, baseOffset: 600, slopes: [null, null, null, null], boundary: box, holes: [] }).id;
  ids.stair = doc.addEl({ cat: 'stair', typeId: doc.defaultType('stair').id, baseLevel: L1.id, baseOffset: 0, topLevel: null, topOffset: 0, height: 3000, runs: [{ a: [6000, 10000], b: [6000, 14000] }], width: 1100 }).id;
});
const fresh = () => { app.regen = new Regen(doc); };
fresh();
// a 3D view seen from the front (-y) and one from behind (+y); camera positions in metres
const front = { kind: '3d', camPos: { x: 4, y: -30, z: 15 } };
const behind = { kind: '3d', camPos: { x: 4, y: 40, z: 15 } };
const T = app.regen.get(ids.front).T;
const label = (td) => `${td.label || ''}${Math.round(td.value)}`;

// ------------------------------------------------ windows
let d = tempDims3d(ids.win, front);
ok(d.map(label).join(',') === '3000,5000,Sill 900,Head 2100', `a window shows its distances to the wall ends, sill and head (${d.map(label)})`);
const along = d.filter((td) => !td.label);
ok(along.every((td) => near(td.a[2], 900) && near(td.b[2], 900)), 'the distances run along the bottom of the opening');
ok(along.every((td) => near(td.a[1], -T / 2) && near(td.b[1], -T / 2)), 'on the wall face toward the camera');
ok(tempDims3d(ids.win, behind).filter((td) => !td.label).every((td) => near(td.a[1], T / 2)), 'and on the other face when seen from behind');
const sill = d.find((td) => td.label === 'Sill ');
ok(near(sill.a[2], 0) && near(sill.b[2], 900) && sill.away, 'the sill runs up from the level, drawn clear of the window');
doc.run('t', () => along[0].apply(2000));
fresh();
ok(near(doc.el(ids.win).t, 2000), 'typing 2000 for the distance to the left end moves the window there');
d = tempDims3d(ids.win, front);
doc.run('t', () => d.find((td) => td.label === 'Sill ').apply(1200));
fresh();
ok(doc.el(ids.win).sill === 1200, 'editing the sill raises the window');
d = tempDims3d(ids.win, front);
doc.run('t', () => d.find((td) => td.label === 'Head ').apply(2400));
fresh();
ok(doc.el(ids.win).sill === 1200 && near(app.regen.get(ids.win).z1, 2400), 'editing the head keeps the size and moves the sill');

// ------------------------------------------------ walls, columns, beams
d = tempDims3d(ids.front, front);
const h = d.find((td) => td.label === 'H ');
ok(h && near(h.value, 3000) && d.some((td) => !td.label && near(td.value, 2000) && near(td.a[2], 3000)), `a wall shows its height and, at its top, the distance to the grid (${d.map(label)})`);
ok(G_eq(h.a, [0, 0]) || G_eq(h.a, [8000, 0]), 'the height is drawn at a wall end');
doc.run('t', () => h.apply(2600));
fresh();
ok(near(app.regen.get(ids.front).z1, 2600), 'editing a wall height moves its top');
d = tempDims3d(ids.col, front);
ok(d.some((td) => td.label === 'H ') && d.some((td) => !td.label && near(td.value, 500) && near(td.a[2], 3000)), `a column shows its height and its grid distance at the top (${d.map(label)})`);
d = tempDims3d(ids.beam, front);
const bo = d.find((td) => td.label === 'Offset ');
ok(d.length === 2 && bo && near(bo.value, 150) && d.some((td) => td.label === 'L ' && near(td.value, 8000) && near(td.a[2], 3000 - 150)), `a beam below its level shows its length along its top and the offset as a length (${d.map(label)})`);
doc.run('t', () => bo.apply(300));
fresh();
ok(doc.el(ids.beam).offA === -300 && doc.el(ids.beam).offB === -300, 'editing it keeps the beam below the level');

d = tempDims3d(ids.brace, front);
const rise = d.find((td) => td.label === 'Rise ');
ok(rise && near(rise.value, 3000) && near(rise.a[0], 3000) && d.some((td) => td.label === 'L ' && near(td.value, 3000)), `a brace shows its plan length and how far it rises (${d.map(label)})`);
doc.run('t', () => rise.apply(2500));
fresh();
ok(near(doc.el(ids.brace).offB, -500), 'editing the rise lowers its top end');
doc.run('t', () => tempDims3d(ids.brace, front).find((td) => td.label === 'L ').apply(4000));
ok(near(doc.el(ids.brace).b[0], 4000), 'editing the length moves its far end');
fresh();

// ------------------------------------------------ floors, ceilings, roofs, stairs
d = tempDims3d(ids.floor, front);
ok(d.length === 1 && d[0].label === 'Offset ' && near(d[0].value, 450) && near(d[0].a[1], 10000), `a raised floor shows its offset at the corner nearest the camera (${d.map(label)})`);
doc.run('t', () => d[0].apply(300));
ok(doc.el(ids.floor).offset === 300, 'editing it sets the height offset');
d = tempDims3d(ids.ceil, front);
ok(d.length === 1 && d[0].label === 'H ' && near(d[0].value, 2700), 'a ceiling shows its height above the level');
d = tempDims3d(ids.roof, front);
ok(d.length === 1 && near(d[0].value, 600), 'a roof shows its base offset');
doc.run('t', () => d[0].apply(900));
ok(doc.el(ids.roof).baseOffset === 900, 'and editing it raises the roof');
fresh();
d = tempDims3d(ids.stair, front);
const sw = d.find((td) => td.label === 'W '), sh = d.find((td) => td.label === 'H ');
ok(sw && near(sw.value, 1100) && sh && near(sh.value, 3000), `a stair shows its width and (unconnected) height (${d.map(label)})`);
doc.run('t', () => { sw.apply(1300); sh.apply(3300); });
ok(doc.el(ids.stair).width === 1300 && doc.el(ids.stair).height === 3300, 'editing them widens and raises the stair');
fresh();

// ------------------------------------------------ MEP
d = tempDims3d(ids.at, front);
ok(d.some((td) => td.label === 'Offset ' && near(td.value, 2400)) && d.filter((td) => !td.label).length === 2, `a diffuser shows its offset and plan distances (${d.map(label)})`);
ok(d.filter((td) => !td.label).every((td) => near(td.a[2], 2400)), 'its plan distances are drawn at its height');
doc.run('t', () => d.find((td) => td.label === 'Offset ').apply(2600));
fresh();
ok(doc.el(ids.at).offset === 2600, 'editing the offset raises the diffuser');
d = tempDims3d(ids.duct, front);
ok(d.length === 1 && d[0].label === 'Elev ' && near(d[0].value, 2700), 'a horizontal duct shows its middle elevation');
doc.run('t', () => d[0].apply(2500));
fresh();
ok(doc.el(ids.duct).offA === 2500 && doc.el(ids.duct).offB === 2500, 'editing it lowers the whole run');
ok(!tempDims3d(ids.pipe, front).length, 'a sloped pipe has no single elevation to edit');

// ------------------------------------------------ plans share the point-element dimensions
const plan = { kind: 'plan' };
const pd = tempDims(ids.at, plan);
ok(pd.length === 2 && pd.some((td) => near(td.value, 1500)), `in plans a diffuser is dimensioned to the nearest grid and walls (${pd.map(label)})`);
const before = [...doc.el(ids.at).p];
doc.run('t', () => pd.find((td) => near(td.value, 1500)).apply(1000));
ok(near(Math.abs(doc.el(ids.at).p[1] - before[1]), 500), 'editing one moves the diffuser by the difference');
ok(tempDims(ids.col, plan).every((td) => near(td.value, 500)), 'structural columns are still dimensioned to grids only');
doc.run('pin', () => doc.setEl(ids.win, { pinned: true }));
fresh();
ok(!tempDims3d(ids.win, front).length, 'pinned elements show none');

function G_eq(p, q) { return near(p[0], q[0]) && near(p[1], q[1]); }
console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
