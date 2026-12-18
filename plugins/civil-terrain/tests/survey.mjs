// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Survey points read from text: each column where the order says, a point named or numbered, a
// description after it, a heading line; and Import Survey Points making a terrain of them, moved near
// the project's zero and setting the project's survey point where it moved them from (once), and a
// survey imported after it moved by that survey point, so that it lands where it is beside the first.
// node plugins/civil-terrain/tests/survey.mjs
import '../../../tests/harness.mjs';

const { actions } = await import('../../../src/kernel/actions.js');
const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { parsePoints } = await import('../survey.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// four points, as easting, northing, elevation (m), and as they are read (mm)
const ENZ = [[200100, 500100, 10.0], [200100, 500140, 10.5], [200130, 500100, 11.2], [200130, 500140, 12.0]];
const read = ENZ.map(([e, n, z]) => [e * 1000, n * 1000, z * 1000]);
const lines = (name, row) => ENZ.map(([e, n, z], i) => row(name(i), e, n, z)).join('\n');
const named = (i) => `TP${i + 1}`, numbered = (i) => `${i + 1}`;

ok(same(parsePoints(lines(numbered, (p, e, n, z) => `${p},${n},${e},${z},GND`), { order: 'PNEZ' }), read), 'P N E Z with numbered points: northing, easting, elevation');
ok(same(parsePoints(lines(named, (p, e, n, z) => `${p},${n},${e},${z},GND`), { order: 'PNEZ' }), read), 'and with named points (TP1): the same, each column where it is');
ok(same(parsePoints(lines(named, (p, e, n, z) => `${p} ${e} ${n} ${z} edge line`), { order: 'PENZ' }), read), 'P E N Z with named points and a description of two words');
ok(same(parsePoints(`P,N,E,Z,D\n${lines(named, (p, e, n, z) => `${p},${n},${e},${z},GND`)}`, { order: 'PNEZ' }), read), 'a heading line is left out');
ok(same(parsePoints(lines(named, (p, e, n, z) => `${p};${e};${n};${z}`), { order: 'auto' }), read), 'detected: a point named first is P E N Z');
ok(same(parsePoints(lines(numbered, (p, e, n, z) => `${p}\t${e}\t${n}\t${z}`), { order: 'auto' }), read) && same(parsePoints(lines(named, (p, e, n, z) => `${e} ${n} ${z} ${p}`), { order: 'auto' }), read),
  'detected: four numbers are P E N Z, three numbers and a description X Y Z, as before');
ok(same(parsePoints('TP1,500100,200100\nTP2,500140,x,10\n1,2', { order: 'PNEZ' }), []), 'a line without a number in each column it needs is left out');

// Import Survey Points: a terrain through them, with its elevations
const doc = newProject({ clientId: 'svy001', user: 'Test' });
actions.setContext(() => ({ doc }));
const r = await actions.run('civil.importPoints', { text: lines(named, (p, e, n, z) => `${p},${n},${e},${z},GND`), order: 'PNEZ' });
const topo = doc.el(r.id);
ok(r.points === 4 && same(r.shift, [200100000, 500100000]) && same(topo.points.map((p) => p[2]), [10000, 10500, 11200, 12000]) && new Regen(doc).get(r.id),
  'Import Survey Points with named points makes a terrain through them, at their elevations');
// the survey point: where the survey was moved from, so that a point of the terrain is at its survey
// coordinates (what a Coordinate Label reads); set by the first import, kept by the next
const sv = doc.settings.survey;
ok(sv && sv.e === 200100000 && sv.n === 500100000 && !sv.angle && topo.points[0][0] + sv.e === read[0][0] && topo.points[0][1] + sv.n === read[0][1],
  `and sets the project's survey point where it moved the survey from: E ${sv?.e / 1000}, N ${sv?.n / 1000} (m)`);
const r2 = await actions.run('civil.importPoints', { text: '1 200200 500100 5\n2 200240 500100 5\n3 200200 500130 5', order: 'PENZ' });
ok(same(doc.settings.survey, sv), 'a second import keeps the survey point the project has');
const second = doc.el(r2.id).points[0];
ok(second[0] - topo.points[0][0] === 100000 && second[1] === topo.points[0][1] && second[0] + sv.e === 200200000 && second[1] + sv.n === 500100000,
  `and is moved by it: a survey 100 m east of the first lands 100 m east of it, at its own survey coordinates (${(second[0] - topo.points[0][0]) / 1000} m east)`);

// a survey point turned (its grid north at an angle to the project's north): a point reads E, N = its place
// turned by that angle, plus the survey point's (as a Coordinate Label reads it), so a survey goes where it reads so
{
  const d2 = newProject({ clientId: 'svy002', user: 'Test' });
  d2.run('Survey Point', () => d2.patch('meta', 'settings', { survey: { e: 200000000, n: 500000000, angle: 30 } }));
  actions.setContext(() => ({ doc: d2 }));
  const r3 = await actions.run('civil.importPoints', { text: '1 200100 500100 5\n2 200140 500100 5\n3 200100 500130 5', order: 'PENZ' });
  const a = (30 * Math.PI) / 180, [x, y] = d2.el(r3.id).points[0];
  const e = x * Math.cos(a) - y * Math.sin(a) + 200000000, n = x * Math.sin(a) + y * Math.cos(a) + 500000000;
  ok(Math.abs(e - 200100000) < 1e-3 && Math.abs(n - 500100000) < 1e-3 && same(d2.settings.survey, { e: 200000000, n: 500000000, angle: 30 }),
    `with the project's survey point turned by 30 degrees, a survey imported reads its own survey coordinates (E ${(e / 1000).toFixed(3)}, N ${(n / 1000).toFixed(3)})`);
  actions.setContext(() => ({ doc }));
}

// the import dialog's choice says which it does: near the project's zero in a project without a survey point,
// by the survey point in one that has it
{
  const T = await import('../topoTools.js');
  const fresh = newProject({ clientId: 'svy003', user: 'Test' });
  const say = (d) => (typeof T.recenterLabel === 'function' ? T.recenterLabel(d) : '(none)');
  ok(/near the project origin/.test(say(fresh)) && /survey point/.test(say(doc)) && !/near the project origin/.test(say(doc)),
    `Import Survey Points says how it moves the survey: "${say(fresh)}", and with a survey point "${say(doc)}"`);
}

// a survey of a few bytes with one point far up (1e12 m) makes a terrain at once, its contours within
// MOST_LEVELS (it ran out of memory before contours were bounded)
{
  const { MOST_LEVELS } = await import('../../../src/geometry/tin.js');
  const far = newProject({ clientId: 'svy004', user: 'Test' });
  actions.setContext(() => ({ doc: far }));
  const t0 = Date.now();
  const r4 = await actions.run('civil.importPoints', { text: '1,0,0,0\n2,0,10,0\n3,10,0,0\n4,10,10,1000000000000\n', order: 'PNEZ' });
  const levels = new Regen(far).get(r4.id)?.contours?.length;
  const ms = Date.now() - t0;
  ok(r4.points === 4 && levels > 0 && levels <= MOST_LEVELS && ms < 10000, `a survey with a point 1e12 m up makes a terrain at once, with at most ${MOST_LEVELS} contour levels (${levels}, ${ms} ms)`);
  actions.setContext(() => ({ doc }));
}

// a survey of more points than a surface may be made from is refused as it is imported (a project with
// such a terrain is refused as it is read: tests/untrusted_project.mjs), and a terrain whose boundary crosses
// itself more often than an outline may is not made, with the reason as its failure (Model Checks lists it)
{
  const { MOST_SURVEY_POINTS } = await import('../terrain.js');
  const big = newProject({ clientId: 'svy005', user: 'Test' });
  actions.setContext(() => ({ doc: big }));
  const lines = [];
  for (let i = 0; i <= MOST_SURVEY_POINTS; i++) lines.push(`${i % 1000},${Math.floor(i / 1000)},0`);
  let said = null;
  try { await actions.run('civil.importPoints', { text: lines.join('\n'), order: 'XYZ' }); } catch (e) { said = e.message; }
  ok(/1,000,001 points were read, more than the 1,000,000 a terrain may have/.test(said || '') && big.byCat('topo').length === 0,
    `Import Survey Points refuses more than ${MOST_SURVEY_POINTS.toLocaleString('en')} points (${said})`);
  // (2,000 points round a circle 399 times: it crosses itself at every turn)
  const star = Array.from({ length: 2000 }, (_, i) => {
    const a = (i / 2000) * 2 * Math.PI * 399;
    return [Math.round(Math.cos(a) * 50000), Math.round(Math.sin(a) * 50000)];
  });
  const corners = [[-60000, -60000, 0], [60000, -60000, 0], [0, 60000, 0]];
  let id;
  big.run('Terrain', () => { id = big.addEl({ cat: 'topo', typeId: 'topo-earth', levelId: big.levels()[0].id, points: corners, boundary: star }).id; });
  const regen = new Regen(big);
  regen.get(id);
  ok(/its boundary crosses itself more than the 1,000 times it may/.test(regen.failures.get(id) || ''),
    `a terrain whose boundary crosses itself 1,000 times and more is not made, and says why (${regen.failures.get(id)})`);
  // (a circle of 5,001 points with 600 spikes to points inside it, each back to a hair's breadth from where it
  // left: tidying takes the spikes out, but the boundary is worked out as it was given, spikes and all, so its
  // crossings are counted as given; before, it was taken, and kept the page busy for a minute)
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const spiky = [];
  for (let i = 0; i < 5001; i++) {
    const p = [Math.round(50000 + 50000 * Math.cos((i / 5001) * 2 * Math.PI)), Math.round(50000 + 50000 * Math.sin((i / 5001) * 2 * Math.PI))];
    spiky.push(p);
    if (i < 600) { const a = rnd() * 2 * Math.PI, r = rnd() * 50000; spiky.push([Math.round(50000 + r * Math.cos(a)), Math.round(50000 + r * Math.sin(a))], [p[0] + 0.009, p[1]]); }
  }
  big.run('Terrain', () => { id = big.addEl({ cat: 'topo', typeId: 'topo-earth', levelId: big.levels()[0].id, points: corners, boundary: spiky }).id; });
  const t1 = Date.now();
  const r2 = new Regen(big);
  r2.get(id);
  ok(/its boundary crosses itself more than the 1,000 times it may/.test(r2.failures.get(id) || '') && Date.now() - t1 < 5000,
    `a boundary whose spikes cross it 1,000 times and more is not made either, though tidying would take them out (${r2.failures.get(id)}, ${Date.now() - t1} ms)`);
  actions.setContext(() => ({ doc }));
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
