// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Tee and cross fittings for every run type: branches start on the main's surface instead of
// inside it (no shared faces), angled branches are cut to the face they meet, cable tray mains
// open where a branch joins, and single-line plans still draw branches from the node:
// node plugins/mep-core/tests/mep_tees.mjs
import '../../../tests/harness.mjs';

const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { ensureMEP } = await import('../catalog.js');
const { stationRing } = await import('../../../src/geometry/sweep3d.js');
const { partsFor } = await import('../../../src/geometry/solids.js');
const { drawMEPRun } = await import('../plan.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t = 0.5) => Math.abs(a - b) <= t;

const doc = newProject({ clientId: 'tees01', user: 'Test' });
ensureMEP(doc);
const [L1] = doc.levels();
const Z = 2700;
const run = (cat, typeId, a, b, extra = {}) => doc.addEl({ cat, typeId, levelId: L1.id, a, b, offA: Z, offB: Z, ...extra }).id;
const ids = {};
doc.run('scene', () => {
  const D = (a, b, w, h, k) => (ids[k] = run('duct', 'dut-rect', a, b, { w, h, system: 'sys-sa' }));
  D([0, 0], [4000, 0], 600, 400, 'm1'); D([4000, 0], [8000, 0], 600, 400, 'm2'); D([4000, 0], [4000, 3000], 400, 400, 'br'); // tee, same height
  D([0, -6000], [4000, -6000], 600, 400, 'a1'); D([4000, -6000], [8000, -6000], 600, 400, 'a2'); D([4000, -6000], [6000, -4000], 400, 400, 'ab'); // 45 degrees
  ids.r1 = run('duct', 'dut-round', [0, 6000], [4000, 6000], { d: 500, system: 'sys-ra' });
  ids.r2 = run('duct', 'dut-round', [4000, 6000], [8000, 6000], { d: 500, system: 'sys-ra' });
  ids.rb = run('duct', 'dut-round', [4000, 6000], [4000, 9000], { d: 350, system: 'sys-ra' });
  ids.p1 = run('pipe', 'pt-steel', [10000, 6000], [13000, 6000], { d: 100, system: 'sys-dcw' });
  ids.p2 = run('pipe', 'pt-steel', [13000, 6000], [16000, 6000], { d: 100, system: 'sys-dcw' });
  ids.pb = run('pipe', 'pt-steel', [13000, 6000], [13000, 4000], { d: 100, system: 'sys-dcw' });
  const T = (a, b, w, k) => (ids[k] = run('cableTray', 'tt-ladder', a, b, { w, h: 100 }));
  T([0, 12000], [4000, 12000], 450, 't1'); T([4000, 12000], [8000, 12000], 450, 't2'); T([4000, 12000], [4000, 15000], 300, 'tb');
  T([0, 18000], [4000, 18000], 600, 'r1'); T([4000, 18000], [8000, 18000], 300, 'r2'); T([4000, 18000], [4000, 21000], 300, 'rb'); // reducing
  T([8000, 12000], [12000, 12000], 450, 'x1'); T([8000, 12000], [8000, 15000], 450, 'x2'); T([8000, 12000], [8000, 9500], 450, 'x3');
  ids.c1 = run('conduit', 'cdt-emt', [13000, 12000], [16000, 12000], { d: 25 });
  ids.c2 = run('conduit', 'cdt-emt', [16000, 12000], [19000, 12000], { d: 25 });
  ids.cb = run('conduit', 'cdt-emt', [16000, 12000], [16000, 14000], { d: 25 });
});
const regen = new Regen(doc);
const net = regen.shared('mep');
const fitAt = (x, y, cat) => [...net.fittings.values()].flat().find((f) => f.cat === cat && near(f.node[0], x, 1) && near(f.node[1], y, 1));

// ------------------------------------------------ rectangular ducts
const tee = fitAt(4000, 0, 'duct');
ok(tee?.kind === 'tee' && tee.pieces.length === 2, 'a rectangular duct tee: the main piece and one branch');
const st = tee.pieces[1][0];
const ring = stationRing(st);
ok(ring.every((q) => near(q[1], 300)), `the branch starts on the main's side face, y = 300 (got ${[...new Set(ring.map((q) => Math.round(q[1])))]})`);
ok(near(st.from[0], 4000) && near(st.from[1], 0), 'it remembers the node for single-line drawing');
const mainRing = stationRing(tee.pieces[0][0]);
const topMain = Math.max(...mainRing.map((q) => q[2])), topBranch = Math.max(...ring.map((q) => q[2]));
ok(near(topMain, topBranch), 'branch and main share a top level, but no longer a top face');
ok(near(net.trims.get(ids.m1).b, 250) && near(net.trims.get(ids.br).a, 350), 'the main is cut back 50 past the branch, the branch 50 past the main\'s face');
const ang = fitAt(4000, -6000, 'duct');
const aring = stationRing(ang.pieces[1][0]);
ok(aring.every((q) => near(q[1], -5700)), 'a 45° branch starts cut to the main\'s side face');
const span = Math.max(...aring.map((q) => Math.abs(q[0] - 4000)));
ok(net.trims.get(ids.a1).b >= span + 49, `the tee's main piece covers where the angled branch lands (${Math.round(net.trims.get(ids.a1).b)} >= ${Math.round(span)} + 50)`);

// ------------------------------------------------ round ducts, pipes and conduits
const rtee = fitAt(4000, 6000, 'duct');
const rring = stationRing(rtee.pieces[1][0]);
const rIn = 250 * Math.cos(Math.PI / 16);
ok(rring.every((q) => Math.hypot(q[1] - 6000, q[2] - (Z)) <= rIn + 0.5), 'a round branch starts inside the round main\'s wall');
ok(near(rring[0][1] - 6000, Math.sqrt(rIn * rIn - 175 * 175), 1), 'as far out as its sides allow');
const ptee = fitAt(13000, 6000, 'pipe');
ok(ptee?.kind === 'tee' && stationRing(ptee.pieces[1][0]).every((q) => Math.hypot(q[1] - 6000, q[2] - Z) <= 60), 'equal pipe tees start their branch within the main');
ok(fitAt(16000, 12000, 'conduit')?.kind === 'tee', 'conduit tees are built the same way');

// ------------------------------------------------ cable trays
const ttee = fitAt(4000, 12000, 'cableTray');
const tPieces = ttee.pieces;
ok(ttee.kind === 'tee' && tPieces.length === 5, `a tray tee: floor, far wall, two wall pieces either side of the branch, and the branch (${tPieces.length})`);
const walls = tPieces.filter((p) => p.noAxis);
const nearWall = walls.filter((p) => stationRing(p[0]).every((q) => q[1] > 12000));
const gapEdges = nearWall.flatMap((p) => [p[0].p[0], p[1].p[0]]).sort((a, b) => a - b);
const tw = Math.min(12, 300 * 0.06, 100 * 0.2);
ok(nearWall.length === 2 && near(gapEdges[2] - gapEdges[1], 300 - 2 * tw), `the main's wall opens for the branch's clear width (${Math.round(gapEdges[2] - gapEdges[1])} = ${300 - 2 * tw})`);
const bring = stationRing(tPieces[tPieces.length - 1][0]);
ok(bring.every((q) => near(q[1], 12225)), 'the branch tray starts at the main\'s outer wall line');
const cross = fitAt(8000, 12000, 'cableTray');
ok(cross.kind === 'cross' && cross.pieces.filter((p) => p.noAxis).length === 4, 'a tray cross opens both walls');
const rt = fitAt(4000, 18000, 'cableTray');
const rFloor = rt.pieces[0].map((st) => { const r = stationRing(st); return Math.round(Math.max(...r.map((q) => q[1])) - Math.min(...r.map((q) => q[1]))); });
ok(rt.kind === 'tee' && rt.pieces.filter((p) => p.noAxis).length === 3 && rFloor.includes(600) && rFloor.includes(300) && rFloor.filter((w) => w === 600).length >= 2, `a reducing tray tee opens its wall, stays 600 wide where the branch lands, then tapers to 300 (${rFloor.join(' to ')})`);
const parts = partsFor(doc.el(ids.t1), regen.get(ids.t1), 'medium');
ok(parts.every((p) => p.pos.length && p.pos.every(Number.isFinite)), 'tray fittings make valid solids');

// ------------------------------------------------ plans
const items = [];
const owner = [ids.m1, ids.m2, ids.br].sort()[0];
drawMEPRun(doc.el(owner), regen.get(owner), (it) => items.push(it), () => {}, () => {}, 'coarse');
const branchLine = items.find((it) => it.t === 'pl' && it.fitting === 'tee' && it.pts.some((p) => near(p[1], 350, 1)));
ok(branchLine && near(branchLine.pts[0][0], 4000) && near(branchLine.pts[0][1], 0), 'single-line plans still draw the branch from the node');
const titems = [];
const towner = [ids.t1, ids.t2, ids.tb].sort()[0];
drawMEPRun(doc.el(towner), regen.get(towner), (it) => titems.push(it), () => {}, () => {}, 'coarse');
ok(titems.filter((it) => it.t === 'pl' && it.fitting === 'tee').length === 2, 'and a tray tee as its centre line and branch, not its wall pieces');

console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
