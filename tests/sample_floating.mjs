// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Nothing floats in the sample office, clinic and hospital: node tests/sample_floating.mjs
// (office, clinic or hospital after it checks that one alone). In a room someone walks through, an outlet in the middle
// of the floor or a pipe that ends in the air reads as a mistake in the model. Of each:
//
//   on something   what is fixed to a wall touches one (or a column), and is not sunk into it; what is in a ceiling
//                  touches one, a slab, or the duct or conduit it hangs from; what stands touches a floor, a roof or a
//                  plinth, or is over a ceiling
//   no loose ends  each end of a duct, pipe, tray or conduit joins another or a connector, or meets something solid
//   out of sight   under a ceiling a run goes inside or along a wall or a column, or up from the equipment it serves
//   clear          no two things in a ceiling are in one place, and nothing on a wall is behind furniture, a door or a
//                  window
//   held up        everything can be followed, by what touches what, down to the ground
import './harness.mjs';

const { Regen } = await import('../src/geometry/regen.js');
const { partsFor } = await import('../src/geometry/solids.js');
const { RUN_CATS } = await import('../plugins/mep-core/catalog.js');

let fails = 0;
const who = { clientId: 'floating', user: 'Sample Test' };
const RUN = new Set(RUN_CATS);
/** What each class of thing may be on. */
const ON = {
  elecFixture: ['wall', 'column', 'floor'], plumbFixture: ['wall', 'column'], lightFixture: ['ceiling', 'floor', 'roof', 'beam', 'wall', 'conduit'],
  airTerminal: ['ceiling', 'floor', 'roof', 'wall', 'duct'], sprinkler: ['ceiling', 'floor', 'roof'],
  mechEquip: ['floor', 'roof', 'footing', 'wall'], elecEquip: ['floor', 'roof', 'footing', 'wall'], furniture: ['floor', 'roof', 'wall'],
};
const CEILING = new Set(['airTerminal', 'lightFixture', 'sprinkler']), HUNG = new Set(['elecFixture', 'plumbFixture']);
/** As near as counts as touching (mm), and how near a run's end is to what it ends at; how far past its last branch a duct is closed. */
const TOUCH = 12, END = 60, CAP = 600;

// ---------------------------------------------------------------- distances between triangles
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (x) => Math.max(0, Math.min(1, x));
const corners = (t) => [[t[0], t[1], t[2]], [t[3], t[4], t[5]], [t[6], t[7], t[8]]];
/** The gap between two boxes [x0, y0, z0, x1, y1, z1]; 0 where they meet. */
const gap = (a, b) => Math.hypot(...[0, 1, 2].map((k) => Math.max(a[k] - b[k + 3], b[k] - a[k + 3], 0)));
function between(p1, q1, p2, q2) { // two edges
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r), c = dot(d1, r), b = dot(d1, d2), den = a * e - b * b;
  if (a < 1e-9 || e < 1e-9) return Infinity; // (no edge: the others of its triangle do)
  let s = den > 1e-9 ? unit((b * f - c * e) / den) : 0, t = (b * s + f) / e;
  if (t < 0 || t > 1) { t = unit(t); s = unit((b * t - c) / a); }
  return Math.hypot(...[0, 1, 2].map((k) => p1[k] + d1[k] * s - p2[k] - d2[k] * t));
}
function over(p, [a, b, c]) { // a point over a triangle's face; anywhere else the edges are nearer
  const u = sub(b, a), v = sub(c, a), n = cross(u, v), nn = dot(n, n), w = sub(p, a);
  if (nn < 1e-9) return Infinity;
  const g = dot(cross(u, w), n), h = dot(cross(w, v), n);
  return g >= 0 && h >= 0 && g + h <= nn ? Math.abs(dot(w, n)) / Math.sqrt(nn) : Infinity;
}
function crosses(p, q, T) {
  const n = cross(sub(T[1], T[0]), sub(T[2], T[0])), u = dot(sub(p, T[0]), n), v = dot(sub(q, T[0]), n);
  if (u * v > 0 || Math.abs(u - v) < 1e-9) return false;
  const t = u / (u - v);
  return over([0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * t), T) < 1;
}
/** Whether two solids are within `near` of each other. */
function touch(A, B, near) {
  for (const [i, t] of A.tris.entries()) {
    if (gap(A.boxes[i], B.box) > near) continue;
    const P = corners(t);
    for (const [j, u] of B.tris.entries()) {
      if (gap(A.boxes[i], B.boxes[j]) > near) continue;
      const Q = corners(u);
      for (let k = 0; k < 3; k++) {
        if (over(P[k], Q) <= near || over(Q[k], P) <= near || crosses(P[k], P[(k + 1) % 3], Q) || crosses(Q[k], Q[(k + 1) % 3], P)) return true;
        for (let m = 0; m < 3; m++) if (between(P[k], P[(k + 1) % 3], Q[m], Q[(m + 1) % 3]) <= near) return true;
      }
    }
  }
  return false;
}
/** How far a point is from a solid; 0 inside it. */
function away(p, A) {
  let best = Infinity, hits = 0;
  for (const t of A.tris) {
    const T = corners(t);
    best = Math.min(best, over(p, T));
    for (let k = 0; k < 3; k++) {
      const a = T[k], d = sub(T[(k + 1) % 3], a), s = unit(dot(sub(p, a), d) / (dot(d, d) || 1));
      best = Math.min(best, Math.hypot(...sub(p, a.map((x, i) => x + d[i] * s))));
    }
    if (crosses([p[0] + 0.137, p[1] + 0.071, p[2]], [p[0] + 0.137 + 9.1e4, p[1] + 0.071 + 2.3e4, p[2] + 1.7e4], T)) hits++;
  }
  return hits % 2 ? 0 : best;
}

// ---------------------------------------------------------------- the solids of a project, and those near a box
const CELL = 3000;
const span = (b, k, near) => [Math.floor((b[k] - near) / CELL), Math.floor((b[k + 3] + near) / CELL)];
function* cellsOf(b, near = 0) {
  const [[x0, x1], [y0, y1], [z0, z1]] = [0, 1, 2].map((k) => span(b, k, near));
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) yield `${x},${y},${z}`;
}
function solidsOf(doc, regen) {
  const list = [], cells = new Map();
  const grow = (b, t) => { for (let i = 0; i < t.length; i++) { const k = i % 3; b[k] = Math.min(b[k], t[i]); b[k + 3] = Math.max(b[k + 3], t[i]); } return b; };
  const none = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const el of doc.elements()) {
    const g = regen.get(el.id), tris = g ? partsFor(el, g, 'medium').flatMap((p) => Array.from({ length: p.pos.length / 9 }, (_, i) => p.pos.slice(i * 9, i * 9 + 9))) : [];
    if (!tris.length) continue;
    const boxes = tris.map((t) => grow(none(), t)), item = { el, g, tris, boxes, box: boxes.reduce(grow, none()), touches: new Set() };
    list.push(item);
    for (const c of cellsOf(item.box)) { if (!cells.has(c)) cells.set(c, []); cells.get(c).push(item); }
  }
  const near = (b, reach) => { const out = new Set(); for (const c of cellsOf(b, reach)) for (const it of cells.get(c) ?? []) if (gap(b, it.box) <= reach) out.add(it); return out; };
  return { list, near };
}
const inside = ([x, y], ring) => ring.reduce((c, [ax, ay], i) => { const [bx, by] = ring[(i || ring.length) - 1]; return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !c : c; }, false);
const within = (p, shape) => inside(p, shape.outer) && !shape.holes.some((h) => inside(p, h));

function check(name, doc) {
  const say = (list, what) => { console.log(`${list.length ? 'FAIL' : 'PASS'} ${name}: ${what}${list.length ? `: not ${list.length}, as ${list.slice(0, 6).join('; ')}` : ''}`); if (list.length) fails++; };
  const regen = new Regen(doc), net = regen.shared('mep'), { list, near } = solidsOf(doc, regen), byId = new Map(list.map((it) => [it.el.id, it]));
  const told = (it) => `${it.el.typeId ?? it.el.cat} at ${it.box.slice(0, 3).map((x) => Math.round(x)).join(', ')}`;

  // what touches what: solids by their triangles, the runs of a network by its joints
  for (const A of list) for (const B of near(A.box, TOUCH)) {
    if (A.el.id >= B.el.id || (RUN.has(A.el.cat) && RUN.has(B.el.cat) && A.el.cat === B.el.cat)) continue;
    if (touch(A, B, TOUCH)) { A.touches.add(B); B.touches.add(A); }
  }
  const joined = new Set();
  for (const c of Object.values(net.clusters)) for (const node of c.nodes) {
    const ids = [...node.ends.map((e) => e.id), ...node.conns.map((q) => q.compId)];
    if (ids.length > 1) for (const e of node.ends) joined.add(`${e.id} ${e.which}`);
    for (const a of ids) for (const b of ids) if (a !== b) byId.get(a)?.touches.add(byId.get(b));
  }

  // ---------------------------------------------------------------- on something
  const ceilings = list.filter((it) => it.el.cat === 'ceiling'), rooms = doc.byCat('room').map((r) => regen.get(r.id)).filter((g) => g.shape);
  /** Whether a point is in a room, under its ceiling. */
  const underCeiling = (p) => rooms.some((r) => p[2] > r.z0 + 20 && p[2] < r.z1 && within(p, r.shape)
    && ceilings.some(({ box: b }) => b[2] < r.z1 && b[2] > p[2] + 20 && p[0] > b[0] && p[0] < b[3] && p[1] > b[1] && p[1] < b[4]));
  const aboveCeiling = ({ box: b }) => ceilings.some(({ box: c }) => c[5] < b[2] + 10 && b[2] - c[5] < 1500 && c[0] < b[0] && c[3] > b[3] && c[1] < b[1] && c[4] > b[4]);
  const mid = (b) => [0, 1, 2].map((k) => (b[k] + b[k + 3]) / 2);
  const things = list.filter((it) => ON[it.el.cat]);
  say(things.filter((it) => ![...it.touches].some((o) => ON[it.el.cat].includes(o.el.cat)) && !(it.el.cat === 'mechEquip' && aboveCeiling(it))).map(told),
    `each of its ${things.length} fixtures, lights, terminals and pieces of equipment and furniture is on a wall, a ceiling or a floor`);
  say(list.filter((it) => HUNG.has(it.el.cat) && [...it.touches].some((o) => o.el.cat === 'wall' && !away(mid(it.box), o))).map(told), 'and none is sunk into its wall');

  // ---------------------------------------------------------------- no loose ends
  const runs = list.filter((it) => RUN.has(it.el.cat)), loose = [];
  for (const it of runs) {
    const { P0, P1 } = it.g;
    for (const [which, p] of [['a', P0], ['b', P1]]) {
      if (joined.has(`${it.el.id} ${which}`) || isVent(it, p)) continue;
      const b = [...p, ...p];
      if (it.el.cat === 'duct' && joined.has(`${it.el.id} ${which === 'a' ? 'b' : 'a'}`) && Math.hypot(...sub(P1, P0)) <= CAP) continue;
      if (![...near(b, END)].some((o) => o !== it && o.el.cat !== it.el.cat && (o.el.cat === 'cableTray' ? gap(b, o.box) : away(p, o)) <= END)) loose.push(`${it.el.typeId} at ${p.map((x) => Math.round(x)).join(', ')}`);
    }
  }
  say(loose, `each of its ${runs.length} ducts, pipes, trays and conduits goes from one thing to another`);
  const beside = [];
  for (const c of Object.values(net.clusters)) for (const { p, ends, conns } of c.nodes) for (const { compId } of ends.length ? conns : []) {
    const to = byId.get(compId);
    if (!HUNG.has(to.el.cat) && away(p, to) > TOUCH) beside.push(`${told(to)} at ${p.map((x) => Math.round(x)).join(', ')}`);
  }
  say(beside, 'and what they serve is where they meet it, not beside them');

  // ---------------------------------------------------------------- out of sight
  const served = new Set(['mechEquip', 'elecEquip']), bare = [];
  for (const it of runs) {
    const { P0, P1 } = it.g, long = Math.hypot(...sub(P1, P0)), n = Math.max(2, Math.ceil(long / 250));
    if ([...it.touches].some((o) => served.has(o.el.cat))) continue;
    for (let i = 1; i < n; i++) {
      const p = P0.map((x, k) => x + ((P1[k] - x) * i) / n);
      if (!underCeiling(p)) continue;
      const reach = Math.max(it.g.w, it.g.h) / 2 + TOUCH;
      if (![...near([...p, ...p], reach)].some((o) => (o.el.cat === 'wall' || o.el.cat === 'column') && away(p, o) <= reach)) { bare.push(`${it.el.typeId} at ${p.map((x) => Math.round(x)).join(', ')}`); break; }
    }
  }
  say(bare, 'none of them hangs in the open under a ceiling');

  // ---------------------------------------------------------------- clear of each other
  const share = (a, b, deep) => [0, 1, 2].every((k) => Math.min(a[k + 3], b[k + 3]) - Math.max(a[k], b[k]) > deep);
  const on = (it) => [...near(it.box, 0)].filter((o) => o !== it);
  say(things.filter((it) => CEILING.has(it.el.cat) && on(it).some((o) => CEILING.has(o.el.cat) && share(it.box, o.box, 1))).map(told), 'nothing in a ceiling is where something else is');
  // (a door's or a window's own box, as wide as its wall and a little more; furniture as it stands, a little nearer the wall)
  const wide = (b, by) => b.map((x, k) => (k % 3 === 2 ? x : k < 3 ? x - by : x + by));
  say(things.filter((it) => HUNG.has(it.el.cat) && [...near(it.box, 60)].some((o) => (['door', 'window'].includes(o.el.cat) && share(it.box, wide(o.box, 40), 5))
    || (o.el.cat === 'furniture' && share(it.box, wide(o.box, 40), 5)))).map(told), 'nothing on a wall is behind furniture, a door or a window');
  const stands = new Set(['furniture', 'elecEquip', 'mechEquip', 'plumbFixture']), hard = new Set(['wall', 'column', ...stands]);
  say(things.filter((it) => stands.has(it.el.cat) && on(it).some((o) => hard.has(o.el.cat) && share(it.box, o.box, 10) && touch(it, o, 0) && sunk(it, o))).map(told), 'and nothing stands in a wall, a column or something else');

  // ---------------------------------------------------------------- held up
  const held = new Set(list.filter((it) => it.el.cat === 'footing' || (it.el.cat === 'floor' && /ground|road|earth/i.test(`${it.el.typeId} ${doc.type(it.el.typeId)?.name}`)))), todo = [...held];
  while (todo.length) for (const o of todo.pop().touches) if (o && !held.has(o)) { held.add(o); todo.push(o); }
  say(list.filter((it) => !held.has(it) && !['parking', 'modeltext'].includes(it.el.cat)).map(told), `each of its ${list.length} parts is held up by another, down to the ground`);
}
/** Whether a pipe's end is a vent's, over a roof, or a drain's, out of the building. */
const isVent = (it, [, , z]) => it.el.system === 'sys-san' && (z === it.box[5] || z < -300);
/** Whether two solids are in one place, and do not only touch: some corner of one is well inside the other. */
const sunk = (A, B) => [[A, B], [B, A]].some(([p, q]) => p.tris.some((t) => corners(t).some((c) => [0, 1, 2].every((k) => c[k] > q.box[k] + 10 && c[k] < q.box[k + 3] - 10) && !away(c, q))));

const [only] = process.argv.slice(2);
if (!only || only === 'office') {
  const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
  check('the office', buildSampleProject(who));
}
const { buildClinic, buildHospital } = await import('../plugins/sample-healthcare/buildings.js');
if (!only || only === 'clinic') check('the clinic', buildClinic(who));
if (!only || only === 'hospital') check('the hospital', buildHospital(who));
process.exit(fails ? 1 : 0);
