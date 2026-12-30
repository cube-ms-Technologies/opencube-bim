// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The solids of a sample project and the distances between them, for the tests that look over the samples
// (tests/sample_floating.mjs, tests/sample_audit.mjs).
import '../harness.mjs';

const { Regen } = await import('../../src/geometry/regen.js');
const { partsFor } = await import('../../src/geometry/solids.js');

// ---------------------------------------------------------------- distances between triangles
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (x) => Math.max(0, Math.min(1, x));
export const corners = (t) => [[t[0], t[1], t[2]], [t[3], t[4], t[5]], [t[6], t[7], t[8]]];
/** The gap between two boxes [x0, y0, z0, x1, y1, z1]; 0 where they meet. */
export const gap = (a, b) => Math.hypot(...[0, 1, 2].map((k) => Math.max(a[k] - b[k + 3], b[k] - a[k + 3], 0)));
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
export function touch(A, B, near) {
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
export function away(p, A) {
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
export function solidsOf(doc, regen) {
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
export const inside = ([x, y], ring) => ring.reduce((c, [ax, ay], i) => { const [bx, by] = ring[(i || ring.length) - 1]; return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !c : c; }, false);
export const within = (p, shape) => inside(p, shape.outer) && !shape.holes.some((h) => inside(p, h));

const who = { clientId: 'sample-test', user: 'Sample Test' };
/** The sample projects by name, each with what makes it; one alone where it is named. */
export async function samples(only) {
  const { buildSampleProject } = await import('../../plugins/sample-project/sample.js');
  const { buildClinic, buildHospital } = await import('../../plugins/sample-healthcare/buildings.js');
  return Object.entries({ office: buildSampleProject, clinic: buildClinic, hospital: buildHospital }).filter(([k]) => !only || k === only)
    .map(([k, make]) => { const doc = make(who), regen = new Regen(doc); return { name: `the ${k}`, doc, regen }; });
}
