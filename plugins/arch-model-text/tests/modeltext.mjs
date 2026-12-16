// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 3D Text: layout, placement, plans, edits (a mirrored text takes its mirror image's place and still reads
// forwards) and IFC: node plugins/arch-model-text/tests/modeltext.mjs
// (Node has no canvas, so letters are the block stand-ins; the browser traces real fonts.)
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { moveElements, rotateElements, mirrorElements } = await import('../../../src/model/ops.js');
const G = await import('../../../src/core/geom.js');
const { cardFor } = await import('../../../src/ui/hovercard.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;
const r0 = (x) => Math.round(x);

const doc = newProject({ clientId: 'mtext01', user: 'Test' });
app.doc = doc;
const [L1] = doc.levels();
ok(doc.typesOf('modeltext').length >= 5 && doc.defaultType('modeltext')?.id === 'mt-arial300', `new projects have ${doc.typesOf('modeltext').length} Model Text types, Arial 300mm by default`);
const add = (extra) => { let id; doc.run('t', () => { id = doc.addEl({ cat: 'modeltext', typeId: 'mt-arial300', text: 'CUBE', levelId: L1.id, p: [0, 0], offset: 0, rot: 0, orient: 'flat', depth: 50, align: 'left', ...extra }).id; }); return id; };

// flat on the level: 300 mm capitals, 50 deep, standing up from the floor
const flat = add({});
let regen = new Regen(doc);
app.regen = regen;
let g = regen.get(flat);
ok(g.shapes.length === 4, `four letters (${g.shapes.length})`);
const k = 300 / 0.7; // the stand-in capitals are 0.7 em
ok(near(g.width, 4 * 0.6 * k, 1), `laid out ${r0(g.width)} mm long`);
ok(near(g.z0, 0) && near(g.z1, 50), `flat text is 50 deep from the floor (${g.z0}..${g.z1})`);
ok(near(g.bbox.maxY - g.bbox.minY, 300, 1), `and its capitals are 300 tall on plan (${r0(g.bbox.maxY - g.bbox.minY)})`);
const parts = partsFor(doc.el(flat), g);
ok(parts.length === 1 && parts[0].pos.length > 0 && parts[0].pos.every(Number.isFinite), `it builds a solid (${parts[0].pos.length / 9} triangles)`);

// upright, facing south (reading east), its baseline 2400 above the level
const up = add({ text: 'ENTRY', orient: 'upright', offset: 2400, p: [0, 5000] });
regen = new Regen(doc); app.regen = regen;
g = regen.get(up);
ok(near(g.z0, 2400) && near(g.z1, 2700), `upright text stands from 2400 to 2700 (${r0(g.z0)}..${r0(g.z1)})`);
ok(near(g.bbox.maxY, 5000) && near(g.bbox.minY, 4950), 'and stands 50 proud of its plane toward the reader (south)');

// alignment and lines
const mid = add({ text: 'AB', align: 'center', p: [10000, 0] });
regen = new Regen(doc); app.regen = regen;
g = regen.get(mid);
ok(near((g.bbox.minX + g.bbox.maxX) / 2, 10000, 30), `centred text sits around its point (${r0((g.bbox.minX + g.bbox.maxX) / 2)})`);
const two = add({ text: 'AB\nCD', p: [20000, 0] });
regen = new Regen(doc); app.regen = regen;
g = regen.get(two);
ok(g.shapes.length === 4 && near(g.bbox.minY, -480, 1), `a second line goes below the first (down to ${r0(g.bbox.minY)})`);

// plans: flat text below the cut shows its outlines; upright text above the cut does not;
// upright text crossing the cut is cut
const cutText = add({ text: 'X', orient: 'upright', offset: 1000, p: [30000, 0] });
regen = new Regen(doc); app.regen = regen;
const plan = [...doc.c.views.values()].find((x) => x.kind === 'plan' && x.sub === 'floor' && x.levelId === L1.id);
const dl = buildPlan(doc, regen, plan, {});
const itemsOf = (id) => dl.items.filter((i) => i.id === id);
ok(itemsOf(flat).some((i) => i.t === 'shapes' && i.shapes.length === 4 && i.w === 'proj'), 'the plan draws flat text as its letter outlines');
ok(!itemsOf(up).length, 'upright text above the cut plane is not drawn in the plan');
ok(itemsOf(cutText).some((i) => i.t === 'shapes' && i.w === 'cut'), 'upright text crossing the cut plane is drawn cut');

// moving and rotating
doc.run('t', () => moveElements([flat], [1000, 500]));
ok(doc.el(flat).p[0] === 1000 && doc.el(flat).p[1] === 500, 'Move moves it');
doc.run('t', () => rotateElements([flat], [1000, 500], Math.PI / 2));
regen = new Regen(doc); app.regen = regen;
g = regen.get(flat);
ok(near(doc.el(flat).rot, Math.PI / 2, 1e-6) && near(g.bbox.minX, 1000 - 300, 1), 'Rotate turns it (it now reads north)');

// mirrored: in the place of its mirror image (its extent along the mirror image's frame is the original's along
// its own), standing up and facing as its mirror image does, and still reading forwards: back along its line
{
  const axis = [[50000, 2000], [50000 + 1000 * Math.cos(1.1), 2000 + 1000 * Math.sin(1.1)]];
  const mirDir = (d) => { const m = G.sub(G.mirror(d, ...axis), G.mirror([0, 0], ...axis)); return [m[0], m[1], d[2]]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const extent = (id, { O, X, Y, N }) => {
    const pos = partsFor(doc.el(id), regen.get(id))[0].pos, out = [X, Y, N].map(() => [Infinity, -Infinity]);
    for (let i = 0; i < pos.length; i += 3) {
      const v = [pos[i] - O[0], pos[i + 1] - O[1], pos[i + 2] - O[2]];
      [X, Y, N].forEach((ax, k) => { const t = dot(v, ax); out[k][0] = Math.min(out[k][0], t); out[k][1] = Math.max(out[k][1], t); });
    }
    return out;
  };
  const imageFrame = ({ O, X, Y, N }) => ({ O: [...G.mirror(O, ...axis), O[2]], X: mirDir(X), Y: mirDir(Y), N: mirDir(N) });
  const sameExtent = (A, B) => A.every((r, k) => Math.abs(r[0] - B[k][0]) < 0.01 && Math.abs(r[1] - B[k][1]) < 0.01);
  const sameDir = (a, b) => a.every((v, k) => Math.abs(v - b[k]) < 1e-9);
  for (const orient of ['flat', 'upright']) {
    const src = add({ text: 'MIRROR', orient, p: [52000, 3000], rot: 0.4, offset: 900 }), inPlace = add({ text: 'MIRROR', orient, p: [52000, 3000], rot: 0.4, offset: 900 });
    let map;
    doc.run('Mirror', () => { map = mirrorElements([src], ...axis, true); });
    const copy = map.get(src);
    regen = new Regen(doc); app.regen = regen;
    const F = regen.get(src).frame, Fc = regen.get(copy).frame, image = imageFrame(F);
    ok(sameExtent(extent(src, F), extent(copy, image)), `${orient} text mirrored as a copy takes the place of its mirror image`);
    ok(sameDir(Fc.Y, image.Y) && sameDir(Fc.N, image.N) && sameDir(Fc.X, image.X.map((v) => -v)) && doc.el(copy).align === 'right',
      `and stands up and faces as it does, reading back along its line, aligned to the right (${doc.el(copy).align})`);
    doc.run('Mirror', () => mirrorElements([inPlace], ...axis, false));
    regen = new Regen(doc); app.regen = regen;
    ok(sameExtent(extent(inPlace, Fc), extent(copy, Fc)), `${orient} text mirrored in place is where and as the copy is`);
    doc.run('Mirror', () => mirrorElements([inPlace], ...axis, false));
    regen = new Regen(doc); app.regen = regen;
    ok(sameExtent(extent(inPlace, F), extent(src, F)) && Math.abs(Math.cos(doc.el(inPlace).rot - 0.4) - 1) < 1e-9 && doc.el(inPlace).align === 'left', `${orient} text mirrored again is as it was`);
  }
}

// a type change re-lays it out
doc.run('t', () => doc.setEl(flat, { typeId: 'mt-arial600b' }));
regen = new Regen(doc); app.regen = regen;
ok(near(regen.get(flat).z1 - regen.get(flat).z0, 50) && near(regen.get(flat).bbox.maxX - regen.get(flat).bbox.minX, 600, 1), 'the 600 mm type makes 600 mm capitals');

// hover card and IFC
const card = cardFor(up);
ok(card?.category === '3D Text' && card.rows.some(([k2, v]) => k2 === 'Text' && v === 'ENTRY'), `hover card: ${card?.category}, "${card?.rows.find((r) => r[0] === 'Text')?.[1]}"`);
const ifc = exportIFC(doc, regen, {});
ok(ifc.includes("IFCBUILDINGELEMENTPROXY(") && ifc.includes("'ENTRY'") && ifc.includes('CUBE_3DText'), 'IFC: a building element proxy named by its words, with its text, font and size');

console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
