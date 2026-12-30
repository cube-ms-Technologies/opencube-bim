// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The trees and hedges of the sample projects (trees.js):
//   node plugins/families-runtime/tests/trees.mjs
//
//   shape    a tree is as high as asked, stands on its point, and every form of it builds, closed and facing out; the
//            same seed gives the same tree, another seed another; and it stays light enough to open quickly
//   hedge    a hedge fills its size, with leaves on its five faces
import '../../../tests/harness.mjs';

const { evaluateFamily } = await import('../build.js');
const { hedgeForms, treeForms } = await import('../trees.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t) => Math.abs(a - b) <= t;
const MATS = { bark: 'm-bark', leaves: ['a', 'b', 'c'] };
const built = (solids) => evaluateFamily({ solids }, {}, { outlines: false }).solids;
const boxOf = (solids) => {
  const lo = [Infinity, Infinity, Infinity], hi = lo.map((c) => -c);
  for (const s of solids) for (let i = 0; i < s.part.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], s.part.pos[i]); hi[i % 3] = Math.max(hi[i % 3], s.part.pos[i]); }
  return { lo, hi };
};
// closed and facing out: each edge is run once each way (corners told apart to a micron), and each piece holds a volume
const sound = (pos) => {
  const at = (i) => [0, 1, 2].map((k) => Math.round(pos[i + k] * 1000)).join();
  const runs = new Map(), piece = new Map(), find = (a) => { while (piece.has(a) && piece.get(a) !== a) a = piece.get(a); return a; };
  for (let t = 0; t < pos.length; t += 9) for (let k = 0; k < 3; k++) {
    const a = at(t + k * 3), b = at(t + ((k + 1) % 3) * 3);
    runs.set(`${a}|${b}`, (runs.get(`${a}|${b}`) || 0) + 1);
    if (find(a) !== find(b)) piece.set(find(a), find(b));
  }
  const volume = new Map(), o = pos.slice(0, 3);
  for (let t = 0; t < pos.length; t += 9) {
    const [a, b, c] = [0, 3, 6].map((j) => [0, 1, 2].map((k) => pos[t + j + k] - o[k])), p = find(at(t));
    volume.set(p, (volume.get(p) || 0) + a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]));
  }
  return [...runs].every(([e, n]) => runs.get(e.split('|').reverse().join('|')) === n) && [...volume.values()].every((v) => v > 0);
};

// ---------------------------------------------------------------- shape
const heights = [5200, 5600, 6200, 7000, 8000], trees = heights.map((h, i) => built(treeForms(h, 1000 + i * 77, MATS)));
ok(trees.every((t) => t.every((s) => !s.error && s.part?.pos.length)), `every form of a tree builds (${trees[0].length} forms)`);
ok(trees.every((t, i) => { const { lo, hi } = boxOf(t); return near(lo[2], 0, 40) && near(hi[2], heights[i], heights[i] * 0.1); }),
  `a tree stands on its point and is about as high as asked (${trees.map((t) => Math.round(boxOf(t).hi[2])).join(', ')} mm)`);
ok(trees.every((t, i) => { const { lo, hi } = boxOf(t); return Math.max(-lo[0], -lo[1], hi[0], hi[1]) < heights[i] * 0.48; }), 'its crown reaches less than half its height from the trunk');
ok(trees.every((t) => t.every((s) => s.facesOut && sound(s.part.pos))), 'its forms are closed and face out');
const faces = trees.map((t) => t.reduce((n, s) => n + s.part.pos.length / 9, 0));
ok(Math.max(...faces) < 8000, `it has at most 8,000 faces (${faces.join(', ')})`);
const text = (seed) => JSON.stringify(treeForms(6000, seed, MATS));
const [five, again, six] = [5, 5, 6].map(text);
ok(five === again && five !== six, 'the same seed gives the same tree, another seed another');

// ---------------------------------------------------------------- hedge
const hedge = built(hedgeForms([4600, 700, 800], 3, MATS.leaves)), size = boxOf(hedge);
ok(hedge.every((s) => !s.error && sound(s.part.pos)) && near(size.lo[2], 0, 60) && near(size.hi[2], 800, 60) && near(size.hi[0], 2300, 100) && near(size.lo[1], -350, 100),
  `a hedge fills its size round its middle (${size.lo.map(Math.round)} to ${size.hi.map(Math.round)})`);
ok(hedge.length === 11, `and has leaves of two greens on five faces (${hedge.length - 1} forms)`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
