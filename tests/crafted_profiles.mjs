// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Profiles a file gives that were made without an outline's or a sketch's limits (src/core/geom.js):
//   - a wall's edited profile of 10,000 points at random (crossing itself hundreds of thousands of times) is
//     not drawn, and says why, at once; an ordinary edited profile is drawn as before
//   - an older object's extrusion given as `profile`, not `loops`, of 10,000 points at random is refused at
//     once, as the same loop under `loops` is; an ordinary one is made as before
//   - an object's forms are made up to 200,000 faces in all: the forms after that are not made, and say why
//   - a void form cuts forms of up to 5,000 faces in all (the void's and the forms', cut by cut): past that, a form
//     is left uncut, and says why, at once; an ordinary void cuts as before
// Run:  node tests/crafted_profiles.mjs
import './harness.mjs';

const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { evaluateFamily } = await import('../plugins/families-runtime/build.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
let seed = 5;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const random = (n, w, h) => Array.from({ length: n }, () => [Math.round(rnd() * w), Math.round(rnd() * h)]);

// ---------------------------------------------------------------- a wall's edited profile
{
  const doc = newProject({ clientId: 'cpr001', user: 'Test' });
  const level = doc.levels()[0].id, type = doc.toJSON().types;
  const wallType = Object.values(type).find((t) => t.cat === 'wall');
  const hole = [[100, 100], [200, 100], [200, 200], [100, 200]];
  let odd, fine;
  doc.run('Walls', () => {
    odd = doc.addEl({ cat: 'wall', typeId: wallType.id, levelId: level, a: [0, 0], b: [5000, 0], height: 3000, profile: { outer: random(10000, 5000, 3000), holes: [hole], L: 5000 } }).id;
    fine = doc.addEl({ cat: 'wall', typeId: wallType.id, levelId: level, a: [0, 2000], b: [5000, 2000], height: 3000, profile: { outer: [[0, 0], [5000, 0], [5000, 2000], [2500, 3000], [0, 2000]], holes: [hole], L: 5000 } }).id;
  });
  const t0 = Date.now();
  const regen = new Regen(doc);
  regen.get(odd);
  const ms = Date.now() - t0;
  ok(/its edited profile and openings cross one another more than the 1,000 times they may/.test(regen.failures.get(odd) || '') && ms < 2000,
    `a wall whose edited profile crosses itself thousands of times is not drawn, and says why (${regen.failures.get(odd)}; ${ms} ms)`);
  ok(!!regen.get(fine) && !regen.failures.get(fine), 'an ordinary edited profile with a hole is drawn as before');
}

// ---------------------------------------------------------------- an older object's extrusion profile
{
  const ring = random(10000, 10000, 10000);
  const t0 = Date.now();
  const ev = evaluateFamily({ params: [], solids: [{ kind: 'extrusion', profile: ring, from: '0', to: '400' }, { kind: 'extrusion', profile: ring, from: '0', to: '400', plane: 'front' }] });
  const ms = Date.now() - t0;
  ok(ev.solids.every((s) => /cross one another more than the 1,000 times/.test(s.error || '')) && ms < 2000,
    `an extrusion given as a profile of 10,000 points at random is refused at once, on any plane (${ev.solids.map((s) => s.error).join(' | ')}; ${ms} ms)`);
  const plain = evaluateFamily({ params: [], solids: [{ kind: 'extrusion', profile: [[0, 0], [600, 0], [600, 400], [0, 400]], from: '0', to: '400' }] });
  ok(!plain.solids[0].error && plain.solids[0].part?.pos.length / 9 === 12, `an ordinary profile is made as before (${plain.solids[0].error || `${plain.solids[0].part?.pos.length / 9} triangles`})`);
}

// ---------------------------------------------------------------- the faces of an object's forms in all
{
  // (four rings of 2,000 points, one in another: 8,000 points, about 32,000 faces)
  const rings = [5000, 4000, 3000, 2000].map((r) => Array.from({ length: 2000 }, (_, i) => [Math.cos((i / 2000) * 2 * Math.PI) * r, Math.sin((i / 2000) * 2 * Math.PI) * r]));
  const solids = Array.from({ length: 8 }, (_, k) => ({ kind: 'extrusion', loops: rings, from: String(k * 500), to: String(k * 500 + 400) }));
  const t0 = Date.now();
  const ev = evaluateFamily({ params: [], solids });
  const ms = Date.now() - t0;
  const made = ev.solids.filter((s) => s.part).length, refused = ev.solids.filter((s) => /as many as the 200,000 an object may have/.test(s.error || '')).length;
  ok(made === 7 && refused === 1, `an object of 8 forms of about 32,000 faces each makes 7, to past 200,000 faces, and refuses the last, saying why (${made} made, ${refused} refused; ${ms} ms)`);
}

// ---------------------------------------------------------------- the faces of an object's cuts
{
  // (a form and a void, each three rings of 1,000 points one in another: about 12,000 faces each, cut in 20 s)
  const rings = (n) => [5000, 4000, 3000].map((r) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI) * r, Math.sin((i / n) * 2 * Math.PI) * r]));
  const pair = (n) => [{ kind: 'extrusion', loops: rings(n), from: '0', to: '400' }, { kind: 'extrusion', loops: rings(n), from: '100', to: '500', void: true }];
  const t0 = Date.now();
  const big = evaluateFamily({ params: [], solids: pair(1000) });
  const ms = Date.now() - t0;
  const small = evaluateFamily({ params: [], solids: pair(48) });
  ok(/more than the 5,000 faces an object's cuts may have in all, so it is not cut/.test(big.solids[0].cutError || '') && big.solids[0].part && ms < 2000,
    `a void form of about 12,000 faces is not cut from a form of as many, and says why, at once (${big.solids[0].cutError}; ${ms} ms)`);
  ok(small.solids[0].cut === true && !small.solids[0].cutError, 'a void form of about 600 faces cuts as before');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
