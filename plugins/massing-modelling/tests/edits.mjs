// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Masses edited: Floors in Properties on a mass of more than one group of floors (a podium and a
// tower) gives as many floors as asked, and a massing suggestion's floors give what Properties gives;
// a sketched mass with a courtyard turned by a massing suggestion turns with its courtyard.
// node plugins/massing-modelling/tests/edits.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { ensureMassing } = await import('../catalog.js');
const { MASSING_INSTANCE } = await import('../params.js');
const { applyAction } = await import('../assist.js');
const G = await import('../../../src/core/geom.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'medit1', user: 'Test' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
const lv = doc.levels()[0].id;

// ------------------------------------------------ Floors on a podium and a tower
{
  let id;
  doc.run('Mass', () => {
    ensureMassing(doc);
    id = doc.addEl({ cat: 'mass', levelId: lv, name: 'PT', gen: { type: 'podiumTower', c: [50000, 50000], L: 45000, W: 35000, inset: 9000 }, stack: [{ fn: 'retail', n: 3, h: 4500 }, { fn: 'residential', n: 10, h: 3000, inset: 9000 }] }).id;
  });
  const floors = MASSING_INSTANCE.mass.find((p) => p.key === 'floorsTotal');
  const set = (n) => { doc.run('Floors', () => doc.setEl(id, floors.set(n, doc.el(id)))); return { total: floors.get(doc.el(id)), built: regen.get(id).floors.length, groups: doc.el(id).stack.map((g) => `${g.fn} ${g.n}`).join(' + ') }; };
  const more = set(15), fewer = set(8), two = set(2);
  ok(more.total === 15 && more.built === 15 && more.groups === 'retail 3 + residential 12', `15 floors asked: 15 (${more.groups})`);
  ok(fewer.total === 8 && fewer.built === 8 && fewer.groups === 'retail 3 + residential 5', `8 asked: 8 (${fewer.groups})`);
  ok(two.total === 2 && two.built === 2 && two.groups === 'retail 2', `2 asked, fewer than the podium has: 2, the groups above taken off (${two.groups}; ${two.built} built)`);
}

// ------------------------------------------------ a suggestion's floors, as Properties gives them
// (a ground floor of its own, then a podium and a tower: fewer floors than the groups below the tower keep the ground floor)
{
  const stack = [{ fn: 'retail', n: 1, h: 4500 }, { fn: 'office', n: 4, h: 3600 }, { fn: 'residential', n: 10, h: 3000, inset: 9000 }];
  const ids = {};
  doc.run('Masses', () => {
    for (const name of ['P', 'S']) ids[name] = doc.addEl({ cat: 'mass', levelId: lv, name, gen: { type: 'podiumTower', c: [150000, 50000], L: 45000, W: 35000, inset: 9000 }, stack }).id;
  });
  const floors = MASSING_INSTANCE.mass.find((p) => p.key === 'floorsTotal');
  const groups = (id) => doc.el(id).stack.map((g) => `${g.fn} ${g.n}`).join(' + ');
  for (const n of [20, 3]) {
    doc.run('Floors', () => doc.setEl(ids.P, floors.set(n, doc.el(ids.P))));
    applyAction(doc, { mass: 'S', param: 'floors', number: n });
    ok(groups(ids.S) === groups(ids.P) && floors.get(doc.el(ids.S)) === n && regen.get(ids.S).floors.length === n,
      `a suggestion of ${n} floors gives what Properties gives: ${groups(ids.S)} (Properties: ${groups(ids.P)})`);
  }
}

// ------------------------------------------------ a courtyard block turned by a suggestion
{
  let id;
  const outer = [[0, 0], [30000, 0], [30000, 30000], [0, 30000]], court = [[10000, 10000], [10000, 20000], [20000, 20000], [20000, 10000]];
  doc.run('Mass', () => { id = doc.addEl({ cat: 'mass', levelId: lv, name: 'Court', boundary: outer, holes: [court], stack: [{ fn: 'office', n: 4, h: 3500 }] }).id; });
  const gfa0 = regen.get(id).gfa;
  applyAction(doc, { mass: id, param: 'rotate_deg', number: 45 });
  const e = doc.el(id), c = [15000, 15000], turn = (p) => G.rotate(p, Math.PI / 4, c);
  const same = (A, B) => A.length === B.length && A.every((p, i) => G.dist(p, B[i]) < 1e-6);
  ok(same(e.boundary, outer.map(turn)) && same(e.holes[0], court.map(turn)) && Math.abs(regen.get(id).gfa - gfa0) < 1,
    `turned 45 degrees, its courtyard turns with it about the same point, and its floor area stays ${Math.round(gfa0 / 1e6)} m² (${Math.round(regen.get(id).gfa / 1e6)} m²)`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
