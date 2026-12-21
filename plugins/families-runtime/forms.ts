// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Sketched forms (Extrusion, Blend, Revolve and Sweep) as closed triangle meshes in an
// object's local frame. A form is sketched on a working plane: wp = { o, u, v, n } (origin and unit
// axes in the object frame; sketch points are (s, t) on the plane, n is the plane's normal, the
// direction extrusions and blends go). Meshes come out wound outward (orientSoup), so void forms
// can cut them (csg.js).
import { triangulate } from '../../src/geometry/solids.js';
import { orientSoup } from '../../src/geometry/csg.js';
import { MOST_CROSSINGS, MOST_OUTLINE_POINTS, MOST_RING_POINTS, MOST_RINGS, crossings, tidyRing, tidyRings } from '../../src/core/geom.js';
import type { Frame, Vec3Like } from '../../src/core/vec3.js';
import type { Soup, Vec2, Vec3 } from '../../src/plugin/geometry.js';

/** Outer loops, each with the loops directly inside it as its holes. */
export interface NestedLoop { outer: Vec2[]; holes: Vec2[][] }
/** A sweep's profile as its kind and sizes: a rectangle w x h, or a circle of diameter d, sitting on the path or centred on it. */
export interface ProfileSpec { kind?: string; w?: number; h?: number; d?: number; just?: string }

export const LEVEL_WP: Frame = { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] };

const add3 = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a: Vec3): Vec3 => { const L = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / L, a[1] / L, a[2] / L]; };

// Point on the working plane at (s, t), w along its normal.
export function wpPoint(F: { readonly o: Vec3Like; readonly u: Vec3Like; readonly v: Vec3Like; readonly n: Vec3Like }, s: number, t: number, w = 0): Vec3 {
  return [F.o[0] + F.u[0] * s + F.v[0] * t + F.n[0] * w, F.o[1] + F.u[1] * s + F.v[1] * t + F.n[1] * w, F.o[2] + F.u[2] * s + F.v[2] * t + F.n[2] * w];
}
const wpDir = (F: Frame, s: number, t: number): Vec3 => [F.u[0] * s + F.v[0] * t, F.u[1] * s + F.v[1] * t, F.u[2] * s + F.v[2] * t];

export function area2(pts: readonly Vec2[]) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}
const ccw = (pts: Vec2[]) => (area2(pts) < 0 ? [...pts].reverse() : pts);
const cw = (pts: Vec2[]) => (area2(pts) > 0 ? [...pts].reverse() : pts);

function inside(p: Vec2, poly: Vec2[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

// A sketch a file gives is held to what can be worked out at once (src/core/geom.js): at most
// MOST_RINGS loops of at most MOST_RING_POINTS points each and MOST_OUTLINE_POINTS in all. The work on a
// form is bounded by these counts, and by its faces (MOST_SIDES), not by the clock, so that the same form is
// made or refused alike on any machine, however busy.
function checkLoops(loops: readonly (readonly Vec2[])[]) {
  if (loops.length > MOST_RINGS) throw new Error(`The sketch has ${loops.length} loops, more than the ${MOST_RINGS} it may have`);
  for (const l of loops) {
    if (l.length > MOST_RING_POINTS) throw new Error(`A loop of the sketch has ${l.length} points, more than the ${MOST_RING_POINTS} it may have`);
  }
  const all = loops.reduce((t, l) => t + l.length, 0);
  if (all > MOST_OUTLINE_POINTS) {
    const say = (n: number) => n.toLocaleString('en');
    throw new Error(`The sketch's loops have ${say(all)} points in all, more than the ${say(MOST_OUTLINE_POINTS)} they may have`);
  }
}
// (and the faces, triangles, a form makes, counted before any is made: its sides round its loops, `steps`
// of them for each edge of a loop, and its `caps` ends, about a triangle for each point of the loops. A
// form of this many is made, wound and checked in a second or two on an ordinary machine.)
export const MOST_SIDES = 100000;
const sides = (groups: NestedLoop[], steps: number, caps: number) => {
  const points = groups.reduce((s, g) => s + g.outer.length + g.holes.reduce((t, h) => t + h.length, 0), 0);
  const n = steps * points + caps * points;
  const say = (x: number) => x.toLocaleString('en');
  if (n > MOST_SIDES) throw new Error(`The form would have ${say(n)} faces, more than the ${say(MOST_SIDES)} it may have`);
};
// (crossings past MOST_CROSSINGS, or past MOST_EDGE_PAIRS pairs of edges to try, src/core/geom.js)
const crossed = `The sketch's loops cross one another more than the ${MOST_CROSSINGS.toLocaleString('en')} times they may, or are too bunched to work out`;
/**
 * An older object's extrusion profile (its `profile`, not `loops`), held to a sketch's counts before it is made:
 * one loop of at most MOST_RING_POINTS points, crossing itself at most MOST_CROSSINGS times, with an
 * extrusion's faces at most MOST_SIDES. Throws, saying why, where it is not.
 */
export function checkProfile(prof: Vec2[]) {
  checkLoops([prof]);
  sides([{ outer: prof, holes: [] }], 2, 2);
  if (crossings([tidyRing(prof)], MOST_CROSSINGS) > MOST_CROSSINGS) throw new Error(crossed);
}

/** The most faces the forms of one object may have in all: past it, its other forms are not made. */
export const MOST_OBJECT_SIDES = 200000;

// Closed loops -> outer loops with the loops directly inside them as holes (even nesting levels
// are solids again). Each loop is taken as tidyRing leaves it (no repeated points, none where it turns
// back, once round), and a loop that repeats another is left out.
export function nestLoops(loops: Vec2[][]): NestedLoop[] {
  checkLoops(loops);
  const tidy = tidyRings(loops);
  // (loops whose edges cross one another more often than an outline's may are not triangulated: the
  // triangulator cannot be stopped once started)
  if (crossings(tidy, MOST_CROSSINGS) > MOST_CROSSINGS) throw new Error(crossed);
  const L = tidy.filter((l) => Math.abs(area2(l)) > 1e-3).map((pts) => ({ pts, a: Math.abs(area2(pts)) })).sort((x, y) => y.a - x.a);
  const depth = L.map((l, i) => L.slice(0, i).filter((o) => inside(l.pts[0], o.pts)).length);
  const out: NestedLoop[] = [];
  L.forEach((l, i) => {
    if (depth[i] % 2) return;
    const holes = L.filter((h, j) => j > i && depth[j] === depth[i] + 1 && inside(h.pts[0], l.pts)).map((h) => h.pts);
    out.push({ outer: ccw(l.pts), holes: holes.map(cw) });
  });
  return out;
}

// (a loop with its holes triangulated once, and its triangles put at each end `maps` places them)
function capTris(outer: Vec2[], holes: Vec2[][], maps: ((p: Vec2) => Vec3)[], pos: Soup) {
  const { pts, tris } = triangulate(outer, holes);
  for (const map of maps) {
    const P = pts.map(map);
    for (const [a, b, c] of tris) pos.push(...P[a], ...P[b], ...P[c]);
  }
}

const quad = (pos: Soup, a: Vec3, b: Vec3, c: Vec3, d: Vec3) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); };

// Drop triangles with two corners on the same spot (revolve profiles touching the axis).
function clean(pos: Soup): Soup {
  const out: Soup = [];
  for (let i = 0; i + 8 < pos.length; i += 9) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const ux = pos[i + 3] - x, uy = pos[i + 4] - y, uz = pos[i + 5] - z, vx = pos[i + 6] - x, vy = pos[i + 7] - y, vz = pos[i + 8] - z;
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-6) continue;
    for (let k = i; k < i + 9; k++) out.push(pos[k]);
  }
  return out;
}

// ---------------------------------------------------------------- extrusion
export function extrusionMesh(loops: Vec2[][], from: number, to: number, F = LEVEL_WP): Soup {
  if (Math.abs(to - from) < 1e-6) throw new Error('Extrusion start and end are equal');
  const groups = nestLoops(loops);
  if (!groups.length) throw new Error('The sketch needs a closed loop enclosing an area');
  sides(groups, 2, 2);
  const pos: Soup = [];
  for (const g of groups) {
    capTris(g.outer, g.holes, [from, to].map((w) => (p: Vec2) => wpPoint(F, p[0], p[1], w)), pos);
    for (const ring of [g.outer, ...g.holes]) {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        quad(pos, wpPoint(F, p[0], p[1], from), wpPoint(F, q[0], q[1], from), wpPoint(F, q[0], q[1], to), wpPoint(F, p[0], p[1], to));
      }
    }
  }
  return orientSoup(clean(pos));
}

// ---------------------------------------------------------------- blend
// Base and top loops, each one closed loop, matched by arc length from their nearest corners: every
// corner of either loop is kept, the other loop gets a point at the same fraction of its length.
function cumulative(loop: Vec2[]) {
  const d = [0];
  for (let i = 0; i < loop.length; i++) { const p = loop[i], q = loop[(i + 1) % loop.length]; d.push(d[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  return d;
}
// (the points at fractions `fs` of the way round, in order: each found on from where the one before was)
function pointsAt(loop: Vec2[], cum: number[], fs: number[]): Vec2[] {
  const L = cum[cum.length - 1];
  let i = 0;
  return fs.map((f) => {
    const x = f * L;
    while (i < loop.length && !(x <= cum[i + 1] + 1e-9)) i++;
    if (i >= loop.length) return loop[0];
    const p = loop[i], q = loop[(i + 1) % loop.length];
    const t = cum[i + 1] - cum[i] > 1e-9 ? (x - cum[i]) / (cum[i + 1] - cum[i]) : 0;
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  });
}
export function matchLoops(base: Vec2[], top: Vec2[]) {
  const B = ccw(base);
  let T = ccw(top);
  let k = 0, best = Infinity;
  T.forEach((p, i) => { const d = Math.hypot(p[0] - B[0][0], p[1] - B[0][1]); if (d < best) { best = d; k = i; } });
  T = [...T.slice(k), ...T.slice(0, k)];
  const cb = cumulative(B), ct = cumulative(T);
  const fs = new Set<number>();
  B.forEach((_, i) => { fs.add(Math.round((cb[i] / cb[cb.length - 1]) * 1e6) / 1e6); });
  T.forEach((_, i) => { fs.add(Math.round((ct[i] / ct[ct.length - 1]) * 1e6) / 1e6); });
  const F = [...fs].filter((f) => f < 1).sort((a, b) => a - b);
  return { base: pointsAt(B, cb, F), top: pointsAt(T, ct, F) };
}

export function blendMesh(base: Vec2[], top: Vec2[], from: number, to: number, F = LEVEL_WP): Soup {
  checkLoops([base || [], top || []]);
  base = base && tidyRing(base); top = top && tidyRing(top);
  if (!(base?.length >= 3) || !(top?.length >= 3)) throw new Error('A blend needs a base loop and a top loop');
  if (Math.abs(area2(base)) < 1e-3 || Math.abs(area2(top)) < 1e-3) throw new Error('The blend loops must enclose an area');
  if (Math.abs(to - from) < 1e-6) throw new Error('The blend ends are equal');
  // (a side for each corner of either loop, and each loop's end)
  sides([{ outer: base, holes: [] }, { outer: top, holes: [] }], 2, 1);
  if (crossings([base], MOST_CROSSINGS) > MOST_CROSSINGS || crossings([top], MOST_CROSSINGS) > MOST_CROSSINGS) throw new Error(crossed);
  const m = matchLoops(base, top);
  const pos: Soup = [];
  capTris(ccw(base), [], [(p) => wpPoint(F, p[0], p[1], from)], pos);
  capTris(ccw(top), [], [(p) => wpPoint(F, p[0], p[1], to)], pos);
  const n = m.base.length;
  for (let i = 0; i < n; i++) {
    const a = m.base[i], b = m.base[(i + 1) % n], c = m.top[(i + 1) % n], d = m.top[i];
    quad(pos, wpPoint(F, a[0], a[1], from), wpPoint(F, b[0], b[1], from), wpPoint(F, c[0], c[1], to), wpPoint(F, d[0], d[1], to));
  }
  return orientSoup(clean(pos));
}

// ---------------------------------------------------------------- revolve
// Loops turned about an axis line in the sketch plane, from angle a0 to a1 (degrees).
export function revolveMesh(loops: Vec2[][], axis: Vec2[] | null | undefined, a0: number, a1: number, F = LEVEL_WP, segs = 48): Soup {
  const [A, B] = axis || [];
  if (!A || !B || Math.hypot(B[0] - A[0], B[1] - A[1]) < 1e-6) throw new Error('A revolve needs an axis line');
  const groups = nestLoops(loops);
  if (!groups.length) throw new Error('The sketch needs a closed loop enclosing an area');
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const D = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
  const hr = (p: Vec2) => { const q = [p[0] - A[0], p[1] - A[1]]; return [q[0] * D[0] + q[1] * D[1], D[0] * q[1] - D[1] * q[0]]; };
  let side = 0;
  for (const g of groups) for (const ring of [g.outer, ...g.holes]) for (const p of ring) {
    const r = hr(p)[1];
    if (Math.abs(r) < 1e-3) continue;
    if (side && Math.sign(r) !== side) throw new Error('The profile must lie on one side of the axis');
    side = Math.sign(r);
  }
  if (!side) throw new Error('The profile lies on the axis');
  const sweepDeg = a1 - a0;
  if (Math.abs(sweepDeg) < 1e-6) throw new Error('The revolve start and end angles are equal');
  const full = Math.abs(sweepDeg) >= 360 - 1e-6;
  const n = Math.max(3, Math.ceil((segs * Math.min(Math.abs(sweepDeg), 360)) / 360));
  const A3 = wpPoint(F, A[0], A[1]), D3 = norm3(wpDir(F, D[0], D[1]));
  const E1 = norm3(wpDir(F, -D[1] * side, D[0] * side));
  const E2 = cross3(D3, E1);
  const at = (p: Vec2, deg: number) => {
    const [h, r0] = hr(p);
    const r = Math.abs(r0), th = (deg * Math.PI) / 180;
    return add3(add3(A3, mul3(D3, h)), add3(mul3(E1, r * Math.cos(th)), mul3(E2, r * Math.sin(th))));
  };
  sides(groups, 2 * n, full ? 0 : 2);
  const angles = Array.from({ length: n + 1 }, (_, i) => a0 + (sweepDeg * i) / n);
  const pos: Soup = [];
  for (const g of groups) {
    for (const ring of [g.outer, ...g.holes]) {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        for (let k = 0; k < n; k++) quad(pos, at(p, angles[k]), at(q, angles[k]), at(q, angles[k + 1]), at(p, angles[k + 1]));
      }
    }
    if (!full) capTris(g.outer, g.holes, [a0, a1].map((deg) => (p: Vec2) => at(p, deg)), pos);
  }
  return orientSoup(clean(pos));
}

// ---------------------------------------------------------------- sweep
// A profile (x across the path, to its right; y along the working plane's normal) carried along a
// path in the working plane, mitred at the path's corners.
/** A sweep's profile from its spec: { kind: 'rect' (w x h) | 'circle' (d), just: 'bottom' (sitting on the path) | 'center' }. */
export function profileLoops(sp: ProfileSpec = {}): Vec2[][] {
  if (sp.kind === 'circle') {
    const r = (sp.d || 100) / 2, cy = sp.just === 'center' ? 0 : r;
    return [Array.from({ length: 24 }, (_, i) => [r * Math.cos((i / 24) * Math.PI * 2), cy + r * Math.sin((i / 24) * Math.PI * 2)])];
  }
  const w = sp.w || 100, hh = sp.h || 100, y0 = sp.just === 'center' ? -hh / 2 : 0;
  return [[[-w / 2, y0], [w / 2, y0], [w / 2, y0 + hh], [-w / 2, y0 + hh]]];
}

export function sweepMesh(path: Vec2[] | null | undefined, closed: boolean, profile: Vec2[][] | null | undefined, F = LEVEL_WP): Soup {
  const P = (path || []).filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-6);
  if (closed && P.length > 2 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 1e-6) P.pop();
  if (P.length < 2) throw new Error('A sweep needs a path of at least one line');
  if (P.length > MOST_RING_POINTS) throw new Error(`The sweep's path has ${P.length} points, more than the ${MOST_RING_POINTS} it may have`);
  const groups = nestLoops(profile || []);
  if (!groups.length) throw new Error('The sweep needs a closed profile');
  const segN = closed ? P.length : P.length - 1;
  const right = (i: number): Vec2 => { const a = P[i], b = P[(i + 1) % P.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]; };
  const miter = (i: number): Vec2 => {
    let r0: Vec2, r1: Vec2;
    if (closed) { r0 = right((i - 1 + P.length) % P.length); r1 = right(i % P.length); }
    else { r0 = right(Math.max(0, Math.min(segN - 1, i - 1))); r1 = right(Math.min(segN - 1, i)); }
    const m = [r0[0] + r1[0], r0[1] + r1[1]];
    const L = Math.hypot(m[0], m[1]);
    if (L < 1e-6) return r1;
    const u = [m[0] / L, m[1] / L];
    const k = 1 / Math.max(0.2, u[0] * r1[0] + u[1] * r1[1]);
    return [u[0] * k, u[1] * k];
  };
  sides(groups, 2 * segN, closed ? 0 : 2);
  const stations = [...P.keys()].map((i) => ({ p: P[i], m: miter(i) }));
  if (closed) stations.push(stations[0]);
  const at = (st: { p: Vec2; m: Vec2 }, q: Vec2) => wpPoint(F, st.p[0] + st.m[0] * q[0], st.p[1] + st.m[1] * q[0], q[1]);
  const pos: Soup = [];
  for (const g of groups) {
    for (const ring of [g.outer, ...g.holes]) {
      for (let s = 0; s + 1 < stations.length; s++) {
        for (let i = 0; i < ring.length; i++) {
          const p = ring[i], q = ring[(i + 1) % ring.length];
          quad(pos, at(stations[s], p), at(stations[s], q), at(stations[s + 1], q), at(stations[s + 1], p));
        }
      }
    }
    if (!closed) capTris(g.outer, g.holes, [stations[0], stations[stations.length - 1]].map((st) => (q: Vec2) => at(st, q)), pos);
  }
  return orientSoup(clean(pos));
}

// Outline of a mesh seen along an axis, as its points' convex hull (the Object Editor's panes).
// a, b: the coordinates kept (0 = x, 1 = y, 2 = z).
export function hullXY(pos: Soup, a = 0, b = 1): Vec2[] {
  // (of the points on one line across, only the two ends can be on the hull)
  const ends = new Map<number, [number, number]>();
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i + a], y = pos[i + b], e = ends.get(x);
    if (!e) ends.set(x, [y, y]); else if (y < e[0]) e[0] = y; else if (y > e[1]) e[1] = y;
  }
  const pts = [...ends].flatMap(([x, [lo, hi]]): Vec2[] => (lo === hi ? [[x, lo]] : [[x, lo], [x, hi]]));
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const crossO = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec2[] = [], upper: Vec2[] = [];
  for (const p of pts) { while (lower.length >= 2 && crossO(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && crossO(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
