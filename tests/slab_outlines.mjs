// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Outlines and holes that are not clean give the solid they enclose: node tests/slab_outlines.mjs
//
// A slab, a ceiling, a raft or a roof by outline is built from an outline and holes as they were drawn
// or read from a file. Each faulty case is compared with
// the clean outline it means:
//   an outline that crosses itself (a bow tie)              two triangles (was area 0 and an open solid)
//   a hole outside the outline, the outline clockwise       nothing cut (its area was taken off)
//   a hole across the outline, given counter-clockwise      a notch cut into the edge
//   two holes that overlap, given opposite ways round       one hole, the two together
//   points repeated (the first one again at the end too)    the same triangles as without them (they
//                                                           left triangles of no area)
//   two holes that share an edge (the demo's plaza)         one hole, the two together (each had a wall
//                                                           where they meet, and the solid was open)
//   a hole that shares an edge with the outline             a notch cut into the edge
// For each: every part a closed solid holding the area times the thickness, no triangle of no area,
// the expected area, and the same area, volume, triangles and shape as the clean outline (rafts take
// no holes: the bow tie and the repeated points). Then: a bow-tie slab drawn in plan as two outlines,
// in schedules with its volume, and written to IFC as two solids with its area; two shafts drawn
// opposite ways round that overlap cut their overlap too; a sloped roof gets no roof from a hole
// outside it; a shaped slab (Edit Shape) with a bow-tie outline; and Model Checks names the faulty
// ones, and only those.
await import('./harness.mjs');
const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { partsFor } = await import('../src/geometry/solids.js');
const { volumeOf } = await import('../src/model/params.js');
const { buildPlan } = await import('../src/views/display.js');
const { modelChecks } = await import('../src/ui/files.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
const C = await import('../src/core/clip.js');
const G = await import('../src/core/geom.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const m2 = (a) => (a / 1e6).toFixed(3);
const project = () => newProject({ clientId: 'outline1', user: 'Tester' });
const planOf = (doc, levelId) => [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === levelId);

// Triangles as a solid: { closed, volume, tris, flat }. Closed when every edge is used an even number
// of times and, with the triangles turned to agree across each edge two of them share, they run it
// opposite ways; volume is what each connected piece encloses; flat counts triangles of no area (left
// out of the rest). (The parts' faces are not all turned outward, a prism's top and bottom being
// triangulated the same way round, so they are turned here.)
function solidOf(positions) {
  const tris = [];
  let flat = 0;
  const key = (P, i) => `${Math.round(P[i] * 100)},${Math.round(P[i + 1] * 100)},${Math.round(P[i + 2] * 100)}`;
  for (const P of positions) {
    for (let i = 0; i + 8 < P.length; i += 9) {
      const v = [0, 3, 6].map((o) => [P[i + o], P[i + o + 1], P[i + o + 2]]);
      const u = v[1].map((x, k) => x - v[0][k]), w = v[2].map((x, k) => x - v[0][k]);
      if (Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) < 1e-6) { flat++; continue; }
      tris.push({ t: [key(P, i), key(P, i + 3), key(P, i + 6)], v });
    }
  }
  const edge = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const uses = new Map();
  tris.forEach((tr, n) => { tr.t.forEach((a, j) => { const k = edge(a, tr.t[(j + 1) % 3]); if (!uses.has(k)) uses.set(k, []); uses.get(k).push(n); }); });
  let closed = tris.length > 0 && [...uses.values()].every((l) => l.length % 2 === 0);
  const runs = (n, a, b) => tris[n].t.some((x, j) => x === a && tris[n].t[(j + 1) % 3] === b);
  const flip = new Array(tris.length).fill(null);
  let volume = 0;
  for (let s = 0; s < tris.length; s++) {
    if (flip[s] !== null) continue;
    flip[s] = false;
    let v = 0;
    const stack = [s];
    while (stack.length) {
      const n = stack.pop();
      const [a, b, c] = tris[n].v;
      const d = (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      v += flip[n] ? -d : d;
      tris[n].t.forEach((x, j) => {
        const y = tris[n].t[(j + 1) % 3];
        const l = uses.get(edge(x, y));
        if (l.length !== 2) return;
        const m = l[0] === n ? l[1] : l[0];
        // n, as turned, runs x to y: m, as turned, must run y to x
        const want = runs(m, x, y) === !flip[n];
        if (flip[m] === null) { flip[m] = want; stack.push(m); } else if (flip[m] !== want) closed = false;
      });
    }
    volume += Math.abs(v);
  }
  return { closed, volume, tris: tris.length, flat };
}

// What an element is: its area, its shapes, and its parts as solids (a roof's top and body together;
// each layer of a slab, a ceiling or a raft on its own, as each is a prism).
function made(doc, regen, id) {
  const el = doc.el(id), g = regen.get(id);
  if (!g) return { area: 0, shapes: [], closed: false, volume: 0, tris: 0, flat: 0, T: 0 };
  const parts = partsFor(el, g, 'medium');
  const each = el.cat === 'roof' ? [solidOf(parts.map((p) => p.pos))] : parts.map((p) => solidOf([p.pos]));
  return {
    area: g.area, shapes: el.cat === 'roof' ? g.footprint : g.shapes, T: g.T ?? g.thk, closed: each.length > 0 && each.every((s) => s.closed),
    volume: each.reduce((s, x) => s + x.volume, 0), tris: each.reduce((s, x) => s + x.tris, 0), flat: each.reduce((s, x) => s + x.flat, 0),
  };
}
// several elements as one (the two triangles a bow tie means)
const together = (list) => ({
  area: list.reduce((s, x) => s + x.area, 0), shapes: list.flatMap((x) => x.shapes), T: list[0].T, closed: list.every((x) => x.closed),
  volume: list.reduce((s, x) => s + x.volume, 0), tris: list.reduce((s, x) => s + x.tris, 0), flat: list.reduce((s, x) => s + x.flat, 0),
});
const xorArea = (a, b) => C.boolean('xor', a, b).reduce((s, sh) => s + C.shapeArea(sh), 0);

const R = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
const CASES = [
  { name: 'an outline that crosses itself (a bow tie)', boundary: [[0, 0], [6000, 4000], [6000, 0], [0, 4000]], area: 12e6,
    clean: [{ boundary: [[0, 0], [3000, 2000], [0, 4000]] }, { boundary: [[3000, 2000], [6000, 4000], [6000, 0]] }], raft: true },
  { name: 'a hole outside the outline (drawn clockwise)', boundary: [...R].reverse(), holes: [[[8000, 1000], [9000, 1000], [9000, 2000], [8000, 2000]]], area: 24e6,
    clean: [{ boundary: R }] },
  { name: 'a hole across the outline (given counter-clockwise)', boundary: R, holes: [[[5000, 1000], [7000, 1000], [7000, 2000], [5000, 2000]]], area: 23e6,
    clean: [{ boundary: [[0, 0], [6000, 0], [6000, 1000], [5000, 1000], [5000, 2000], [6000, 2000], [6000, 4000], [0, 4000]] }] },
  { name: 'two holes that overlap, given opposite ways round', boundary: R, holes: [[[1000, 1000], [3000, 1000], [3000, 2000], [1000, 2000]], [[2000, 1500], [2000, 3000], [4000, 3000], [4000, 1500]]], area: 19.5e6,
    clean: [{ boundary: R, holes: [[[1000, 1000], [3000, 1000], [3000, 1500], [4000, 1500], [4000, 3000], [2000, 3000], [2000, 2000], [1000, 2000]]] }] },
  { name: 'points repeated', boundary: [[0, 0], [0, 0], [6000, 0], [6000, 4000], [6000, 4000], [0, 4000], [0, 0]], area: 24e6,
    clean: [{ boundary: R }], raft: true },
  // (as the demo's plaza, round buildings side by side: holes that share an edge left a wall on both
  // sides of it, and the solid open there)
  { name: 'two holes that share an edge', boundary: R, holes: [[[1000, 1000], [3000, 1000], [3000, 3000], [1000, 3000]], [[3000, 1000], [5000, 1000], [5000, 3000], [3000, 3000]]], area: 16e6,
    clean: [{ boundary: R, holes: [[[1000, 1000], [5000, 1000], [5000, 3000], [1000, 3000]]] }] },
  { name: 'a hole that shares an edge with the outline', boundary: R, holes: [[[4000, 1000], [6000, 1000], [6000, 2000], [4000, 2000]]], area: 22e6,
    clean: [{ boundary: [[0, 0], [6000, 0], [6000, 1000], [4000, 1000], [4000, 2000], [6000, 2000], [6000, 4000], [0, 4000]] }] },
];
const CLASSES = {
  slab: (doc, L, o) => ({ cat: 'floor', typeId: doc.defaultType('floor').id, levelId: L, offset: 0, ...o }),
  ceiling: (doc, L, o) => ({ cat: 'ceiling', typeId: doc.defaultType('ceiling').id, levelId: L, offset: 2700, ...o }),
  raft: (_doc, L, o) => ({ cat: 'footing', typeId: 'fd-raft600', levelId: L, offset: 0, boundary: o.boundary }),
  'flat roof': (doc, L, o) => ({ cat: 'roof', typeId: doc.defaultType('roof').id, levelId: L, baseOffset: 0, slopes: o.boundary.map(() => null), ...o }),
};

// ------------------------------------------------------------------ each case, each class
for (const [cls, make] of Object.entries(CLASSES)) {
  for (const k of CASES) {
    if (cls === 'raft' && !k.raft) continue;
    const doc = project();
    const L = doc.levels()[0].id;
    let id, cleanIds;
    doc.run('t', () => {
      id = doc.addEl(make(doc, L, { boundary: k.boundary, holes: k.holes })).id;
      cleanIds = k.clean.map((c) => doc.addEl(make(doc, L, c)).id);
    });
    const regen = new Regen(doc);
    const a = made(doc, regen, id), b = together(cleanIds.map((x) => made(doc, regen, x)));
    const want = k.area * a.T;
    const solid = a.closed && !a.flat && Math.abs(a.volume - want) < want * 1e-6 && Math.abs(a.area - k.area) < 1;
    const same = Math.abs(a.area - b.area) < 1 && Math.abs(a.volume - b.volume) < want * 1e-6 && a.tris === b.tris && xorArea(a.shapes, b.shapes) < 1;
    ok(solid && same, `${cls}, ${k.name}: ${a.closed ? 'closed' : 'not closed'}, ${a.flat} triangles of no area, ${m2(a.area)} m² (${m2(k.area)}), ${(a.volume / 1e9).toFixed(4)} m³ of ${(want / 1e9).toFixed(4)}; the clean outline: ${m2(b.area)} m², ${a.tris} triangles to its ${b.tris}, ${m2(xorArea(a.shapes, b.shapes))} m² apart`);
  }
}

// ------------------------------------------------------------------ users of the outline
{
  const doc = project();
  const L = doc.levels()[0].id;
  let id;
  doc.run('t', () => { id = doc.addEl(CLASSES.slab(doc, L, { boundary: CASES[0].boundary })).id; });
  const regen = new Regen(doc);
  app.doc = doc; app.regen = regen;
  const rings = buildPlan(doc, regen, planOf(doc, L)).items.filter((it) => it.id === id && it.t === 'pl');
  const ringAreas = rings.map((it) => Math.abs(G.polyArea(it.pts)));
  ok(rings.length === 2 && ringAreas.every((x) => Math.abs(x - 6e6) < 1), `a bow-tie slab in plan: ${rings.length} outlines of ${ringAreas.map(m2).join(' and ')} m² (two of 6.000)`);
  const vol = volumeOf(doc.el(id), { doc, regen });
  ok(Math.abs(vol - 12e6 * regen.get(id).T) < 1, `a bow-tie slab in schedules: ${(vol / 1e9).toFixed(4)} m³ (12 m² times its thickness)`);
  const ifc = exportIFC(doc, regen, {});
  const solids = (ifc.match(/=IFCEXTRUDEDAREASOLID\(/g) || []).length;
  const net = +(/IFCQUANTITYAREA\('NetArea',\$,\$,([-\d.E+]+)/.exec(ifc)?.[1]);
  ok(solids === 2 && Math.abs(net - 12) < 1e-6, `a bow-tie slab in IFC: ${solids} extruded solids (2), net area ${net} m² (12)`);
}
{
  // two shafts through a slab, drawn opposite ways round, that overlap: 24 m² less the 4.5 m² they cover
  const doc = project();
  const [L1, L2] = doc.levels().map((l) => l.id);
  let id;
  doc.run('t', () => {
    id = doc.addEl(CLASSES.slab(doc, L1, { boundary: R })).id;
    doc.addEl({ cat: 'shaft', baseLevel: L1, baseOffset: -500, topLevel: L2, topOffset: 0, height: 3000, boundary: [[1000, 1000], [3000, 1000], [3000, 2000], [1000, 2000]] });
    doc.addEl({ cat: 'shaft', baseLevel: L1, baseOffset: -500, topLevel: L2, topOffset: 0, height: 3000, boundary: [[2000, 1500], [2000, 3000], [4000, 3000], [4000, 1500]] });
  });
  const a = made(doc, new Regen(doc), id);
  ok(Math.abs(a.area - 19.5e6) < 1 && a.closed, `two shafts drawn opposite ways round that overlap: the slab is ${m2(a.area)} m² (19.500), ${a.closed ? 'closed' : 'not closed'}`);
}
{
  // a gable roof with a hole outside its outline is the same roof as without it
  const doc = project();
  const L = doc.levels()[0].id;
  let id, plain;
  const roof = (o) => ({ cat: 'roof', typeId: doc.defaultType('roof').id, levelId: L, baseOffset: 3000, boundary: R, slopes: [30, null, 30, null], ...o });
  doc.run('t', () => { id = doc.addEl(roof({ holes: [[[8000, 1000], [9000, 1000], [9000, 2000], [8000, 2000]]] })).id; plain = doc.addEl(roof({})).id; });
  const regen = new Regen(doc);
  const a = made(doc, regen, id), b = made(doc, regen, plain);
  const faces = (x) => regen.get(x).faces.reduce((s, f) => s + f.shapes.reduce((t, sh) => t + C.shapeArea(sh), 0), 0);
  ok(Math.abs(a.area - 24e6) < 1 && Math.abs(faces(id) - faces(plain)) < 1 && Math.abs(a.volume - b.volume) < 1 && a.tris === b.tris,
    `a sloped roof with a hole outside it: ${m2(a.area)} m² (24.000), faces of ${m2(faces(id))} m² as without the hole (${m2(faces(plain))}), the same solid`);
}
{
  // a shaped slab whose outline crosses itself: its top follows its points over both triangles
  const doc = project();
  const L = doc.levels()[0].id;
  let id;
  doc.run('t', () => { id = doc.addEl(CLASSES.slab(doc, L, { boundary: CASES[0].boundary, spts: [[6000, 4000, 100], [0, 0, -50]] })).id; });
  const regen = new Regen(doc);
  const a = made(doc, regen, id);
  ok(regen.get(id).shape && a.closed && Math.abs(a.area - 12e6) < 1 && Math.abs(a.volume - 12e6 * a.T) < 12e6 * a.T * 1e-6,
    `a shaped bow-tie slab: ${regen.get(id).shape ? 'shaped' : 'flat'}, ${a.closed ? 'closed' : 'not closed'}, ${m2(a.area)} m² (12.000), ${(a.volume / 1e9).toFixed(4)} m³`);
}

// ------------------------------------------------------------------ Model Checks
{
  const doc = project();
  const L = doc.levels()[0].id;
  const ids = {};
  doc.run('t', () => {
    const add = (k, el) => { ids[k] = doc.addEl(el).id; };
    add('bow', CLASSES.slab(doc, L, { boundary: CASES[0].boundary }));
    add('outside', CLASSES.slab(doc, L, { boundary: CASES[1].boundary, holes: CASES[1].holes }));
    add('overlap', CLASSES.slab(doc, L, { boundary: R, holes: CASES[3].holes }));
    add('line', CLASSES.slab(doc, L, { boundary: [[0, 0], [3000, 0], [6000, 0]] }));
    add('clockwise', CLASSES.slab(doc, L, { boundary: [...R].reverse(), holes: [[[1000, 1000], [2000, 1000], [2000, 2000], [1000, 2000]]] }));
    add('repeated', CLASSES.slab(doc, L, { boundary: CASES[4].boundary }));
    add('ceiling', CLASSES.ceiling(doc, L, { boundary: CASES[0].boundary }));
    add('raft', CLASSES.raft(doc, L, { boundary: CASES[0].boundary }));
    add('pad', { cat: 'footing', typeId: 'fd-1500', levelId: L, offset: 0, p: [0, 0] });
    add('roof', CLASSES['flat roof'](doc, L, { boundary: R, holes: CASES[2].holes }));
    add('roofOk', CLASSES['flat roof'](doc, L, { boundary: R }));
  });
  const regen = new Regen(doc);
  app.doc = doc; app.regen = regen;
  const said = {};
  for (const w of modelChecks(doc, regen)) for (const id of w.ids) { said[id] ||= []; said[id].push(w.msg); }
  const of = (k) => (said[ids[k]] || []).join(' | ');
  const want = {
    bow: /^Slab: its outline crosses itself, .* in 2 pieces\.$/, outside: /^Slab: a hole .* outside it/, overlap: /^Slab: holes in it overlap/,
    line: /^Slab: its outline encloses no area/, ceiling: /^Ceiling: its outline crosses itself/, raft: /^Raft: its outline crosses itself/,
    roof: /^Roof: a hole .* crosses itself or the outline/, clockwise: /^$/, repeated: /^$/, pad: /^$/, roofOk: /^$/,
  };
  const wrong = Object.keys(want).filter((k) => !want[k].test(of(k)));
  ok(!wrong.length, `Model Checks names the faulty outlines and only those${wrong.length ? `: wrong for ${wrong.map((k) => `${k} ("${of(k)}")`).join(', ')}` : ''}`);
}

// ---------------------------------------------------------------- a raft keeps the holes drawn in it
// (the Raft sketch saves them; the raft ignored them)
{
  const doc = project();
  const L = doc.levels()[0].id;
  let id;
  doc.run('Raft', () => { id = doc.addEl({ cat: 'footing', typeId: 'fd-raft600', levelId: L, offset: 0, boundary: R, holes: [[[1000, 1000], [2000, 1000], [2000, 2000], [1000, 2000]]] }).id; });
  const regen = new Regen(doc);
  const m = made(doc, regen, id);
  const ifcHas = /IFCARBITRARYPROFILEDEFWITHVOIDS/.test(exportIFC(doc, regen, {}));
  ok(Math.abs(m.area - 23e6) < 1 && m.closed && Math.abs(m.volume - 23e6 * m.T) < 1e3 && m.shapes[0]?.holes?.length === 1 && ifcHas,
    `a raft keeps the hole drawn in it: ${m2(m.area)} m² of 24, a closed solid, and the IFC profile has the void`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
