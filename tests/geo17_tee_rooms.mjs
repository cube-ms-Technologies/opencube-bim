// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A wall ending against another's face splits the rooms there, at any angle and in a building turned any
// way: node tests/geo17_tee_rooms.mjs
// (Before, the rooms on both sides of such a wall came out as one region. Two
// causes, both in finding the enclosed regions: where the face runs along a plan axis, the polygon
// library returned the two rooms as one polygon touching itself along the wall's end; where it does not,
// the wall's end corners, rounded to the library's grid apart from the face, could fall a hair short of
// it, and the rooms joined through that hair.)
//   found      a 12 x 10 m box with one diagonal partition from the top wall to the left wall
//   sweep      the same box with a partition from the middle of the top wall at every degree from 5 to
//              175, turned 0, 90, 30 and -17 degrees: each time two rooms, with the areas the walls'
//              faces give
await import('./harness.mjs');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const deg = (d) => (d * Math.PI) / 180;
const rot = (p, a) => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
const area = (p) => Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0) / 2);
const centroid = (p) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
// the part of a convex polygon to the left of the line through a in direction d
function leftOf(poly, a, d) {
  const side = (q) => d[0] * (q[1] - a[1]) - d[1] * (q[0] - a[0]);
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], sp = side(p), sq = side(q);
    if (sp >= 0) out.push(p);
    if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}

// A W x H box of 200 mm walls (centre lines; their inner faces 100 mm in), turned by `turn`, and a 100 mm
// partition from A to B (on two of the box's lines). The two rooms are the inside of the box to either
// side of the partition's faces (50 mm either side of its line), worked out here; a room is placed in each.
function rooms(W, H, A, B, turn) {
  const doc = newProject({ clientId: 'geo17a', user: 'Tester' });
  const [L1, L2] = doc.levels().map((l) => l.id);
  const box = [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]];
  const inner = [[-W / 2 + 100, -H / 2 + 100], [W / 2 - 100, -H / 2 + 100], [W / 2 - 100, H / 2 - 100], [-W / 2 + 100, H / 2 - 100]];
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), d = [(B[0] - A[0]) / len, (B[1] - A[1]) / len], n = [-d[1], d[0]];
  const leftRoom = leftOf(inner, [A[0] + n[0] * 50, A[1] + n[1] * 50], d);
  const rightRoom = leftOf(inner, [A[0] - n[0] * 50, A[1] - n[1] * 50], [-d[0], -d[1]]);
  const ids = [];
  doc.run('box', () => {
    for (let i = 0; i < 4; i++) doc.addEl({ cat: 'wall', typeId: 'wt-gen200', a: rot(box[i], turn), b: rot(box[(i + 1) % 4], turn), baseLevel: L1, topLevel: L2, loc: 'center' });
    doc.addEl({ cat: 'wall', typeId: 'wt-gen100', a: rot(A, turn), b: rot(B, turn), baseLevel: L1, topLevel: L2, loc: 'center' });
    for (const r of [leftRoom, rightRoom]) ids.push(doc.addEl({ cat: 'room', levelId: L1, p: rot(centroid(r), turn) }).id);
  });
  const regen = new Regen(doc);
  const got = ids.map((id) => regen.get(id).area / 1e6), want = [leftRoom, rightRoom].map((r) => area(r) / 1e6);
  return { got, want, regions: regen.levelRegions(L1).regions.length, right: got.every((g, i) => Math.abs(g - want[i]) < 1e-3) };
}

// ------------------------------------------------------------------ the case found
{
  const r = rooms(12000, 10000, [0, 5000], [-6000, -6000 * Math.tan(deg(30))], 0);
  ok(r.right && r.regions === 2, `a diagonal partition from the top wall to the left wall: ${r.regions} region${r.regions === 1 ? '' : 's'}, rooms of ${r.got.map((g) => g.toFixed(3)).join(' and ')} m² (the faces give ${r.want.map((w) => w.toFixed(3)).join(' and ')})`);
}

// ------------------------------------------------------------------ every degree, the box turned four ways
for (const turn of [0, 90, 30, -17]) {
  const wrong = [];
  for (let th = 5; th <= 175; th++) {
    // from the middle of the top wall, th degrees below it, to the first of the box's lines it meets
    const A = [0, 5000], d = [Math.cos(deg(th)), -Math.sin(deg(th))];
    const t = Math.min(...[d[0] > 1e-9 ? (6000 - A[0]) / d[0] : Infinity, d[0] < -1e-9 ? (-6000 - A[0]) / d[0] : Infinity, (-5000 - A[1]) / d[1]]);
    const r = rooms(12000, 10000, A, [A[0] + d[0] * t, A[1] + d[1] * t], deg(turn));
    if (!(r.right && r.regions === 2)) wrong.push(th);
  }
  ok(!wrong.length, `the box turned ${turn} degrees, a partition at every degree from 5 to 175: ${171 - wrong.length} of 171 give two rooms with the areas of their faces${wrong.length ? ` (not at ${wrong.length > 12 ? `${wrong.slice(0, 12).join(', ')} and ${wrong.length - 12} more` : wrong.join(', ')})` : ''}`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
