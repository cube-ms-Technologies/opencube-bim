// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Clipper, as this repository owns it (vendor/clipper.js: Javascript Clipper 6.4.2.2, with no release
// upstream since 2017, kept and fixed here; vendor/manifest.json): the booleans, offsets and line
// clipping of src/core/clip.ts, checked against what geometry says they must give, on shapes drawn at
// random from a fixed seed, so a run is the same every time.
//    node tests/clipper.mjs [--seed N] [--cases N]
//
//   areas      inclusion and exclusion: |A u B| + |A n B| = |A| + |B|, |A - B| = |A| - |A n B|,
//              |A xor B| = |A u B| - |A n B|, and A n B = B n A, A u A = A, A - A = nothing
//   holes      a hole is taken out of the area, and a shape over it fills it again
//   fill       nonzero and even-odd: two overlapping rings as one subject
//   strict     shapes that touch along an edge, strictly simple or not, keep their area
//   offsets    a square grows and shrinks as a miter, round and square join each say it must
//   lines      a line across a shape is cut where it crosses, inside and outside
//   range      far from the origin (survey coordinates, past 2^30 of Clipper's integers, where it
//              works in its big integers) the areas are as exact as near it
//   sound      every ring is closed, of finite points, an outline turning one way and its holes the other
//   same       the same input gives the same output, point for point
import './harness.mjs';

const C = await import('../src/core/clip.js');

const arg = (name, d) => { const i = process.argv.indexOf(name); return i > 0 ? Number(process.argv[i + 1]) : d; };
const SEED = arg('--seed', 20261209), CASES = arg('--cases', 300);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// a fixed random sequence (mulberry32)
let state = SEED >>> 0;
const rnd = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + (b - a) * rnd();

// shapes: a star-shaped ring (simple by its making) about a centre, and an axis-aligned rectangle
// (one angle in each of n equal slices of the turn: with 5 or more, no two neighbours are half a turn apart,
// so the centre sees every edge and no edge crosses another)
const star = (cx, cy, r, n = 5 + Math.floor(rnd() * 9)) => {
  const angles = Array.from({ length: n }, (_, i) => ((i + rnd()) / n) * Math.PI * 2);
  return angles.map((a) => { const rr = r * between(0.3, 1); return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)]; });
};
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const signed = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const area = (shapes) => shapes.reduce((s, sh) => s + C.shapeArea(sh), 0);
const perimeter = (pts) => pts.reduce((s, p, i) => s + Math.hypot(pts[(i + 1) % pts.length][0] - p[0], pts[(i + 1) % pts.length][1] - p[1]), 0);
// Clipper works on a grid of 0.01 mm: each point of an answer may move half of it, so an area may be off
// by about half the grid times the length of the outlines, and a little more where rings are cut
const tolFor = (...rings) => 0.02 * rings.reduce((s, r) => s + perimeter(r), 0) + 1e-6;

// ---------------------------------------------------------------- areas
let worst = { d: 0, at: -1 }, broken = [];
for (let k = 0; k < CASES; k++) {
  const A = rnd() < 0.3 ? (() => { const x = between(-500, 500), y = between(-500, 500); return rect(x, y, x + between(10, 900), y + between(10, 900)); })() : star(between(-300, 300), between(-300, 300), between(50, 800));
  const B = rnd() < 0.3 ? (() => { const x = between(-500, 500), y = between(-500, 500); return rect(x, y, x + between(10, 900), y + between(10, 900)); })() : star(between(-300, 300), between(-300, 300), between(50, 800));
  const a = Math.abs(signed(A)), b = Math.abs(signed(B));
  const u = area(C.union([A, B])), n = area(C.intersection([A], [B])), d = area(C.difference([A], [B])), x = area(C.boolean('xor', [A], [B]));
  const n2 = area(C.intersection([B], [A]));
  const tol = tolFor(A, B);
  const errs = [Math.abs(u + n - a - b), Math.abs(d - (a - n)), Math.abs(x - (u - n)), Math.abs(n - n2)];
  const e = Math.max(...errs);
  if (e > worst.d) worst = { d: e, at: k };
  if (e > tol) broken.push(`case ${k}: off by ${e.toFixed(3)} mm2 (tolerance ${tol.toFixed(3)})`);
}
ok(!broken.length, `${CASES} random pairs: |A u B| + |A n B| = |A| + |B|, |A - B| = |A| - |A n B|, |A xor B| = |A u B| - |A n B|, A n B = B n A (the most off: ${worst.d.toExponential(2)} mm2)${broken.length ? `: ${broken.slice(0, 3).join('; ')}` : ''}`);
{
  const A = star(0, 0, 500, 9);
  ok(Math.abs(area(C.union([A, A])) - Math.abs(signed(A))) < tolFor(A), 'A u A = A');
  ok(area(C.difference([A], [A])) < 1e-6 && area(C.intersection([A], [])) === 0, 'A - A and A n nothing are nothing');
  ok(Math.abs(area(C.union([rect(0, 0, 100, 100), rect(200, 0, 300, 100)])) - 20000) < 1e-6, 'two squares apart: their areas added');
}

// ---------------------------------------------------------------- holes
{
  const room = { outer: rect(0, 0, 1000, 1000), holes: [rect(400, 400, 600, 600)] };
  ok(Math.abs(area(C.union([room])) - (1e6 - 4e4)) < 1e-6, 'a hole is taken out of the area');
  ok(Math.abs(area(C.union([room, rect(350, 350, 650, 650)])) - 1e6) < 1e-6, 'a shape over the hole fills it');
  ok(Math.abs(area(C.intersection([room], [rect(500, 0, 1000, 1000)])) - (5e5 - 2e4)) < 1e-6, 'half of a shape with a hole keeps half the hole');
  // given the wrong way round (outline clockwise, hole anticlockwise), the same
  const wrong = { outer: [...room.outer].reverse(), holes: [[...room.holes[0]].reverse()] };
  ok(Math.abs(area(C.union([wrong])) - (1e6 - 4e4)) < 1e-6, 'an outline and hole the wrong way round are read the right way');
}

// ---------------------------------------------------------------- fill rules
{
  const A = rect(0, 0, 200, 100), B = rect(100, 0, 300, 100); // overlap 100 x 100
  ok(Math.abs(area(C.boolean('union', [A, B], [], 'nonzero')) - 30000) < 1e-6, 'nonzero: two overlapping rings fill their union');
  ok(Math.abs(area(C.boolean('union', [A, B], [], 'evenodd')) - 20000) < 1e-6, 'even-odd: where they overlap is outside');
  const bow = [[0, 0], [100, 100], [100, 0], [0, 100]]; // a bow tie: two triangles meeting at a point
  ok(Math.abs(area(C.boolean('union', [bow], [], 'evenodd')) - 5000) < 1e-6, 'a ring that crosses itself: its two halves');
}

// ---------------------------------------------------------------- strictly simple
{
  const L = [rect(0, 0, 100, 100), rect(100, 0, 200, 100), rect(0, 100, 100, 200)];
  for (const strict of [false, true]) {
    const out = C.boolean('union', L, [], 'nonzero', strict);
    ok(Math.abs(area(out) - 30000) < 1e-6, `three squares meeting along edges, ${strict ? 'strictly simple' : 'as Clipper joins them'}: their area`);
  }
  const corner = [rect(0, 0, 100, 100), rect(100, 100, 200, 200)];
  const s = C.boolean('union', corner, [], 'nonzero', true);
  ok(s.length === 2 && Math.abs(area(s) - 20000) < 1e-6, 'two squares meeting at a corner, strictly simple: two shapes');
}

// ---------------------------------------------------------------- offsets
{
  const sq = [rect(0, 0, 1000, 1000)];
  const d = 100;
  const miter = area(C.offset(sq, d, 'miter')), round = area(C.offset(sq, d, 'round')), square = area(C.offset(sq, d, 'square'));
  ok(Math.abs(miter - 1200 * 1200) < 1, `a square grown by a miter join: (s + 2d)^2 (${miter.toFixed(1)})`);
  const exactRound = 1e6 + 4 * 1000 * d + Math.PI * d * d;
  ok(Math.abs(round - exactRound) / exactRound < 0.001 && round < exactRound, `by a round join: s^2 + 4sd + pi d^2, its arcs within their tolerance (${round.toFixed(1)})`);
  ok(square > round - 1 && square < miter, `by a square join: between the two (${square.toFixed(1)})`);
  ok(Math.abs(area(C.offset(sq, -100)) - 800 * 800) < 1, 'shrunk: (s - 2d)^2');
  ok(C.offset(sq, -600).length === 0, 'shrunk past its middle: nothing');
  const ring = { outer: rect(0, 0, 1000, 1000), holes: [rect(300, 300, 700, 700)] };
  ok(Math.abs(area(C.offset([ring], 50)) - (1100 * 1100 - 300 * 300)) < 1, 'a shape with a hole grows out and its hole closes in');
  const back = C.offset(C.offset(sq, 250, 'miter'), -250, 'miter');
  ok(Math.abs(area(back) - 1e6) < 1, 'grown and shrunk by as much: the square again');
}

// ---------------------------------------------------------------- lines
{
  const sq = [rect(0, 0, 100, 100)];
  const line = [[-10, 50], [110, 50]];
  const len = (ls) => ls.reduce((s, l) => s + l.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : t), 0), 0);
  const inside = C.clipLines([line], sq, 'intersection'), outside = C.clipLines([line], sq, 'difference');
  ok(inside.length === 1 && Math.abs(len(inside) - 100) < 0.02, 'a line across a square: the part inside');
  ok(outside.length === 2 && Math.abs(len(outside) - 20) < 0.02, 'and the two parts outside');
  ok(C.clipLines([line], [], 'intersection').length === 0 && C.clipLines([line], [], 'difference')[0] === line, 'with no shape: nothing inside, all of it outside');
  let off = 0;
  for (let k = 0; k < 50; k++) {
    const S = star(0, 0, 400, 8);
    const l = [[between(-600, 600), between(-600, 600)], [between(-600, 600), between(-600, 600)]];
    off = Math.max(off, Math.abs(len(C.clipLines([l], [S], 'intersection')) + len(C.clipLines([l], [S], 'difference')) - len([l])));
  }
  ok(off < 0.05, `50 random lines through random shapes: inside and outside add up to the line (the most off: ${off.toFixed(4)} mm)`);
}

// ---------------------------------------------------------------- far from the origin
{
  // (the areas are worked out after taking `far` off every point again, which a double does exactly: worked out
  // where they are, products of numbers that large would lose more than Clipper is being checked for)
  const near = (shapes, far) => shapes.map((sh) => ({ outer: sh.outer.map((p) => [p[0] - far, p[1] - far]), holes: (sh.holes || []).map((h) => h.map((p) => [p[0] - far, p[1] - far])) }));
  for (const far of [1e7, 1e9, 3e10]) { // 10 km, 1000 km, 30 000 km: 1e9 to 3e12 of Clipper's integers
    const A = rect(far, far, far + 1000, far + 1000), B = rect(far + 500, far + 500, far + 1500, far + 1500);
    const u = area(near(C.union([A, B]), far)), n = area(near(C.intersection([A], [B]), far));
    const g = area(near(C.offset([A], 100, 'miter'), far));
    ok(Math.abs(u - 1.75e6) < 1e-6 && Math.abs(n - 2.5e5) < 1e-6 && Math.abs(g - 1.44e6) < 1e-6, `${far / 1e6} km from the origin: the union, the overlap and an offset are exact (${u}, ${n}, ${g})`);
  }
}

// ---------------------------------------------------------------- sound
{
  let bad = 0;
  for (let k = 0; k < 100; k++) {
    const A = star(between(-300, 300), between(-300, 300), between(50, 800));
    const B = star(between(-300, 300), between(-300, 300), between(50, 800));
    for (const out of [C.union([A, B]), C.difference([A], [B]), C.intersection([A], [B]), C.offset([A], between(-60, 60), 'round')]) {
      for (const sh of out) {
        const rings = [sh.outer, ...(sh.holes || [])];
        if (rings.some((r) => r.length < 3 || r.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1])))) bad++;
        if (signed(sh.outer) <= 0) bad++;
        for (const h of sh.holes || []) if (signed(h) >= 0) bad++;
      }
    }
  }
  ok(!bad, `every ring has three points or more, all finite, and each outline turns anticlockwise and its holes clockwise (${bad} not)`);
}

// ---------------------------------------------------------------- same
{
  const A = star(0, 0, 500, 11), B = star(120, -80, 450, 7);
  const once = JSON.stringify([C.union([A, B]), C.difference([A], [B]), C.offset([A], 37, 'round')]);
  const again = JSON.stringify([C.union([A, B]), C.difference([A], [B]), C.offset([A], 37, 'round')]);
  ok(once === again, 'the same input gives the same output, point for point');
}

// ---------------------------------------------------------------- what is kept
{
  const fs = await import('node:fs');
  const m = JSON.parse(fs.readFileSync(new URL('../vendor/manifest.json', import.meta.url), 'utf8'));
  const e = (m.components || m.entries || m).find?.((x) => x.id === 'clipper');
  ok(!!e && /here/i.test(e.maintained || ''), 'vendor/manifest.json says Clipper is kept here');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
