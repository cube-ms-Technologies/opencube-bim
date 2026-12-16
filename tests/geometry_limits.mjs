// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Odd sizes give a shape, never a view that does not finish: node tests/geometry_limits.mjs
//
// Values Type Settings refuses can still come from a file, so each is written straight into the
// records here, as a file would carry it:
//   a wall thinner than 10 mm, slanted                 its plan is drawn (the easing divided by zero)
//   a ceiling grid of -600 mm or 0.5 mm                no grid, at once (it looped for ever)
//   balusters -150 mm or 0.01 mm apart                 a railing of sane size (memory ran out)
//   a stair's riser typed in metres (0.175)            risers of at least 50 mm, parts made
//   a roof sloped 90 degrees                           a finite roof (tan 90 is 1.6e16)
//   a facade grid 10 mm apart                          no grid lines that close (minutes of work)
//   layers that add up to nothing                      no NaN in the wall
//   a line of points that are not numbers              clipped to nothing (Clipper looped for ever)
//   a coordinate beyond Clipper's range                an empty result, and no alert()
//   a type's frame changed                             the door's signature changes (the 3D view followed it only by its type's id)
// And the setting itself refuses what it should (a spacing of 0 or less, a riser under 50 mm, a slope of 90).
await import('./harness.mjs');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { partsFor } = await import('../src/geometry/solids.js');
const { buildPlan } = await import('../src/views/display.js');
const { typeParams } = await import('../src/model/params.js');
const C = await import('../src/core/clip.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const tris = (parts) => parts.reduce((s, p) => s + p.pos.length / 9, 0);
const finite = (v) => JSON.stringify(v, (_k, x) => (typeof x === 'number' && !Number.isFinite(x) ? 'NOT FINITE' : x)).includes('NOT FINITE') === false;
const project = () => newProject({ clientId: 'geolim1', user: 'Tester' });
const planOf = (doc, levelId, sub = 'floor') => [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === sub && v.levelId === levelId);
const timed = (f) => { const t = performance.now(); const r = f(); return [r, Math.round(performance.now() - t)]; };

// ------------------------------------------------------------------ walls
{
  const doc = project();
  const [L1, L2] = doc.levels().map((l) => l.id);
  let id;
  doc.run('t', () => {
    doc.add('types', { ...structuredClone(doc.type('wt-gen200')), id: 'tglass6', name: 'Glass 6 mm', layers: [{ fn: 'structure', mat: 'm-glass', thk: 6, core: true }] });
    id = doc.addEl({ cat: 'wall', typeId: 'tglass6', a: [0, 0], b: [5000, 0], baseLevel: L1, topLevel: L2, loc: 'center', xsec: 'slanted', slant: 10 });
    id = id.id;
  });
  const regen = new Regen(doc);
  const g = regen.get(id);
  const [plan, ms] = timed(() => buildPlan(doc, regen, planOf(doc, L1)));
  ok(g && finite(g.poly) && plan.items.length > 0, `a 6 mm wall, slanted: a finite outline and its plan drawn (${plan.items.length} items, ${ms} ms)`);
  doc.run('t', () => { doc.add('types', { ...structuredClone(doc.type('wt-gen200')), id: 'tnone', name: 'Nothing', layers: [{ fn: 'structure', mat: 'm-default', thk: 0, core: true }] }); id = doc.addEl({ cat: 'wall', typeId: 'tnone', a: [0, 4000], b: [5000, 4000], baseLevel: L1, topLevel: L2, loc: 'center' }).id; });
  const r2 = new Regen(doc);
  const g2 = r2.get(id);
  ok(!g2 || finite({ poly: g2.poly, bands: g2.bands, bbox: g2.bbox }), 'a wall whose layers add up to nothing has no NaN in it');
}

// ------------------------------------------------------------------ ceilings
for (const grid of [-600, 0.5]) {
  const doc = project();
  const L1 = doc.levels()[0].id;
  doc.run('t', () => { doc.patch('types', 'ct-grid', { grid }); doc.addEl({ cat: 'ceiling', typeId: 'ct-grid', levelId: L1, offset: 2700, boundary: [[0, 0], [6000, 0], [6000, 6000], [0, 6000]] }); });
  const [plan, ms] = timed(() => buildPlan(doc, new Regen(doc), planOf(doc, L1, 'ceiling')));
  ok(plan.items.length < 100 && ms < 5000, `a ceiling grid of ${grid} mm: the ceiling plan is drawn without it (${plan.items.length} items, ${ms} ms)`);
}
{
  const doc = project();
  const p = typeParams(doc.type('ct-grid'), doc).find((q) => q.key === 'grid');
  ok(p.set(-600, doc.type('ct-grid')) === null && !!p.set(0, doc.type('ct-grid')) && !!p.set(600, doc.type('ct-grid')), 'Grid Spacing refuses a value below 0 (0 is none)');
}

// ------------------------------------------------------------------ railings
for (const balSpacing of [-150, 0.01]) {
  const doc = project();
  const L1 = doc.levels()[0].id;
  let id;
  doc.run('t', () => { doc.patch('types', 'rl-1050', { balSpacing }); id = doc.addEl({ cat: 'railing', typeId: 'rl-1050', levelId: L1, offset: 0, path: [[0, 0], [3000, 0]] }).id; });
  const regen = new Regen(doc);
  const [parts, ms] = timed(() => partsFor(doc.el(id), regen.get(id), 'medium'));
  ok(tris(parts) < 20000, `balusters ${balSpacing} mm apart: a 3 m railing of ${tris(parts)} triangles (${ms} ms)`);
}
{
  const doc = project();
  const p = typeParams(doc.type('rl-1050'), doc).find((q) => q.key === 'balSpacing');
  ok(p.set(-150, doc.type('rl-1050')) === null && p.set(5, doc.type('rl-1050')) === null && !!p.set(120, doc.type('rl-1050')), 'Baluster Spacing refuses less than 10 mm');
}

// ------------------------------------------------------------------ stairs
{
  const doc = project();
  const [L1, L2] = doc.levels().map((l) => l.id);
  let id;
  doc.run('t', () => { doc.patch('types', 'st-rcc', { maxRiser: 0.175 }); id = doc.addEl({ cat: 'stair', typeId: 'st-rcc', baseLevel: L1, topLevel: L2, runs: [{ a: [0, 0], b: [3000, 0] }, { a: [3000, 1500], b: [0, 1500] }] }).id; });
  const regen = new Regen(doc);
  const g = regen.get(id);
  let parts = [], err = null;
  try { parts = partsFor(doc.el(id), g, 'medium'); } catch (e) { err = e; }
  ok(!err && g.N <= 3000 / 50 + 1 && tris(parts) > 0, `a riser typed in metres (0.175): ${g.N} risers of at least 50 mm, and its parts made${err ? ` (${err.message})` : ''}`);
  const p = typeParams(doc.type('st-rcc'), doc).find((q) => q.key === 'maxRiser');
  ok(p.set(0.175, doc.type('st-rcc')) === null && !!p.set(180, doc.type('st-rcc')), 'Maximum Riser Height refuses less than 50 mm');
}

// ------------------------------------------------------------------ roofs
{
  const doc = project();
  const L2 = doc.levels()[1].id;
  let id;
  doc.run('t', () => { id = doc.addEl({ cat: 'roof', typeId: doc.defaultType('roof').id, levelId: L2, baseOffset: 0, slopes: [90, null, 90, null], boundary: [[0, 0], [10000, 0], [10000, 7000], [0, 7000]], holes: [] }).id; });
  const g = new Regen(doc).get(id);
  ok(g && Number.isFinite(g.z1) && g.z1 < 1e8, `a roof sloped 90 degrees rises to a finite height (${Math.round(g?.z1)} mm)`);
}

// (a roof's build-up is measured square to its slope: its top, as drawn, is where a wall connected to it
// stands, topAt; it was drawn a vertical thickness lower, so the wall floated: 156 mm at 60 degrees)
for (const slope of [15, 30, 60]) {
  const doc = project();
  const L2 = doc.levels()[1].id;
  let id;
  doc.run('t', () => { id = doc.addEl({ cat: 'roof', typeId: doc.defaultType('roof').id, levelId: L2, baseOffset: 0, slopes: [slope, null, slope, null], boundary: [[0, 0], [10000, 0], [10000, 7000], [0, 7000]], holes: [] }).id; });
  const g = new Regen(doc).get(id);
  const top = partsFor(doc.el(id), g, 'medium')[0];
  // (at the middle of each triangle of the drawn top, which lies inside a face)
  let worst = 0, n = 0;
  for (let i = 0; i + 8 < top.pos.length; i += 9) {
    const c = [0, 1, 2].map((k) => (top.pos[i + k] + top.pos[i + 3 + k] + top.pos[i + 6 + k]) / 3);
    const z = g.topAt([c[0], c[1]]);
    if (z != null) { worst = Math.max(worst, Math.abs(z - c[2])); n++; }
  }
  ok(n > 0 && worst < 0.5, `a roof sloped ${slope} degrees: its top is drawn where a wall connected to it stands (off by ${worst.toFixed(2)} mm at most, at ${n} points)`);
}

// ------------------------------------------------------------------ facades
{
  const doc = project();
  const [L1, L2] = doc.levels().map((l) => l.id);
  const t = doc.type('wt-cw');
  let id;
  doc.run('t', () => { doc.patch('types', 'wt-cw', { curtain: { ...t.curtain, vSpacing: 10, hSpacing: 10 } }); id = doc.addEl({ cat: 'wall', typeId: 'wt-cw', a: [0, 0], b: [6000, 0], baseLevel: L1, topLevel: L2, loc: 'center' }).id; });
  const [g, ms] = timed(() => new Regen(doc).get(id));
  ok(g && ms < 10000, `a facade grid 10 mm apart: no lines that close, done in ${ms} ms`);
}

// ------------------------------------------------------------------ clipping
{
  const square = [{ outer: [[0, 0], [100, 0], [100, 100], [0, 100]], holes: [] }];
  const [lines, ms] = timed(() => C.clipLines([[[NaN, NaN], [NaN, NaN], [NaN, NaN]], [[-50, 50], [150, 50]]], square));
  ok(lines.length === 1 && ms < 1000, `a line of points that are not numbers is left out, the others clipped (${lines.length} line, ${ms} ms)`);
  let alerts = 0;
  const hadAlert = globalThis.alert;
  globalThis.alert = () => { alerts++; };
  const warn = console.warn;
  const said = [];
  console.warn = (m) => said.push(String(m));
  const far = C.boolean('union', [{ outer: [[0, 0], [1e18, 0], [1e18, 1e18], [0, 1e18]], holes: [] }]);
  console.warn = warn;
  globalThis.alert = hadAlert;
  ok(Array.isArray(far) && !far.length && !alerts && said.some((m) => /range/i.test(m)), `a coordinate beyond Clipper's range: an empty result, said on the console, no alert (${said[0] || 'nothing said'})`);
}

// ------------------------------------------------------------------ walls meeting at one point
// (three or four walls ending at one point: each outline is a simple polygon and no two overlap; where
// two of them run straight through, as at a T or an X, together they close the point. Where none does
// (a Y), each wall's end runs through the point instead, and tests/geo16_wall_nodes.mjs holds that they
// close it)
{
  const nodes = {
    'a T of three walls': [[[4000, 0], [-4000, 0], [0, 4000]], true],
    'an X of four walls': [[[4000, 0], [-4000, 0], [0, 4000], [0, -4000]], true],
    'a T drawn the other way round': [[[0, 4000], [4000, 0], [-4000, 0]], true],
    'a Y of three walls at 120 degrees': [[[4000, 0], [-2000, 3464.1], [-2000, -3464.1]], false],
    'three walls at 30, 150 and 270 degrees': [[[3464.1, 2000], [-3464.1, 2000], [0, -4000]], false],
  };
  for (const [name, [ends, mustClose]] of Object.entries(nodes)) {
    const doc = project();
    const [L1, L2] = doc.levels().map((l) => l.id);
    const ids = [];
    doc.run('t', () => { for (const a of ends) ids.push(doc.addEl({ cat: 'wall', typeId: 'wt-gen200', a, b: [0, 0], baseLevel: L1, topLevel: L2, loc: 'center' }).id); });
    const regen = new Regen(doc);
    const polys = ids.map((id) => regen.get(id).poly);
    const shape = (p) => [{ outer: p, holes: [] }];
    const area = (shapes) => shapes.reduce((a, sh) => a + Math.abs(C.shapeArea(sh)), 0);
    const simple = polys.every((p) => Math.abs(area(C.union(shape(p))) - Math.abs(C.shapeArea({ outer: p, holes: [] }))) < 1);
    let overlap = 0;
    for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) overlap += area(C.intersection(shape(polys[i]), shape(polys[j])));
    const all = C.union(polys.flatMap(shape));
    const closed = all.length === 1 && !all[0].holes.length;
    ok(simple && overlap < 1 && (closed || !mustClose), `${name}: each outline simple, overlapping ${overlap.toFixed(1)} mm²${mustClose ? `, and closing the point (${all.length} piece${all.length === 1 ? '' : 's'}, ${all[0]?.holes.length ?? 0} holes)` : ''}`);
  }
}

// ------------------------------------------------------------------ signatures
{
  const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
  const doc = buildSampleProject({ clientId: 'geolim2', user: 'Tester' });
  const door = doc.byCat('door')[0];
  const before = new Regen(doc).get(door.id).sig;
  doc.run('Type', () => doc.patch('types', door.typeId, { frameW: (doc.type(door.typeId).frameW || 50) + 200 }));
  ok(new Regen(doc).get(door.id).sig !== before, "a door's signature changes with its type's frame, so the 3D view and sections redraw it");
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
