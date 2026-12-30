// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Stairs that turn: what a railing follows round a landing, the treads its balusters stand on, and the sides of
// a stair of steel, which go on from one flight to the next. No rail crosses the way up.
// node tests/stair_landings.mjs
import './harness.mjs';

const G = await import('../src/core/geom.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { partsFor } = await import('../src/geometry/solids.js');
const { stairRailPath, stairFoot } = await import('../plugins/arch-stairs/geom.js');
const { railingLayout } = await import('../plugins/arch-railings/geom.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'landings', user: 'Tester' }), regen = new Regen(doc);
const [low, high] = doc.levels();
const add = (el) => { let made; doc.run('make', () => { made = doc.addEl(el); }); return made; };

// the ways a stair goes, each by the runs drawn, its flights 1200 wide and t deep in the tread; a U with a well, and one without
const SHAPES = {
  'an L to the left': (t) => [[[0, 0], [8 * t, 0]], [[8 * t + 600, 600], [8 * t + 600, 3000]]],
  'an L to the right': (t) => [[[0, 0], [8 * t, 0]], [[8 * t + 600, -600], [8 * t + 600, -3000]]],
  'a U to the left': (t) => [[[0, 0], [8 * t, 0]], [[8 * t, 1400], [0, 1400]]],
  'a U to the right': (t) => [[[0, 0], [8 * t, 0]], [[8 * t, -1200], [0, -1200]]],
  'a straight stair with a landing': (t) => [[[0, 0], [8 * t, 0]], [[8 * t + 1200, 0], [16 * t + 1200, 0]]],
  'three flights round a well': (t) => [[[0, 0], [4 * t, 0]], [[4 * t + 600, 600], [4 * t + 600, 600 + 4 * t]], [[4 * t, 1200 + 4 * t], [0, 1200 + 4 * t]]],
};
const stairOf = (typeId, runs) => add({ cat: 'stair', typeId, baseLevel: low.id, topLevel: high.id, width: 1200,
  runs: runs(doc.type(typeId).tread).map(([a, b]) => ({ a, b })) });
const INSET = 50, MM = 1.5;
// (a point over a flight: how far it is to the left of its middle, and along it)
const sideOf = (r, p) => G.dot(G.sub(p, r.a), r.nrm), along = (r, p) => G.dot(G.sub(p, r.a), r.d);

for (const typeId of ['st-rcc', 'st-steel']) {
  for (const [name, runs] of Object.entries(SHAPES)) {
    const stair = stairOf(typeId, runs);
    const g = regen.get(stair.id), what = `${typeId === 'st-rcc' ? 'concrete' : 'steel'}, ${name}`;
    const bad = [];
    for (const side of ['left', 'right']) {
      const path = stairRailPath(g, side, INSET), s = side === 'left' ? 1 : -1;
      // each point between two of the path's: on no flight nearer its middle than its side, and on a landing near its edge, or beside
      // the flights it joins
      path.slice(1).forEach((q, i) => {
        const p = path[i], n = Math.max(1, Math.ceil(G.dist(p, q) / 50));
        for (let k = 0; k <= n; k++) {
          const at = [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n];
          for (const r of g.runs) if (along(r, at) > MM && along(r, at) < r.len - MM && Math.abs(sideOf(r, at)) < g.width / 2 - INSET - MM) bad.push(`${side}: on a flight at ${at.map(Math.round)}`);
          for (const l of g.landings) {
            if (!G.pointInPoly(at, l.poly)) continue;
            const [r, t] = [g.runs[l.after], g.runs[l.after + 1]], edge = Math.min(...l.poly.map((a, j) => G.distToSeg(at, a, l.poly[(j + 1) % l.poly.length])));
            // (the way over a landing is the middle of the flight that arrives, gone on, and of the one that leaves, gone back)
            const inWay = [r, t].some((f) => Math.abs(sideOf(f, at)) < g.width / 2 - INSET - MM);
            if (inWay && edge > INSET + MM) bad.push(`${side}: across a landing at ${at.map(Math.round)}`);
          }
        }
        // (a rail that turns back on itself, or stands upright, is no rail)
        if (G.dist(p, q) < 1 && Math.abs(p[2] - q[2]) > g.R + 1) bad.push(`${side}: upright at ${p.map(Math.round)}`);
      });
      const first = g.runs[0], last = g.runs[g.runs.length - 1], end = path[path.length - 1];
      if (Math.abs(sideOf(first, path[0]) - s * (g.width / 2 - INSET)) > MM || Math.abs(sideOf(last, end) - s * (g.width / 2 - INSET)) > MM || Math.abs(end[2] - g.z1) > MM) bad.push(`${side}: not from the foot to the top`);
      // what the balusters stand on: a tread or a landing, no more than a riser under the line through the noses
      const rail = add({ cat: 'railing', typeId: 'rl-1050', hostId: stair.id, side }), L = railingLayout(regen.get(rail.id));
      const feet = L.balusters.map((b) => [stairFoot(g, [b.p[0], b.p[1], b.z1]), b.z0]);
      if (feet.some(([f, z]) => f === null || Math.abs(f - z) > 1)) bad.push(`${side}: ${feet.filter(([f, z]) => f === null || Math.abs(f - z) > 1).length} balusters are not on the stair`);
      if (partsFor(rail, regen.get(rail.id)).some((p) => p.pos.some((v) => !Number.isFinite(v)))) bad.push(`${side}: not a solid`);
    }
    ok(!bad.length, `${what}: its railings keep to its sides, and stand on it${bad.length ? `: ${bad.length}, as ${bad.slice(0, 3).join('; ')}` : ''}`);
  }
}

// ---------------------------------------------------------------- the sides of a stair of steel
/** The bodies a part is made of: its triangles, those that share a corner together, each as a box. */
function bodies(pos) {
  const up = new Map(), find = (k) => { let r = k; while (up.get(r) !== r) r = up.get(r); while (up.get(k) !== r) { const n = up.get(k); up.set(k, r); k = n; } return r; };
  const key = (i) => `${Math.round(pos[i] * 10)},${Math.round(pos[i + 1] * 10)},${Math.round(pos[i + 2] * 10)}`;
  for (let i = 0; i < pos.length; i += 3) if (!up.has(key(i))) up.set(key(i), key(i));
  for (let i = 0; i < pos.length; i += 9) for (const j of [i + 3, i + 6]) up.set(find(key(j)), find(key(i)));
  const out = new Map();
  for (let i = 0; i < pos.length; i += 3) {
    const r = find(key(i)), b = out.get(r) ?? out.set(r, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]).get(r);
    for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], pos[i + k]); b[k + 3] = Math.max(b[k + 3], pos[i + k]); }
  }
  return [...out.values()];
}
const met = (a, b) => [0, 1, 2].every((k) => a[k] <= b[k + 3] + MM && b[k] <= a[k + 3] + MM);
for (const [name, runs] of Object.entries(SHAPES)) {
  const stair = stairOf('st-steel', runs), g = regen.get(stair.id);
  const sides = bodies(partsFor(stair, g)[0].pos);
  // (each side is a line of plates from the floor to the top, each meeting the next; round a corner without a well both meet)
  const lines = [], left = new Set(sides.keys());
  while (left.size) {
    const line = [left.values().next().value];
    for (const i of line) { left.delete(i); for (const j of left) if (!line.includes(j) && met(sides[i], sides[j])) line.push(j); }
    lines.push(line.map((i) => sides[i]));
  }
  const whole = lines.filter((l) => Math.min(...l.map((b) => b[2])) < g.z0 + MM && Math.max(...l.map((b) => b[5])) > g.z1 - g.R);
  ok(whole.length === lines.length && lines.length <= 2 && Math.min(...sides.map((b) => b[2])) > g.z0 - MM, `steel, ${name}: its sides go from the floor to the top without a gap (${sides.length} plates in ${lines.length} lines), and not into the floor`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
