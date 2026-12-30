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
import { away, corners, gap, samples, solidsOf, sub, touch, within } from './samples/solids.mjs';

const { RUN_CATS } = await import('../plugins/mep-core/catalog.js');

let fails = 0;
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

function check({ name, doc, regen }) {
  const say = (list, what) => { console.log(`${list.length ? 'FAIL' : 'PASS'} ${name}: ${what}${list.length ? `: not ${list.length}, as ${list.slice(0, 6).join('; ')}` : ''}`); if (list.length) fails++; };
  const net = regen.shared('mep'), { list, near } = solidsOf(doc, regen), byId = new Map(list.map((it) => [it.el.id, it]));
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

for (const sample of await samples(process.argv[2])) check(sample);
process.exit(fails ? 1 : 0);
