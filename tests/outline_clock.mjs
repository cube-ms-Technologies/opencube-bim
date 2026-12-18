// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Outlines and sketched forms are made or refused by how much work they hold, not by how long it takes:
// the same file gives the same result on a slow machine, or a busy one. Here the clock runs ten seconds on
// at each reading (as on a machine too busy to answer), and every one is worked out as on an idle one:
//   - a sketched panel of a 10,000-point circle with 800 round holes (about 23,000 points) is made
//   - a floor with 1,000 holes, ten of them across its outline, is drawn, and Model Checks finds the holes
//   - a floor whose outline crosses itself 250 times is drawn in its pieces, and Model Checks says it crosses
// Run:  node tests/outline_clock.mjs
import './harness.mjs';

const C = await import('../src/core/clip.js');
const F = await import('../plugins/families-runtime/forms.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const circ = (n, r, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => [Math.round(cx + r * Math.cos((i / n) * 2 * Math.PI)), Math.round(cy + r * Math.sin((i / n) * 2 * Math.PI))]);

// (a clock that runs ten seconds on each time it is read)
let at = 0;
const clock = () => (at += 10000);
globalThis.performance.now = clock;
Date.now = clock;

const panel = circ(10000, 50000);
const holes = Array.from({ length: 800 }, (_, k) => circ(16, 300, -30000 + (k % 30) * 2000, -30000 + Math.floor(k / 30) * 2000).reverse());
let made = null;
try { made = F.extrusionMesh([panel, ...holes], 0, 400).length / 9; } catch (e) { made = e.message; }
ok(typeof made === 'number' && made > 90000, `a panel of 10,000 points with 800 holes is made, however slow the clock (${made} triangles)`);

const outer = circ(5000, 1e7);
const grid = Array.from({ length: 990 }, (_, k) => circ(20, 100000, -4.8e6 + (k % 32) * 300000, -4.8e6 + Math.floor(k / 32) * 300000));
const across = Array.from({ length: 10 }, (_, k) => circ(20, 200000, 1e7 * Math.cos((k / 10) * 2 * Math.PI), 1e7 * Math.sin((k / 10) * 2 * Math.PI)));
const floor = C.outlineShapes(outer, [...grid, ...across]);
ok(floor.shapes.length === 1 && floor.faults.join() === 'hole', `a floor with 1,000 holes, ten across its outline, is drawn, and the holes are found (${floor.shapes.length}; ${floor.faults})`);

const swapped = circ(5000, 1e7);
for (let k = 0; k < 250; k++) { const i = k * 20; [swapped[i], swapped[i + 1]] = [swapped[i + 1], swapped[i]]; }
const crossing = C.outlineShapes(swapped, grid);
ok(crossing.shapes.length === 251 && crossing.faults.join() === 'cross', `a floor whose outline crosses itself 250 times is drawn in its pieces, and found to cross (${crossing.shapes.length}; ${crossing.faults})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
