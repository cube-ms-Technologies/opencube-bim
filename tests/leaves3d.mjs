// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Leaves in a 3D view (MaterialFields.edges, src/views/scene3d.js):
//   node tests/leaves3d.mjs
//
// Parts whose material says `edges: false` (leaves, bark) are drawn without their edges in a shaded 3D view, where they
// would be all edges, and with them in Hidden Line, in Wireframe and in a section. Those edges are made when a view first
// draws them, from the parts as they are then: merged into a batch, or not.
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { Scene3D } = await import('../src/views/scene3d.js');
const { plantTree } = await import('../plugins/families-runtime/public.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'trees01', user: 'Tester' });
app.doc = doc;
app.regen = new Regen(doc);
const [L1, L2] = doc.levels();
let tree, wall;
doc.run('Tree', () => {
  tree = plantTree(doc, L1.id, [3000, -4000], 0, 6000);
  wall = doc.addEl({ cat: 'wall', typeId: doc.typesOf('wall').find((t) => !t.curtain).id, a: [0, 0], b: [6000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
});
const sc = new Scene3D();
app.scene3d = sc;
const v3d = { id: 'v3', kind: '3d', style: 'shaded', edges: true, vg: {}, hidden: [] }, section = { ...v3d, id: 'vs', kind: 'section' };
const lines = (id) => sc.objs.get(id).group.children.filter((c) => c.isLineSegments);
/** The edges an element shows in a view: those of its own objects, and whether the batch of leaves' edges is drawn. */
const shown = (view, style, more = {}) => {
  sc.sync(doc, app.regen, 'medium', { view });
  sc.prepare(doc, view, { selection: new Set(), style, ...more });
  return { tree: lines(tree).filter((c) => c.visible).length, wall: lines(wall).filter((c) => c.visible).length };
};
const forms = app.regen.get(tree).parts.length;
let s = shown(v3d, 'shaded', { view3d: true, batch: true });
ok(s.tree === 0 && s.wall > 0 && lines(tree).length === 0, `shaded: a tree has no edges, nor are they made; a wall has its own (${s.wall})`);
s = shown(v3d, 'consistent', { view3d: true, batch: true });
ok(s.tree === 0 && s.wall > 0, 'nor in Flat Colours');
s = shown(v3d, 'hidden', { view3d: true, batch: true });
ok(s.tree === forms && s.wall > 0 && lines(tree).every((c) => c.geometry.attributes.position.count > 0), `Hidden Line draws the edges of each of its ${forms} forms`);
const cam = { isCamera: true }, renderer = { clippingPlanes: [], render() {} };
const batches = () => { sc.renderFrame(renderer, cam); return [...sc.batches.chunks].flatMap(([key, list]) => (key === 'e|soft' ? list.map((c) => c.obj?.visible) : [])); };
ok(batches().length > 0 && batches().every(Boolean), 'merged with the other trees\' edges into a batch of their own');
s = shown(v3d, 'wireframe', { view3d: true, batch: true });
ok(s.tree === forms && batches().every(Boolean), 'and so does Wireframe');
s = shown(v3d, 'shaded', { view3d: true, batch: true });
ok(s.tree === 0 && s.wall > 0 && batches().every((x) => !x), 'shaded again: they are left out once more');
s = shown(section, 'shaded');
ok(s.tree === forms, 'a section draws them');
doc.run('Move', () => doc.setEl(tree, { p: [3500, -4000] }));
app.regen.invalidate?.([{ coll: 'elements', id: tree }]);
s = shown(v3d, 'hidden', { view3d: true, batch: true });
ok(s.tree === forms, 'a tree built again after that has them at once');

// the edges made late, from a mesh merged into a batch, are those made at once
const at = (id) => lines(id).map((c) => c.geometry.attributes.position.count);
const late = new Scene3D(), was = at(tree);
app.scene3d = late;
late.sync(doc, app.regen, 'medium', { view: v3d });
late.prepare(doc, v3d, { selection: new Set(), style: 'shaded', view3d: true, batch: true });
late.prepare(doc, v3d, { selection: new Set(), style: 'hidden', view3d: true, batch: true });
const now = late.objs.get(tree).group.children.filter((c) => c.isLineSegments).map((c) => c.geometry.attributes.position.count);
ok(now.length === was.length && now.every((n, i) => n === was[i]), `made late, they are the same (${now.reduce((a, b) => a + b, 0) / 2} lines)`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
