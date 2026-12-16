// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What spot heights and Slope Indicators read in a plan: the top of a slab where it is, a slab with a
// shape of its own (a corner lowered, Edit Shape) as much as a flat one.
// node plugins/annotate-dimensions/tests/readings.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { viewRange } = await import('../../../src/views/display.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { spotElevation, slopeAt } = await import('../draw.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'adim3', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)

// the ground storey's slab, its first corner lowered 100 (it falls to that corner)
const L1 = doc.levels()[0];
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);
const slab = doc.byCat('floor').find((f) => f.levelId === L1.id);
const [c0, , c2] = slab.boundary;
doc.run('Shape', () => doc.setEl(slab.id, { spts: [[c0[0], c0[1], -100]] }));
const g = regen.get(slab.id);
const at = [(c0[0] * 3 + c2[0]) / 4, (c0[1] * 3 + c2[1]) / 4]; // (a quarter of the way from the low corner)
const top = g.topAt(at);
ok(top < g.z1 - 10, `(the slab's top there is ${top.toFixed(1)}, below its highest, ${g.z1})`);
const spot = spotElevation(doc, regen, at, doc.view(plan.id));
ok(Math.abs(spot - top) < 1e-6, `a spot height on a slab with a shape of its own reads its top where it is: ${spot.toFixed(1)} (want ${top.toFixed(1)})`);
const fall = (g.topAt([at[0] + 50, at[1]]) - g.topAt([at[0] - 50, at[1]])) / 100;
const s = slopeAt(doc, regen, at, viewRange(doc, doc.view(plan.id)).cut);
ok(s && s.el?.id === slab.id && Math.abs(s.z - top) < 1e-6 && s.slope > 1e-4 && Math.abs(s.slope - Math.hypot(fall, (g.topAt([at[0], at[1] + 50]) - g.topAt([at[0], at[1] - 50])) / 100)) < 1e-6,
  `a Slope Indicator there reads its fall: ${s ? s.slope.toFixed(5) : 'none'} (its top ${s?.z?.toFixed(1)})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
