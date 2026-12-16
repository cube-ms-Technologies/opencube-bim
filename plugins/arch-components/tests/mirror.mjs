// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Placed objects mirrored: a copy made by Mirror, and one mirrored in place, is the mirror image of
// what it was, in 3D and in plan: a built-in chair (the same both sides) keeps its back where the
// mirror puts it, and an object whose definition is not the same both sides comes out turned over.
// node plugins/arch-components/tests/mirror.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { mirrorElements } = await import('../../../src/model/ops.js');
const G = await import('../../../src/core/geom.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { makeTemplate } = await import('../../families-runtime/templates.js');
const { loadFamilyInto } = await import('../../families-runtime/eval.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'acmir1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool() {}, setSelection() {} };
app.selection = new Set();
const L1 = doc.levels()[0];
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);

// an object not the same both sides: a block off to one side of its point, and behind it
const fam = makeTemplate('furniture');
fam.name = 'Side Block';
fam.types = [{ name: 'Side Block', values: {} }];
fam.params = [];
fam.solids = [{ kind: 'box', name: 'Block', x: '300', y: '150', z: '0', w: '200', d: '100', h: '500', mat: 'm-wood', visible: '' }];
let blockType;
doc.run('Load', () => { blockType = loadFamilyInto(doc, fam)[0]; });
const chairType = doc.type('fu-chair') ? 'fu-chair' : doc.typesOf('furniture').find((t) => t.shape === 'chair')?.id;

// where an object's mesh is, on average, and its plan outline's corners (as a set)
const centre = (id) => {
  const pos = partsFor(doc.el(id), regen.get(id)).flatMap((p) => [...p.pos]);
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < pos.length; i += 3) { x += pos[i]; y += pos[i + 1]; z += pos[i + 2]; }
  const n = pos.length / 3;
  return [x / n, y / n, z / n];
};
const outline = (id) => buildPlan(doc, regen, doc.view(plan.id)).items.filter((it) => it.id === id && it.t === 'poly' && it.pick === 'area').flatMap((it) => it.pts);
const sameSet = (A, B) => A.length === B.length && A.every((p) => B.some((q) => G.dist(p, q) < 0.01));
// a true mirror image: its mesh's middle is the mirror of the first's, and its outline the mirror of the first's
const axis = [[20000, 2000], [20000 + 1000 * Math.cos(1.1), 2000 + 1000 * Math.sin(1.1)]];
const imageOf = (src, img) => {
  const c0 = centre(src), c1 = centre(img), m = G.mirror(c0, ...axis);
  return G.dist(m, c1) < 0.01 && Math.abs(c0[2] - c1[2]) < 0.01 && sameSet(outline(src).map((p) => G.mirror(p, ...axis)), outline(img));
};
for (const [what, typeId] of [['a built-in chair', chairType], ['an object whose definition is not the same both sides', blockType]]) {
  let a, b, map;
  doc.run('Place', () => {
    a = doc.addEl({ cat: 'furniture', typeId, p: [22000, 3000], rot: 0.4, levelId: L1.id, offset: 0 }).id;
    b = doc.addEl({ cat: 'furniture', typeId, p: [22000, 3000], rot: 0.4, levelId: L1.id, offset: 0 }).id;
  });
  const before = structuredClone(doc.el(a));
  doc.run('Mirror', () => { map = mirrorElements([b], ...axis, true); });
  const copy = map.get(b);
  ok(copy && imageOf(b, copy), `${what}: a copy made by Mirror is its mirror image (its middle ${centre(copy).map(Math.round)}, want ${[...G.mirror(centre(b), ...axis), centre(b)[2]].map(Math.round)})`);
  doc.run('Mirror', () => mirrorElements([a], ...axis, false));
  const inPlace = doc.el(a);
  ok(G.dist(centre(a), centre(copy)) < 0.01 && sameSet(outline(a), outline(copy)) && Math.abs(Math.cos(inPlace.rot) - Math.cos(doc.el(copy).rot)) < 1e-9 && !!inPlace.mirrored === !!doc.el(copy).mirrored,
    `${what}: mirrored in place, it is where and as the copy is`);
  doc.run('Mirror', () => mirrorElements([a], ...axis, false));
  ok(G.dist(centre(a), centre(b)) < 0.01 && Math.abs(Math.cos(doc.el(a).rot - before.rot) - 1) < 1e-9 && !doc.el(a).mirrored, `${what}: mirrored again, it is as it was`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
