// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Three or more walls ending at one point with no two of them in line (a Y, or more walls at uneven
// angles) close the point between them: node tests/geo16_wall_nodes.mjs
// (Before, each wall stopped at the corners it shares with its neighbours and
// left a gap in the middle; a T and an X were closed before, and tests/geometry_limits.mjs holds them.)
//   plan       the walls' outlines are simple, do not overlap and together have no hole at the point;
//              each wall's layer bands fill its outline; the plan draws one outline round them
//   rooms      the rooms in the sectors between the walls have the areas their faces give
//   3D         each wall's parts are closed solids, and cut through level and upright (as sections
//              cut them) they fill the point
//   IFC        each wall's footprint runs through the point; ifcopenshell validates the file (where
//              IFC_PYTHON names a Python that has it)
//   more       five walls at uneven angles, two walls in line with two more on one side, walls with
//              their location line on a face, a curved wall, tapered and slanted walls (their plans at
//              the foot, half way up and the top; in 3D, walls tapered so that the point stays inside them,
//              and walls leaning right off it)
await import('./harness.mjs');
const { newProject } = await import('../src/model/template.js');
const { Regen, wallSection } = await import('../src/geometry/regen.js');
const { partsFor, slice } = await import('../src/geometry/solids.js');
const { buildPlan } = await import('../src/views/display.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
const C = await import('../src/core/clip.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const deg = (d) => (d * Math.PI) / 180;
const shape = (p) => [{ outer: p, holes: [] }];
const area = (shapes) => shapes.reduce((a, sh) => a + Math.abs(C.shapeArea(sh)), 0);
const polyArea = (p) => Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0) / 2);
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// A polygon is simple: no edge shorter than a micron, no edge that turns straight back on the one before,
// no two edges that are not neighbours crossing or touching.
function simple(p) {
  const n = p.length, eps = 1e-6;
  const onSeg = (q, a, b) => Math.abs(cross(a, b, q)) <= eps * len(a, b) && Math.min(a[0], b[0]) - eps <= q[0] && q[0] <= Math.max(a[0], b[0]) + eps && Math.min(a[1], b[1]) - eps <= q[1] && q[1] <= Math.max(a[1], b[1]) + eps;
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], c = p[(i + 2) % n];
    if (len(a, b) < 1e-3) return false;
    if (Math.abs(cross(a, b, c)) < eps * len(a, b) * len(b, c) && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) return false;
  }
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = p[i], b = p[i + 1], c = p[j], d = p[(j + 1) % n];
    const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
    if (d1 * d2 < 0 && d3 * d4 < 0) return false;
    if (onSeg(a, c, d) || onSeg(b, c, d) || onSeg(c, a, b) || onSeg(d, a, b)) return false;
  }
  return true;
}

// Every edge of a part's triangles is used by exactly two of them (a closed surface).
function closed(part) {
  const edges = new Map();
  const key = (i) => `${part.pos[i].toFixed(3)},${part.pos[i + 1].toFixed(3)},${part.pos[i + 2].toFixed(3)}`;
  for (let i = 0; i < part.pos.length; i += 9) {
    const ks = [key(i), key(i + 3), key(i + 6)];
    if (new Set(ks).size < 3) continue;
    for (let k = 0; k < 3; k++) { const a = ks[k], b = ks[(k + 1) % 3]; const e = a < b ? `${a}|${b}` : `${b}|${a}`; edges.set(e, (edges.get(e) || 0) + 1); }
  }
  return edges.size > 0 && [...edges.values()].every((v) => v === 2);
}

// The parts of the walls cut by a plane: the loops it cuts out, in the plane's own 2D coordinates, together
// (each grown by a tenth of a millimetre first: where one wall's layers meet another's at points of their
// own, the rounding of the polygon library leaves hairlines between them).
function cutThrough(doc, regen, ids, p0, nrm, to2d) {
  const loops = [];
  for (const id of ids) for (const part of partsFor(doc.el(id), regen.get(id), 'medium')) for (const l of slice(part.pos, p0, nrm)) if (l.length >= 3) loops.push({ outer: l.map(to2d), holes: [] });
  return C.union(C.offset(loops, 0.1));
}

function build(walls, typeId = 'wt-gen200', extra = () => {}) {
  const doc = newProject({ clientId: 'geo16a', user: 'Tester' });
  const [L1, L2] = doc.levels().map((l) => l.id);
  const ids = [];
  doc.run('walls', () => {
    for (const w of walls) ids.push(doc.addEl({ cat: 'wall', typeId, b: [0, 0], baseLevel: L1, topLevel: L2, loc: 'center', ...w }).id);
    extra(doc, L1, L2);
  });
  return { doc, regen: new Regen(doc), ids, L1 };
}

// the plan checks at height z (wallSection: a leaning wall's plan there)
function planChecks(name, { regen, ids }, z = 1200) {
  const gs = ids.map((id) => wallSection(regen.get(id), z));
  const polys = gs.map((g) => g.poly);
  let overlap = 0;
  for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) overlap += area(C.intersection(shape(polys[i]), shape(polys[j])));
  const all = C.union(polys.flatMap(shape));
  const tiles = gs.every((g) => Math.abs(g.layerPolys.reduce((s, l) => s + polyArea(l.poly), 0) - polyArea(g.poly)) < 1e-6 * polyArea(g.poly) + 0.01);
  const ok1 = polys.every(simple) && overlap < 1 && all.length === 1 && all[0].holes.length === 0 && tiles;
  ok(ok1, `${name}: outlines simple (${polys.filter(simple).length} of ${polys.length}), overlapping ${overlap.toFixed(1)} mm², together ${all.length} piece${all.length === 1 ? '' : 's'} with ${all.reduce((s, x) => s + x.holes.length, 0)} holes${tiles ? '' : ', layer bands not filling the outline'}`);
}

// the 3D checks: closed parts, and cuts through the point (level at height z, upright 20 mm beside it)
function solidChecks(name, { doc, regen, ids }, z = 1500, curved = false) {
  const parts = ids.flatMap((id) => partsFor(doc.el(id), regen.get(id), 'medium'));
  const shut = curved || parts.every(closed);
  const level = cutThrough(doc, regen, ids, [0, 0, z], [0, 0, 1], (p) => [p[0], p[1]]);
  const up = cutThrough(doc, regen, ids, [20, 0, 0], [1, 0, 0], (p) => [p[1], p[2]]);
  const filled = (sh) => sh.length === 1 && sh[0].holes.length === 0;
  ok(shut && filled(level) && filled(up), `${name}: ${curved ? '' : `parts closed (${parts.filter(closed).length} of ${parts.length}), `}cut level ${level.length} piece${level.length === 1 ? '' : 's'} with ${level.reduce((s, x) => s + x.holes.length, 0)} holes, cut upright across the point ${up.length} piece${up.length === 1 ? '' : 's'} with ${up.reduce((s, x) => s + x.holes.length, 0)} holes`);
}

const Y = [{ a: [4000, 0] }, { a: [-2000, 3464.1016] }, { a: [-2000, -3464.1016] }];
const FOUR = [{ a: [4000, 0] }, { a: [1000, 3000] }, { a: [-3000, 500] }, { a: [-500, -4000] }];

// ------------------------------------------------------------------ plan
planChecks('a Y of three walls at 120 degrees', build(Y));
planChecks('three walls at 30, 150 and 270 degrees', build([{ a: [3464.1, 2000] }, { a: [-3464.1, 2000] }, { a: [0, -4000] }]));
planChecks('four walls at uneven angles, with layers', build(FOUR, 'wt-brick230'));
planChecks('five walls at uneven angles, with layers', build([{ a: [4000, 0] }, { a: [1500, 3500] }, { a: [-2500, 3000] }, { a: [-3500, -1500] }, { a: [500, -4000] }], 'wt-cavity'));
planChecks('two walls in line and two more on one side of them', build([{ a: [4000, 0] }, { a: [-4000, 0] }, { a: [2000, 3464.1] }, { a: [-1000, 4000] }]));
planChecks('four walls at uneven angles, located by a face', build([{ a: [4000, 0], loc: 'finExt' }, { a: [1000, 3000], loc: 'finExt' }, { a: [-3000, 500], loc: 'finInt' }, { a: [-500, -4000], loc: 'finExt', flip: true }], 'wt-brick230'));
planChecks('walls at 0, 60 and 120 degrees, located by their inner faces', build([{ a: [4000, 0], loc: 'finInt' }, { a: [2000, 3464.1], loc: 'finInt' }, { a: [-2000, 3464.1], loc: 'finInt' }]));
planChecks('a Y with a curved wall, with layers', build([{ a: [4000, 0], bulge: -0.3 }, Y[1], Y[2]], 'wt-cavity'));
{
  const lean = build([{ a: [4000, 0], typeId: 'wt-rcc450', xsec: 'tapered', taperExt: deg(5), taperInt: deg(5) }, { ...Y[1], xsec: 'tapered', taperExt: deg(2), taperInt: 0 }, { ...Y[2], xsec: 'slanted', slant: deg(10) }]);
  for (const z of [0, 1500, 2999]) planChecks(`a Y of tapered and slanted walls, at ${z} mm`, lean, z);
}
{
  // the plan draws the cut walls with one outline round them: no ring left round the point
  const b = build(Y);
  const plan = [...b.doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === b.L1);
  const rings = buildPlan(b.doc, b.regen, plan).items.filter((it) => it.cat === 'wall' && it.w === 'cut' && it.closed);
  ok(rings.length === 1, `a Y in its plan: the cut walls drawn with ${rings.length} outline${rings.length === 1 ? '' : 's'} (one, with no ring round the point)`);
}

// ------------------------------------------------------------------ rooms
// The sectors' outlines worked out here from the walls' faces: the line at offset `off` to the left of
// a -> b, and where two such lines cross.
const faceLine = (a, b, off) => { const d = [(b[0] - a[0]) / len(a, b), (b[1] - a[1]) / len(a, b)]; return { p: [a[0] - d[1] * off, a[1] + d[0] * off], d }; };
const meet = (l, m) => { const den = l.d[0] * m.d[1] - l.d[1] * m.d[0]; const t = ((m.p[0] - l.p[0]) * m.d[1] - (m.p[1] - l.p[1]) * m.d[0]) / den; return [l.p[0] + l.d[0] * t, l.p[1] + l.d[1] * t]; };
function roomsCheck(name, legs, sectors) {
  // a 12 x 10 m box of 200 mm walls (faces 100 mm either side of their lines), legs of 100 mm walls from
  // the middle to its sides, a room in each sector
  const box = [[-6000, -5000], [6000, -5000], [6000, 5000], [-6000, 5000]];
  const rooms = [];
  const b = build([], 'wt-gen200', (doc, L1, L2) => {
    for (let i = 0; i < 4; i++) doc.addEl({ cat: 'wall', typeId: 'wt-gen200', a: box[i], b: box[(i + 1) % 4], baseLevel: L1, topLevel: L2, loc: 'center' });
    for (const end of legs) doc.addEl({ cat: 'wall', typeId: 'wt-gen100', a: [0, 0], b: end, baseLevel: L1, topLevel: L2, loc: 'center' });
    for (const s of sectors) rooms.push(doc.addEl({ cat: 'room', levelId: L1, p: s.at }).id);
  });
  const got = rooms.map((id) => b.regen.get(id).area / 1e6), want = sectors.map((s) => polyArea(s.outline) / 1e6);
  ok(got.every((g, i) => Math.abs(g - want[i]) < 1e-4), `${name}: rooms of ${got.map((g) => g.toFixed(3)).join(', ')} m² (their faces give ${want.map((w) => w.toFixed(3)).join(', ')})`);
}
{
  // a Y: one leg up, two down to the bottom wall
  const up = [0, 5000], left = [-4000, -5000], right = [4000, -5000];
  const O = [0, 0];
  const inner = { top: faceLine([6000, 4900], [-6000, 4900], 0), left: faceLine([-5900, 5000], [-5900, -5000], 0), right: faceLine([5900, -5000], [5900, 5000], 0), bottom: faceLine([-6000, -4900], [6000, -4900], 0) };
  // (a leg's faces: 50 mm to the left and right of it, going out from the middle)
  const L = (end) => faceLine(O, end, 50), R = (end) => faceLine(O, end, -50);
  const upLeft = [meet(L(up), inner.top), meet(inner.top, inner.left), meet(inner.left, inner.bottom), meet(inner.bottom, R(left)), meet(R(left), L(up))];
  const upRight = [meet(R(up), inner.top), meet(R(up), L(right)), meet(L(right), inner.bottom), meet(inner.bottom, inner.right), meet(inner.right, inner.top)];
  const low = [meet(L(left), R(right)), meet(L(left), inner.bottom), meet(inner.bottom, R(right))];
  roomsCheck('rooms round a Y', [up, left, right], [{ at: [-3000, 2000], outline: upLeft }, { at: [3000, 2000], outline: upRight }, { at: [0, -3500], outline: low }]);
}
{
  // four legs at uneven angles, no two in line
  const ends = [[6000, 1000], [1500, 5000], [-6000, 2500], [-2000, -5000]];
  const O = [0, 0];
  const lines = { r: faceLine([5900, -5000], [5900, 5000], 0), t: faceLine([6000, 4900], [-6000, 4900], 0), l: faceLine([-5900, 5000], [-5900, -5000], 0), b: faceLine([-6000, -4900], [6000, -4900], 0) };
  const L = (end) => faceLine(O, end, 50), R = (end) => faceLine(O, end, -50);
  const [e0, e1, e2, e3] = ends;
  const s01 = [meet(L(e0), R(e1)), meet(L(e0), lines.r), meet(lines.r, lines.t), meet(lines.t, R(e1))];
  const s12 = [meet(L(e1), R(e2)), meet(L(e1), lines.t), meet(lines.t, lines.l), meet(lines.l, R(e2))];
  const s23 = [meet(L(e2), R(e3)), meet(L(e2), lines.l), meet(lines.l, lines.b), meet(lines.b, R(e3))];
  const s30 = [meet(L(e3), R(e0)), meet(L(e3), lines.b), meet(lines.b, lines.r), meet(lines.r, R(e0))];
  roomsCheck('rooms round four walls at uneven angles', ends, [{ at: [4000, 3500], outline: s01 }, { at: [-3000, 4000], outline: s12 }, { at: [-4500, -3000], outline: s23 }, { at: [3500, -3000], outline: s30 }]);
}

// ------------------------------------------------------------------ 3D and sections
solidChecks('a Y of three walls at 120 degrees', build(Y));
solidChecks('four walls at uneven angles, with layers', build(FOUR, 'wt-brick230'));
solidChecks('four walls at uneven angles, with layers, the point inside a layer', build(FOUR, 'wt-cavity'));
solidChecks('four walls at uneven angles, located by a face', build([{ a: [4000, 0], loc: 'finExt' }, { a: [1000, 3000], loc: 'finExt' }, { a: [-3000, 500], loc: 'finInt' }, { a: [-500, -4000], loc: 'finExt', flip: true }], 'wt-brick230'));
solidChecks('a Y with a curved wall (its strips are not checked for closing)', build([{ a: [4000, 0], bulge: -0.3 }, Y[1], Y[2]], 'wt-cavity'), 1500, true);
{
  // tapered so that the point stays inside each wall
  const lean = build([{ a: [4000, 0], typeId: 'wt-rcc450', xsec: 'tapered', taperExt: deg(5), taperInt: deg(5) }, { ...Y[1], xsec: 'tapered', taperExt: deg(2), taperInt: 0 }, Y[2]]);
  for (const z of [200, 1500, 2800]) solidChecks(`a Y of tapered walls, cut at ${z} mm`, lean, z);
  // a wall that leans right off the point (slanted 10 degrees: its top is 530 mm over), and tapered and
  // slanted walls together: the sides of their ends twist between the foot and the top, and each wall
  // at the point splits the side it shares with its neighbour along the same diagonal (they took one
  // each and left slivers between them, at every height)
  const off = build([{ ...Y[0], xsec: 'slanted', slant: deg(10) }, Y[1], Y[2]]);
  for (const z of [300, 1100, 2100, 2900]) solidChecks(`a Y with a wall slanted off the point, cut at ${z} mm`, off, z);
  const mixed = build([{ a: [4000, 0], typeId: 'wt-rcc450', xsec: 'tapered', taperExt: deg(5), taperInt: deg(5) }, { ...Y[1], xsec: 'tapered', taperExt: deg(2), taperInt: 0 }, { ...Y[2], xsec: 'slanted', slant: deg(10) }]);
  for (const z of [300, 1100, 2100, 2900]) solidChecks(`a Y of tapered walls and one slanted off the point, cut at ${z} mm`, mixed, z);
}

// ------------------------------------------------------------------ IFC
{
  const b = build(FOUR, 'wt-brick230');
  const text = exportIFC(b.doc, b.regen, {});
  // each wall's swept profile (in its own placement: the point is at its start or end) has a corner at the point
  const pts = new Map([...text.matchAll(/^#(\d+)=IFCCARTESIANPOINT\(\(([^)]*)\)\);/gm)].map((m) => [m[1], m[2].split(',').map(Number)]));
  const lines = new Map([...text.matchAll(/^#(\d+)=IFCPOLYLINE\(\(([^)]*)\)\);/gm)].map((m) => [m[1], m[2].split(',').map((r) => pts.get(r.trim().slice(1)))]));
  const profiles = [...text.matchAll(/^#\d+=IFCARBITRARYCLOSEDPROFILEDEF\([^,]*,[^,]*,#(\d+)\);/gm)].map((m) => lines.get(m[1])).filter(Boolean);
  const lengths = b.ids.map((id) => b.regen.get(id).L);
  const throughPoint = (pl) => pl.some((p) => p && p.length === 2 && lengths.some((L) => Math.hypot(p[0] - L, p[1]) < 0.01 || Math.hypot(p[0], p[1]) < 0.01));
  const footprints = [...text.matchAll(/IFCQUANTITYAREA\('GrossFootprintArea',\$,\$,([\d.E+-]+),\$\)/g)].map((m) => Number(m[1]));
  const covered = area(C.union(b.ids.flatMap((id) => shape(b.regen.get(id).poly)))) / 1e6;
  const sum = footprints.reduce((s, x) => s + x, 0);
  const walls = (text.match(/=IFCWALL\(/g) || []).length;
  let valid = true, said = '(validation skipped: IFC_PYTHON not set)';
  const PY = (await import('./support.mjs')).ifcPython();
  if (PY) {
    const { spawnSync } = await import('node:child_process');
    const fsx = await import('node:fs');
    const out = new URL('out/', import.meta.url);
    fsx.mkdirSync(out, { recursive: true });
    const file = new URL('geo16_wall_nodes.ifc', out);
    fsx.writeFileSync(file, text);
    const r = spawnSync(PY, ['-I', new URL('validate_ifc.py', import.meta.url).pathname, file.pathname], { encoding: 'utf8', timeout: 600000 });
    valid = r.status === 0;
    said = valid ? 'ifcopenshell validates it' : `ifcopenshell does not validate it:\n${`${r.stdout}${r.stderr}`.trim().split('\n').slice(-12).join('\n')}`;
  }
  ok(walls === 4 && profiles.length >= 4 && profiles.filter(throughPoint).length === 4 && Math.abs(sum - covered) < 1e-4 && valid,
    `four walls at uneven angles in IFC: ${profiles.filter(throughPoint).length} of ${walls} footprints run through the point, adding up to ${sum.toFixed(4)} m² (they cover ${covered.toFixed(4)} m² together); ${said}`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
