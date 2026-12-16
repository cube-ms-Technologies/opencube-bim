// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Custom objects mirrored: a copy made by Mirror, and one mirrored in place, is the mirror image of
// what it was (one not the same both sides comes out turned over, not turned), and its frame, which
// its forms are edited in, is turned over with it.
// node plugins/families-runtime/tests/mirror.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { partsFor, soupVolume } = await import('../../../src/geometry/solids.js');
const { mirrorElements } = await import('../../../src/model/ops.js');
const { createInPlace, commitFamily, famOf, frameOf, toWorld, toLocal, dirToWorld, dirToLocal } = await import('../inplace.js');
const G = await import('../../../src/core/geom.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'ipmir1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool() {}, setSelection() {} };
app.selection = new Set();
const L1 = doc.levels()[0];

// a custom object of a block off to one side of its point, and behind it, placed turned
const place = () => {
  let id;
  doc.run('Custom Object', () => {
    id = createInPlace(doc, { category: 'generic', name: 'Side Block', levelId: L1.id }).id;
    doc.setEl(id, { p: [22000, 3000], rot: 0.4 });
    const fam = structuredClone(famOf(doc, doc.el(id)));
    fam.solids = [{ kind: 'box', name: 'Block', x: '300', y: '150', z: '0', w: '200', d: '100', h: '500', mat: 'm-wood', visible: '' }];
    commitFamily(doc, doc.el(id), fam);
  });
  return id;
};
const a = place(), b = place();

// where its mesh is, on average, and its extent
const centre = (id) => {
  const pos = partsFor(doc.el(id), regen.get(id)).flatMap((p) => [...p.pos]);
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < pos.length; i += 3) { x += pos[i]; y += pos[i + 1]; z += pos[i + 2]; }
  const n = pos.length / 3;
  return [x / n, y / n, z / n];
};
const axis = [[20000, 2000], [20000 + 1000 * Math.cos(1.1), 2000 + 1000 * Math.sin(1.1)]];
const before = structuredClone(doc.el(a));
let map;
doc.run('Mirror', () => { map = mirrorElements([b], ...axis, true); });
const copy = map.get(b);
const want = G.mirror(centre(b), ...axis);
ok(copy && G.dist(want, centre(copy)) < 0.01 && Math.abs(centre(b)[2] - centre(copy)[2]) < 0.01,
  `a copy made by Mirror is its mirror image (its middle ${centre(copy).map(Math.round)}, want ${[...want, centre(b)[2]].map(Math.round)})`);
const signed = (id) => partsFor(doc.el(id), regen.get(id)).reduce((v, p) => v + soupVolume(p.pos), 0);
ok(Math.abs(regen.get(copy).volume - regen.get(b).volume) < 1 && signed(b) > 0 && Math.abs(signed(copy) - signed(b)) < 1,
  `with the same volume (${Math.round(regen.get(copy).volume / 1e6)} litres), its faces still facing out`);
doc.run('Mirror', () => mirrorElements([a], ...axis, false));
ok(G.dist(centre(a), centre(copy)) < 0.01, 'mirrored in place, it is where and as the copy is');

// its frame: a point of the object is where its mirror image is, and back
const F0 = frameOf(doc, doc.el(b)), F1 = frameOf(doc, doc.el(a));
const q = [300, 150, 250], d = [0.6, 0.8, 0];
const w0 = toWorld(F0, q), w1 = toWorld(F1, q);
ok(G.dist(G.mirror(w0, ...axis), w1) < 1e-6 && Math.abs(w0[2] - w1[2]) < 1e-6, 'its frame puts a point of the object where the mirror puts it');
ok(G.dist(toLocal(F1, w1), q) < 1e-6 && G.dist(dirToLocal(F1, dirToWorld(F1, d)), d) < 1e-9, 'and takes a point and a direction back to the object as they were');
doc.run('Mirror', () => mirrorElements([a], ...axis, false));
ok(G.dist(centre(a), centre(b)) < 0.01 && Math.abs(Math.cos(doc.el(a).rot - before.rot) - 1) < 1e-9 && !doc.el(a).mirrored, 'mirrored again, it is as it was');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
