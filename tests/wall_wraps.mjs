// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Wall layers turned in at openings and at ends (a type's Wrap Layers at Openings, and at Ends), and handrails on walls:
// no insulation shows where a window is or where the wall stops, each layer stays one closed solid of the same volume in
// all, and the plan shows the same. Windows in a row leave no stray lines across a wall.
// node tests/wall_wraps.mjs
import './harness.mjs';

const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { partsFor, soupVolume } = await import('../src/geometry/solids.js');
const { typeParams } = await import('../src/model/params.js');
const { buildPlan } = await import('../src/views/display.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const doc = newProject({ clientId: 'wraps', user: 'Tester' }), regen = new Regen(doc), [low, high] = doc.levels();
doc.bus.on('change', ({ changes }) => regen.invalidate(changes));
const add = (el) => { let made; doc.run('make', () => { made = doc.addEl(el); }); return made; };
const type = (id, more) => doc.run('type', () => doc.put('types', { ...doc.type(id), ...more }));
const wall = (more) => add({ cat: 'wall', typeId: 'wt-cavity', a: [0, 0], b: [6000, 0], loc: 'center', baseLevel: low.id, baseOffset: 0, topLevel: high.id, topOffset: 0, ...more });
const parts = (w) => partsFor(w, regen.get(w.id), 'medium');
const volume = (w) => parts(w).reduce((v, p) => v + Math.abs(soupVolume(p.pos)), 0) / 1e9;

/** The sides of a part's triangles that no other one has the other way round: none in a closed solid. */
function open(pos) {
  const at = (i) => `${Math.round(pos[i] * 100)},${Math.round(pos[i + 1] * 100)},${Math.round(pos[i + 2] * 100)}`, sides = new Map();
  for (let i = 0; i < pos.length; i += 9) {
    for (let k = 0; k < 3; k++) {
      const a = at(i + k * 3), b = at(i + ((k + 1) % 3) * 3);
      if (a !== b) sides.set(`${a}>${b}`, (sides.get(`${a}>${b}`) ?? 0) + 1);
    }
  }
  let n = 0;
  for (const [k, c] of sides) { const [a, b] = k.split('>'); n += Math.max(0, c - (sides.get(`${b}>${a}`) ?? 0)); }
  return n;
}
/** The materials seen on the reveal of an opening (or on the end of a wall) at x: of the parts, those with a face across the wall there. */
function seenAt(w, x) {
  const out = new Set();
  for (const p of parts(w)) for (let i = 0; i < p.pos.length; i += 9) if ([0, 3, 6].every((k) => Math.abs(p.pos[i + k] - x) < 0.5)) out.add(p.mat);
  return [...out].sort().join();
}

// ---------------------------------------------------------------- at openings
const win = [...doc.c.types.values()].find((t) => t.cat === 'window'), door = [...doc.c.types.values()].find((t) => t.cat === 'door');
const bare = wall({ a: [0, 5000], b: [6000, 5000] }), whole = volume(bare);
const w = wall();
const at = [add({ cat: 'window', typeId: win.id, hostId: w.id, t: 1500, sill: 900 }), add({ cat: 'door', typeId: door.id, hostId: w.id, t: 4000, sill: 0 })];
const holes = () => regen.get(w.id).openings;
{
  const layers = doc.type('wt-cavity').layers, g = regen.get(w.id);
  ok(holes().length === 2 && g.wrap?.ext && g.wrap.int, `the cavity wall turns both finishes in at its ${holes().length} openings`);
  for (const [i, name] of ['window', 'door'].entries()) {
    const o = holes().find((x) => x.id === at[i].id);
    ok([o.u0, o.u1].every((x) => seenAt(w, x) === 'm-brick,m-gypsum'), `beside its ${name} only the finishes show (${seenAt(w, o.u0)})`);
  }
  ok(seenAt(w, 0).split(',').length === layers.length, 'and at its ends, which its type leaves alone, all its layers do');
  const wrapped = volume(w);
  type('wt-cavity', { wrapOpenings: undefined });
  ok(!regen.get(w.id).wrap && seenAt(w, holes()[0].u0).split(',').length === layers.length, 'without it, every layer runs to the opening, as in the projects from before');
  ok(Math.abs(volume(w) - wrapped) < 1e-6, `and the wall is as large either way (${wrapped.toFixed(4)} m3 of ${whole.toFixed(4)})`);
  for (const mode of ['exterior', 'interior', 'both']) {
    type('wt-cavity', { wrapOpenings: mode, wrapEnds: mode });
    const seen = seenAt(w, holes()[0].u0), end = seenAt(w, 0), bad = parts(w).filter((p) => open(p.pos));
    ok(!bad.length && seen === end && seen.includes('m-brick') && seen.includes('m-gypsum') && (mode === 'both') === (seen === 'm-brick,m-gypsum'),
      `${mode}: every layer is closed, and the ends are as the openings (${seen}${bad.length ? `; open: ${bad.map((p) => `${p.mat} ${open(p.pos)}`)}` : ''})`);
    ok(Math.abs(volume(w) - wrapped) < 1e-6, `${mode}: the wall is as large as before`);
  }
}

// ---------------------------------------------------------------- at ends
{
  type('wt-cavity', { wrapOpenings: 'both', wrapEnds: 'both' });
  const q = wall({ a: [0, 9000], b: [4000, 9000] }), r = wall({ a: [4000, 9000], b: [4000, 13000] });
  const ends = (e) => (regen.get(e.id).wrap?.ext?.rings ?? []).length;
  ok(ends(q) === 1 && ends(r) === 1, 'walls that meet at a corner turn their finishes in at their other ends only');
  doc.run('gone', () => doc.delEl(r.id));
  ok(ends(q) === 2, 'and at the corner too once the other wall is gone');
  const arc = wall({ a: [0, 20000], b: [6000, 20000], bulge: 0.4 });
  add({ cat: 'window', typeId: win.id, hostId: arc.id, t: 3000, sill: 900 });
  const bent = volume(arc), made = !!(regen.get(arc.id).arc && regen.get(arc.id).wrap);
  type('wt-cavity', { wrapOpenings: undefined, wrapEnds: undefined });
  ok(made && Math.abs(volume(arc) / bent - 1) < 1e-3, `a curved wall turns them in too, and is as large as without (${bent.toFixed(3)} and ${volume(arc).toFixed(3)} m3)`);
  type('wt-cavity', { wrapOpenings: 'both', wrapEnds: 'both' });
  const thin = wall({ a: [0, 26000], b: [3000, 26000], typeId: 'wt-rcc200' });
  ok(!regen.get(thin.id).wrap && parts(thin).length === 1, 'a wall of one layer has none to turn in');
}

// ---------------------------------------------------------------- in a plan, in Properties and in IFC
{
  const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === low.id);
  doc.run('fine', () => doc.patch('views', plan.id, { detail: 'fine' }));
  const o = holes().find((x) => x.id === at[1].id), own = (f) => buildPlan(doc, regen, doc.view(plan.id)).items.filter((i) => i.id === w.id && f(i));
  // (lines square to the wall, at the back of what is turned in, one thickness from the opening)
  const backs = () => own((i) => i.t === 'pl').flatMap((i) => i.pts.slice(1).map((p, k) => [i.pts[k], p])).filter(([p, q]) => Math.abs(p[0] - q[0]) < 0.5 && Math.abs(p[1] - q[1]) > 1).map(([p]) => Math.round(p[0]));
  ok(backs().includes(Math.round(o.u0 - 90)) && backs().includes(Math.round(o.u1 + 90)) && backs().includes(Math.round(o.u0 - 12.5)), 'a plan shows the brick and the plaster turned in beside the door');
  type('wt-cavity', { wrapOpenings: undefined, wrapEnds: undefined });
  ok(!backs().length, 'and nothing there where the type does not');
  const P = Object.fromEntries(typeParams(doc.type('wt-cavity'), doc).map((p) => [p.key, p]));
  type('wt-cavity', P.wrapOpenings.set('exterior'));
  ok(P.wrapOpenings.get(doc.type('wt-cavity')) === 'exterior' && P.wrapEnds.get(doc.type('wt-cavity')) === 'none' && P.wrapOpenings.options().length === 4, 'Properties of the type has both, and sets them');
  const text = exportIFC(doc, regen, {});
  // (what is not text: an id the export makes up, of 22 letters and digits, can have NaN in it)
  const values = text.replace(/'(?:[^']|'')*'/g, "''");
  ok(/IFCWALL/.test(values) && !/NaN|undefined/.test(values), 'and the walls go to IFC');
}

// ---------------------------------------------------------------- windows in a row
{
  const long = wall({ a: [0, 30000], b: [16000, 30000], typeId: 'wt-gen200' });
  for (let i = 0; i < 6; i++) add({ cat: 'window', typeId: win.id, hostId: long.id, t: 1500 + i * 2500, sill: 900 });
  const pos = parts(long)[0].pos;
  ok(regen.get(long.id).openings.length === 6 && open(pos) === 0, `a wall with six windows at one height is closed, with no side of a triangle left alone to be drawn as a line (${open(pos)})`);
}

// ---------------------------------------------------------------- a handrail on a wall
{
  const face = 100, reach = 60; // (the wall's face, 200 thick, and how far from it the rail is)
  wall({ a: [0, 40000], b: [5000, 40000], typeId: 'wt-gen200' });
  const rail = add({ cat: 'railing', typeId: 'rl-wall', levelId: low.id, offset: 0, path: [[4500, 40000 - face - reach], [500, 40000 - face - reach]] });
  const { railingLayout } = await import('../plugins/arch-railings/geom.js'), L = railingLayout(regen.get(rail.id));
  ok(!L.balusters.length && L.brackets.length >= 12 && L.brackets.length % 3 === 0, `a handrail on a wall has brackets and no balusters (${L.brackets.length / 3} brackets)`);
  const ys = partsFor(rail, regen.get(rail.id)).flatMap((p) => p.pos.filter((_, i) => i % 3 === 1)), zs = partsFor(rail, regen.get(rail.id)).flatMap((p) => p.pos.filter((_, i) => i % 3 === 2));
  ok(Math.abs(Math.min(...ys) - (40000 - face - 2 * reach)) < 1 && Math.min(...zs) > 700, 'they reach to the left of the way it is drawn, as far as its type says, and nothing of it stands on the floor');
  const other = add({ cat: 'railing', typeId: 'rl-wall', levelId: low.id, offset: 0, path: [[500, 40000 - face - reach], [4500, 40000 - face - reach]] });
  const reaches = partsFor(other, regen.get(other.id)).flatMap((p) => p.pos.filter((_, i) => i % 3 === 1));
  ok(Math.abs(Math.max(...reaches) - (40000 - face)) < 1, 'drawn the other way they end at the wall behind it');
  type('rl-wall', { rails: [{ name: 'Lower Rail', h: 700 }] }); // (built on profiles, a railing goes to IFC in its parts)
  ok(/'Brackets'/.test(exportIFC(doc, regen, {})) && !/'Balusters'/.test(exportIFC(doc, regen, {})), 'and its brackets go to IFC as a part of it');
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
