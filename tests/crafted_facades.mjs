// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A facade's edited profile, where its grid is clipped to it and where it is cut from the wall it is set in:
//   - the panels of a facade are the pieces Clipper gives of its outline in each cell of its grid, point for
//     point for an outline of few points and the same area, ring for ring, for one of many (steps, arches, stars,
//     outlines that cross themselves, with holes)
//   - an outline whose edges are in more of the panels than can be worked out is not laid out: the facade is
//     drawn as a plain curtain wall, and says why, at once
//   - a wall is cut to the edited profile of an ordinary facade set in it, as before; one that crosses itself
//     thousands of times is not cut, nor are several that have too many points together, and the wall says why
// Run:  node tests/crafted_facades.mjs
import './harness.mjs';

const G = await import('../src/core/geom.js');
const C = await import('../src/core/clip.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { cellPieces, crossedCells, MOST_CELL_EDGES } = await import('../plugins/arch-curtain-walls/cells.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
let seed = 5;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const W = 6000, H = 3000;
const round = (n, radius) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI, r = radius(); return [W / 2 + (Math.cos(a) * r * W) / 2, H / 2 + (Math.sin(a) * r * H) / 2]; });

// ---------------------------------------------------------------- the pieces in each cell
{
  const outlines = {
    round: (n) => round(n, () => 1),
    star: (n) => round(n, () => 0.2 + rnd() * 0.8),
    crossing: (n) => Array.from({ length: Math.min(n, 60) }, () => [rnd() * W, rnd() * H]),
    steps: (n) => [[0, 0], [W, 0], ...Array.from({ length: n / 2 }, (_, i) => { const h = 200 + Math.round(rnd() * 5) * 500, d = (2 * W) / n; return [[W - i * d, h], [W - (i + 1) * d, h]]; }).flat()],
  };
  // (a ring from its lowest leftmost point on, and the rings in one order: which point Clipper starts from is its own)
  const same = (shapes) => JSON.stringify(shapes.flatMap((s) => [s.outer, ...s.holes]).map((r) => {
    let k = 0;
    r.forEach((p, i) => { if (p[0] < r[k][0] || (p[0] === r[k][0] && p[1] < r[k][1])) k = i; });
    return JSON.stringify([...r.slice(k), ...r.slice(0, k)]);
  }).sort());
  for (const [size, points] of [['few', [6, 24, 60]], ['many', [120, 300]]]) {
    let cells = 0, inside = 0, wrong = 0;
    for (const n of points) for (const kind of Object.values(outlines)) for (const holed of [false, true]) {
      const outer = kind(n);
      const cut = holed ? Array.from({ length: 3 }, () => { const x = rnd() * W, y = rnd() * H; return [[x, y], [x + 900, y], [x + 900, y + 500], [x, y + 500]]; }) : [];
      const S = (cut.length ? C.difference([outer], cut) : [{ outer, holes: [] }]).map((s) => ({ outer: G.ccw(s.outer), holes: s.holes.map(G.cw) }));
      const exact = S.reduce((n, s) => n + [s.outer, ...s.holes].flat().length, 0) <= 100;
      const bb = G.bbox(S.flatMap((s) => s.outer));
      const lines = (a, b, k) => [a, ...Array.from({ length: k - 1 }, (_, i) => Math.round(a + ((b - a) * (i + 1)) / k)), b];
      const us = lines(bb.minX, bb.maxX, 13), zs = lines(bb.minY, bb.maxY, 7);
      const crossed = crossedCells(S, us, zs), pieces = cellPieces(S, us, zs, crossed);
      for (let j = 0; j < 7; j++) for (let i = 0; i < 13; i++) {
        const want = C.intersection(S, [[[us[i], zs[j]], [us[i + 1], zs[j]], [us[i + 1], zs[j + 1]], [us[i], zs[j + 1]]]]), got = pieces[j * 13 + i] || [];
        cells++;
        if (!crossed[j * 13 + i] && got.length) inside++;
        if (exact ? JSON.stringify(want) !== JSON.stringify(got) : same(want) !== same(got)) wrong++;
      }
    }
    ok(cells > 1400 && inside > 100 && wrong === 0, `the panels of an outline of ${size} points are what Clipper cuts from it in each cell (${cells} cells, ${inside} of them wholly inside; ${wrong} differ)`);
  }
}

{
  // (3,000 lines from bottom to top, through 60 rows: 180,000 places)
  const line = (k) => k * (W / 6000), up = [[W, 0], ...Array.from({ length: 6000 }, (_, i) => [line(6000 - i), [H, H, 0, 0][i % 4]])];
  let why = '';
  try { crossedCells([{ outer: up, holes: [] }], [0, W / 2, W], Array.from({ length: 61 }, (_, j) => j * 50)); } catch (e) { why = e.message; }
  ok(why === `the edges of its outline cross its panels more than the ${MOST_CELL_EDGES.toLocaleString('en')} times they may`, `an outline whose edges are in more than ${MOST_CELL_EDGES.toLocaleString('en')} places of the grid is refused as they are counted (${why})`);
}

// ---------------------------------------------------------------- facades in a project
{
  const doc = newProject({ clientId: 'cfa001', user: 'Test' });
  const level = doc.levels()[0].id, types = doc.typesOf('wall');
  const glazed = types.find((t) => t.curtain), plain = types.find((t) => !t.curtain);
  const wall = (typeId, a, b, more) => doc.addEl({ cat: 'wall', typeId, a, b, baseLevel: level, baseOffset: 0, topLevel: null, height: H, topOffset: 0, loc: 'center', ...more }).id;
  const setIn = (y, outers) => [wall(plain.id, [0, y], [20000, y]), ...outers.map((outer, k) => wall(glazed.id, [500 + k * 6500, y], [500 + k * 6500 + W, y], { profile: { L: W, outer, holes: [] } }))];
  const random = Array.from({ length: 10000 }, () => [Math.round(rnd() * W), Math.round(rnd() * H)]);
  const arch = [[0, 0], [W, 0], [W, 1500], [W / 2, 2900], [0, 1500]];
  // (400 teeth up and down the whole height, on a grid of 100 mm: each tooth's sides are in every row)
  const teeth = [[W, 0], ...Array.from({ length: 2000 }, (_, i) => [W - (i * W) / 2000, [2900, 2900, 100, 100][i % 4]]), [0, 0]];
  let odd, fine, many, dense;
  doc.run('Walls', () => {
    const fineGrid = doc.add('types', { ...JSON.parse(JSON.stringify(glazed)), id: 'wt-fine', name: 'Fine', curtain: { ...glazed.curtain, vLayout: 'spacing', hLayout: 'spacing', vSpacing: 50, hSpacing: 50 } });
    odd = setIn(0, [random, arch]);
    fine = setIn(5000, [arch]);
    many = setIn(10000, [round(9000, () => 1), round(9000, () => 1), round(9000, () => 1)]);
    dense = wall(fineGrid.id, [0, 15000], [W, 15000], { profile: { L: W, outer: teeth, holes: [] } });
  });
  const regen = new Regen(doc);
  const why = (id) => regen.failures.get(id) || '';
  const timed = (id) => { const t = Date.now(); const g = regen.get(id); return { g, ms: Date.now() - t }; };
  const net = (g) => Math.round(g.shape2d.reduce((s, x) => s + C.shapeArea(x), 0) / 1e4) / 100;
  const archArea = Math.round(G.polyArea(arch) / 1e4) / 100;
  const o = timed(odd[0]);
  ok(o.ms < 2000 && net(o.g) === 60 - archArea && /the opening for a glazed facade set in it is not cut \(its edited profile and openings cross one another more than the 1,000 times/.test(why(odd[0])),
    `a wall with an ordinary facade and one of 10,000 random points set in it is cut for the ordinary one only, and says why (${net(o.g)} m², ${o.ms} ms: ${why(odd[0])})`);
  regen.get(odd[1]);
  ok(/its edited profile and openings cross one another more than the 1,000 times/.test(why(odd[1])), `and that facade is not drawn, as one standing alone is not (${why(odd[1])})`);
  const f = timed(fine[0]);
  ok(net(f.g) === 60 - archArea && f.g.openings[0].poly.length === 5 && !why(fine[0]), `a wall is cut to an ordinary facade's edited profile, and says nothing (${net(f.g)} m²)`);
  const m = timed(many[0]);
  ok(m.ms < 2000 && net(m.g) === 60 && /have more than 25,000 points in all/.test(why(many[0])), `three facades of 9,000 points each in one wall are not cut from it, and it says why (${m.ms} ms: ${why(many[0])})`);
  const d = timed(dense);
  // (5,000,000 points are looked at before it says so: under a second here, and two on a slower computer that measures
  // coverage meanwhile, as CI does. 10 s tells it from the 16 it took here to lay such a facade out)
  ok(d.ms < 10000 && d.g && !d.g.facade && /drawn as a plain curtain wall \(its outline has too many points for the panels its edges are in/.test(why(dense)),
    `a facade whose outline's edges are in too many of its panels is drawn as a plain curtain wall, and says why (${d.ms} ms: ${why(dense)})`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
