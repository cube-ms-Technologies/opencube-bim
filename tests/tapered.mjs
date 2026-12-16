// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Tapered and slanted walls: thickness with height, joins, inserts, cuts: node tests/tapered.mjs
import './harness.mjs';

const { newProject } = await import('../src/model/template.js');
const { Regen, wallSection } = await import('../src/geometry/regen.js');
const { partsFor, slice } = await import('../src/geometry/solids.js');
const G = await import('../src/core/geom.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;
const deg = (d) => (d * Math.PI) / 180;
const r1 = (x) => Math.round(x * 10) / 10;

const doc = newProject({ clientId: 'taper01', user: 'Test' });
const [L1, L2] = doc.levels(); // 0 and 3000
const wall = (a, b, extra = {}) => { let id; doc.run('t', () => { id = doc.addEl({ cat: 'wall', typeId: 'wt-gen200', a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', ...extra }).id; }); return id; };
const bboxOf = (parts) => {
  const b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  for (const p of parts) for (let i = 0; i < p.pos.length; i += 3) {
    b.minX = Math.min(b.minX, p.pos[i]); b.maxX = Math.max(b.maxX, p.pos[i]);
    b.minY = Math.min(b.minY, p.pos[i + 1]); b.maxY = Math.max(b.maxY, p.pos[i + 1]);
    b.minZ = Math.min(b.minZ, p.pos[i + 2]); b.maxZ = Math.max(b.maxZ, p.pos[i + 2]);
  }
  return b;
};
// tan(5.7106°) = 0.1: over 3000 mm a face moves 300 mm
const A10 = Math.atan(0.1);

// a vertical wall is unchanged
const vid = wall([0, 20000], [6000, 20000]);
let regen = new Regen(doc);
const gv = regen.get(vid);
ok(!gv.taper && gv.Tbot === 200 && gv.Ttop === 200, 'a vertical wall has no taper and keeps its 200 mm');
ok(gv.poly.length === 4 && near(Math.abs(G.polyArea(gv.poly)), 6000 * 200), 'its plan is the same rectangle');

// tapered: 450 at the base, exterior face battered 1:10, interior plumb
doc.run('t', () => doc.c.types.set('wt-ret450', { id: 'wt-ret450', cat: 'wall', family: 'Basic Wall', name: 'Retaining 450', function: 'Retaining', layers: [{ fn: 'structure', mat: 'm-concrete', thk: 450, core: true }] }));
const tid = wall([0, 0], [6000, 0], { typeId: 'wt-ret450', xsec: 'tapered', taperExt: A10, taperInt: 0 });
regen = new Regen(doc);
let g = regen.get(tid);
ok(near(g.Tbot, 450) && near(g.Ttop, 150), `tapered wall: 450 at the base, 150 at the top (${r1(g.Tbot)}, ${r1(g.Ttop)})`);
ok(near(wallSection(g, 1500).T, 300), `300 halfway up (${r1(wallSection(g, 1500).T)})`);
ok(near(g.Tmean, 300), 'mean thickness 300');
// the wall runs along +X with the exterior on its left (+Y): the exterior face leans toward -Y
const sTop = wallSection(g, 3000);
ok(near(sTop.leftOff, 225 - 300) && near(sTop.rightOff, -225), `at the top the exterior face has moved in 300, the interior stays (${r1(sTop.leftOff)}, ${r1(sTop.rightOff)})`);
let parts = partsFor(doc.el(tid), g, 'medium');
ok(parts.length && parts.every((p) => p.pos.length && p.pos.every(Number.isFinite)), 'it builds a closed solid');
const bb = bboxOf(parts);
ok(near(bb.maxY, 225) && near(bb.minY, -225) && near(bb.minZ, 0) && near(bb.maxZ, 3000), 'its 3D extent is the base footprint up to the top');
// a vertical cut across it is a trapezoid of area (450 + 150) / 2 x 3000
const loops = parts.flatMap((p) => slice(p.pos, [3000, 0, 0], [1, 0, 0]));
const area = loops.reduce((s, lp) => s + Math.abs(G.polyArea(lp.map((q) => [q[1], q[2]]))), 0);
ok(near(area, 300 * 3000, 3000), `a section through it is the trapezoid (${Math.round(area / 1e4) / 100} m²)`);

// width measured at the top: the type's 450 is at the top, the base is wider
doc.run('t', () => doc.setEl(tid, { widthAt: 'top' }));
g = new Regen(doc).get(tid);
ok(near(g.Ttop, 450) && near(g.Tbot, 750), `width at the top: 450 at the top, 750 at the base (${r1(g.Ttop)}, ${r1(g.Tbot)})`);
// both faces battered
doc.run('t', () => doc.setEl(tid, { widthAt: 'bottom', taperInt: Math.atan(0.03) }));
g = new Regen(doc).get(tid);
ok(near(g.Ttop, 450 - 300 - 90), `the interior face battered too: ${r1(g.Ttop)} at the top`);
// too steep: the thin end keeps 10 mm
doc.run('t', () => doc.setEl(tid, { taperExt: deg(30), taperInt: deg(30) }));
g = new Regen(doc).get(tid);
ok(near(g.Ttop, 10) && near(g.Tbot, 450), `a taper that would close the wall stops at 10 mm (${r1(g.Ttop)})`);

// slanted: 200 thick throughout, leaning 10° toward the exterior
const sid = wall([0, -10000], [6000, -10000], { xsec: 'slanted', slant: deg(10) });
g = new Regen(doc).get(sid);
const lean = 3000 * Math.tan(deg(10));
ok(near(g.Tbot, 200) && near(g.Ttop, 200), 'a slanted wall keeps its thickness');
ok(near(wallSection(g, 3000).cOff, lean, 1), `and its top leans ${Math.round(lean)} toward the exterior (${r1(wallSection(g, 3000).cOff)})`);

// an L corner of two tapered walls stays mitred at the top
const a1 = wall([20000, 0], [26000, 0], { typeId: 'wt-ret450', xsec: 'tapered', taperExt: A10, taperInt: 0 });
const a2 = wall([26000, 0], [26000, 6000], { typeId: 'wt-ret450', xsec: 'tapered', taperExt: A10, taperInt: 0 });
regen = new Regen(doc);
const g1 = regen.get(a1), g2 = regen.get(a2);
ok(g1.joinB.join === 'node' && g2.joinA.join === 'node', 'the two tapered walls join at the corner');
const t1 = wallSection(g1, 3000), t2 = wallSection(g2, 3000);
const corners1 = [t1.Le, t1.Re], corners2 = [t2.Ls, t2.Rs];
const meet = corners1.every((p) => corners2.some((q) => G.dist(p, q) < 1));
ok(meet, 'at the top their corners still meet (the mitre follows the battered faces)');
// a ring of walls slanted in steeply (a tapering tower): the corners stay mitred all the way up,
// however far the faces have moved in
const SL = -Math.atan(0.5); // in 1.5 m over the 3 m storey
const ringPts = [[40000, 6000], [46000, 6000], [46000, 0], [40000, 0]];
const ringIds = ringPts.map((p, i) => wall(p, ringPts[(i + 1) % 4], { xsec: 'slanted', slant: SL }));
regen = new Regen(doc);
const topAt = (id) => { const s = wallSection(regen.get(id), 3000); return [s.Ls, s.Rs, s.Le, s.Re]; };
const ringMeet = ringIds.every((id, i) => { const nx = ringIds[(i + 1) % 4]; const [, , Le, Re] = topAt(id); const [Ls, Rs] = topAt(nx); return [Le, Re].every((p) => [Ls, Rs].some((q) => G.dist(p, q) < 1)); });
const xs = topAt(ringIds[0]).map((p) => p[0]);
ok(ringMeet && Math.min(...xs) > 40000 + 1000 && Math.max(...xs) < 46000 - 1000, `four walls leaning in 1.5 m still meet at their corners at the top (the north wall spans ${Math.round(Math.min(...xs))} to ${Math.round(Math.max(...xs))})`);
// a vertical wall butting into a tapered one follows its face up the wall
wall([30000, 0], [36000, 0], { typeId: 'wt-ret450', xsec: 'tapered', taperExt: A10, taperInt: 0 });
const b2 = wall([33000, 3000], [33000, 0]);
regen = new Regen(doc);
const gb = regen.get(b2);
ok(gb.joinB.join === 'tee' && !!gb.taper, 'a wall ending on a tapered wall\'s face is solved at the bottom and the top');
const reach = (gs) => Math.min(gs.Le[1], gs.Re[1]);
ok(near(reach(wallSection(gb, 0)), 225, 1) && near(reach(wallSection(gb, 3000)), -75, 1), `its end follows the battered face: y ${r1(reach(wallSection(gb, 0)))} at the base, ${r1(reach(wallSection(gb, 3000)))} at the top`);

// a door in a tapered wall takes the wall's thickness at its own mid-height
let did;
doc.run('t', () => { did = doc.addEl({ cat: 'door', typeId: 'dt-sf900', hostId: tid, t: 3000, sill: 0 }).id; });
doc.run('t', () => doc.setEl(tid, { taperExt: A10, taperInt: 0 }));
regen = new Regen(doc);
const gd = regen.get(did);
ok(near(gd.T, 450 - 0.1 * gd.h / 2, 1), `a ${gd.h} mm door sits in the wall's ${r1(gd.T)} mm at its mid-height`);
ok(regen.get(tid).openings.length === 1, 'and cuts its opening through the tapered wall');
parts = partsFor(doc.el(tid), regen.get(tid), 'medium');
ok(parts.every((p) => p.pos.every(Number.isFinite)), 'the wall with its opening still builds');

// curved and tapered
const cid = wall([0, 40000], [8000, 40000], { typeId: 'wt-ret450', bulge: 0.4, xsec: 'tapered', taperExt: A10 });
g = new Regen(doc).get(cid);
parts = partsFor(doc.el(cid), g, 'medium');
ok(!!g.arc && near(g.Ttop, 150) && parts.every((p) => p.pos.every(Number.isFinite)), 'a curved wall tapers too');

// the plan cuts it at the view's cut height (1200 by default), and shows the wider foot beyond
const { buildPlan } = await import('../src/views/display.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
regen = new Regen(doc);
const plan = [...doc.c.views.values()].find((x) => x.kind === 'plan' && x.sub === 'floor' && x.levelId === L1.id);
const dl = buildPlan(doc, regen, plan, {});
const cut = dl.items.find((i) => i.id === tid && i.t === 'shapes' && i.z === 50);
const cutT = cut && Math.max(...cut.shapes[0].outer.map((p) => p[1])) - Math.min(...cut.shapes[0].outer.map((p) => p[1]));
ok(near(cutT, 450 - 120, 1), `the plan cuts the tapered wall at 1200: ${r1(cutT)} thick`);
ok(dl.items.some((i) => i.id === tid && i.t === 'pl' && i.w === 'proj'), 'and draws its wider foot below the cut as a projection line');
const ifc = exportIFC(doc, regen, {});
const wallLines = ifc.split('\n').filter((l) => l.includes('IFCWALL('));
ok(wallLines.length >= 7 && ifc.includes('IFCTRIANGULATEDFACESET'), `IFC export: ${wallLines.length} walls, the leaning ones as faceted bodies`);

console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
