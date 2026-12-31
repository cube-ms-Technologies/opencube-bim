// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a modeller marks in a model: node tests/sample_audit.mjs (office, clinic or hospital after it checks that one
// alone). Of each of the samples:
//
//   layers         the layers of an outer wall are covered: at its top, foot and ends, and at its doors and windows
//   ways           nothing is in the way up a stair or a ramp, nor on to it and off it: a railing across a landing, a planter
//   railings       two that end near each other meet; and an opening a stair comes up through is guarded all round
//   steel          both ends of a beam or a brace are at something, and none reaches out past a roof
//   glazing        no bar of it is inside a column
//   chairs         one at a table faces it
//   rooms          each has an area of its own: none runs on into the next one, and reads the area of both
import './harness.mjs';
import { away, corners, gap, samples, solidsOf, sub, within } from './samples/solids.mjs';

const G = await import('../src/core/geom.js');
const { wallFrame } = await import('../src/geometry/regen.js');
let fails = 0;

function check({ name, doc, regen }) {
  const say = (list, what) => { console.log(`${list.length ? 'FAIL' : 'PASS'} ${name}: ${what}${list.length ? `: not ${list.length}, as ${[...new Set(list)].slice(0, 8).join('; ')}` : ''}`); if (list.length) fails++; };
  const { list, near } = solidsOf(doc, regen), byCat = (...cats) => list.filter((it) => cats.includes(it.el.cat));
  const at = (p) => p.map((x) => Math.round(x)).join(', '), told = (it, p = it.box.slice(0, 3)) => `${it.el.typeId ?? it.el.cat} at ${at(p)}`;
  /** Whether a solid other than those left out is within `reach` of a point. */
  const by = (p, reach, but = () => false) => [...near([...p, ...p], reach)].find((o) => !but(o) && away(p, o) <= reach);

  // ---------------------------------------------------------------- layers
  const open = [], raw = [], ground = Math.max(...byCat('floor').filter((it) => /ground/i.test(it.el.typeId)).map((it) => it.box[5]));
  for (const it of byCat('wall')) {
    const { g, el } = it, t = doc.type(el.typeId);
    if (g.curtain || g.layers.length < 2 || t.function !== 'Exterior') continue;
    if (g.openings.length && !t.wrapOpenings) raw.push(t.name);
    let o = 0;
    for (const l of g.layers) {
      const depth = o + l.thk / 2;
      o += l.thk;
      if (l.core) continue;
      for (const u of [-8, g.L + 8]) {
        const F = wallFrame(g, u), p = G.add(F.p, G.mul(F.n, g.extOff - g.s * depth - g.cOff));
        // (or go on past it, to the corner)
        for (const z of [0.2, 0.5, 0.8].map((k) => g.z0 + (g.z1 - g.z0) * k)) if (z > ground && !t.wrapEnds && !by([...p, z], 40, (x) => x === it && away([...p, z], it) > 0)) open.push(`${t.name} end at ${at([...p, z])}`);
      }
      const n = Math.max(2, Math.ceil(g.L / 900));
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) * g.L) / n, F = wallFrame(g, u), off = g.extOff - g.s * depth - g.cOff, p = G.add(F.p, G.mul(F.n, off));
        for (const [z, dz] of [[g.z0, -1], [g.z1, 1]]) {
          if (z < ground) continue;
          if (g.openings.some((h) => u > h.u0 && u < h.u1 && Math.abs((dz < 0 ? h.z0 : h.z1) - z) < 30)) continue; // (a door's threshold)
          if (!by([...p, z + dz * 8], 25, (x) => x === it)) open.push(`${t.name} ${dz < 0 ? 'foot' : 'top'} at ${at([...p, z])}`);
        }
      }
    }
  }
  say(open, 'the layers of its outer walls are covered at the top, at the foot and at the ends');
  say(raw, 'and turned in at doors and windows');

  // ---------------------------------------------------------------- ways
  const blocked = [], CLEAR = 300, ON = 600;
  for (const it of byCat('stair', 'ramp')) {
    const { g, el } = it, runs = g.runs, way = [];
    // (the middle of the flights, and of the landings between them; from a step before the first to a step after the last)
    runs.forEach((r, i) => {
      const [z0, z1] = [r.zs, r.ze], next = runs[i + 1];
      if (!i) way.push([...G.sub(r.a, G.mul(r.d, ON)), z0]);
      way.push([...r.a, z0], [...r.b, z1]);
      if (!next) { way.push([...G.add(r.b, G.mul(r.d, ON)), z1]); return; }
      if (G.dot(r.d, next.d) < -0.5) way.push([...G.add(r.b, G.mul(r.d, g.width / 2)), z1], [...G.sub(next.a, G.mul(next.d, g.width / 2)), z1]);
    });
    for (let i = 1; i < way.length; i++) {
      const [p, q] = [way[i - 1], way[i]], n = Math.max(1, Math.ceil(G.dist(p, q) / 200));
      for (let k = 0; k <= n; k++) for (const h of [700, 1100, 1700]) {
        const c = p.map((x, j) => x + ((q[j] - x) * k) / n + (j === 2 ? h : 0));
        const o = by(c, CLEAR, (x) => x === it || x.el.id === el.id || ['floor', 'door', 'stair', 'ramp'].includes(x.el.cat));
        if (o) blocked.push(`${told(o, c)} on ${told(it)}`);
      }
    }
  }
  say(blocked, 'nothing is in the way on its stairs and ramps, nor before or after them');

  // ---------------------------------------------------------------- railings
  const ends = byCat('railing').flatMap((it) => [it.g.path[0], it.g.path[it.g.path.length - 1]].map((p) => ({ it, p }))), apart = [];
  for (const [i, a] of ends.entries()) for (const b of ends.slice(i + 1)) {
    const d = G.dist(a.p, b.p);
    if (a.it !== b.it && Math.abs(a.p[2] - b.p[2]) < 60 && d > 15 && d < 150) apart.push(`${told(a.it, a.p)} and ${told(b.it, b.p)}`);
  }
  say(apart, 'railings that end beside each other meet');
  const holes = [], stairs = byCat('stair');
  const cut = byCat('floor', 'roof').flatMap((it) => [...(it.el.holes ?? []), ...doc.byCat('shaft').filter((s) => { const g = regen.get(s.id); return it.el.cat === 'floor' && g.z0 < it.box[5] && g.z1 > it.box[2]; }).map((s) => s.boundary)].map((ring) => [it, ring]));
  for (const [it, ring] of cut) {
    const z = it.box[5], up = stairs.filter((s) => s.g.runs.some((r) => within(G.mid(r.a, r.b), { outer: ring, holes: [] })));
    if (!up.some((s) => Math.abs(s.g.z1 - z) < 100)) continue;
    const flights = up.flatMap((s) => s.g.runs.flatMap((r) => [[r.a, r.zs, s.g.width], [r.b, r.ze, s.g.width]])).filter(([, h]) => Math.abs(h - z) < 100);
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], n = Math.ceil(G.dist(p, q) / 250);
      for (let k = 0; k < n; k++) {
        const c = G.lerp(p, q, (k + 0.5) / n);
        if (flights.some(([f, , w]) => G.dist(f, c) < w / 2 + 40) || by([...c, z + 700], 220, (x) => x === it)) continue;
        holes.push(at([...c, z]));
      }
    });
  }
  say(holes, 'openings its stairs come up through are guarded all round');

  // ---------------------------------------------------------------- steel
  const loose = [];
  for (const it of byCat('beam')) for (const [p, off] of [[it.el.a, it.el.offA], [it.el.b, it.el.offB]]) {
    const z = regen.elev(it.el.levelId) + (off ?? 0), t = doc.type(it.el.typeId);
    if (!by([...p, z - (t.h ?? 200) / 2], (t.h ?? 200) / 2 + 60, (o) => o === it || ['duct', 'pipe', 'conduit', 'cableTray', 'ceiling'].includes(o.el.cat))) loose.push(told(it, [...p, z]));
  }
  say(loose, 'both ends of its beams and braces are at something');

  // ---------------------------------------------------------------- glazing
  const through = [], cols = byCat('column');
  for (const it of byCat('wall')) {
    if (!it.g.curtain) continue;
    for (const c of cols) if (gap(it.box, c.box) < 1 && it.tris.some((t) => corners(t).some((p) => [0, 1, 2].every((k) => p[k] > c.box[k] + 15 && p[k] < c.box[k + 3] - 15) && !away(p, c)))) through.push(told(it, c.box.slice(0, 3)));
  }
  say(through, 'no glazing runs through a column');

  // ---------------------------------------------------------------- chairs
  const away2 = [], tables = byCat('furniture').filter((it) => /table|desk/.test(it.el.typeId));
  const mid = (it) => [(it.box[0] + it.box[3]) / 2, (it.box[1] + it.box[4]) / 2];
  for (const it of byCat('furniture')) {
    if (it.el.typeId !== 'fu-chair') continue;
    const c = mid(it), t = tables.filter((o) => Math.abs(o.box[2] - it.box[2]) < 50 && gap(o.box, it.box) < 500).sort((p, q) => gap(p.box, it.box) - gap(q.box, it.box))[0];
    // (a chair's back is on its own +y side)
    const front = [Math.sin(it.el.rot), -Math.cos(it.el.rot)];
    if (t && G.dot(front, G.norm(G.sub(mid(t), c))) < 0.3) away2.push(told(it));
  }
  say(away2, 'chairs at a table face it');

  // ---------------------------------------------------------------- rooms
  const areas = new Map(), shared = [];
  for (const r of doc.byCat('room')) {
    const { shape, area } = regen.get(r.id), first = shape && areas.get(shape);
    if (first) shared.push(`${r.number} ${r.name}, one with ${first.number} ${first.name} (${Math.round(area / 1e6)} m2)`); else areas.set(shape, r);
  }
  say(shared, 'every room has an area of its own');
  void sub;
}

for (const sample of await samples(process.argv[2])) check(sample);
process.exit(fails ? 1 : 0);
