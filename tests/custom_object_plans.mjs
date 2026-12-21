// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a plan shows of a custom object below its cut:
//   - ordinary objects (a table, a door in its frame, a sweep along a path, a vase, a blend, each turned and mirrored
//     too, a ceiling fixture seen from below) show, point for point, the area their up-facing triangles cover, as
//     Clipper gives it of the triangles one by one, and so does a round rail of thousands of triangles, ring for ring
//   - an object whose outlines cross more often than can be worked out is drawn cut, not below the cut, and says why
//   - large objects may have 300,000 faces in all: those past it are not made, and say why; ordinary ones, however
//     many, always are
// node tests/custom_object_plans.mjs
import './harness.mjs';

const G = await import('../src/core/geom.js');
const C = await import('../src/core/clip.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { buildPlan } = await import('../src/views/display.js');
const IP = await import('../plugins/families-runtime/inplace.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'plnout', user: 'Test' });
const [L1] = doc.levels(), regen = new Regen(doc);
doc.bus.on('change', (e) => regen.invalidate(e.changes));
const floor = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);
const ceiling = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub !== 'floor' && v.levelId === L1.id);
const object = (forms, more = {}, category = 'generic') => {
  let el;
  doc.run('Object', () => {
    el = IP.createInPlace(doc, { category, name: 'Object', levelId: L1.id });
    for (const f of forms) IP.addForm(doc, el.id, f);
    doc.setEl(el.id, more);
  });
  return el.id;
};
const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const round = (n, r, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]);
const box = (loop, from, to, more) => ({ kind: 'extrusion', loops: [loop], from: String(from), to: String(to), ...more });
const upright = { o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, 1, 0] };

// The area the triangles facing up (or down, looking up) cover between two heights: Clipper's union of them one by one.
function covered(parts, from, to, up = 1) {
  const polys = [];
  for (const { pos } of parts) for (let i = 0; i < pos.length; i += 9) {
    const t = [0, 3, 6].map((k) => [pos[i + k], pos[i + k + 1], pos[i + k + 2] * up]);
    if (up < 0) t.reverse();
    if ((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]) <= 1e-6 || Math.max(...t.map((p) => p[2])) < from) continue;
    const poly = t.flatMap((p, k) => {
      const q = t[(k + 1) % 3], at = (to - p[2]) / (q[2] - p[2]);
      return [...(p[2] <= to ? [[p[0], p[1]]] : []), ...((p[2] <= to) === (q[2] <= to) ? [] : [[p[0] + (q[0] - p[0]) * at, p[1] + (q[1] - p[1]) * at]])];
    });
    if (poly.length >= 3) polys.push(G.ccw(poly));
  }
  return C.union(polys).flatMap((s) => [s.outer, ...s.holes]);
}
// (as they come, for an object of up to 1,000 triangles facing up; or
// rings from their lowest leftmost point on, and in one order: which point Clipper starts from is its own)
const rings = (list) => JSON.stringify(list.map((r) => {
  const k = r.reduce((m, p, i) => (p[0] < r[m][0] || (p[0] === r[m][0] && p[1] < r[m][1]) ? i : m), 0);
  return JSON.stringify([...r.slice(k), ...r.slice(0, k)]);
}).sort());
const shown = (view, id) => buildPlan(doc, regen, view).items.filter((i) => i.id === id && i.cat === 'inplace');

const objects = {
  'a table': [box(sq(0, 0, 1800, 900), 700, 740), ...[[50, 50], [1700, 50], [50, 800], [1700, 800]].map(([x, y]) => box(sq(x, y, x + 50, y + 50), 0, 700))],
  'a door in its frame': [box([[0, 0], [1000, 0], [1000, 2100], [950, 2100], [950, 50], [50, 50], [50, 2100], [0, 2100]], 0, 120, { wp: upright }), box(sq(60, 60, 940, 2090), 40, 80, { wp: upright }), box(round(24, 25, 880, 1000), 80, 140, { wp: upright })],
  'a sweep along a path': [{ kind: 'sweep', path: [[0, 0], [4000, 0], [4000, -3000], [2000, -5000]], closed: false, profileSpec: { kind: 'circle', d: 100 } }],
  'a curved rail': [{ kind: 'sweep', path: round(96, 1500), closed: true, profileSpec: { kind: 'circle', d: 60 } }],
  'a vase': [{ kind: 'revolve', loops: [[[0, 0], [300, 0], [350, 100], [200, 500], [260, 900], [0, 900]]], axis: [[0, 0], [0, 1]], a0: '0', a1: '360', wp: upright }],
  'a blend cut by the plan': [{ kind: 'blend', base: sq(0, 0, 2000, 2000), top: round(40, 500, 1000, 1000), from: '0', to: '2000' }],
  'a ring with a step': [{ kind: 'extrusion', loops: [round(36, 900), round(36, 500)], from: '0', to: '400' }, box(round(36, 600), 0, 300)],
};
for (const [name, forms] of Object.entries(objects)) for (const more of [{}, { p: [1234.5, -678.9], rot: 0.4, mirrored: true }]) {
  const id = object(forms, more), got = shown(floor, id).filter((i) => i.w === 'proj').map((i) => i.pts);
  const cut = floor.range?.cut ?? 1200;
  const want = covered(regen.get(id).parts, L1.elevation - 1, L1.elevation + cut), many = name === 'a curved rail';
  ok(got.length > 0 && (many ? rings(got) === rings(want) : JSON.stringify(got) === JSON.stringify(want)) && !regen.failures.has(id), `${name}${more.rot ? ', turned and mirrored' : ''} shows in plan what its triangles cover from above (${got.length} rings, ${got.flat().length} points)`);
  doc.run('Delete', () => doc.delEl(id));
}
if (ceiling) {
  const id = object([box(round(32, 300), 0, 80), box(sq(-100, -100, 100, 100), -60, 0)], { offset: 2600 }, 'lightFixture');
  const got = shown(ceiling, id).filter((i) => i.w === 'proj').map((i) => i.pts);
  ok(got.length > 0 && rings(got) === rings(covered(regen.get(id).parts, -1e9, 1e9, -1)), `a light fixture shows in a ceiling plan what it covers from below (${got.length} rings)`);
  doc.run('Delete', () => doc.delEl(id));
}

{
  const bars = (n) => [...Array.from({ length: n }, (_, i) => box(sq(i * 50, 0, i * 50 + 20, n * 50), 0, 50)), ...Array.from({ length: n }, (_, i) => box(sq(0, i * 50, n * 50, i * 50 + 20), 0, 60))];
  const grating = object(bars(60)), drawn = shown(floor, grating).length;
  ok(drawn === 3482 && !regen.failures.has(grating), `a grating of 60 bars across 60 is drawn with each of its openings (${drawn} rings)`);
  doc.run('Delete', () => doc.delEl(grating));
  const dense = object([...bars(130), box(sq(0, 0, 500, 500), 0, 2000)]), t = Date.now(), items = shown(floor, dense), ms = Date.now() - t;
  ok(ms < 2000 && items.some((i) => i.w === 'cut') && !items.some((i) => i.w === 'proj') && /^in plan: what is seen of it below the cut is not drawn \(the outlines of its forms cross more than the 50,000 times they may/.test(regen.failures.get(dense)),
    `one whose outlines cross more than 50,000 times is drawn where it is cut only, and says why (${ms} ms: ${regen.failures.get(dense)})`);
  doc.run('Delete', () => doc.delEl(dense));
}

{
  // (profiles of 1,000 points turned: 96,000 faces each)
  const turned = (n) => ({ kind: 'revolve', loops: [[[0, 0], ...Array.from({ length: n - 2 }, (_, i) => [300 + 40 * Math.sin(i / 9), i * 2]), [0, n * 2]]], axis: [[0, 0], [0, 1]], a0: '0', a1: '360', wp: upright });
  const large = Array.from({ length: 4 }, (_, i) => object([turned(1000)], { p: [i * 1000, 0] })), small = Array.from({ length: 40 }, (_, i) => object([turned(20)], { p: [i * 1000, 5000] }));
  const made = (ids) => ids.map((id) => !!regen.get(id)?.parts?.length);
  ok(made(large).join() === 'true,true,true,false' && /^it has about 96,000 faces, and with the 288,000 of the large custom objects before it that is more than the 300,000 they may have in all/.test(regen.failures.get(large[3])),
    `of four objects of 96,000 faces the first three are made, and the last says why it is not (${made(large)}: ${regen.failures.get(large[3])})`);
  ok(made(small).every(Boolean), 'forty objects of 1,920 faces after them are all made');
  doc.run('Delete', () => doc.delEl(large[0]));
  doc.run('Change', () => IP.updateForm(doc, large[1], 0, { a1: '360' }));
  ok(made(large.slice(1)).every(Boolean) && !regen.failures.has(large[3]), 'with one of the four deleted, the last is made');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
