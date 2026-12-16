// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A group placed where a member's plugin is not loaded: node tests/group_foreign.mjs
//
// Placing a group (Place Group, Finish Edit Group, a change of an instance's type) put each member at
// its place in the new instance through the member's own class. A member whose plugin is not loaded
// has no class here and was left where the source group's member was. Now such a member keeps the
// placement on its record, as Move and Copy keep it (src/model/foreign.js): it is drawn from the same
// saved shape through it, and where its plugin is loaded again the class's own rules apply it.
//   placed    a group of a wall and a railing, placed 20 m east with railings not loaded: the wall is
//             moved, the railing's record is as it was but for its pending transform, which is the placement
//   shape     the railing's copy is drawn from the same shape, through its transform
//   mirrored  a mirrored instance: the transform mirrors
//   storey    an instance on the storey above: the railing rises to it instead of taking a storey of its own
//   back      with railings loaded again, the railing's path is the source's moved as the wall is
//   copy      the same as Copy gives the railing
const { dependants } = await import('./harness.mjs');
const { app } = await import('../src/ctx.js');
const { plugins } = await import('../src/kernel/plugins.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { createGroup, placeGroup } = await import('../src/model/groups.js');
const { copyElements, settlePending } = await import('../src/model/ops.js');
const { saveShapes } = await import('../src/model/shapes.js');
const { foreignGeo, isForeign, readTransform: read } = await import('../src/model/foreign.js');
const readTransform = (M) => (Array.isArray(M) && M.length === 16 ? read(M) : null); // (none pending: null)
const { CATS } = await import('../src/model/categories.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t = 1e-6) => a.length === b.length && a.every((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) < t);

const RAILS = CATS.railing.plugin; // (the plugin that brings railings: a class moved by its path)
const doc = newProject({ clientId: 'grpfor1', user: 'Tester' });
app.doc = doc; app.regen = new Regen(doc); app.selection = new Set(); app.ui = { toast() {}, closeMenus() {}, setTool() {} };
doc.bus.on('change', ({ changes }) => app.regen.invalidate(changes));
const [L1, L2] = doc.levels();
let wall, rail, type;
doc.run('Group', () => {
  wall = doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a: [0, 0], b: [6000, 0], baseLevel: L1.id, topLevel: L2.id, loc: 'center' }).id;
  rail = doc.addEl({ cat: 'railing', typeId: doc.defaultType('railing').id, levelId: L1.id, offset: 0, path: [[0, 2000], [6000, 2000], [6000, 5000]] }).id;
  type = createGroup([wall, rail]).type.id;
});
// as Save does for the plugins an edition names: what an element is drawn from where its plugin is not loaded
for (const [id, shape] of saveShapes(doc, app.regen, [RAILS])) doc.shapes.set(id, shape);
const src = structuredClone(doc.el(rail));

// railings not loaded (and what requires their plugin)
for (const id of [...dependants(RAILS), RAILS]) await plugins.deactivate(id);
ok(!plugins.isActive(RAILS) && isForeign(doc.el(rail)), 'railings are not loaded: the railing is an element whose plugin is not here');
app.regen = new Regen(doc);
const placed = (gid) => [...doc.elements()].filter((e) => e.groupId === gid);
const railOf = (gid) => placed(gid).find((e) => e.cat === 'railing');
const wallOf = (gid) => placed(gid).find((e) => e.cat === 'wall');
const { pendingTransform: _p, id: _i, groupId: _g, ...srcOwn } = src;
const own = (e) => { const { pendingTransform, id, groupId, gk, ...rest } = e; return rest; };

let g1, g2, g3;
const P = doc.type(type).def.p; // (the group's own point)
doc.run('Place', () => { g1 = placeGroup(type, [P[0] + 20000, P[1]], L1.id); });
{
  const k = railOf(g1), w = wallOf(g1), T = k && readTransform(k.pendingTransform);
  const { gk: _k, ...srcRest } = srcOwn;
  ok(w && near([w.a, w.b], [[20000, 0], [26000, 0]]), `the wall is placed 20 m east (${w?.a} .. ${w?.b})`);
  ok(k && JSON.stringify(own(k)) === JSON.stringify(srcRest) && T && near([T.fn([0, 0]), T.fn([1000, 0])], [[20000, 0], [21000, 0]]) && T.mirror == null && !T.dz,
    `the railing's own fields are as they were, and its pending transform is the placement (${T ? T.fn([0, 0]) : "none pending"})`);
  const geo = k && foreignGeo(doc, k);
  ok(geo?.bbox && geo.bbox.minX > 19000 && geo.bbox.maxX < 27000, `it is drawn from the source's shape, through its transform (x ${geo?.bbox?.minX?.toFixed(0)} .. ${geo?.bbox?.maxX?.toFixed(0)})`);
}
doc.run('Mirrored', () => { g2 = placeGroup(type, [P[0], P[1] - 20000], L1.id, { mirrored: true }); });
{
  const T = readTransform(railOf(g2)?.pendingTransform);
  ok(T?.mirror != null, 'a mirrored instance: its railing\'s transform mirrors');
}
doc.run('Above', () => { g3 = placeGroup(type, [P[0], P[1] + 20000], L2.id); });
{
  const k = railOf(g3), T = readTransform(k?.pendingTransform);
  ok(k?.levelId === L1.id && T && Math.abs(T.dz - (doc.elev(L2.id) - doc.elev(L1.id))) < 1e-6, `an instance on the storey above: the railing keeps its storey and rises to the other (${T?.dz} mm)`);
}
// what Copy gives the railing, for the same move
const before = new Set(doc.c.elements.keys());
doc.run('Copy', () => copyElements([rail], [20000, 0]));
const copy = [...doc.elements()].find((e) => e.cat === 'railing' && !before.has(e.id));
ok(copy?.pendingTransform && JSON.stringify(copy.pendingTransform) === JSON.stringify(railOf(g1)?.pendingTransform), 'Copy gives the railing the same transform for the same move');

// railings loaded again: the project opened, the class's rules apply what is pending
await plugins.activate([RAILS]);
const json = JSON.parse(JSON.stringify(doc.toJSON()));
settlePending(json);
const back = json.elements[railOf(g1)?.id], backUp = json.elements[railOf(g3)?.id];
ok(back && !back.pendingTransform && near(back.path, src.path.map((q) => [q[0] + 20000, q[1]])), `with railings loaded again the placed railing's path is the source's moved as the wall is (${back?.path?.[0]})`);
ok(backUp && !backUp.pendingTransform && near(backUp.path, src.path.map((q) => [q[0], q[1] + 20000])), 'and the one placed on the storey above too');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
