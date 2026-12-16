// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Dimensions in a section, made with the Dimension tool on the edges of what the section cuts: each
// reference follows the edge it was made on (a wall's face, a wall's top, a slab's underside) when
// the element changes, not only when it moves.
// node plugins/annotate-dimensions/tests/sections.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { sectionGeometry } = await import('../../../src/views/display.js');
const { buildSection } = await import('../../views-sections/sectionView.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { DimTool } = await import('../tools.js');
const { dimLayout } = await import('../layout.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'adim2', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool(t) { app.tool = t; }, setSelection() {}, setPrompt() {}, refreshRibbon() {}, refreshOptions() {} };
app.selection = new Set();

// the sample's section across the building (along x), and a view of it as the tool sees one: the
// element under the pointer is the one named, and the edges it picks from are those the section draws
const sec = [...doc.c.views.values()].find((v) => v.kind === 'section' && !v.elevation);
let under = null;
const v = {
  kind: 'section', id: sec.id, k: 0.1,
  get view() { return doc.view(sec.id); },
  displayList: () => { const view = doc.view(sec.id); return buildSection(doc, regen, view, sectionGeometry(doc, regen, view)); },
  hitTest: () => (under ? [{ id: under, cat: doc.el(under).cat }] : []),
  snap: () => ({}),
};
const dimension = (picks, at) => {
  const tool = new DimTool();
  for (const [id, p] of picks) { under = id; tool.onDown({ sx: 0, sy: 0, raw: p, p }, v); }
  under = null;
  const n = doc.byCat('dim').length;
  if (tool.refs.length >= 2) tool.place(at, v);
  return doc.byCat('dim').length > n ? doc.byCat('dim').at(-1) : null;
};
const values = (dim) => (dim ? dimLayout(doc, regen, doc.el(dim.id), doc.view(sec.id)).segs.map((s) => Math.round(s.value)) : []);
const thicker = (el, by) => {
  const t = doc.type(el.typeId);
  doc.run('Thicker', () => { const nt = doc.add('types', { ...structuredClone(t), id: undefined, name: `${t.name} thicker`, layers: t.layers.map((l) => (l.core ? { ...l, thk: l.thk + by } : l)) }); doc.setEl(el.id, { typeId: nt.id }); });
};

// the ground storey's wall on x = 0 (230 thick, its faces at u 2385 and 2615) and the one on x = 6000
// (its near face at u 8431), and the ground slab (its underside 200 below the storey)
const L1 = doc.levels()[0];
const wallA = doc.byCat('wall').find((w) => w.a[0] === 0 && w.b[0] === 0 && w.baseLevel === L1.id);
const wallB = doc.byCat('wall').find((w) => w.a[0] === 6000 && w.b[0] === 6000 && w.baseLevel === L1.id);
const slab = doc.byCat('floor').find((f) => f.levelId === L1.id);
const z = 1500;

// a wall's two faces and the next wall's face: its thickness and the clear width beside it
const faces = dimension([[wallA.id, [2385, z]], [wallA.id, [2615, z]], [wallB.id, [8431, z]]], [5000, z + 1000]);
const before = values(faces);
thicker(wallA, 200);
const after = values(faces);
ok(before.join() === '230,5816' && after.join() === '430,5716',
  `a dimension to a wall's faces follows them when the wall is made thicker: ${before.join(' + ')} -> ${after.join(' + ')} (want 230 + 5816 -> 430 + 5716)`);

// a storey to a slab's underside: the slab's thickness, made thicker
const under1 = dimension([[L1.id, [10000, L1.elevation]], [slab.id, [10000, -200]]], [11000, 0]);
const slab0 = values(under1);
thicker(slab, 200);
const slab1 = values(under1);
ok(slab0.join() === '200' && slab1.join() === '400', `a dimension to a slab's underside follows it when the slab is made thicker: ${slab0} -> ${slab1} (want 200 -> 400)`);

// a storey to a wall's top, the wall then made lower
const top = dimension([[L1.id, [2000, L1.elevation]], [wallA.id, [2500, 3600]]], [1000, 0]);
const top0 = values(top);
doc.run('Lower', () => doc.setEl(wallA.id, { topOffset: -300 }));
const top1 = values(top);
ok(top0.join() === '3600' && top1.join() === '3300', `a dimension to a wall's top follows it when the wall is made lower: ${top0} -> ${top1} (want 3600 -> 3300)`);

// moved as a whole, each still moves with it
doc.run('Move', () => doc.setEl(wallA.id, { a: [-500, wallA.a[1]], b: [-500, wallA.b[1]] }));
ok(values(faces).join() === '430,6216', `and moved, the wall takes its faces with it: ${values(faces).join(' + ')} (want 430 + 6216)`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
