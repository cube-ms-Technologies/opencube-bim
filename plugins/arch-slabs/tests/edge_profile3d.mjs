// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Edge Profile (EP) in 3D views: the slab edge under the pointer is found on the slab's side, its
// top or bottom line, also where a wall stands on it, but not far behind other elements; a click
// picks it, Pick Edges Again stays on its own slab, and a recess (cut into the slab, no solid of
// its own) is found by its faces and drawn as an outline. A three.js camera stands in for the view:
//   node plugins/arch-slabs/tests/edge_profile3d.mjs
import '../../../tests/harness.mjs';

const THREE = await import('three');
const { app } = await import('../../../src/ctx.js');
const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { ensureEnvelopeKit } = await import('../../profiles/profiles.js');
const E = await import('../edgeProfile.js');
const { EdgeProfileTool, slabEdgeAt3d } = await import('../edgeTool.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'ep3d', user: 'Test' });
app.doc = doc;
app.regen = new Regen(doc);
doc.bus.on('change', (evt) => app.regen.invalidate(evt.changes));
ensureEnvelopeKit(doc);
const toasts = [];
app.toolTypes = {};
app.toolMemory = {};
const [, L2] = doc.levels();
let sid, sid2;
doc.run('Slabs', () => {
  sid = doc.addEl({ cat: 'floor', typeId: doc.defaultType('floor').id, levelId: L2.id, offset: 0, boundary: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], holes: [] }).id;
  sid2 = doc.addEl({ cat: 'floor', typeId: doc.defaultType('floor').id, levelId: L2.id, offset: 0, boundary: [[20000, 0], [26000, 0], [26000, 4000], [20000, 4000]], holes: [] }).id;
});
const g = app.regen.get(sid);

// a camera looking at the slab's front edge (y = 0) from the front, a little above
const cam = new THREE.PerspectiveCamera(40, 1000 / 700, 0.05, 500);
cam.position.set(3, -9, g.z1 / 1000 + 3); cam.up.set(0, 0, 1); cam.lookAt(3, 2, g.z1 / 1000);
cam.updateMatrixWorld(); cam.updateProjectionMatrix();
let front = null; // what the pointer's ray meets first: null (the slab) or { id, gap (m in front of the slab's edge) }
const v = {
  kind: '3d', cam, W: 1000, H: 700, dpr: 1,
  project(p) { const q = new THREE.Vector3(p[0] / 1000, p[1] / 1000, p[2] / 1000).project(cam); return [(q.x + 1) / 2 * 1000, (1 - q.y) / 2 * 700, q.z]; },
  pick(sx, sy) {
    if (!front) return null;
    const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2((sx / 1000) * 2 - 1, -(sy / 700) * 2 + 1), cam);
    // a point on the ray `gap` metres before the plane y = 0 (the slab's front face)
    const t = (0 - r.ray.origin.y) / r.ray.direction.y;
    return { object: { userData: { id: front.id } }, point: r.ray.at(t - front.gap, new THREE.Vector3()) };
  },
  clipPlanes() { return []; },
  schedule() {},
};
app.ui = { activeView: v, controllers: new Map(), toast: (m) => toasts.push(m), setPrompt() {}, refreshOptions() {}, setTool(t) { app.tool = t; t?.start?.(); }, setSelection(ids) { app.selection = new Set(ids); }, toolType: (cat) => app.toolTypes[cat] || doc.defaultType(cat)?.id };
app.selection = new Set();
const S = (P) => v.project(P);
const slabs = () => doc.byCat('floor');

{
  // on the band between the top and the bottom of the front edge, on its top line, and just off it
  const mid = [3000, 0, (g.z0 + g.z1) / 2], top = [1500, 0, g.z1], bot = [4500, 0, g.z0];
  let h = slabEdgeAt3d(v, ...S(mid).slice(0, 2), slabs());
  ok(h?.slab === sid && h.loop === -1 && h.i === 0 && h.seen, `the pointer on the slab's side picks that edge (${JSON.stringify(h)})`);
  h = slabEdgeAt3d(v, S(top)[0], S(top)[1] - 6, slabs());
  ok(h?.slab === sid && h.i === 0, 'just above its top line too');
  h = slabEdgeAt3d(v, S(bot)[0], S(bot)[1] + 6, slabs());
  ok(h?.slab === sid && h.i === 0, 'and just below its bottom line');
  // the right-hand edge (x = 6000), seen at an angle
  const right = [6000, 2000, g.z1];
  h = slabEdgeAt3d(v, S(right)[0] + 2, S(right)[1] + 2, slabs());
  ok(h?.slab === sid && h.i === 1, `the edge round the corner (${h?.i})`);
  ok(!slabEdgeAt3d(v, S(mid)[0], S(mid)[1] + 200, slabs()), 'well below the slab, nothing');
  // a wall standing in front of the edge (0.1 m): still picked, drawn dashed
  front = { id: 'wall', gap: 0.1 };
  h = slabEdgeAt3d(v, ...S(mid).slice(0, 2), slabs());
  ok(h?.slab === sid && h.i === 0 && h.seen === false, 'a wall standing on the edge does not stop it being picked (seen: false, drawn dashed)');
  // far behind something else (the other side of a building): not picked
  front = { id: 'roof', gap: 8 };
  ok(!slabEdgeAt3d(v, ...S(mid).slice(0, 2), slabs()), 'an edge far behind other elements is not picked');
  // the slab itself, or an Edge Profile on it, in front: seen
  front = { id: sid, gap: 0.2 };
  ok(slabEdgeAt3d(v, ...S(mid).slice(0, 2), slabs())?.seen === true, 'the slab itself in front of its edge does not hide it');
  front = null;
}

// ---------------------------------------------------------------- the tool in 3D
{
  const t = new EdgeProfileTool();
  app.ui.setTool(t);
  const mid = [3000, 0, (g.z0 + g.z1) / 2], right = [6000, 2000, g.z1];
  t.on3dMove(...S(mid).slice(0, 2), { button: 0 }, v);
  ok(t.hover?.i === 0, 'hovering lights the edge');
  t.on3dDown(...S(mid).slice(0, 2), { button: 0 }, v);
  t.on3dDown(S(right)[0] + 2, S(right)[1] + 2, { button: 0 }, v);
  ok(t.count === 2, `two clicks pick two edges (${t.count})`);
  const calls = [];
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (..._a) => calls.push(k)), set: (o, k, val) => { o[k] = val; return true; } });
  t.draw3d(ctx, v);
  ok(calls.filter((c) => c === 'stroke').length === 3, 'the picked edges and the one under the pointer are drawn');
  t.create();
  const ep = doc.byCat('slabEdge')[0];
  ok(ep && ep.hostId === sid && ep.edges.length === 2 && Math.abs(app.regen.get(ep.id).length - 10000) < 1, `Finish makes one Edge Profile along both (${ep && app.regen.get(ep.id).length} mm)`);
  // Pick Edges Again: only its own slab
  app.selection = new Set([ep.id]);
  const t2 = new EdgeProfileTool(ep.id);
  app.ui.setTool(t2);
  const other = [23000, 0, (g.z0 + g.z1) / 2];
  // the other slab, far to the right: the camera sees it too
  const so = S(other);
  ok(slabEdgeAt3d(v, so[0], so[1], slabs())?.slab === sid2, 'the other slab\'s edge can be picked by the tool');
  t2.on3dMove(so[0], so[1], { button: 0 }, v);
  ok(!t2.hover, 'but not while picking an Edge Profile\'s edges again (it stays on its own slab)');
  t2.on3dDown(S(right)[0] + 2, S(right)[1] + 2, { button: 0 }, v);
  t2.create();
  ok(doc.el(ep.id).edges.length === 1, 'a click on one of its edges leaves it out');
  app.ui.setTool(null);
}

// ---------------------------------------------------------------- recesses in 3D
{
  let rid;
  doc.run('Recess', () => { rid = doc.addEl({ cat: 'slabEdge', typeId: 'ep-recess', hostId: sid2, edges: [E.edgeRef(doc.el(sid2), -1, 0)] }).id; });
  const rg = app.regen.get(rid);
  ok(rg?.cut && E.edgeProfileParts(rg).length === 0, 'a recess has no solid of its own');
  const z1 = app.regen.get(sid2).z1;
  // on its floor (50 mm down, 50 mm in from the edge) and on its back face (100 mm in)
  ok(E.recessAt(doc, app.regen, sid2, [23000, 50, z1 - 50]) === rid, 'a point on the recess\'s floor is the recess');
  ok(E.recessAt(doc, app.regen, sid2, [23000, 100, z1 - 25]) === rid, 'and on its back face');
  ok(E.recessAt(doc, app.regen, sid2, [23000, 2000, z1]) === null, 'the slab\'s top away from it is not');
  ok(E.recessAt(doc, app.regen, sid, [3000, 50, z1 - 50]) === null, 'nor another slab');
  const lines = E.edgeOutline3d(rg);
  ok(lines.length >= 6 && lines.every((l) => l.pts.every((p) => p.length === 3)), `its outline in 3D: sections and lines along it (${lines.length})`);
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
