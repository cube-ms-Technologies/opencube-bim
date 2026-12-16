// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Curved walls and wall profiles: node tests/curved.mjs
import './harness.mjs';

const { newProject } = await import('../src/model/template.js');
const { Regen, wallFrame, wallCover, arcFromBulge, bulgeThrough } = await import('../src/geometry/regen.js');
const { partsFor } = await import('../src/geometry/solids.js');
const { buildPlan } = await import('../src/views/display.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t = 1) => Math.abs(a - b) <= t;

const doc = newProject({ clientId: 'curv01', user: 'Test' });
const [L1, L2] = doc.levels();
const W = (a, b, extra = {}) => doc.addEl({ cat: 'wall', typeId: 'wt-brick230', a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', ...extra }).id;
const ids = {};
doc.run('test', () => {
  // A semicircular bay (radius 3000, bulging south) between two straight walls.
  ids.w1 = W([-6000, 0], [0, 0]);
  ids.arc = W([0, 0], [6000, 0], { bulge: 1 }); // counter-clockwise half circle: bulges to the south (right of a->b)
  ids.w2 = W([6000, 0], [12000, 0]);
  ids.d = doc.addEl({ cat: 'door', typeId: 'dt-sf900', hostId: ids.arc, t: 4712, sill: 0, mark: '1' }).id;
  ids.wn = doc.addEl({ cat: 'window', typeId: 'wn-cs1200', hostId: ids.arc, t: 7500, sill: 900 }).id;
  // A wall that T-joins the arc from inside
  ids.tee = W([3000, 6000], [3000, -3000]);
  // A profiled straight wall (gable end) with a round-ish hole
  ids.gable = W([-6000, 6000], [0, 6000], { profile: { L: 6000, outer: [[0, 0], [6000, 0], [6000, 3000], [3000, 5000], [0, 3000]], holes: [[[2500, 3200], [3500, 3200], [3500, 3900], [2500, 3900]]] } });
});
const regen = new Regen(doc);

const A = arcFromBulge([0, 0], [6000, 0], 1);
ok(near(A.R, 3000) && near(A.c[0], 3000) && near(A.c[1], 0) && near(A.sweep, Math.PI, 1e-9), `half circle: R ${A.R.toFixed(1)}, centre ${A.c.map(Math.round)}`);
ok(near(bulgeThrough([0, 0], [6000, 0], [3000, -3000]), 1, 1e-9), 'bulge through the south point is +1');
const ga = regen.get(ids.arc);
ok(!!ga.arc && near(ga.L, Math.PI * ga.arc.rc, 1), `arc centre-line length ${ga.L.toFixed(0)} = pi * rc`);
const mid = wallFrame(ga, ga.L / 2).p;
ok(near(mid[0], 3000) && near(mid[1], -3000, 2), `arc midpoint at the south (${mid.map(Math.round)})`);
ok(ga.joinA.join === 'node' && ga.joinB.join === 'node', 'arc joins the straight walls at both ends');
const g1 = regen.get(ids.w1);
ok(g1.joinB.join === 'node', 'straight wall joins the arc');
// tangent continuation: the straight wall's face corner meets the arc face
ok(Math.min(...ga.poly.map((p) => Math.hypot(p[0] - g1.Le[0], p[1] - g1.Le[1]))) < 2, 'faces of straight and curved walls meet');
const gt = regen.get(ids.tee);
ok(gt.joinB.join === 'tee', `wall ending on the arc makes a T-join (${gt.joinB.join})`);
const gd = regen.get(ids.d);
ok(near(gd.c[0], 3000, 2) && near(gd.c[1], -3000, 2), `door sits on the arc (${gd.c.map(Math.round)})`);
ok(ga.openings.length === 2, 'two openings in the curved wall');
const cover = wallCover(ga, 1200);
ok(cover.length === 3, `plan cut of the curved wall has 3 pieces around 2 openings (${cover.length})`);
const gg = regen.get(ids.gable);
ok(near(gg.z1, 5000) && gg.profiled, `gable profile top at 5000 (${gg.z1})`);
ok(wallCover(gg, 3500).length === 2, 'cut through the gable hole gives 2 pieces');

for (const id of Object.values(ids)) {
  const el = doc.el(id);
  const parts = partsFor(el, regen.get(id), 'medium');
  const n = parts.reduce((s, p) => s + p.pos.length / 9, 0);
  ok(n > 0 && parts.every((p) => p.pos.every(Number.isFinite)), `${el.cat} ${id}: ${n} triangles, all finite`);
}
const v = [...doc.c.views.values()].find((x) => x.kind === 'plan' && x.sub === 'floor' && x.levelId === L1.id);
const dl = buildPlan(doc, regen, v, {});
ok(Number.isFinite(dl.bounds.minX) && dl.items.some((i) => i.id === ids.arc), `plan builds (${dl.items.length} items)`);
const ifc = exportIFC(doc, regen, {});
ok(ifc.includes('IFCWALL') && ifc.includes('IFCDOOR'), `IFC export ${Math.round(ifc.length / 1024)} KB`);
const fs = await import('node:fs');
fs.mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('./out/curved.ifc', import.meta.url), ifc);
console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
