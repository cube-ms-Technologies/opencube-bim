// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Every solid faces outward: node tests/solids_outward.mjs
//
// A part's triangles are wound counter-clockwise as seen from outside it, so their normals point out of
// the solid. IFC export writes them as they are (an IfcTriangulatedFaceSet, whose faces other programs
// light, cull and measure by that winding), and the 3D view and the booleans that cut voids read them so.
// For every element of the sample project (its parts together), and each form an object is made of:
//   closed      each edge is run along once each way, by the faces that meet on it (study() says how a
//               corner of one face on the edge of another is read)
//   outward     each face looks out of the part: just outside it, along its normal, is outside the part, and
//               just inside it is in it (the winding number of the part's faces there: 0, and 1 or -1). A part of
//               several pieces that touch (a window's frame) is read so too
//   volume      what it encloses is positive
// And prism() and sweep() (src/geometry/solids.js), which most parts are made with, face outward whatever
// way round their outline is given and whichever way they are placed, a mirroring placement included.
await import('./harness.mjs');
const { Regen } = await import('../src/geometry/regen.js');
const { partsFor, prism, sweep } = await import('../src/geometry/solids.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const { buildSolid } = await import('../plugins/families-runtime/build.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

/**
 * How a mesh's triangles meet: { closed, volume, inward }. Corners within 0.01 mm are one. Closed is
 * read along each line edges lie on, so that a corner of one face on the edge of another (a T-junction:
 * the faces still meet, as where a window's sill lies on the bottom of a wall's layer) closes it too:
 * along every line, the edges that run one way cover exactly what those running the other way cover.
 */
export function study(pos) {
  const P = (i) => [Math.round(pos[i] * 100), Math.round(pos[i + 1] * 100), Math.round(pos[i + 2] * 100)];
  const lines = new Map(), o = [pos[0], pos[1], pos[2]];
  let volume = 0;
  for (let i = 0; i + 8 < pos.length; i += 9) {
    const T = [P(i), P(i + 3), P(i + 6)], k = T.map(String);
    if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue; // (a triangle with no area)
    for (let e = 0; e < 3; e++) {
      const p = T[e], q = T[(e + 1) % 3];
      // its line: a direction (one way round: s says which way this edge runs), and its foot nearest the origin
      let u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], s = 1;
      const L = Math.hypot(...u);
      u = u.map((x) => x / L);
      const lead = u.find((x) => Math.abs(x) > 1e-9);
      if (lead < 0) { u = u.map((x) => -x); s = -1; }
      const tp = p[0] * u[0] + p[1] * u[1] + p[2] * u[2], tq = q[0] * u[0] + q[1] * u[1] + q[2] * u[2];
      const dir = String(u.map((x) => Math.round(x * 1e4))), foot = p.map((x, j) => x - tp * u[j]);
      if (!lines.has(dir)) lines.set(dir, []);
      // (the feet of one line within 0.05 mm of each other: rounding them could part a line in two)
      const along = lines.get(dir);
      let line = along.find((l) => Math.hypot(l.foot[0] - foot[0], l.foot[1] - foot[1], l.foot[2] - foot[2]) < 5);
      if (!line) { line = { foot, edges: [] }; along.push(line); }
      line.edges.push([Math.min(tp, tq), Math.max(tp, tq), s]);
    }
    // (about its first corner, so a part far from the origin loses no precision)
    const a = [0, 1, 2].map((j) => pos[i + j] - o[j]), b = [0, 1, 2].map((j) => pos[i + 3 + j] - o[j]), c = [0, 1, 2].map((j) => pos[i + 6 + j] - o[j]);
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  let closed = true;
  for (const { edges } of [...lines.values()].flat()) {
    const ts = [...new Set(edges.flat())].sort((x, y) => x - y);
    for (let j = 0; j + 1 < ts.length && closed; j++) {
      if (ts[j + 1] - ts[j] < 1) continue; // (under 0.01 mm)
      const sum = edges.reduce((acc, [lo, hi, s]) => acc + (lo <= ts[j] + 0.5 && hi >= ts[j + 1] - 0.5 ? s : 0), 0);
      if (sum) closed = false;
    }
  }
  return { closed, volume, inward: inward(pos) };
}

/** How many of a mesh's faces look into it (up to 400 of them looked at, spread over it). */
function inward(pos) {
  const nT = Math.floor(pos.length / 9), step = Math.max(1, Math.floor(nT / 400));
  // the winding number of the faces about p: the solid angles they span, over 4π (van Oosterom and Strackee)
  const winding = (p) => {
    let w = 0;
    for (let i = 0; i + 8 < pos.length; i += 9) {
      const A = [pos[i] - p[0], pos[i + 1] - p[1], pos[i + 2] - p[2]], B = [pos[i + 3] - p[0], pos[i + 4] - p[1], pos[i + 5] - p[2]];
      const C = [pos[i + 6] - p[0], pos[i + 7] - p[1], pos[i + 8] - p[2]];
      const a = Math.hypot(...A), b = Math.hypot(...B), c = Math.hypot(...C);
      const det = A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0]);
      const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
      w += 2 * Math.atan2(det, a * b * c + dot(A, B) * c + dot(A, C) * b + dot(B, C) * a);
    }
    return w / (4 * Math.PI);
  };
  let n = 0;
  for (let t = 0; t < nT; t += step) {
    const i = t * 9, a = pos.slice(i, i + 3), b = pos.slice(i + 3, i + 6), c = pos.slice(i + 6, i + 9);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nv = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(...nv);
    if (L < 1) continue; // (a sliver: under half a square millimetre)
    const m = [0, 1, 2].map((j) => (a[j] + b[j] + c[j]) / 3), e = 0.5 / L; // half a millimetre either side
    // (in a piece turned inside out the winding number is -1: what counts is how far from 0 it is)
    const out = Math.abs(winding(m.map((x, j) => x + nv[j] * e))), into = Math.abs(winding(m.map((x, j) => x - nv[j] * e)));
    if (out > 0.5 && into < 0.5) n++; // (where both sides are in, it is where two pieces touch: not counted)
  }
  return n;
}
const verdict = (pos) => { const s = study(pos); return !s.closed ? 'not closed' : s.inward ? `${s.inward} faces look in` : s.volume <= 0 ? 'inside out' : null; };

// ------------------------------------------------------------------ prism() and sweep()
{
  const sq = [[0, 0], [1000, 0], [1000, 500], [0, 500]], back = [...sq].reverse();
  const hole = [[200, 100], [400, 100], [400, 300], [200, 300]];
  const cases = [
    ['a prism, its outline counter-clockwise', prism('m', sq, [], 0, 300)],
    ['a prism, its outline clockwise', prism('m', back, [], 0, 300)],
    ['a prism with a hole (given either way round)', prism('m', sq, [hole], 0, 300)],
    ['a prism with a hole given the outline\'s way round', prism('m', sq, [[...hole].reverse()], 0, 300)],
    ['a prism from its top down (z0 above z1)', prism('m', sq, [], 300, 0)],
    ['a prism far from the origin', prism('m', sq.map(([x, y]) => [x + 5e6, y - 3e6]), [], 1e5, 1e5 + 300)],
    ['a sweep that keeps the profile\'s handedness', sweep('m', sq, [], (u, v, s) => [u, v, s * 300])],
    ['a sweep that mirrors it (the profile upright, along y)', sweep('m', sq, [], (u, v, s) => [u, s * 300, v])],
    ['a sweep along x, with a hole', sweep('m', back, [hole], (u, v, s) => [s * 300, u, v])],
  ];
  for (const [what, part] of cases) {
    const s = study(part.pos), expect = what.includes('hole') ? 300 * (500000 - 40000) : 300 * 500000;
    ok(s.closed && !s.inward && Math.abs(s.volume - expect) < 1, `${what}: closed, its faces outward (volume ${(s.volume / 1e9).toFixed(4)} m³, ${(expect / 1e9).toFixed(4)} expected)`);
  }
}

// ------------------------------------------------------------------ the sample project
{
  // (an element's parts together: a roof's top, in its finish, and the rest of it, in its core, close it
  // between them)
  const doc = buildSampleProject({ clientId: 'outward1', user: 'Tester' });
  const regen = new Regen(doc);
  const bad = [], cats = new Set();
  let n = 0;
  for (const el of doc.c.elements.values()) {
    const parts = (partsFor(el, regen.get(el.id), 'medium') || []).filter((p) => p.pos?.length);
    if (!parts.length) continue;
    n += parts.length;
    cats.add(el.cat);
    const why = verdict(parts.flatMap((p) => p.pos));
    if (why) bad.push(`${el.cat} ${el.id}: ${why}`);
  }
  const counts = {};
  for (const b of bad) { const k = `${b.split(' ')[0]}: ${b.split(': ').pop()}`; counts[k] = (counts[k] || 0) + 1; }
  ok(n > 300 && cats.size > 15 && !bad.length, `the sample project's ${n} parts, of ${cats.size} layers, are each closed and face outward`
    + (bad.length ? `: ${Object.entries(counts).map(([k, c]) => `${k} (${c})`).join(', ')}` : ''));
}

// ------------------------------------------------------------------ an object's forms
{
  const forms = [
    { kind: 'box', w: 400, d: 300, h: 200, z: 50 },
    { kind: 'extrusion', profile: [[0, 0], [400, 0], [400, 300], [0, 300]], from: 10, to: 210 },
    { kind: 'extrusion', plane: 'front', profile: [[0, 0], [400, 0], [400, 300], [0, 300]], from: 10, to: 210 },
    { kind: 'extrusion', plane: 'side', profile: [[0, 0], [400, 0], [400, 300], [0, 300]], from: 10, to: 210 },
    { kind: 'cylinder', r: 100, h: 300, cz: 20 },
    { kind: 'cylinder', r: 100, h: 300, axis: 'x' },
    { kind: 'cylinder', r: 100, h: 300, axis: 'y' },
    { kind: 'extrusion', loops: [[[0, 0], [400, 0], [400, 300], [0, 300]]], from: 0, to: 250 },
    { kind: 'blend', base: [[0, 0], [400, 0], [400, 300], [0, 300]], top: [[100, 100], [300, 100], [300, 200], [100, 200]], from: 0, to: 300 },
    { kind: 'revolve', loops: [[[100, 0], [200, 0], [200, 300], [100, 300]]], axis: [[0, 0], [0, 1]], a0: 0, a1: 360 },
    { kind: 'sweep', path: [[0, 0], [1000, 0], [1000, 800]], profile: [[[-50, -50], [50, -50], [50, 50], [-50, 50]]] },
  ];
  const bad = [];
  for (const f of forms) {
    let why;
    try { why = verdict(buildSolid(f, {}, []).part.pos); } catch (e) { why = `not built: ${e.message}`; }
    if (why) bad.push(`${f.kind}${f.plane ? ` (${f.plane})` : f.axis && typeof f.axis === 'string' ? ` (along ${f.axis})` : ''}: ${why}`);
  }
  ok(!bad.length, `each of the ${forms.length} forms an object is made of (box, extrusions in each plane, cylinders along each axis, blend, revolve, sweep)`
    + ` is closed and faces outward${bad.length ? `: ${bad.join('; ')}` : ''}`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
