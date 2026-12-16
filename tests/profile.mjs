// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Profile validation and the elevation shape a profiled wall gets: node tests/profile.mjs
import './harness.mjs';

const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { validateProfile, currentProfile } = await import('../plugins/arch-walls/profile.js');
const { partsFor } = await import('../src/geometry/solids.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'prof01', user: 'Test' });
const [L1, L2] = doc.levels();
let id;
doc.run('t', () => { id = doc.addEl({ cat: 'wall', typeId: 'wt-brick230', a: [0, 0], b: [8000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id; });
const regen = new Regen(doc);
const g = regen.get(id);
const cur = currentProfile(g, doc.el(id));
ok(cur.outer.length === 4 && cur.outer[2][0] === 8000 && cur.outer[2][1] === g.z1 - g.baseZ, 'unprofiled wall starts as its rectangle');
ok(validateProfile(cur) === null, 'rectangle is valid');
ok(/crosses itself/.test(validateProfile({ outer: [[0, 0], [8000, 0], [0, 3000], [4000, 3000]], holes: [] })), 'bow-tie outline is rejected');
ok(/inside the outline/.test(validateProfile({ outer: cur.outer, holes: [[[7000, 1000], [9000, 1000], [9000, 2000], [7000, 2000]]] })), 'opening sticking out is rejected');
ok(/overlap/.test(validateProfile({ outer: cur.outer, holes: [[[1000, 1000], [3000, 1000], [3000, 2000], [1000, 2000]], [[2000, 1500], [4000, 1500], [4000, 2500], [2000, 2500]]] })), 'overlapping openings are rejected');
const gable = { L: 8000, outer: [[0, 0], [8000, 0], [8000, 3000], [4000, 5000], [0, 3000]], holes: [[[3500, 3200], [4500, 3200], [4500, 4000], [3500, 4000]]] };
ok(validateProfile(gable) === null, 'gable with a vent is valid');
doc.run('t', () => doc.setEl(id, { profile: gable }));
const g2 = new Regen(doc).get(id);
ok(Math.abs(g2.z1 - (g2.baseZ + 5000)) < 1 && g2.profiled, `profiled wall peaks at 5000 (${g2.z1 - g2.baseZ})`);
const parts = partsFor(doc.el(id), g2, 'medium');
ok(parts.length && parts.every((p) => p.pos.every(Number.isFinite)), 'profiled wall builds a solid');
// stretching the wall stretches the profile
doc.run('t', () => doc.setEl(id, { b: [10000, 0] }));
const g3 = new Regen(doc).get(id);
const back = currentProfile(g3, doc.el(id));
ok(Math.abs(back.outer[3][0] - 5000) < 1, `peak follows a longer wall (${back.outer[3][0]})`);
console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
