// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Polygon booleans read Clipper's paths, not its PolyTree: node tests/clip_paths.mjs
//
// The PolyTree works out which hole is in which outer at a cost that grows as their number squared:
// a storey of 1,200 walls is one outline with 576 holes, and finding its rooms took over 4 s.
// src/core/clip.js now takes Clipper's paths and works the nesting out itself.
//   same      for random shapes (overlapping, touching, holes, islands in holes) and every operation,
//             fill rule and strictness: nearly always the same shapes as the PolyTree's, in its order;
//             the rest are cases of touching shapes and strictly simple output, where Clipper's tree
//             nests a ring where it is not (an island in a hole too small to hold it, a shape with holes
//             outside it or in an island of its own) or cuts the same area into other rings: there the
//             area is the same and each hole lies in the shape round it
//   rooms     a storey of 1,200 walls finds its 576 rooms in a fraction of the time
await import('./harness.mjs');
const C = await import('../src/core/clip.js');
const G = await import('../src/core/geom.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const CL = globalThis.ClipperLib;
const S = 100;

// what clip.js gave before: the PolyTree, read as it read it
const toPath = (poly) => poly.map((p) => ({ X: Math.round(p[0] * S), Y: Math.round(p[1] * S) }));
const fromPath = (path) => path.map((p) => [p.X / S, p.Y / S]);
const signed = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const orient = (list) => {
  const out = [];
  for (const s of list) {
    if (Array.isArray(s)) { if (s.length >= 3) out.push(s); continue; }
    if (s.outer?.length >= 3) out.push(signed(s.outer) < 0 ? [...s.outer].reverse() : s.outer);
    for (const h of s.holes || []) if (h.length >= 3) out.push(signed(h) > 0 ? [...h].reverse() : h);
  }
  return out;
};
function byTree(op, subject, clip, fill, strict) {
  const c = new CL.Clipper();
  if (strict) c.StrictlySimple = true;
  const ft = fill === 'evenodd' ? CL.PolyFillType.pftEvenOdd : CL.PolyFillType.pftNonZero;
  c.AddPaths(orient(subject).map(toPath), CL.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(orient(clip).map(toPath), CL.PolyType.ptClip, true);
  const tree = new CL.PolyTree();
  const type = { union: CL.ClipType.ctUnion, difference: CL.ClipType.ctDifference, intersection: CL.ClipType.ctIntersection, xor: CL.ClipType.ctXor }[op];
  c.Execute(type, tree, ft, ft);
  const shapes = [];
  const walk = (node) => {
    for (const child of node.Childs()) {
      if (child.IsHole()) continue;
      const shape = { outer: fromPath(child.Contour()), holes: [] };
      for (const hole of child.Childs()) { shape.holes.push(fromPath(hole.Contour())); walk(hole); }
      shapes.push(shape);
    }
  };
  walk(tree);
  return shapes.filter((s) => s.outer.length >= 3);
}

// ---------------------------------------------------------------- the same shapes, in the same order
let seed = 17;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const ring = (cx, cy, r, n, wob) => Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2; const rr = r * (1 + (rnd() - 0.5) * wob); return [Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr)]; });
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
let cases = 0, same = 0, holes = 0, islands = 0, treeOff = 0, bad = 0;
// a point inside ring r (the middle of a triangle of its corners that lies inside it)
const inner = (r) => { for (let k = 1; k + 1 < r.length; k++) { const q = [(r[0][0] + r[k][0] + r[k + 1][0]) / 3, (r[0][1] + r[k][1] + r[k + 1][1]) / 3]; if (G.pointInPoly(q, r)) return q; } return r[0]; };
const areaOf = (L) => L.reduce((a, x) => a + C.shapeArea(x), 0);
const nested = (L) => L.every((x) => x.holes.every((h) => G.pointInPoly(inner(h), x.outer)));
for (let k = 0; k < 400; k++) {
  const make = () => {
    const out = [];
    const n = 1 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      const kind = rnd();
      if (kind < 0.35) out.push(rect(Math.round(rnd() * 8) * 500, Math.round(rnd() * 8) * 500, (1 + Math.floor(rnd() * 6)) * 500, (1 + Math.floor(rnd() * 6)) * 500)); // (touching on a grid)
      else if (kind < 0.7) out.push(ring(rnd() * 4000, rnd() * 4000, 500 + rnd() * 2000, 3 + Math.floor(rnd() * 9), rnd()));
      else {
        // a ring with a hole, and sometimes an island in the hole
        const cx = rnd() * 4000, cy = rnd() * 4000, R = 1500 + rnd() * 1500;
        out.push({ outer: ring(cx, cy, R, 8, 0.1), holes: [ring(cx, cy, R * 0.6, 7, 0.1)] });
        if (rnd() < 0.5) out.push(ring(cx, cy, R * 0.3, 6, 0.1));
      }
    }
    return out;
  };
  const a = make(), b = rnd() < 0.8 ? make() : [];
  for (const op of ['union', 'difference', 'intersection', 'xor']) {
    const fill = rnd() < 0.7 ? 'nonzero' : 'evenodd', strict = rnd() < 0.4;
    const want = byTree(op, a, b, fill, strict), got = C.boolean(op, a, b, fill, strict);
    cases++;
    if (JSON.stringify(want) === JSON.stringify(got)) same++;
    else if (Math.abs(areaOf(want) - areaOf(got)) < 1 && nested(got)) treeOff++; // (see above)
    else bad++;
    holes += want.reduce((n, s) => n + s.holes.length, 0);
    islands += want.length > 1 && want.some((s) => s.holes.length) ? 1 : 0;
  }
}
ok(!bad && same >= cases * 0.98 && holes > 300 && islands > 50, `booleans read from Clipper's paths give the PolyTree's shapes: the same, in its order, in ${same} of ${cases} cases (${holes} holes, islands in ${islands}); in the other ${treeOff}, the same area, each hole in the shape round it${bad ? `; ${bad} otherwise` : ''}`);

// ---------------------------------------------------------------- the rooms of a large storey
{
  const N = 24;
  const doc = newProject({ clientId: 'clippaths', user: 'Test' });
  const [L1, L2] = doc.levels();
  const wall = (a, b) => ({ cat: 'wall', typeId: doc.defaultType('wall').id, a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, height: 3000, loc: 'center' });
  doc.run('Grid', () => { for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) { doc.addEl(wall([j * 4000, i * 4000], [(j + 1) * 4000, i * 4000])); doc.addEl(wall([i * 4000, j * 4000], [i * 4000, (j + 1) * 4000])); } });
  const regen = new Regen(doc);
  for (const e of doc.elements()) regen.get(e.id);
  const t0 = performance.now();
  const { regions } = regen.levelRegions(L1.id);
  const ms = performance.now() - t0;
  const each = regions.map((r) => C.shapeArea(r) / 1e6);
  ok(regions.length === N * N && each.every((a) => Math.abs(a - 14.44) < 0.001) && ms < 1500, `a storey of ${doc.byCat('wall').length} walls finds its ${regions.length} rooms of 14.44 m² in ${Math.round(ms)} ms (it took over 4 s)`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
