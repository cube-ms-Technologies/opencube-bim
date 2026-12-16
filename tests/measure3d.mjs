// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Measure in 3D views snaps to the model as in Revit or Navisworks (src/views/modelSnap.js): the
// nearest corner, the middle of an edge, a point on an edge, or the face, each only where it can
// be seen. A real three.js scene and camera stand in for a 3D view:
//   node tests/measure3d.mjs
import './harness.mjs';

const THREE = await import('three');
const { app } = await import('../src/ctx.js');
const { mergeSegments, snapCandidates, modelSnap, SNAP_LABEL } = await import('../src/views/modelSnap.js');
const { MeasureTool } = await import('../src/tools/dim.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near3 = (P, Q, t = 0.5) => !!P && !!Q && Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]) <= t;

// ---------------------------------------------------------------- joining edge pieces
{
  // one straight edge in three pieces (a triangulation splits it), and a corner edge
  const L = mergeSegments([[[0, 0, 0], [1000, 0, 0]], [[1000, 0, 0], [2500, 0, 0]], [[4000, 0, 0], [2500, 0, 0]], [[4000, 0, 0], [4000, 3000, 0]]]);
  ok(L.length === 2, `pieces along one line join into one edge; the corner stays two edges (${L.length})`);
  const long = L.find((l) => Math.abs(l.a[1] - l.b[1]) < 1e-9);
  ok(long && Math.min(long.a[0], long.b[0]) === 0 && Math.max(long.a[0], long.b[0]) === 4000, 'the joined edge runs 0 to 4000, so its middle is at 2000');
  // a T: the branch stays apart, the straight run is one
  const T = mergeSegments([[[0, 0, 0], [500, 0, 0]], [[500, 0, 0], [1000, 0, 0]], [[500, 0, 0], [500, 800, 0]]]);
  ok(T.length === 2, `at a T the straight run joins and the branch stays (${T.length})`);
  // pieces that only touch at an angle are not joined
  ok(mergeSegments([[[0, 0, 0], [1000, 0, 0]], [[1000, 0, 0], [2000, 10, 0]]]).length === 2, 'pieces meeting at an angle stay two edges');
}

// ---------------------------------------------------------------- choosing among snaps (on screen)
{
  // top view, 0.1 px per mm, origin at (100, 100): a 1000 x 600 rectangle's edges
  const project = (P) => [100 + P[0] * 0.1, 100 - P[1] * 0.1, 0];
  const onLine = (a, b, sx, sy) => {
    const p = [(sx - 100) / 0.1, (100 - sy) / 0.1];
    const ab = [b[0] - a[0], b[1] - a[1]], q = ab[0] ** 2 + ab[1] ** 2;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / q));
    return [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + (b[2] - a[2]) * t];
  };
  const R = [[0, 0, 0], [1000, 0, 0], [1000, 600, 0], [0, 600, 0]];
  const lines = R.map((p, i) => ({ a: p, b: R[(i + 1) % 4], id: 'slab' }));
  const at = (sx, sy, extra = {}) => snapCandidates({ lines, sx, sy, project, onLine: (a, b) => onLine(a, b, sx, sy), ...extra })[0];
  let s = at(103, 98);
  ok(s?.kind === 'end' && near3(s.P, [0, 0, 0]), `next to a corner: Endpoint at the corner (${s?.kind} ${s?.P})`);
  s = at(152, 102);
  ok(s?.kind === 'mid' && near3(s.P, [500, 0, 0]), `next to the middle of an edge: Midpoint (${s?.kind} ${s?.P})`);
  s = at(127, 103);
  ok(s?.kind === 'edge' && near3(s.P, [270, 0, 0]), `elsewhere along an edge: On edge, the nearest point of the edge (${s?.kind} ${s?.P?.map(Math.round)})`);
  ok(!at(150, 70), 'in the middle of the rectangle, away from its edges: no edge snap (the face is taken instead)');
  s = at(106, 99);
  ok(s?.kind === 'end', 'a corner 6 px away still beats the edge it is on');
  s = at(103, 98, { allow: (k) => k !== 'end' });
  ok(s?.kind === 'edge', 'with Endpoint snaps off, the edge is taken');
  s = snapCandidates({ lines, points: [{ P: [500, 300, 0], kind: 'center', id: 'col' }], sx: 151, sy: 71, project })[0];
  ok(s?.kind === 'center' && s.id === 'col', 'a key point (a column centre) snaps as Centre');
  ok(SNAP_LABEL.end === 'Endpoint' && SNAP_LABEL.mid === 'Midpoint' && SNAP_LABEL.edge === 'On edge' && SNAP_LABEL.face === 'On face', 'each kind has a name to show');
}

// ---------------------------------------------------------------- in a 3D scene
// a 2000 x 2000 x 1000 box (a footing) and, in front of its near lower corner, a post that hides it
const root = new THREE.Group();
root.scale.setScalar(0.001);
const objs = new Map();
function addBox(id, min, max) {
  const g = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  g.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  mesh.userData = { id };
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25));
  edges.userData = { id, edge: true };
  group.add(mesh, edges);
  root.add(group);
  objs.set(id, { group, meshes: [mesh], cat: 'footing' });
}
addBox('box', [0, 0, 0], [2000, 2000, 1000]);
addBox('post', [2650, -1150, 0], [2950, -850, 1000]);
root.updateMatrixWorld(true);
app.scene3d = { objs, meshes: () => [...objs.values()].flatMap((o) => o.meshes) };
app.snaps = { enabled: true, end: true, mid: true, center: true, near: true };
const cam = new THREE.PerspectiveCamera(40, 800 / 600, 0.05, 500);
cam.position.set(6, -5, 4); cam.up.set(0, 0, 1); cam.lookAt(1, 1, 0.5);
cam.updateMatrixWorld(); cam.updateProjectionMatrix();
const v = {
  kind: '3d', cam, W: 800, H: 600, dpr: 1,
  project(p) { const q = new THREE.Vector3(p[0] / 1000, p[1] / 1000, p[2] / 1000).project(cam); return [(q.x + 1) / 2 * 800, (1 - q.y) / 2 * 600, q.z]; },
  pick(sx, sy) { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2((sx / 800) * 2 - 1, -(sy / 600) * 2 + 1), cam); return r.intersectObjects(app.scene3d.meshes(), false)[0] || null; },
  clipPlanes() { return []; },
  snapPts3d() { return []; },
};
const S = (P) => v.project(P);
{
  const C = [2000, 0, 1000]; // a top corner, seen
  let [x, y] = S(C);
  let s = modelSnap(v, x + 4, y + 3);
  ok(s?.kind === 'end' && near3(s.P, C), `a seen corner of the box: Endpoint (${s?.kind} ${s?.P?.map(Math.round)})`);
  const M = [2000, 1000, 1000]; // middle of a top edge
  [x, y] = S(M);
  s = modelSnap(v, x + 3, y - 2);
  ok(s?.kind === 'mid' && near3(s.P, M), `the middle of a top edge: Midpoint (${s?.kind} ${s?.P?.map(Math.round)})`);
  const E = [2000, 1600, 1000]; // a point along that edge
  [x, y] = S(E);
  s = modelSnap(v, x + 2, y + 3);
  ok(s?.kind === 'edge' && Math.abs(s.P[0] - 2000) < 1 && Math.abs(s.P[2] - 1000) < 1 && Math.abs(s.P[1] - 1600) < 80, `along that edge: On edge, on the edge itself (${s?.kind} ${s?.P?.map(Math.round)})`);
  const F = [1000, 1000, 1000]; // the middle of the top face
  [x, y] = S(F);
  s = modelSnap(v, x, y);
  ok(s?.kind === 'face' && near3(s.P, F, 5) && s.normal && Math.abs(s.normal[2] - 1) < 1e-6, `the middle of the top face: On face, with the face's normal (${s?.kind})`);
  // the box's far bottom corner is behind the box: never taken
  const H = [0, 2000, 0];
  [x, y] = S(H);
  s = modelSnap(v, x, y);
  ok(!s || !near3(s.P, H, 1), `a corner hidden behind the box is not snapped to (${s?.kind} ${s?.P?.map(Math.round)})`);
  // the box's near lower corner is behind the post
  const P0 = [2000, 0, 0];
  [x, y] = S(P0);
  ok(v.pick(x, y)?.object.userData.id === 'post', 'the post stands in front of the box\'s near lower corner');
  s = modelSnap(v, x + 2, y + 2);
  ok(s && !near3(s.P, P0, 1), `a corner hidden behind another element is not snapped to (${s?.kind} ${s?.id})`);
  // with snaps off, only the face
  app.snaps.enabled = false;
  [x, y] = S(C);
  s = modelSnap(v, x - 6, y + 8);
  ok(s?.kind === 'face', `with snaps off, the face under the pointer (${s?.kind})`);
  app.snaps.enabled = true;
}

// ---------------------------------------------------------------- Measure takes the snapped points
{
  app.ui = { setPrompt() {}, activeView: v };
  const t = new MeasureTool();
  const A = [2000, 0, 1000], B = [2000, 2000, 1000];
  const [ax, ay] = S(A), [bx, by] = S(B);
  t.on3dMove(ax + 4, ay + 3, {}, v);
  ok(t.h3?.kind === 'end', 'hovering near a corner shows an Endpoint snap');
  t.on3dDown(ax + 4, ay + 3, { button: 0 }, v);
  t.on3dDown(bx - 3, by + 4, { button: 0 }, v);
  const d = t.r3 && Math.hypot(...t.r3[1].map((q, i) => q - t.r3[0][i]));
  ok(near3(t.r3?.[0], A) && near3(t.r3?.[1], B) && Math.abs(d - 2000) < 0.5, `two clicks near two corners measure exactly 2000 between them (${d})`);
  // drawing it does not throw (marker, edge and name)
  const calls = [];
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (k === 'measureText' ? () => ({ width: 40 }) : (..._a) => calls.push(k))), set: (o, k, val) => { o[k] = val; return true; } });
  t.on3dMove(ax + 4, ay + 3, {}, v);
  t.draw3d(ctx, v);
  ok(calls.includes('fillText'), 'the snap\'s name is written beside the cursor');
}

// ---------------------------------------------------------------- far from the project's zero
// the scene's buffers are measured from an origin near the model (src/views/scene3d.js), which the
// root's position adds back: the snaps are in the model's own coordinates all the same
{
  const O = [512000000, 2800000, 0];
  root.position.set(O[0] / 1000, O[1] / 1000, O[2] / 1000);
  root.updateMatrixWorld(true);
  cam.position.set(O[0] / 1000 + 6, O[1] / 1000 - 5, 4); cam.lookAt(O[0] / 1000 + 1, O[1] / 1000 + 1, 0.5);
  cam.updateMatrixWorld();
  const C = [O[0] + 2000, O[1], 1000];
  const [x, y] = S(C);
  const s = modelSnap(v, x + 4, y + 3);
  ok(s?.kind === 'end' && near3(s.P, C, 1), `512 km from the zero, the corner snaps where it is in the model (${s?.kind} ${s?.P?.map((q, i) => Math.round(q - O[i]))} from the origin)`);
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
