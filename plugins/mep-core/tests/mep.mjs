// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// MEP: networks, fittings, systems, flows and solids: node plugins/mep-core/tests/mep.mjs
import '../../../tests/harness.mjs';

const { newProject } = await import('../../../src/model/template.js');
// (flows are worked out by services engineering: an edition without it, the open one, has none)
const { networkSteps } = await import('../network.js');
const FLOWS = networkSteps.all().length > 0; // (flows are worked out by a step a plugin adds to the network, where the edition has one)
const { Regen } = await import('../../../src/geometry/regen.js');
const { ensureMEP } = await import('../catalog.js');
const { partsFor } = await import('../../../src/geometry/solids.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t = 1) => Math.abs(a - b) <= t;

const doc = newProject({ clientId: 'mep001', user: 'Test' });
ensureMEP(doc);
const [L1] = doc.levels();
const ids = {};
doc.run('t', () => {
  const D = (a, b, off = 3000, extra = {}) => doc.addEl({ cat: 'duct', typeId: 'dut-rect', levelId: L1.id, a, b, offA: off, offB: off, w: 600, h: 400, system: 'sys-sa', ...extra }).id;
  // AHU on the floor; its supply collar is on top at (700, 0, 1400) from its centre
  ids.ahu = doc.addEl({ cat: 'mechEquip', typeId: 'me-ahu', levelId: L1.id, p: [0, 0], rot: 0, offset: 0 }).id;
  ids.riser = D([700, 0], [700, 0], 1400, { offB: 3000 });
  ids.d1 = D([700, 0], [6000, 0]);
  ids.d2 = D([6000, 0], [12000, 0]);
  ids.br = D([6000, 0], [6000, 5000], 3000, { w: 400, h: 300 }); // branch: tee at (6000, 0)
  ids.d3 = D([12000, 0], [12000, -4000]); // elbow at (12000, 0)
  ids.drop = D([6000, 5000], [6000, 5000], 3000, { offB: 2900, w: 400, h: 300 }); // drop to the diffuser neck
  ids.t1 = doc.addEl({ cat: 'airTerminal', typeId: 'at-sd600', levelId: L1.id, p: [6000, 5000], rot: 0, offset: 2700, flow: 150 }).id; // neck top 2900
  ids.t2 = doc.addEl({ cat: 'airTerminal', typeId: 'at-sd600', levelId: L1.id, p: [12000, -4000], rot: 0, offset: 2800, flow: 200 }).id; // neck top 3000
  ids.p1 = doc.addEl({ cat: 'pipe', typeId: 'pt-steel', levelId: L1.id, a: [0, 3000], b: [4000, 3000], offA: 3200, offB: 3200, d: 50, system: 'sys-dcw' }).id;
  ids.p2 = doc.addEl({ cat: 'pipe', typeId: 'pt-steel', levelId: L1.id, a: [4000, 3000], b: [4000, 3000], offA: 3200, offB: 1000, d: 50, system: 'sys-dcw' }).id;
  ids.tray = doc.addEl({ cat: 'cableTray', typeId: 'tt-ladder', levelId: L1.id, a: [0, 8000], b: [5000, 8000], offA: 3300, offB: 3300 }).id;
  ids.tray2 = doc.addEl({ cat: 'cableTray', typeId: 'tt-ladder', levelId: L1.id, a: [5000, 8000], b: [5000, 11000], offA: 3300, offB: 3300 }).id;
});
const regen = new Regen(doc);
ok(doc.c.materials.has('m-sys-sa') && doc.c.materials.has('m-galv'), 'MEP materials are loaded');
const net = regen.shared('mep');
const fitKinds = [...net.fittings.values()].flat().map((f) => f.kind).sort();
ok(fitKinds.filter((k) => k === 'tee').length === 1, `one tee (${fitKinds.join(', ')})`);
ok(fitKinds.filter((k) => k === 'elbow').length === 5, 'elbows at the riser top, the corner, the drop, the pipe drop and the tray turn');
const g1 = regen.get(ids.d1);
ok(g1.P0[0] > 700 && g1.P1[0] < 6000, `run cut back to its fittings (${g1.P0.map(Math.round)} .. ${g1.P1.map(Math.round)})`);
const sa = net.sysOf.get(ids.d1);
ok(sa && sa.name === 'Supply Air 1' && sa.comps.includes(ids.ahu) && sa.comps.includes(ids.t1) && sa.comps.includes(ids.t2), `system "${sa?.name}" joins the AHU and both diffusers`);
if (FLOWS) {
  ok(near(sa.flow, 350), `system flow ${sa.flow} L/s`);
  ok(near(regen.get(ids.d1).flow, 350) && near(regen.get(ids.br).flow, 150) && near(regen.get(ids.d3).flow, 200), `run flows from the AHU (${[ids.d1, ids.br, ids.d3].map((i) => regen.get(i).flow).join(', ')})`);
} else ok(!sa.flow && [ids.d1, ids.br, ids.d3].every((i) => !regen.get(i).flow), 'without services engineering no flow is worked out, and the network is the same');
const gr = regen.get(ids.riser);
ok(gr.vertical && gr.z0 < 1500 && gr.z1 > 2900, 'vertical riser from the AHU');
ok(net.sysOf.get(ids.p1)?.name === 'Domestic Cold Water 1', 'pipe system named');
const { buildPlan } = await import('../../../src/views/display.js');
const { planView } = await import('../../../src/model/views.js');
for (const [sub, detail] of [['mechanical', 'medium'], ['mechanical', 'coarse'], ['plumbing', 'fine'], ['electrical', 'medium'], ['floor', 'medium'], ['ceiling', 'medium']]) {
  const v = { ...planView(doc, L1.id, sub), detail };
  const dl = buildPlan(doc, regen, v, {});
  const mepItems = dl.items.filter((i) => ['duct', 'pipe', 'cableTray', 'airTerminal', 'mechEquip'].includes(i.cat));
  ok(Number.isFinite(dl.bounds.minX) && (sub === 'floor' || mepItems.length > 0), `${sub} plan (${detail}) builds with ${mepItems.length} MEP items`);
}
for (const id of Object.values(ids)) {
  const el = doc.el(id);
  const parts = partsFor(el, regen.get(id), 'medium');
  const n = parts.reduce((s, p) => s + p.pos.length / 9, 0);
  ok(n > 0 && parts.every((p) => p.pos.every(Number.isFinite)), `${el.cat} ${id}: ${n} triangles`);
}
console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
