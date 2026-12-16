// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Columns mirrored: a copy made by Mirror, and one mirrored in place, is the mirror image of what it
// was, in plan and in IFC: an angle (not the same both sides) comes out turned over, not turned.
// node plugins/struct-framing/tests/mirror.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { mirrorElements } = await import('../../../src/model/ops.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const G = await import('../../../src/core/geom.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'sfmir1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool() {}, setSelection() {} };
app.selection = new Set();
const L1 = doc.levels()[0];

// an angle (legs of 200 and 100) and a channel, placed turned, mirrored about an oblique line
const axis = [[20000, 2000], [20000 + 1000 * Math.cos(1.1), 2000 + 1000 * Math.sin(1.1)]];
const sameSet = (A, B) => A.length === B.length && A.every((p) => B.some((q) => G.dist(p, q) < 0.01));
const outline = (id) => regen.get(id).outer;
const imageOf = (src, img) => sameSet(outline(src).map((p) => G.mirror(p, ...axis)), outline(img));
doc.run('Types', () => {
  doc.add('types', { id: 'sc-L200', cat: 'column', family: 'Steel Angle', shape: 'L', name: 'L 200 x 100 x 12', d: 200, bf: 100, t: 12, mat: 'm-steel' });
  doc.add('types', { id: 'sc-C200', cat: 'column', family: 'Steel Channel', shape: 'C', name: 'C 200 x 75', d: 200, bf: 75, tw: 6, tf: 10, mat: 'm-steel' });
});
const copies = {};
for (const [what, typeId] of [['an angle column', 'sc-L200'], ['a channel column', 'sc-C200']]) {
  let a, b, map;
  doc.run('Place', () => {
    a = doc.addEl({ cat: 'column', typeId, p: [22000, 3000], rot: 0.4, baseLevel: L1.id, height: 3000 }).id;
    b = doc.addEl({ cat: 'column', typeId, p: [22000, 3000], rot: 0.4, baseLevel: L1.id, height: 3000 }).id;
  });
  const before = structuredClone(doc.el(a));
  doc.run('Mirror', () => { map = mirrorElements([b], ...axis, true); });
  const copy = map.get(b);
  copies[typeId] = { a, copy };
  ok(copy && imageOf(b, copy), `${what}: a copy made by Mirror is its mirror image in plan`);
  doc.run('Mirror', () => mirrorElements([a], ...axis, false));
  ok(sameSet(outline(a), outline(copy)), `${what}: mirrored in place, it is where and as the copy is`);
  doc.run('Mirror', () => mirrorElements([a], ...axis, false));
  ok(sameSet(outline(a), outline(b)) && Math.abs(Math.cos(doc.el(a).rot - before.rot) - 1) < 1e-9 && !doc.el(a).mirrored, `${what}: mirrored again, it is as it was`);
}

// in IFC: the mirrored angle's section is its outline turned over (the angle profile would be the other hand)
const ifc = exportIFC(doc, regen, {});
const lines = new Map(ifc.split('\n').filter((l) => /^#\d+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l]));
const refs = (l) => (l.match(/#\d+/g) || []).slice(1);
// the extruded solids of the columns of these types: their profile, and the angle their section is turned by
const solids = [...lines.values()].filter((l) => l.includes('IFCEXTRUDEDAREASOLID(')).map((l) => {
  const [prof, pos] = refs(l);
  const dir = lines.get(refs(lines.get(pos)).at(-1)).match(/\(\(([^)]*)\)\)/)[1].split(',').map(Number);
  return { prof: lines.get(prof), ang: Math.atan2(dir[1], dir[0]) };
});
const angles = solids.filter((s) => s.prof.includes("'L 200 x 100 x 12'")), channels = solids.filter((s) => s.prof.includes("'C 200 x 75'"));
ok(angles.length === 3 && angles.filter((s) => s.prof.includes('IFCLSHAPEPROFILEDEF(')).length === 2 && angles.filter((s) => s.prof.includes('IFCARBITRARYCLOSEDPROFILEDEF(')).length === 1,
  `IFC: the mirrored copy of the angle is written as its outline turned over, the others as the angle (${angles.map((s) => s.prof.match(/IFC\w+/)[0]).join(', ')})`);
const arb = angles.find((s) => s.prof.includes('IFCARBITRARYCLOSEDPROFILEDEF('));
const poly = arb && lines.get(refs(arb.prof)[0]);
const pts = poly ? refs(poly).map((r) => lines.get(r).match(/\(\(([^)]*)\)\)/)[1].split(',').map(Number)) : [];
const own = regen.get(copies['sc-L200'].copy).prof.outer;
ok(pts.length === own.length + 1 && pts.slice(0, -1).every((p) => own.some((q) => G.dist(p, q) < 0.01)), 'and that outline is the section the copy is drawn with');
// a channel is the same both sides of its x axis: its mirror image is the channel turned by 2a - rot (a the mirror's angle)
const turned = (a, b) => Math.abs(Math.cos(a - b) - 1) < 1e-9;
ok(channels.length === 3 && channels.every((s) => s.prof.includes('IFCUSHAPEPROFILEDEF(')) && channels.filter((s) => turned(s.ang, 0.4)).length === 2 && channels.filter((s) => turned(s.ang, 2 * 1.1 - 0.4)).length === 1,
  'and a channel\'s mirrored copy is the channel, turned to where its mirror image is');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
