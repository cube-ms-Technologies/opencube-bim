// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What copies are of (src/model/ops.js, src/tools/modify.js, src/model/actions.js):
//   dims   a dimension copied or pasted with the walls it measures measures their copies, whatever
//          order the selection lists them in
//   view   Duplicate View with annotations: a dimension of its detail lines measures their copies, a
//          keynote on one is on its copy, and one on a wall is still on the wall
//   3d     a wall copied in a 3D view and pasted on its storey keeps its top storey
//   storey a dimension and a keynote copied (Copy to Storeys) or pasted (Paste to Storeys) to another storey
//          with the walls they are of go into the same kind of plan of that storey, not the one they came from;
//          a note in a view of no storey (a section) is not copied
//   pdf    an imported PDF copied by Mirror is turned over as one mirrored in place is, not only moved
//   mirror whatever Mirror turns over in place it turns over in a copy too: a keynote's leaders on its wall;
//          a dimension of the walls copied measures their copies; an aligned dimension is turned over with its
//          points, and measures what it measured
// Run:  node tests/copies.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { copyElements, mirrorElements } = await import('../src/model/ops.js');
const { pasteSnapshots } = await import('../src/tools/modify.js');
const { actions } = await import('../src/kernel/actions.js');
const { commands } = await import('../src/ui/commands.js');
const { addLevel } = await import('../src/model/ops.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const doc = newProject({ clientId: 'copy01', user: 'Tester' });
app.doc = doc; app.regen = new Regen(doc); app.selection = new Set();
app.ui = { toast() {}, closeMenus() {}, setTool() {}, setPrompt() {} };
doc.bus.on('change', ({ changes }) => app.regen.invalidate(changes));
const [L1, L2] = doc.levels();
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L1.id);
const measures = (d, ids) => d?.refs.length === 2 && d.refs.every((r, i) => r.id === ids[i]);

// ---------------------------------------------------------------- dims
{
  let w1, w2, dim;
  doc.run('Walls', () => {
    const wall = (a, b) => doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a, b, baseLevel: L1.id, topLevel: L2.id, loc: 'center' }).id;
    w1 = wall([0, 0], [0, 6000]); w2 = wall([5000, 0], [5000, 6000]);
    dim = doc.addEl({ cat: 'dim', viewId: plan.id, refs: [{ id: w1, p: [0, -2000] }, { id: w2, p: [5000, -2000] }], D: [1, 0], off: [0, -2000] }).id;
  });
  let map;
  doc.run('Copy', () => { map = copyElements([dim, w1, w2], [20000, 0]); });
  ok(measures(doc.el(map.get(dim)), [map.get(w1), map.get(w2)]), 'a dimension copied with its walls measures the copies');
  for (const order of [[dim, w1, w2], [w1, w2, dim]]) {
    app.ui.activeView = { id: plan.id, view: plan };
    const clip = { els: order.map((id) => structuredClone(doc.el(id))), ref: [0, 0], levelId: L1.id };
    let ids;
    doc.run('Paste', () => { ids = pasteSnapshots(clip, [40000, 0], L1.id); });
    const made = ids.map((id) => doc.el(id));
    ok(measures(made.find((e) => e.cat === 'dim'), made.filter((e) => e.cat === 'wall').map((e) => e.id)), `and pasted with them, the pasted ones (${order[0] === dim ? 'the dimension first' : 'the walls first'})`);
  }
}

// ---------------------------------------------------------------- view
{
  let l1, l2, dim, onLine, onWall, w;
  doc.run('Draft', () => {
    l1 = doc.addEl({ cat: 'dline', viewId: plan.id, a: [0, 10000], b: [0, 13000] }).id;
    l2 = doc.addEl({ cat: 'dline', viewId: plan.id, a: [4000, 10000], b: [4000, 13000] }).id;
    dim = doc.addEl({ cat: 'dim', viewId: plan.id, refs: [{ id: l1, p: [0, 9000] }, { id: l2, p: [4000, 9000] }], D: [1, 0], off: [0, 9000] }).id;
    w = doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a: [0, 20000], b: [6000, 20000], baseLevel: L1.id, topLevel: L2.id, loc: 'center' }).id;
    onLine = doc.addEl({ cat: 'keynote', viewId: plan.id, p: [500, 11000], hostId: l1, show: 'key', leaders: [] }).id;
    onWall = doc.addEl({ cat: 'keynote', viewId: plan.id, p: [500, 21000], hostId: w, show: 'key', leaders: [] }).id;
  });
  const { viewId } = await actions.run('views.duplicate', { view: plan.id, annotations: true }, { doc, app });
  const inCopy = [...doc.elements()].filter((e) => e.viewId === viewId);
  const copyOf = (id) => { const e = doc.el(id); return inCopy.find((c) => c.cat === e.cat && JSON.stringify(c.p || c.a || c.off) === JSON.stringify(e.p || e.a || e.off)); };
  const lines = [copyOf(l1)?.id, copyOf(l2)?.id];
  ok(lines.every(Boolean) && !lines.includes(l1) && measures(copyOf(dim), lines), 'Duplicate View with annotations: the copied dimension measures the copied detail lines');
  ok(copyOf(onLine)?.hostId === lines[0] && copyOf(onWall)?.hostId === w, 'a keynote on a detail line is on its copy, and one on a wall still on the wall');
}

// ---------------------------------------------------------------- 3d
{
  let L3, w;
  doc.run('Storey', () => { L3 = addLevel(6000).id; });
  doc.run('Wall', () => { w = doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a: [0, 30000], b: [6000, 30000], baseLevel: L1.id, topLevel: L3, loc: 'center' }).id; });
  app.ui.activeView = { kind: '3d' };
  app.selection = new Set([w]);
  commands.run('copyClipboard');
  let ids;
  doc.run('Paste', () => { ids = pasteSnapshots(app.clip, [0, 10000], L1.id); }); // (in the plan of its storey)
  const p = doc.el(ids[0]);
  ok(app.clip.levelId === L1.id && p.baseLevel === L1.id && p.topLevel === L3, `a wall copied in 3D and pasted on its storey keeps its top storey (${doc.level(p.topLevel)?.name})`);
}

// ---------------------------------------------------------------- storey
{
  const floor = (lv) => [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === lv);
  const ceiling = (lv) => [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'ceiling' && v.levelId === lv);
  let L4, L5, w1, w2, dim, kn, note;
  doc.run('Storeys', () => { L4 = addLevel(9000).id; L5 = addLevel(12000).id; });
  doc.run('Section', () => { const s = doc.add('views', { kind: 'section', name: 'Section A', a: [-1000, 52000], b: [7000, 52000], depth: 2000 }); note = doc.addEl({ cat: 'text', viewId: s.id, p: [0, 1000], text: 'In the section' }).id; });
  doc.run('Draw', () => {
    const wall = (a, b) => doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a, b, baseLevel: L1.id, topLevel: L2.id, loc: 'center' }).id;
    w1 = wall([0, 50000], [0, 56000]); w2 = wall([5000, 50000], [5000, 56000]);
    dim = doc.addEl({ cat: 'dim', viewId: plan.id, refs: [{ id: w1, p: [0, 49000] }, { id: w2, p: [5000, 49000] }], D: [1, 0], off: [0, 49000] }).id;
    kn = doc.addEl({ cat: 'keynote', viewId: ceiling(L1.id).id, p: [500, 53000], hostId: w1, show: 'key', leaders: [] }).id;
  });
  const where = (ids, lv) => {
    const made = ids.map((id) => doc.el(id));
    const d = made.find((e) => e.cat === 'dim'), k = made.find((e) => e.cat === 'keynote');
    return d?.viewId === floor(lv)?.id && k?.viewId === ceiling(lv)?.id && d.refs.every((r) => doc.el(r.id)?.baseLevel === lv) && doc.el(k.hostId)?.baseLevel === lv;
  };
  const { ids } = await actions.run('model.copyToStoreys', { ids: [w1, w2, dim, kn, note], levels: [L4] }, { doc, app });
  ok(where(ids, L4), 'Copy to Storeys: a dimension and a keynote go into the floor and ceiling plans of the storey their walls are copied to');
  ok(ids.length === 4 && !ids.some((id) => doc.el(id).cat === 'text'), `and a note in a section is not copied (${ids.length} copies)`);
  app.ui.activeView = { id: plan.id, view: plan, kind: 'plan' };
  const clip = { els: [w1, w2, dim, kn].map((id) => structuredClone(doc.el(id))), ref: [0, 0], levelId: L1.id };
  let pasted;
  doc.run('Paste to Storeys', () => { pasted = pasteSnapshots(clip, [0, 0], L5); });
  ok(where(pasted, L5), 'Paste to Storeys from a plan of the first storey: so do they');
}

// ---------------------------------------------------------------- pdf
{
  let a, b;
  doc.run('PDFs', () => { // (two pages placed alike; only what a mirror changes on the record matters here)
    const page = { cat: 'pdf', levelId: L1.id, p: [70000, 1000], rot: 0.3, spin: 0.2, w: 2000, h: 1000 };
    a = doc.addEl({ ...page }).id; b = doc.addEl({ ...page }).id;
  });
  const axis = [[75000, 0], [75000, 10000]];
  let map;
  doc.run('Mirror', () => { mirrorElements([a], ...axis, false); map = mirrorElements([b], ...axis, true); });
  const placed = (e) => JSON.stringify([e.p, Number(e.rot?.toFixed(9)), !!e.mirrored, e.spin]);
  const copy = doc.el(map.get(b));
  ok(copy && placed(copy) === placed(doc.el(a)) && copy.mirrored, `an imported PDF copied by Mirror is turned over as one mirrored in place (${copy ? placed(copy) : 'none'})`);
}

// ---------------------------------------------------------------- mirror
{
  const sets = [];
  doc.run('Draw', () => {
    for (let i = 0; i < 2; i++) {
      const wall = (x) => doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a: [x, 60000], b: [x, 66000], baseLevel: L1.id, topLevel: L2.id, loc: 'center' }).id;
      const w1 = wall(80000), w2 = wall(84000);
      const kn = doc.addEl({ cat: 'keynote', viewId: plan.id, p: [82000, 63000], hostId: w1, show: 'key', leaders: [{ end: [-2000, 0], elbow: [-1000, 500] }] }).id;
      const dim = doc.addEl({ cat: 'dim', viewId: plan.id, refs: [{ id: w1, p: [80000, 59000] }, { id: w2, p: [84000, 59000] }], D: [1, 0], off: [0, 59000] }).id;
      sets.push([w1, w2, kn, dim]);
    }
  });
  const axis = [[90000, 0], [90000, 1000]];
  let map;
  doc.run('Mirror', () => { mirrorElements(sets[0], ...axis, false); map = mirrorElements(sets[1], ...axis, true); });
  const [, , knIn] = sets[0], [w1, w2, kn, dim] = sets[1];
  const leaders = (id) => JSON.stringify([doc.el(id)?.p, doc.el(id)?.leaders]);
  ok(map.get(kn) && leaders(map.get(kn)) === leaders(knIn), `a keynote copied by Mirror has its leaders turned over as one mirrored in place, onto its wall (${leaders(map.get(kn))})`);
  ok(measures(doc.el(map.get(dim)), [map.get(w1), map.get(w2)]), 'a dimension copied by Mirror with its walls measures their copies');
}
{
  // an aligned dimension at 30 degrees, 1000 long, mirrored about an upright axis, in place and as a copy
  const D = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
  const aligned = () => doc.addEl({ cat: 'dim', viewId: plan.id, refs: [{ p: [80000, 70000] }, { p: [80000 + 1000 * D[0], 70000 + 1000 * D[1]] }], D, off: [79800, 70400] }).id;
  let a, b, map;
  doc.run('Draw', () => { a = aligned(); b = aligned(); });
  doc.run('Mirror', () => { mirrorElements([a], [90000, 0], [90000, 1000], false); map = mirrorElements([b], [90000, 0], [90000, 1000], true); });
  const reads = (e) => { const n = Math.hypot(...e.D); return Math.abs((e.refs[1].p[0] - e.refs[0].p[0]) * e.D[0] / n + (e.refs[1].p[1] - e.refs[0].p[1]) * e.D[1] / n); };
  const inPlace = doc.el(a), copy = doc.el(map.get(b));
  ok(Math.abs(reads(inPlace) - 1000) < 1e-6 && Math.abs(reads(copy) - 1000) < 1e-6 && Math.abs(inPlace.D[0] + D[0]) < 1e-9 && Math.abs(inPlace.D[1] - D[1]) < 1e-9,
    `an aligned dimension mirrored is turned over with its points and still measures 1000, in place (${reads(inPlace).toFixed(1)}, along ${inPlace.D.map((x) => x.toFixed(3))}) and as a copy (${reads(copy).toFixed(1)})`);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
