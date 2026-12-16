// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// MEP components mirrored: a copy made by Mirror, and one mirrored in place, is the mirror image of
// what it was: a water closet or a basin (not the same front and back) keeps its back where the
// mirror puts it, with its connectors there too; a fixture from a library of objects is turned over.
// node plugins/mep-core/tests/mirror.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { partsFor, soupVolume } = await import('../../../src/geometry/solids.js');
const { typeLibraries } = await import('../../../src/kernel/api.js');
const { mirrorElements } = await import('../../../src/model/ops.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { ensureMEP } = await import('../catalog.js');
const G = await import('../../../src/core/geom.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'mepmir', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool() {}, setSelection() {} };
app.selection = new Set();
ensureMEP(doc);
const L1 = doc.levels()[0];
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);

// a library with one fixture: a block off to one side of its point and behind it, and a connector beside it
typeLibraries.add({
  family: (t) => (t.lib === 'test-side' ? { bbox: { minX: 200, maxX: 400, minY: 100, maxY: 200, minZ: 0, maxZ: 500 }, parts: [{ mat: 'm-porcelain', pos: blockPos(200, 400, 100, 200, 0, 500) }], plan: [{ t: 'line', a: [200, 100], b: [400, 200] }] } : null),
  conns: (t) => (t.lib === 'test-side' ? [{ at: [300, 50, 100], dir: [1, 0, 0], domain: 'pipe', cls: 'Sanitary', size: 50, name: 'Waste' }] : []),
});
function blockPos(x0, x1, y0, y1, z0, z1) { // (a box's triangles, facing out)
  const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  return quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap((i) => P[i]));
}
doc.run('Type', () => doc.add('types', { id: 'pf-side', cat: 'plumbFixture', family: 'Side Fixture', name: 'Side Fixture', lib: 'test-side', w: 600, d: 400, h: 500, mat: 'm-porcelain', offset: 0 }));

// where the first piece of its mesh is, on average (the body: the same both sides, so its middle mirrors exactly), and its connectors
const centre = (id) => {
  const pos = partsFor(doc.el(id), regen.get(id))[0].pos;
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < pos.length; i += 3) { x += pos[i]; y += pos[i + 1]; z += pos[i + 2]; }
  const n = pos.length / 3;
  return [x / n, y / n, z / n];
};
const conns = (id) => regen.get(id).conns;
const axis = [[20000, 2000], [20000 + 1000 * Math.cos(1.1), 2000 + 1000 * Math.sin(1.1)]];
const mirDir = (d) => { const m = G.sub(G.mirror(d, ...axis), G.mirror([0, 0], ...axis)); return [m[0], m[1], d[2]]; };
const imageOf = (src, img) => {
  const c0 = centre(src), c1 = centre(img);
  const A = conns(src), B = conns(img);
  return G.dist(G.mirror(c0, ...axis), c1) < 0.01 && Math.abs(c0[2] - c1[2]) < 0.01 && A.length === B.length && A.length > 0
    && A.every((c, i) => G.dist(G.mirror(c.p, ...axis), B[i].p) < 0.01 && Math.abs(c.p[2] - B[i].p[2]) < 0.01 && mirDir(c.dir).every((v, k) => Math.abs(v - B[i].dir[k]) < 1e-9));
};
const same = (a, b) => G.dist(centre(a), centre(b)) < 0.01 && conns(a).every((c, i) => G.dist(c.p, conns(b)[i].p) < 0.01);
for (const [what, typeId] of [['a water closet', 'pf-wc'], ['a basin', 'pf-basin'], ['a fixture from a library, not the same both sides', 'pf-side']]) {
  let a, b, map;
  doc.run('Place', () => {
    a = doc.addEl({ cat: 'plumbFixture', typeId, levelId: L1.id, p: [22000, 3000], rot: 0.4, offset: 0 }).id;
    b = doc.addEl({ cat: 'plumbFixture', typeId, levelId: L1.id, p: [22000, 3000], rot: 0.4, offset: 0 }).id;
  });
  const before = structuredClone(doc.el(a));
  doc.run('Mirror', () => { map = mirrorElements([b], ...axis, true); });
  const copy = map.get(b);
  ok(copy && imageOf(b, copy), `${what}: a copy made by Mirror is its mirror image, its connectors too (its middle ${centre(copy).map(Math.round)}, want ${[...G.mirror(centre(b), ...axis), centre(b)[2]].map(Math.round)})`);
  if (typeId === 'pf-side') {
    const symbol = (id) => buildPlan(doc, regen, doc.view(plan.id)).items.filter((it) => it.id === id && it.t === 'line').flatMap((it) => [it.a, it.b]);
    const [s0, s1] = [symbol(b), symbol(copy)];
    ok(s0.length === 2 && s1.length === 2 && s0.every((p, i) => G.dist(G.mirror(p, ...axis), s1[i]) < 0.01), `${what}: and its plan symbol is turned over with it`);
    const signed = (id) => soupVolume(partsFor(doc.el(id), regen.get(id))[0].pos);
    ok(signed(b) > 0 && Math.abs(signed(copy) - signed(b)) < 1, `${what}: its faces still facing out`);
  }
  doc.run('Mirror', () => mirrorElements([a], ...axis, false));
  ok(same(a, copy), `${what}: mirrored in place, it is where and as the copy is`);
  doc.run('Mirror', () => mirrorElements([a], ...axis, false));
  ok(same(a, b) && Math.abs(Math.cos(doc.el(a).rot - before.rot) - 1) < 1e-9 && !doc.el(a).mirrored, `${what}: mirrored again, it is as it was`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
