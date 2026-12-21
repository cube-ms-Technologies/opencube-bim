// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A terrain's boundary laid out on its survey (src/geometry/tin.ts buildTIN), and what holds a crafted one:
//   - ordinary surveys, sites, a drone's grid and long corridors, have the levels they have with a point put along
//     their boundary at each mean spacing of the survey, however many that takes: the heights below, taken near
//     the boundary, where the points along it say, are those of a surface made with no limit on them
//   - a boundary far longer than its survey is laid out with fewer, and the terrain says so in Model Checks
//   - a boundary that crosses the edges between the survey's points more often than four times for each point (or
//     10,000 times) is refused with a reason, before the surface is made; a rectangle across a survey of two far
//     lines, which crosses two for each point, is not
//   - a boundary of many small shapes keeps the points and triangles inside each, and nothing between them
// Run:  node tests/terrain_boundary.mjs
import './harness.mjs';

const { buildTIN, tinZ, MOST_BOUNDARY_POINTS } = await import('../src/geometry/tin.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// ---------------------------------------------------------------- ordinary surveys
const hill = (x, y) => 5000 * Math.sin(x / 90000) * Math.cos(y / 70000) + 300 * Math.sin(x / 7000);
let seed = 3;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const scatter = (n, w, h) => { seed = 3; return Array.from({ length: n }, () => { const x = rnd() * w, y = rnd() * h; return [x, y, hill(x, y)]; }); };
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const drone = Array.from({ length: 40000 }, (_, i) => { const x = (i % 200) * 4000, y = Math.floor(i / 200) * 4000; return [x, y, hill(x, y)]; });
const round200 = Array.from({ length: 200 }, (_, i) => [400000 + Math.round(Math.cos((i / 100) * Math.PI) * 390000), 400000 + Math.round(Math.sin((i / 100) * Math.PI) * 390000)]);
// heights (mm) at ten places 3 m outside the survey, or 1 m inside a boundary within it: [points, boundary, places, heights]
const along = (w, h) => Array.from({ length: 10 }, (_, k) => [(w * (k + 0.37)) / 10, k % 2 ? -3000 : h + 3000]);
const inside = Array.from({ length: 10 }, (_, k) => [400000 + Math.cos(k * 0.63 + 0.01) * 388000, 400000 + Math.sin(k * 0.63 + 0.01) * 388000]);
const SURVEYS = {
  'a site of 3,000 points over 300 m': [() => scatter(3000, 300000, 300000), rect(-5000, -5000, 305000, 305000), along(300000, 300000),
    [15.2, 2027.2, -1827.4, 4683.2, -2289.3, 4768.4, -1581.7, 3215.8, -1012.5, 281.9]],
  'a site of 8,000 points over 400 m': [() => scatter(8000, 400000, 400000), rect(-5000, -5000, 405000, 405000), along(400000, 400000),
    [844.6, 2988.2, 3798.9, 5134.9, 3756.4, 3233.5, 1005.9, -864.2, -2466.5, -4345.8]],
  'a grid of 40,000 points in a boundary of 200 corners': [() => drone, round200, inside,
    [2551.3, -4341.1, -315.9, 270.5, -3628.1, 819, -2908.5, -371.3, -1735.7, -3935.6]],
  'a corridor of 20,000 points over 20 km': [() => scatter(20000, 20e6, 60000), rect(-5000, -5000, 20005000, 65000), along(20e6, 60000),
    [3053.1, -3950.6, 2169.9, -2238.2, 866.3, -197.6, -815.3, 2071.6, -2074.1, 3809.3]],
  'a corridor of 200,000 points over 20 km': [() => scatter(200000, 20e6, 60000), rect(-5000, -5000, 20005000, 65000), along(20e6, 60000),
    [2855.9, -3840.2, 1948.6, -2162, 675, 9.4, -898, 2278.4, -2173.8, 3939.3]],
};
for (const [name, [points, boundary, places, heights]] of Object.entries(SURVEYS)) {
  const tin = buildTIN(points(), { boundary });
  const z = places.map(([x, y]) => Math.round(tinZ(tin, x, y) * 10) / 10);
  const most = Math.max(...z.map((v, i) => Math.abs(v - heights[i])));
  ok(most <= 0.1 && !tin._info.widened, `${name} has the levels it has with no limit on the points along its boundary (${tin.pts.length} points; at most ${most.toFixed(1)} mm apart)`);
}

// ---------------------------------------------------------------- a boundary far longer than its survey
{
  const doc = newProject({ clientId: 'tbo001', user: 'Test' });
  const site = Array.from({ length: 2500 }, (_, i) => [(i % 50) * 10, Math.floor(i / 50) * 10, (i % 7) * 10]);
  let far, near;
  doc.run('Terrains', () => {
    far = doc.addEl({ cat: 'topo', typeId: 'topo-earth', levelId: doc.levels()[0].id, points: site, boundary: rect(-1e6, -1e6, 1e6, 1e6) }).id;
    near = doc.addEl({ cat: 'topo', typeId: 'topo-earth', levelId: doc.levels()[0].id, points: site, boundary: rect(-100, -100, 600, 600) }).id;
  });
  const regen = new Regen(doc);
  const g = regen.get(far);
  ok(g?.tin.tris.length > 0 && /laid out with points 1\.6 m apart, wider than the survey's/.test(regen.failures.get(far) || ''), `a boundary 2 km square round a survey of 0.5 m is laid out with fewer points, and the terrain says so (${regen.failures.get(far)})`);
  ok(regen.get(near)?.tin.tris.length > 0 && !regen.failures.has(near), 'and one close round it says nothing');
}

// ---------------------------------------------------------------- crossings
{
  // (two lines of points 1 km apart: every triangle between them is a sliver from one to the other)
  const lines = Array.from({ length: 2500 }, (_, i) => [Math.floor(i / 2) * 800, (i % 2) * 1e6, (i % 7) * 100]);
  const across = buildTIN(lines, { boundary: rect(10000, 100000, 990000, 900000) });
  ok(across.tris.length > 5000 && across.boundary.length > 5000, `a rectangle across a survey of two lines 1 km apart has a point at each edge it crosses (${across.boundary.length})`);
  const comb = [...Array.from({ length: 80 }, (_, i) => [[990000, 10000, 10000, 990000][i % 4], 10000 + i * 12000]), [995000, 980000], [995000, 10000]];
  const t0 = Date.now();
  let why = '';
  try { buildTIN(lines, { boundary: comb }); } catch (e) { why = e.message; }
  ok(why === `its boundary crosses the edges between its points more than the ${(2 * MOST_BOUNDARY_POINTS).toLocaleString('en')} times it may` && Date.now() - t0 < 2000,
    `a comb of 20 teeth across them is refused with a reason (${why}; ${Date.now() - t0} ms)`);
}

// ---------------------------------------------------------------- many shapes
{
  const grid = Array.from({ length: 2500 }, (_, i) => [(i % 50) * 4000, Math.floor(i / 50) * 4000, 0]);
  const shapes = Array.from({ length: 900 }, (_, k) => { const x = (k % 30) * 6000 + 100, y = Math.floor(k / 30) * 6000 + 100; return { outer: [[x, y], [x + 5000, y], [x, y + 5000]] }; });
  const tin = buildTIN(grid, { boundary: [...shapes, rect(185000, 0, 195000, 180000)] });
  const area = tin.tris.reduce((s, [a, b, c]) => { const [p, q, r] = [tin.pts[a], tin.pts[b], tin.pts[c]]; return s + ((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2; }, 0);
  ok(Math.abs(area - (900 * 12.5e6 + 1800e6)) < 1e3, `a boundary of 900 triangles and a long rectangle keeps the surface inside each and nothing between (${(area / 1e6).toFixed(3)} m²)`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
