// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Terrain maths (src/geometry/tin.js): TIN, interpolation, contours, grading, volumes, solids.
// Run: node tests/civil_tin.mjs
import './harness.mjs';

const { delaunay, buildTIN, tinZ, contours, grade, volumeBetween, tinSolid, tinEdges, firstCrossing, allInOrNear } = await import('../src/geometry/tin.js');
const { convexHull, polyArea, pointInPoly, polyDistance } = await import('../src/core/geom.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t) => Math.abs(a - b) <= t;

// Deterministic random numbers.
function rand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = rand(20261101);

const triArea = (P, [i, j, k]) => ((P[j][0] - P[i][0]) * (P[k][1] - P[i][1]) - (P[k][0] - P[i][0]) * (P[j][1] - P[i][1])) / 2;
const allCCW = (P, tris) => tris.every((t) => triArea(P, t) > 0);
const tinArea = (tin) => tin.tris.reduce((s, t) => s + triArea(tin.pts, t), 0);

function emptyCircles(P, tris, ids) {
  let bad = 0;
  for (const [i, j, k] of tris) {
    const [ax, ay] = P[i], [bx, by] = P[j], [cx, cy] = P[k];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
    const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
    const r = Math.hypot(ax - ux, ay - uy);
    for (const m of ids) {
      if (m === i || m === j || m === k) continue;
      if (Math.hypot(P[m][0] - ux, P[m][1] - uy) < r * (1 - 1e-7)) bad++;
    }
  }
  return bad;
}

function solidCheck(soup) {
  const finite = soup.every(Number.isFinite);
  const key = (i) => `${soup[i]},${soup[i + 1]},${soup[i + 2]}`;
  const edges = new Map();
  let vol = 0;
  for (let t = 0; t < soup.length; t += 9) {
    const k = [key(t), key(t + 3), key(t + 6)];
    for (let e = 0; e < 3; e++) { const dk = `${k[e]}|${k[(e + 1) % 3]}`; edges.set(dk, (edges.get(dk) || 0) + 1); }
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = soup.slice(t, t + 9);
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  let closed = edges.size > 0;
  for (const [dk, c] of edges) {
    const [a, b] = dk.split('|');
    if (c !== 1 || edges.get(`${b}|${a}`) !== 1) { closed = false; break; }
  }
  return { finite, closed, vol, tris: soup.length / 9 };
}

function simple(poly) {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const a1 = poly[i], a2 = poly[(i + 1) % n], b1 = poly[j], b2 = poly[(j + 1) % n];
      const d = (a2[0] - a1[0]) * (b2[1] - b1[1]) - (a2[1] - a1[1]) * (b2[0] - b1[0]);
      if (d === 0) continue;
      const t = ((b1[0] - a1[0]) * (b2[1] - b1[1]) - (b1[1] - a1[1]) * (b2[0] - b1[0])) / d;
      const u = ((b1[0] - a1[0]) * (a2[1] - a1[1]) - (b1[1] - a1[1]) * (a2[0] - a1[0])) / d;
      if (t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
console.log('-- planar sloping surface');
{
  const plane = (x, y) => 100 + 0.05 * x + 0.1 * y;
  const P = [];
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) P.push([i * 5000, j * 5000, plane(i * 5000, j * 5000)]);
  for (let k = 0; k < 60; k++) { const x = rnd() * 50000, y = rnd() * 50000; P.push([x, y, plane(x, y)]); }
  const tin = buildTIN(P);
  ok(tin.pts.length === 181 && tin.tris.length > 0 && allCCW(tin.pts, tin.tris), `TIN of 181 points: ${tin.tris.length} CCW triangles`);
  ok(near(tinArea(tin), 2.5e9, 1e-3), `covers the 50 m square hull (${tinArea(tin)} mm2)`);
  ok(Object.keys(tin).join() === 'pts,tris,boundary,bbox' && tin._grid && !('_grid' in JSON.parse(JSON.stringify(tin))), 'returned shape {pts, tris, boundary, bbox}; grid index is hidden');
  ok(near(polyArea(tin.boundary), 2.5e9, 1e-3) && tin.bbox.minZ === 100 && tin.bbox.maxZ === plane(50000, 50000), `boundary is the hull, bbox z ${tin.bbox.minZ}..${tin.bbox.maxZ}`);
  let err = 0;
  for (let k = 0; k < 5000; k++) { const x = rnd() * 50000, y = rnd() * 50000; err = Math.max(err, Math.abs(tinZ(tin, x, y) - plane(x, y))); }
  ok(err < 1e-6, `tinZ exact on the plane (max error ${err.toExponential(2)} mm over 5000 samples)`);
  ok(tinZ(tin, 0, 0) === 100 && near(tinZ(tin, 50000, 12345), plane(50000, 12345), 1e-6) && near(tinZ(tin, 2500, 0), plane(2500, 0), 1e-9), 'tinZ at a corner and on the hull edges');
  ok(tinZ(tin, -1, 100) === null && tinZ(tin, 25000, 50001) === null && tinZ(tin, NaN, 0) === null, 'tinZ is null outside');

  const cs = contours(tin, 500);
  const grad = Math.hypot(0.05, 0.1), gap = 500 / grad;
  ok(cs.length === 15 && cs[0].z === 500 && cs[14].z === 7500, `15 levels 500..7500 (${cs.map((c) => c.z).join(' ')})`);
  ok(cs.every((c) => c.lines.length === 1 && c.lines[0].length >= 2), 'one continuous polyline per level (vertices exactly on levels nudged)');
  let off = 0;
  for (const c of cs) for (const p of c.lines[0]) off = Math.max(off, Math.abs(plane(p[0], p[1]) - c.z));
  ok(off < 1e-6, `contour points lie on their level: straight lines (max ${off.toExponential(2)} mm)`);
  let gapErr = 0;
  for (let k = 0; k + 1 < cs.length; k++) {
    const p = cs[k].lines[0][0], l = cs[k + 1].lines[0], a = l[0], b = l[l.length - 1];
    const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
    gapErr = Math.max(gapErr, Math.abs(d - gap));
  }
  ok(gapErr < 1e-3, `evenly spaced ${gap.toFixed(3)} mm apart (max error ${gapErr.toExponential(2)})`);
  ok(cs.every((c) => c.major === (c.z % 2500 === 0)), 'major every 5th level (z multiple of 2500)');
  const l0 = cs[3].lines[0], a = l0[0], b = l0[1];
  const left = [-(b[1] - a[1]), b[0] - a[0]];
  ok(left[0] * 0.05 + left[1] * 0.1 > 0, 'contours run with higher ground on the left');
  ok(contours(tin, 500, { majorEvery: 2, min: 1000, max: 2000 }).map((c) => `${c.z}${c.major ? '*' : ''}`).join() === '1000*,1500,2000*', 'min/max limits and majorEvery');

  const solid = tinSolid(tin, -1000), sc = solidCheck(solid);
  const expV = 2.5e9 * (plane(25000, 25000) + 1000);
  ok(sc.finite && sc.closed, `tinSolid closed and finite (${sc.tris} triangles)`);
  ok(near(sc.vol, expV, expV * 1e-9), `tinSolid volume ${sc.vol.toExponential(6)} = analytic ${expV.toExponential(6)} (outward winding)`);
  const saved = JSON.parse(JSON.stringify(tin));
  ok(near(tinZ(saved, 12345, 23456), plane(12345, 23456), 1e-6) && solidCheck(tinSolid(saved, -1000)).closed && tinEdges(saved).length === 1, 'a TIN restored from JSON rebuilds its index on demand');
  const edges = tinEdges(tin);
  ok(edges.length === 1 && edges[0].length === 41 && edges[0][0].join() === edges[0][40].join() && polyArea(edges[0].slice(0, -1)) > 0, 'tinEdges: one closed CCW loop of the 40 hull vertices');
  ok(edges[0].every((p) => near(p[2], plane(p[0], p[1]), 1e-9)), 'tinEdges carries z');
}

// ---------------------------------------------------------------------------------------------
console.log('-- cone and hill: closed contours');
{
  const cone = (x, y) => 10000 - Math.hypot(x, y);
  const P = [[0, 0, 10000]];
  for (let r = 500; r <= 12000; r += 500) {
    const n = Math.ceil((2 * Math.PI * r) / 700), ph = rnd() * 6;
    for (let k = 0; k < n; k++) {
      const a = ph + (2 * Math.PI * k) / n, x = r * Math.cos(a), y = r * Math.sin(a);
      P.push([x, y, cone(x, y)]);
    }
  }
  const tin = buildTIN(P);
  const cs = contours(tin, 1000, { min: -1500 }); // the outer ring sits on -2000 (to rounding)
  ok(cs.length === 11 && cs[0].z === -1000 && cs[10].z === 9000, `11 levels -1000..9000 (${cs.map((c) => c.z).join(' ')})`);
  const closed = cs.every((c) => c.lines.length === 1 && c.lines[0].length > 8 && c.lines[0][0].join() === c.lines[0][c.lines[0].length - 1].join());
  ok(closed, 'every level is a single closed loop');
  let dev = 0;
  for (const c of cs) for (const p of c.lines[0]) dev = Math.max(dev, Math.abs(Math.hypot(p[0], p[1]) - (10000 - c.z)));
  ok(dev < 60, `loop radii match 10000 - z (max deviation ${dev.toFixed(1)} mm)`);
  ok(cs.every((c) => polyArea(c.lines[0].slice(0, -1)) > 0), 'loops round the summit are CCW (uphill inside)');
  const sc = solidCheck(tinSolid(tin, -5000));
  ok(sc.finite && sc.closed && sc.vol > 0, `cone solid closed (${sc.tris} triangles, ${(sc.vol / 1e9).toFixed(1)} m3)`);

  const hill = (x, y) => 5000 * Math.exp(-(x * x + y * y) / (2 * 1e8));
  const Q = [];
  for (let k = 0; k < 1500; k++) { const x = (rnd() - 0.5) * 60000, y = (rnd() - 0.5) * 60000; Q.push([x, y, hill(x, y)]); }
  const ht = buildTIN(Q), hc = contours(ht, 500).filter((c) => c.z >= 1000);
  ok(hc.length === 8 && hc.every((c) => c.lines.length === 1 && c.lines[0][0].join() === c.lines[0][c.lines[0].length - 1].join()), `random-point hill: levels 1000..4500 each one closed loop (${hc.length})`);
}

// ---------------------------------------------------------------------------------------------
console.log('-- degenerate input');
{
  ok(delaunay([]).length === 0 && delaunay([[0, 0], [1, 1]]).length === 0 && delaunay(null).length === 0, 'empty and two-point input give no triangles');
  const line = Array.from({ length: 200 }, (_, i) => [i * 100, i * 50]);
  ok(delaunay(line).length === 0, '200 collinear points give no triangles');
  ok(delaunay([...line, ...line, [0, 0], [100, 50]]).length === 0, 'collinear with duplicates gives no triangles');
  ok(delaunay(Array.from({ length: 50 }, () => [5, 5])).length === 0, '50 copies of one point give no triangles');
  const t1 = delaunay([...line, [5000, 9000]]);
  ok(t1.length === 199 && allCCW([...line, [5000, 9000]], t1), `collinear row plus one apex: fan of ${t1.length} triangles`);

  const base = Array.from({ length: 300 }, () => [rnd() * 1e5, rnd() * 1e5]);
  const D = base.slice();
  for (let k = 0; k < 150; k++) D.push(base[k].slice());
  for (let k = 150; k < 250; k++) D.push([base[k][0] + 1e-4, base[k][1] - 1e-4]);
  for (let k = 0; k < 30; k++) D.push([NaN, 1], [1, Infinity]);
  for (let k = 0; k < 20; k++) D.push([base[k][0] * 0.5 + base[k + 1][0] * 0.5, base[k][1] * 0.5 + base[k + 1][1] * 0.5]);
  for (let k = 0; k < 40; k++) D.push([k * 2500, 50000]); // a collinear row through the cloud
  const td = delaunay(D);
  const used = new Set(td.flat());
  const hullA = polyArea(convexHull(D.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))));
  const exactDup = (i) => i >= 300 && i < 450;
  ok(allCCW(D, td), `duplicates, near-duplicates (1e-4 mm), NaN, midpoints, collinear row: ${td.length} strictly CCW triangles`);
  ok(used.size === 460 && ![...used].some(exactDup), `every distinct point used once (${used.size} of 460); exact duplicates map to the first`);
  ok(near(td.reduce((s, t) => s + triArea(D, t), 0), hullA, hullA * 1e-9), 'triangles tile the convex hull exactly');
  const hullN = convexHull([...used].map((i) => D[i])).length;
  ok(td.length <= 2 * used.size - 2 - hullN && td.length >= 2 * used.size - 2 - 2 * hullN, `triangle count ${td.length} consistent with Euler (${used.size} points, ${hullN} hull vertices)`);
  const tdt = delaunay(D, { tol: 0.01 });
  const usedT = new Set(tdt.flat());
  const hullT = polyArea(convexHull([...usedT].map((i) => D[i])));
  ok(usedT.size === 360 && allCCW(D, tdt) && near(tdt.reduce((s, t) => s + triArea(D, t), 0), hullT, hullT * 1e-9), `opts.tol 0.01 mm merges the near-duplicates (${usedT.size} of 360 kept)`);
  const C = D.filter((_, i) => i < 450 || i >= 550); // without the 1e-4 mm slivers
  const tc = delaunay(C), usedC = new Set(tc.flat());
  ok(usedC.size === 360 && emptyCircles(C, tc, [...usedC]) === 0, 'Delaunay: no point inside any circumcircle (with duplicates, midpoints and a collinear row)');

  const grid = [];
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) grid.push([i * 1000, j * 1000]);
  const tg = delaunay(grid);
  ok(tg.length === 722 && allCCW(grid, tg) && tg.reduce((s, t) => s + triArea(grid, t), 0) === 19 * 19 * 1e6, 'cocircular 20x20 grid: 722 triangles, exact area');
  const offset = grid.map(([x, y]) => [x + 712345678.9, y + 9876543.21]);
  const to = delaunay(offset);
  ok(to.length === 722 && allCCW(offset, to), 'same grid at large (UTM-like) coordinates');

  const tt = delaunay(grid, { tol: 1500 });
  ok(tt.length > 0 && new Set(tt.flat()).size < 400, `opts.tol merges near points (${new Set(tt.flat()).size} kept)`);

  const ce = delaunay(base, { edges: [[0, 1], [2, 3], [4, 5]] });
  const has = (a, b) => ce.some((t) => (t.includes(a) && t.includes(b)));
  ok(has(0, 1) && has(2, 3) && has(4, 5) && allCCW(base, ce) && near(ce.reduce((s, t) => s + triArea(base, t), 0), polyArea(convexHull(base)), 1), 'constrained edges are forced into the triangulation');

  const dupZ = buildTIN([[0, 0, 0], [1000, 0, 0], [0, 1000, 0], [1000, 1000, 10], [1000, 1000.4, 20], [0, 0, 6]]);
  ok(dupZ.pts.length === 4 && dupZ.pts.some((p) => p[2] === 15) && dupZ.pts.some((p) => p[2] === 3), 'buildTIN merges near-duplicates within 1 mm, averaging z');
  const flat = buildTIN(line.map(([x, y]) => [x, y, 1]));
  ok(flat.tris.length === 0 && flat.pts.length === 200 && tinZ(flat, 0, 0) === null && contours(flat, 1).length === 0 && tinSolid(flat, 0).length === 0 && tinEdges(flat).length === 0, 'collinear TIN is empty and every function copes');
  ok(buildTIN([]).tris.length === 0 && buildTIN(null).pts.length === 0, 'buildTIN of nothing');

  // Fuzz degenerate layouts; orientation is checked exactly (BigInt) and areas relative to a
  // local origin so 5e9 mm coordinates do not cancel.
  const big = (x) => {
    if (x === 0) return 0n;
    const dv = new DataView(new ArrayBuffer(8));
    dv.setFloat64(0, x);
    const hi = dv.getUint32(0), lo = dv.getUint32(4), ex = (hi >>> 20) & 0x7ff;
    let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
    if (ex) m |= 1n << 52n;
    return (hi >>> 31 ? -1n : 1n) * (m << BigInt((ex || 1) - 1075 + 1100));
  };
  const exactCCW = (P, [i, j, k]) => {
    const [ax, ay, bx, by, cx, cy] = [P[i][0], P[i][1], P[j][0], P[j][1], P[k][0], P[k][1]].map(big);
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0n;
  };
  const areaLocal = (poly) => {
    const o = poly[0];
    let a = 0;
    for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += (p[0] - o[0]) * (q[1] - o[1]) - (q[0] - o[0]) * (p[1] - o[1]); }
    return a / 2;
  };
  const gens = {
    'points on a circle': (r) => { const n = 5 + Math.floor(r() * 200); const P = Array.from({ length: n }, (_, k) => [Math.cos((2 * Math.PI * k) / n) * 5000, Math.sin((2 * Math.PI * k) / n) * 5000]); P.push([0, 0]); return P; },
    'collinear hull sides': (r) => { const P = []; for (let k = 0; k <= 50; k++) P.push([k * 200, 0], [k * 200, 10000], [0, k * 200], [10000, k * 200]); for (let k = 0; k < 30; k++) P.push([r() * 10000, r() * 10000]); return P; },
    'clusters within 1e-3 mm': (r) => { const P = []; for (let c = 0; c < 10; c++) { const cx = r() * 1e5, cy = r() * 1e5; for (let k = 0; k < 40; k++) P.push([cx + (r() - 0.5) * 1e-3, cy + (r() - 0.5) * 1e-3]); } return P; },
    'half-mm lattice at 5e9 mm': (r) => Array.from({ length: 300 }, () => [6.5e8 + Math.floor(r() * 2e4) * 0.5, 5.1e9 + Math.floor(r() * 2e4) * 0.5]),
    'nearly collinear rows': (r) => { const P = []; for (let l = 0; l < 6; l++) { const a = r() * Math.PI, ox = r() * 1e4, oy = r() * 1e4; for (let k = 0; k < 40; k++) P.push([ox + Math.cos(a) * k * 137.5, oy + Math.sin(a) * k * 137.5]); } return P; },
  };
  for (const [name, gen] of Object.entries(gens)) {
    let good = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const P = gen(rand(seed * 7919 + name.length));
      const tr = delaunay(P), used = new Set(tr.flat());
      const uniq = new Set(P.map((p) => `${p[0]},${p[1]}`));
      const hullA = areaLocal(convexHull(P)), A = tr.reduce((s, t) => s + triArea(P, t), 0);
      const dirs = new Set(tr.flatMap((t) => [0, 1, 2].map((k) => `${t[k]}>${t[(k + 1) % 3]}`)));
      if (tr.every((t) => exactCCW(P, t)) && near(A, hullA, Math.abs(hullA) * 1e-9) && used.size === uniq.size && dirs.size === tr.length * 3) good++;
    }
    ok(good === 6, `fuzz "${name}": ${good}/6 layouts exactly CCW, tiling the hull, every distinct point used`);
  }
}

// ---------------------------------------------------------------------------------------------
console.log('-- performance');
{
  const P = Array.from({ length: 3000 }, () => [rnd() * 100000, rnd() * 100000, rnd() * 5000]);
  // (the times are a guard against a slowdown by an order of magnitude, not a benchmark: other work on
  // the machine, other tests among it, must not fail them)
  for (let k = 0; k < 3; k++) delaunay(P); // warm up
  let t0 = performance.now();
  const tr = delaunay(P);
  const tDel = performance.now() - t0;
  t0 = performance.now();
  const tin = buildTIN(P);
  const tBuild = performance.now() - t0;
  ok(tDel < 10000 && allCCW(P, tr) && tr.length === 2 * 3000 - 2 - convexHull(P).length, `delaunay of 3000 random points: ${tr.length} triangles in ${tDel.toFixed(1)} ms`);
  ok(tBuild < 10000 && tin.tris.length === tr.length, `buildTIN of 3000 points (dedupe + Delaunay + grid) in ${tBuild.toFixed(1)} ms`);
  t0 = performance.now();
  let hits = 0;
  for (let k = 0; k < 100000; k++) if (tinZ(tin, rnd() * 100000, rnd() * 100000) !== null) hits++;
  const tq = performance.now() - t0;
  ok(tq < 10000 && hits > 99000, `100000 tinZ lookups in ${tq.toFixed(1)} ms`);
  t0 = performance.now();
  const cs = contours(tin, 250);
  ok(performance.now() - t0 < 10000 && cs.length > 0, `contours at 250 mm on the random TIN in ${(performance.now() - t0).toFixed(1)} ms (${cs.reduce((s, c) => s + c.lines.length, 0)} lines)`);
  const big = Array.from({ length: 50000 }, () => [rnd() * 1e6, rnd() * 1e6, rnd() * 1e4]);
  t0 = performance.now();
  const tb = buildTIN(big);
  ok(performance.now() - t0 < 30000 && tb.tris.length > 99000, `(info) buildTIN of 50000 points in ${(performance.now() - t0).toFixed(0)} ms`);
}

// ---------------------------------------------------------------------------------------------
console.log('-- boundary clipping, maxEdge, edges');
{
  const plane = (x, y) => 2000 - 0.03 * x + 0.07 * y;
  const P = [];
  for (let k = 0; k < 800; k++) { const x = rnd() * 40000, y = rnd() * 40000; P.push([x, y, plane(x, y)]); }
  for (const c of [[0, 0], [40000, 0], [40000, 40000], [0, 40000]]) P.push([...c, plane(...c)]);
  const L = [[5000, 5000], [35000, 5000], [35000, 15000], [15000, 15000], [15000, 35000], [5000, 35000]];
  const t = buildTIN(P, { boundary: L });
  ok(near(tinArea(t), polyArea(L), 1), `concave L boundary inside the hull: area ${tinArea(t)} = ${polyArea(L)}`);
  let err = 0, outside = 0;
  for (let k = 0; k < 4000; k++) {
    const x = rnd() * 40000, y = rnd() * 40000, z = tinZ(t, x, y);
    if (pointInPoly([x, y], L)) err = Math.max(err, Math.abs(z - plane(x, y)));
    else if (z !== null) outside++;
  }
  ok(err < 1e-6 && outside === 0, `clipped surface keeps the exact plane inside (err ${err.toExponential(2)}), null outside`);
  ok(near(polyArea(t.boundary), polyArea(L), 1) && tinEdges(t).length === 1, 'boundary is the clip polygon, one edge loop');
  const sc = solidCheck(tinSolid(t, 0));
  ok(sc.finite && sc.closed && sc.vol > 0, `clipped solid closed (${sc.tris} triangles)`);

  const shape = { outer: [[-10000, -10000], [50000, -10000], [50000, 20000], [-10000, 20000]], holes: [[[10000, 0], [20000, 0], [20000, 10000], [10000, 10000]]] };
  const t2 = buildTIN(P, { boundary: shape });
  const want = 60000 * 30000 - 1e8;
  ok(near(tinArea(t2), want, 10), `boundary beyond the hull with a hole: area off by ${(tinArea(t2) - want).toFixed(4)} mm2, info ${JSON.stringify(t2._info)}`);
  ok(tinZ(t2, -9000, -9000) !== null && tinZ(t2, 15000, 5000) === null && near(tinZ(t2, 20000, 15000), plane(20000, 15000), 1e-6), 'extrapolated outside the hull, empty in the hole, exact inside');
  const e2 = tinEdges(t2);
  ok(e2.length === 2 && e2.filter((l) => polyArea(l.slice(0, -1)) > 0).length === 1 && e2.every((l) => l.every((p) => p.every(Number.isFinite))), 'tinEdges: outer CCW loop and CW hole loop with z');
  const s2 = solidCheck(tinSolid(t2, -5000));
  ok(s2.finite && s2.closed && s2.vol > 0, `solid with a hole closed (${s2.tris} triangles)`);
  const bowtie = buildTIN(P, { boundary: [[0, 0], [20000, 20000], [20000, 0], [0, 20000]] });
  ok(bowtie.tris.length > 0 && near(tinArea(bowtie), 2e8, 1), `self-intersecting boundary is cleaned (area ${tinArea(bowtie)}, ${bowtie.tris.length} tris, info ${JSON.stringify(bowtie._info)})`);

  const U = [];
  for (let k = 0; k < 2000; k++) {
    const x = rnd() * 30000, y = rnd() * 30000;
    if (x > 10000 && x < 20000 && y > 8000) continue; // a U-shaped site
    U.push([x, y, 0]);
  }
  const full = buildTIN(U), peeled = buildTIN(U, { maxEdge: 3000 });
  const notch = (tin) => tin.tris.filter((tr) => { const c = tr.map((i) => tin.pts[i]); const x = (c[0][0] + c[1][0] + c[2][0]) / 3, y = (c[0][1] + c[1][1] + c[2][1]) / 3; return x > 11000 && x < 19000 && y > 12000; }).length;
  ok(notch(full) > 0 && notch(peeled) === 0 && tinArea(peeled) < tinArea(full) && tinArea(peeled) > 0.6 * 9e8, `maxEdge peels the long triangles across the notch (${notch(full)} -> 0)`);
  ok(tinEdges(peeled).length >= 1 && solidCheck(tinSolid(peeled, -100)).closed, 'peeled TIN still gives closed edges and solid');

  const bl = buildTIN(P, { breaklines: [[[2000, 20000, 9000], [38000, 20000, 9000]]] });
  ok(near(tinZ(bl, 20000, 20000), 9000, 1e-6) && near(tinZ(bl, 7000, 20000), 9000, 1e-6), 'breaklines are forced in as edges with their z');
  const crossing = buildTIN(P, { breaklines: [[[2000, 20000, 9000], [38000, 20000, 9000]], [[20000, 2000, 0], [20000, 38000, 0]]] });
  ok(crossing.tris.length > 0 && crossing._info.failedEdges >= 1 && allCCW(crossing.pts, crossing.tris), `crossing breaklines: the conflicting segment is skipped and reported (_info ${JSON.stringify(crossing._info)})`);
}

// ---------------------------------------------------------------------------------------------
console.log('-- grading a pad into a hill');
{
  const s = 0.2; // ground rises 20% to the north: z = 0.2 y
  const G = [];
  for (let x = -60000; x <= 60000; x += 5000) for (let y = -60000; y <= 60000; y += 5000) G.push([x, y, s * y]);
  const L = 10000, cutS = 1, fillS = 2;
  const pad = [[-L, -L, 0], [-L, L, 0], [L, L, 0], [L, -L, 0]]; // clockwise on purpose
  const t0 = performance.now();
  const g = grade(G, [{ boundary3d: pad, cutSlope: cutS, fillSlope: fillS }]);
  const tg = performance.now() - t0;
  const day = g.daylight[0], fp = g.footprints[0];
  ok(g.daylight.length === 1 && g.footprints.length === 1 && day[0].join() === day[day.length - 1].join(), `one closed daylight loop (${day.length - 1} points) and footprint, graded in ${tg.toFixed(1)} ms`);
  ok(simple(fp) && polyArea(fp) > 0 && pad.every((p) => pointInPoly(p, fp)), 'footprint is simple, CCW and contains the pad');

  const G0 = s * L; // ground above (north) and below (south) the pad edges
  const dN = G0 / (1 / cutS - s), dS = G0 / (1 / fillS - s); // 2500 and 6666.7
  const north = day.filter((p) => Math.abs(p[0]) < L - 500 && p[1] > L);
  const south = day.filter((p) => Math.abs(p[0]) < L - 500 && p[1] < -L);
  const errN = Math.max(...north.map((p) => Math.abs(p[1] - (L + dN))));
  const errS = Math.max(...south.map((p) => Math.abs(p[1] + L + dS)));
  ok(north.length >= 18 && errN < 0.5, `uphill (north) cut daylight at ${dN} mm out (${north.length} points, max error ${errN.toFixed(3)} mm)`);
  ok(south.length >= 18 && errS < 0.5, `downhill (south) fill daylight at ${dS.toFixed(1)} mm out (max error ${errS.toFixed(3)} mm)`);
  ok(north.every((p) => near(p[2], s * p[1], 0.5)) && south.every((p) => near(p[2], s * p[1], 0.5)), 'daylight points lie on the ground');
  const east = (y) => day.find((p) => Math.abs(p[1] - y) < 1 && p[0] > L);
  ok(near(east(5000)[0], L + cutS * s * 5000, 0.5) && near(east(-5000)[0], L + fillS * s * 5000, 0.5), `east side: cut daylight at x=${east(5000)[0].toFixed(1)}, fill at x=${east(-5000)[0].toFixed(1)}`);

  const ground = g.ground, design = buildTIN(g.points);
  const pad2 = pad.map((p) => [p[0], p[1]]);
  const stray = g.points.filter((p) => pointInPoly(p, fp) && polyDistance(p, fp) > 20 && polyDistance(p, pad2) > 1);
  ok(stray.length === 0, 'only design points remain inside the footprint (ground points there removed)');
  ok(near(tinZ(design, 0, 0), 0, 1e-6) && near(tinZ(design, 3000, -7000), 0, 1e-6), 'pad is flat at its design level');
  ok(tinZ(design, 0, 11500) < tinZ(ground, 0, 11500) - 500 && near(tinZ(design, 0, 11500), 1500, 1), 'uphill side is in cut, slope rising 1:1');
  ok(tinZ(design, 0, -13000) > tinZ(ground, 0, -13000) + 500 && near(tinZ(design, 0, -13000), -1500, 1), 'downhill side is in fill, slope falling 2:1');
  ok(near(tinZ(design, 0, 30000), s * 30000, 1e-6) && near(tinZ(design, 0, -30000), -s * 30000, 1e-6), 'existing ground untouched beyond the daylight');

  // Analytic cut and fill: pad wedges + side strips + conical corners.
  const integ = (fn, a, b, n = 20000) => { let sum = 0; const h = (b - a) / n; for (let i = 0; i < n; i++) sum += fn(a + (i + 0.5) * h); return sum * h; };
  const cornerCut = integ((th) => { const r = G0 / (1 / cutS - s * Math.sin(th)); return (G0 * r * r) / 6; }, 0, Math.PI / 2);
  const cornerFill = integ((th) => { const r = G0 / (1 / fillS + s * Math.sin(th)); return (G0 * r * r) / 6; }, -Math.PI / 2, 0);
  const cutA = s * L ** 3 + ((G0 * dN) / 2) * 2 * L + 2 * ((s * s * cutS * L ** 3) / 6) + 2 * cornerCut;
  const fillA = s * L ** 3 + ((G0 * dS) / 2) * 2 * L + 2 * ((s * s * fillS * L ** 3) / 6) + 2 * cornerFill;
  const t1 = performance.now();
  const V = volumeBetween(ground, design, 500);
  const tv = performance.now() - t1;
  const eC = (V.cut - cutA) / cutA, eF = (V.fill - fillA) / fillA;
  ok(Math.abs(eC) < 0.03, `cut ${(V.cut / 1e9).toFixed(2)} m3 vs analytic ${(cutA / 1e9).toFixed(2)} m3 (${(eC * 100).toFixed(2)}%)`);
  ok(Math.abs(eF) < 0.03, `fill ${(V.fill / 1e9).toFixed(2)} m3 vs analytic ${(fillA / 1e9).toFixed(2)} m3 (${(eF * 100).toFixed(2)}%)`);
  ok(near(V.area, 120000 * 120000, 1), `sampled area ${V.area / 1e6} m2 at 500 mm cells in ${tv.toFixed(1)} ms`);
  const V1 = volumeBetween(ground, design);
  ok(Math.abs(V1.cut - cutA) / cutA < 0.05 && Math.abs(V1.fill - fillA) / fillA < 0.05, `default 1 m cells: cut ${(V1.cut / 1e9).toFixed(2)}, fill ${(V1.fill / 1e9).toFixed(2)} m3`);
  const self = volumeBetween(ground, ground, 1000);
  ok(self.cut === 0 && self.fill === 0, 'a surface against itself has no cut or fill');
  const sc = solidCheck(tinSolid(design, -20000));
  ok(sc.finite && sc.closed && sc.vol > 0, `graded toposolid closed (${sc.tris} triangles)`);

  // L-shaped pad (reflex corner), a sloped road strip, overlapping pads, a pad off the survey.
  const Lpad = [[-30000, 20000, 3000], [-10000, 20000, 3000], [-10000, 30000, 3000], [-20000, 30000, 3000], [-20000, 45000, 3000], [-30000, 45000, 3000]];
  const road = [[5000, -50000, -9000], [45000, -30000, -4000], [44000, -27000, -4000], [4000, -47000, -9000]];
  const padA = [[20000, 15000, 2000], [35000, 15000, 2000], [35000, 30000, 2000], [20000, 30000, 2000]];
  const padB = [[30000, 25000, 5000], [45000, 25000, 5000], [45000, 40000, 5000], [30000, 40000, 5000]];
  const off = [[55000, 55000, 0], [70000, 55000, 0], [70000, 70000, 0], [55000, 70000, 0]];
  const many = grade(G, [
    { boundary3d: Lpad, cutSlope: 1.5, fillSlope: 2 },
    { boundary3d: road, fillSlope: 3 },
    { boundary3d: padA, interior: [[27500, 22500, 2000]] },
    { boundary3d: padB },
    { boundary3d: off },
    { boundary3d: [[0, 0, 0], [1, 1, 1]] },
  ]);
  ok(many.daylight.length === 6 && many.footprints.length === 6 && many.daylight[5].length === 0, 'six regions in, six results out (degenerate region empty)');
  ok(many.footprints.slice(0, 5).every((f) => f.length >= 4 && simple(f) && polyArea(f) > 0), 'reflex corner, road strip, overlapping and off-survey footprints are all simple');
  ok(many.points.every((p) => p.length === 3 && p.every(Number.isFinite)), `${many.points.length} output points, all finite`);
  const dm = buildTIN(many.points);
  ok(near(tinZ(dm, -25000, 25000), 3000, 1e-6) && near(tinZ(dm, 27500, 20000), 2000, 1e-6) && near(tinZ(dm, 40000, 35000), 5000, 1e-6), 'pad levels hold in the combined surface (later pad wins the overlap)');
  ok(near(tinZ(dm, 25000, -40000), -6500, 30), `road formation follows its sloped edges (${tinZ(dm, 25000, -40000).toFixed(1)})`);
  const vm = volumeBetween(many.ground, dm, 1000);
  ok(vm.cut > 0 && vm.fill > 0 && solidCheck(tinSolid(dm, -30000)).closed, `combined grading: cut ${(vm.cut / 1e9).toFixed(1)} m3, fill ${(vm.fill / 1e9).toFixed(1)} m3, closed solid`);
}

// ---------------------------------------------------------------- grading of long regions
// The daylight loop's crossings and the check that it holds the pad are found from what is near, not
// from every pair: the same answers as every pair, and a long road no longer costs its length squared.
{
  const segX = (a1, a2, b1, b2) => {
    const rx = a2[0] - a1[0], ry = a2[1] - a1[1], sx = b2[0] - b1[0], sy = b2[1] - b1[1];
    const den = rx * sy - ry * sx;
    if (Math.abs(den) <= 1e-12 * (Math.abs(rx * sy) + Math.abs(ry * sx)) || den === 0) return null;
    const qx = b1[0] - a1[0], qy = b1[1] - a1[1];
    const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
    return t < 0 || t > 1 || u < 0 || u > 1 ? null : { t, u };
  };
  const everyPair = (P, from) => {
    const n = P.length;
    for (let i = from; i < n; i++) {
      const a1 = P[i], a2 = P[(i + 1) % n];
      const ax0 = Math.min(a1[0], a2[0]), ax1 = Math.max(a1[0], a2[0]), ay0 = Math.min(a1[1], a2[1]), ay1 = Math.max(a1[1], a2[1]);
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const b1 = P[j], b2 = P[(j + 1) % n];
        if (Math.max(b1[0], b2[0]) < ax0 || Math.min(b1[0], b2[0]) > ax1 || Math.max(b1[1], b2[1]) < ay0 || Math.min(b1[1], b2[1]) > ay1) continue;
        const X = segX(a1, a2, b1, b2);
        if (X) return { i, j, X };
      }
    }
    return null;
  };
  const r = rand(90210);
  let same = 0, crossed = 0, tried = 0, inSame = 0, outside = 0, points = 0;
  for (let c = 0; c < 300; c++) {
    // loops of a few to some hundreds of points: wobbly rings, tangled ones, and long thin strips
    const n = 4 + Math.floor(r() * (c % 3 === 0 ? 400 : 40));
    const P = [];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, rr = 1000 * (c % 2 ? 0.3 + r() : 1 + 0.05 * r());
      if (c % 4 === 1) P.push([(r() - 0.5) * 2000, (r() - 0.5) * 2000]); // (points in any order: a tangle)
      else P.push(c % 5 === 0 ? [k < n / 2 ? k * 300 : (n - k) * 300, k < n / 2 ? 0 : 500 + r() * (c % 10 ? 0 : 900)] : [Math.cos(a) * rr * (c % 7 ? 1 : 5), Math.sin(a) * rr]);
    }
    const from = c % 4 ? 0 : Math.floor(r() * n);
    const want = everyPair(P, from), got = firstCrossing(P, from);
    tried++;
    if (JSON.stringify(want) === JSON.stringify(got)) same++;
    if (want) crossed++;
    const pts = Array.from({ length: 60 }, () => [(r() - 0.5) * 3000 * (c % 7 ? 1 : 5), (r() - 0.5) * 3000]).concat(P.slice(0, 5).map((p) => [p[0] + (r() - 0.5) * 3, p[1] + (r() - 0.5) * 3]));
    for (const p of pts) {
      points++;
      const d = c % 3 ? 1 : 200;
      const one = allInOrNear([p], P, d), all = pointInPoly(p, P) || polyDistance(p, P) <= d;
      if (one === all) inSame++;
      if (!all) outside++;
    }
    if (allInOrNear(pts, P, 1) !== pts.every((p) => pointInPoly(p, P) || polyDistance(p, P) <= 1)) inSame = -Infinity;
  }
  ok(same === tried && crossed > 50, `a loop's first crossing is the one comparing every pair finds (${same} of ${tried} loops, ${crossed} of them crossed)`);
  ok(inSame === points && outside > 1000, `inside or within a distance of an outline: as pointInPoly and polyDistance say (${inSame} of ${points} points, ${outside} neither)`);
  // a road 8 km long graded on ground that takes it in: about linear in its length now
  const roadOn = (len) => {
    const ground = [];
    for (let x = -30000; x <= len + 10000; x += 50000) for (let y = -100000; y <= 100000; y += 50000) ground.push([x, y, 500 + 400 * Math.sin(x / 70000) + 300 * Math.cos(y / 40000)]);
    const t0 = performance.now();
    const res = grade(ground, [{ boundary3d: [[-20000, -6000, 600], [len - 20000, -6000, 600], [len - 20000, 6000, 600], [-20000, 6000, 600]] }]);
    return { ms: performance.now() - t0, day: res.daylight[0].length };
  };
  // (each the quickest of three, as a shared machine can pause one run for longer than the 1 km one takes)
  const best = (len) => [0, 1, 2].map(() => roadOn(len)).reduce((a, b) => (b.ms < a.ms ? b : a));
  roadOn(1e6); // (warm)
  const one = best(1e6), eight = best(8e6);
  ok(eight.day > one.day * 6 && eight.ms < one.ms * 8 + 150, `a road 8 km long grades in ${Math.round(eight.ms)} ms, 1 km in ${Math.round(one.ms)} ms (its daylight ${eight.day} and ${one.day} points; comparing every pair took 30 times as long for 8 times the length)`);
}

console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
