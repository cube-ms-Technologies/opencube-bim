// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 2D vector helpers. Points are [x, y] arrays in millimetres (X east, Y north).

/** A point or a vector in plan, in millimetres, as the helpers here make one: [x, y]. */
export type Vec2 = [x: number, y: number];
/** A point as the helpers here read one: its first two numbers are x and y (an [x, y, z] point is read for its x and y). */
export type PointLike = readonly number[];

/** Whether a value is a point, as a record a file made may not hold one: an array whose first two are finite numbers. */
export const isPoint = (p: unknown): p is PointLike => Array.isArray(p) && p.length >= 2 && (p as unknown[]).slice(0, 2).every(Number.isFinite);
/** A box in plan: the least and greatest x and y of what it holds. */
export interface BBox { minX: number; minY: number; maxX: number; maxY: number }
/** An outline and the holes in it, as pointInShape reads them. */
export interface ShapeLike { outer: readonly PointLike[]; holes?: readonly (readonly PointLike[])[] | null }

export const EPS = 1e-6;

/**
 * The angles an arc from a0 to a1, counterclockwise, is drawn between: a0 brought into one turn and a1
 * at it or past it by at most a turn (an arc of more than a turn is a circle); null where the two cannot
 * be subtracted. Any angle comes back in one step, as a drawing or an object's formula may give any.
 */
export function arcSpan(a0: number, a1: number): [number, number] | null {
  const TAU = Math.PI * 2;
  let sweep = a1 - a0;
  if (!Number.isFinite(sweep)) return null;
  if (sweep < 0) sweep = ((sweep % TAU) + TAU) % TAU;
  const s = a0 % TAU;
  return [s, s + Math.min(sweep, TAU)];
}
export const add = (a: PointLike, b: PointLike): Vec2 => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: PointLike, b: PointLike): Vec2 => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: PointLike, s: number): Vec2 => [a[0] * s, a[1] * s];
export const dot = (a: PointLike, b: PointLike) => a[0] * b[0] + a[1] * b[1];
export const cross = (a: PointLike, b: PointLike) => a[0] * b[1] - a[1] * b[0];
export const len = (a: PointLike) => Math.hypot(a[0], a[1]);
export const dist = (a: PointLike, b: PointLike) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const perp = (a: PointLike): Vec2 => [-a[1], a[0]]; // left normal (CCW 90°)
export const lerp = (a: PointLike, b: PointLike, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const mid = (a: PointLike, b: PointLike): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const eq = (a: PointLike, b: PointLike, tol = 0.5) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol;
export const angle = (a: PointLike) => Math.atan2(a[1], a[0]);
export const fromAngle = (t: number, r = 1): Vec2 => [Math.cos(t) * r, Math.sin(t) * r];
export const clone = (p: PointLike): Vec2 => [p[0], p[1]];

export function norm(a: PointLike): Vec2 {
  const l = Math.hypot(a[0], a[1]);
  return l < EPS ? [0, 0] : [a[0] / l, a[1] / l];
}

export function rotate(p: PointLike, ang: number, c: PointLike = [0, 0]): Vec2 {
  const s = Math.sin(ang), co = Math.cos(ang);
  const x = p[0] - c[0], y = p[1] - c[1];
  return [c[0] + x * co - y * s, c[1] + x * s + y * co];
}

export function mirror(p: PointLike, a: PointLike, b: PointLike): Vec2 {
  const d = norm(sub(b, a));
  const v = sub(p, a);
  const proj = mul(d, dot(v, d));
  const perpV = sub(v, proj);
  return sub(add(a, proj), perpV);
}

// Closest point on segment ab to p. Returns { p, t (0..1), d }.
export function closestOnSeg(p: PointLike, a: PointLike, b: PointLike): { p: Vec2; t: number; d: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  let t = l2 < EPS ? 0 : dot(sub(p, a), ab) / l2;
  t = Math.max(0, Math.min(1, t));
  const q = add(a, mul(ab, t));
  return { p: q, t, d: dist(p, q) };
}

// Closest point on infinite line through a, b.
export function projectOnLine(p: PointLike, a: PointLike, b: PointLike): { p: Vec2; t: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 < EPS ? 0 : dot(sub(p, a), ab) / l2;
  return { p: add(a, mul(ab, t)), t };
}

export const distToSeg = (p: PointLike, a: PointLike, b: PointLike) => closestOnSeg(p, a, b).d;

// Signed distance of p from the line a->b (positive on the left).
export function sideDist(p: PointLike, a: PointLike, b: PointLike) {
  const d = norm(sub(b, a));
  return cross(d, sub(p, a));
}

// Infinite line intersection: p + t*r and q + u*s. Returns point or null when parallel.
export function lineIntersect(p: PointLike, r: PointLike, q: PointLike, s: PointLike): Vec2 | null {
  const rxs = cross(r, s);
  if (Math.abs(rxs) < 1e-9) return null;
  const t = cross(sub(q, p), s) / rxs;
  return add(p, mul(r, t));
}

export function lineLine(a1: PointLike, a2: PointLike, b1: PointLike, b2: PointLike) {
  return lineIntersect(a1, sub(a2, a1), b1, sub(b2, b1));
}

// Segment intersection with parameters. Returns { p, t, u } or null.
export function segSeg(a1: PointLike, a2: PointLike, b1: PointLike, b2: PointLike, tol = 1e-9): { p: Vec2; t: number; u: number } | null {
  const r = sub(a2, a1), s = sub(b2, b1);
  const rxs = cross(r, s);
  if (Math.abs(rxs) < 1e-12) return null;
  const qp = sub(b1, a1);
  const t = cross(qp, s) / rxs;
  const u = cross(qp, r) / rxs;
  if (t < -tol || t > 1 + tol || u < -tol || u > 1 + tol) return null;
  return { p: add(a1, mul(r, t)), t, u };
}

export function polyArea(pts: readonly PointLike[]) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function polyCentroid(pts: readonly PointLike[]): Vec2 {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const f = p[0] * q[1] - q[0] * p[1];
    a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f;
  }
  if (Math.abs(a) < EPS) {
    const s = pts.reduce<Vec2>((acc, p) => add(acc, p), [0, 0]);
    return mul(s, 1 / pts.length);
  }
  return [cx / (3 * a), cy / (3 * a)];
}

export function polyPerimeter(pts: readonly PointLike[]) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) s += dist(pts[i], pts[(i + 1) % pts.length]);
  return s;
}

export const isCCW = (pts: readonly PointLike[]) => polyArea(pts) > 0;
export const ccw = <P extends PointLike>(pts: P[]): P[] => (polyArea(pts) < 0 ? [...pts].reverse() : pts);
export const cw = <P extends PointLike>(pts: P[]): P[] => (polyArea(pts) > 0 ? [...pts].reverse() : pts);

export function pointInPoly(p: PointLike, pts: readonly PointLike[]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export function pointInShape(p: PointLike, shape: ShapeLike) {
  if (!pointInPoly(p, shape.outer)) return false;
  return !(shape.holes || []).some((h) => pointInPoly(p, h));
}

export function bbox(points: Iterable<PointLike>): BBox {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (!p) continue; // (a point a record left out, as a file can)
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  }
  return { minX, minY, maxX, maxY };
}

export function bboxUnion(a: BBox | null | undefined, b: BBox): BBox;
export function bboxUnion(a: BBox, b: BBox | null | undefined): BBox;
export function bboxUnion(a: BBox | null | undefined, b: BBox | null | undefined): BBox | null | undefined;
export function bboxUnion(a: BBox | null | undefined, b: BBox | null | undefined) {
  if (!a) return b;
  if (!b) return a;
  return {
    minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY),
  };
}

export function rectPoly(a: PointLike, b: PointLike): Vec2[] {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]);
  const y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

// Oriented rectangle around segment a-b with half-width hw (and optional end extension).
export function segRect(a: PointLike, b: PointLike, hw: number, ext = 0): Vec2[] {
  const d = norm(sub(b, a));
  const n = perp(d);
  const a2 = sub(a, mul(d, ext)), b2 = add(b, mul(d, ext));
  return [add(a2, mul(n, -hw)), add(b2, mul(n, -hw)), add(b2, mul(n, hw)), add(a2, mul(n, hw))];
}

// Offset segment a-b sideways by off (positive = left).
export function offsetSeg(a: PointLike, b: PointLike, off: number): [Vec2, Vec2] {
  const n = mul(perp(norm(sub(b, a))), off);
  return [add(a, n), add(b, n)];
}

export function polyDistance(p: PointLike, pts: readonly PointLike[], closed = true) {
  let best = Infinity;
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) best = Math.min(best, distToSeg(p, pts[i], pts[(i + 1) % n]));
  return best;
}

// Remove consecutive duplicates and collinear points.
export function cleanPoly<P extends PointLike>(pts: Iterable<P>, tol = 0.5): P[] {
  const out: P[] = [];
  for (const p of pts) if (!out.length || !eq(out[out.length - 1], p, tol)) out.push(p);
  if (out.length > 1 && eq(out[0], out[out.length - 1], tol)) out.pop();
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
      if (Math.abs(cross(sub(b, a), sub(c, b))) < tol * Math.max(dist(a, b), dist(b, c), 1) * 1e-3 && dot(sub(b, a), sub(c, b)) > 0) {
        out.splice(i, 1); changed = true; break;
      }
    }
  }
  return out;
}

export function snapAngle(ang: number, stepDeg: number, tolDeg: number) {
  const step = (stepDeg * Math.PI) / 180;
  const k = Math.round(ang / step);
  const snapped = k * step;
  return Math.abs(snapped - ang) <= (tolDeg * Math.PI) / 180 ? snapped : null;
}

export function convexHull<P extends PointLike>(points: Iterable<P>): P[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const lower: P[] = [], upper: P[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(sub(lower[lower.length - 1], lower[lower.length - 2]), sub(p, lower[lower.length - 1])) <= 0) lower.pop();
    lower.push(p);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(sub(upper[upper.length - 1], upper[upper.length - 2]), sub(p, upper[upper.length - 1])) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}

// Half-plane clip of a polygon: keeps points where dot(n, p) <= c.
export function clipHalfPlane<P extends PointLike>(pts: readonly P[], n: PointLike, c: number): (P | Vec2)[] {
  const out: (P | Vec2)[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const dp = dot(n, p) - c, dq = dot(n, q) - c;
    if (dp <= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
      const t = dp / (dp - dq);
      out.push(lerp(p, q, t));
    }
  }
  return out;
}

export const round = (v: number, step = 1) => Math.round(v / step) * step;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const deg = (r: number) => (r * 180) / Math.PI;
export const rad = (d: number) => (d * Math.PI) / 180;

/** The most pieces a curve is cut into to draw or follow it: a longer one has longer pieces. */
export const MOST_STEPS = 2000;

/**
 * Whether grid cells can be walked one at a time from one index to another: each index a safe integer.
 * A coordinate of 1e300 gives an index that adding 1 to leaves as it was, so a loop to it never ends
 * (and NaN gives none).
 */
export const walkable = (...ix: number[]) => ix.every(Number.isSafeInteger);

// A label's angle for an element rotated by rot (radians), kept readable: within (-90°, 90°].
export function uprightAngle(rot: number) {
  let a = ((((rot + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  if (a > Math.PI / 2 + 1e-9) a -= Math.PI;
  else if (a <= -Math.PI / 2 + 1e-9) a += Math.PI;
  return a;
}

// The way round a convex outline from a to b (points on or near it): along its longer side, so a
// rail keeps to the edge of a landing, or straight across when a and b are close. `way` says which
// way round instead, whatever the lengths: 1 in the order of the outline's points, -1 against it.
export function hullRoute<P extends PointLike>(hull: readonly P[] | null | undefined, a: P, b: P, inset: number, way?: 1 | -1): P[] {
  if (!hull || hull.length < 3) return [a, b];
  const idx = (p: P) => {
    let bi = 0, bd = Infinity;
    hull.forEach((h, i) => { const d = dist(h, p); if (d < bd) { bd = d; bi = i; } });
    return bi;
  };
  const ia = idx(a), ib = idx(b);
  if (ia === ib) return [a, b];
  const walk = (dir: number) => {
    const out = [a];
    let i = ia;
    while (i !== ib) { i = (i + dir + hull.length) % hull.length; if (i !== ib) out.push(hull[i]); }
    out.push(b);
    return out;
  };
  if (way) return walk(way);
  const f = walk(1), r = walk(-1);
  const lenOf = (pl: P[]) => pl.reduce((s, p, i) => (i ? s + dist(pl[i - 1], p) : 0), 0);
  // A direct connection is used when a and b are close (inner side of a U stair).
  if (dist(a, b) < 6 * inset) return [a, b];
  const pick = lenOf(f) > lenOf(r) ? f : r;
  return pick;
}

/** A convex polygon with every edge moved in by d (out, where d is negative), counter-clockwise. */
export function insetConvex(poly: readonly PointLike[], d: number): Vec2[] {
  const P = ccw([...poly]), n = P.length;
  const edges = P.map((a, i) => { const dir = norm(sub(P[(i + 1) % n], a)); return { p: add(a, mul(perp(dir), d)), dir }; });
  return P.map((p, i) => { const e0 = edges[(i - 1 + n) % n], e1 = edges[i]; return lineIntersect(e0.p, e0.dir, e1.p, e1.dir) || [p[0], p[1]]; });
}

// ---------------------------------------------------------------- rings a file gives
// An outline, a hole or a sketch's loop is a ring of points that a file can give any way it likes. What
// the clipper and the triangulators are handed is held to these: a ring of more points, an outline of
// more rings, or rings that cross each other more often than this are not worked out, and a project
// or an object file that holds one is refused as it is read (ringsProblem). Their cost grows faster
// than their size, so a few such rings would keep the page from answering for minutes. The work is bounded
// by these counts alone, not by the clock: the same outline is worked out, or refused, on any machine.
/** The most points one ring may have. */
export const MOST_RING_POINTS = 10000;
/** The most rings one outline (with its holes) or one sketch may have. */
export const MOST_RINGS = 1000;
/** The most points the rings of one outline (with its holes) or of one sketch may have, all told. */
export const MOST_OUTLINE_POINTS = 25000;
/** The most crossings of their edges the rings of one outline may have, for the clipper to work them out. */
export const MOST_CROSSINGS = 1000;

// (whether the path a -> m -> b turns back on itself at m, along the same line)
function turnsBack(a: PointLike, m: PointLike, b: PointLike, tol: number) {
  const ux = m[0] - a[0], uy = m[1] - a[1], vx = b[0] - m[0], vy = b[1] - m[1];
  const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
  if (!lu || !lv) return true;
  return Math.abs(ux * vy - uy * vx) <= tol * Math.max(lu, lv) && ux * vx + uy * vy < 0;
}

/**
 * A ring without what adds nothing to its area: points that repeat the one before (within tol), points
 * where it turns back along the line it came on, and, where the ring goes round the same points more
 * than once, every time round after the first. The ring itself when nothing is dropped.
 */
export function tidyRing<P extends PointLike>(ring: readonly P[], tol = 0.01): P[] {
  const same = (p: PointLike, q: PointLike) => Math.abs(p[0] - q[0]) <= tol && Math.abs(p[1] - q[1]) <= tol;
  const out: P[] = [];
  for (const p of ring) {
    let last = out[out.length - 1];
    if (last && same(last, p)) continue;
    while (out.length >= 2 && turnsBack(out[out.length - 2], out[out.length - 1], p, tol)) out.pop();
    last = out[out.length - 1];
    if (!last || !same(last, p)) out.push(p);
  }
  // (where it closes: the last point repeating the first, or turning back over the first)
  let lo = 0, hi = out.length;
  for (let changed = true; changed && hi - lo >= 3;) {
    changed = false;
    if (same(out[lo], out[hi - 1]) || turnsBack(out[hi - 2], out[hi - 1], out[lo], tol)) { hi--; changed = true; }
    else if (turnsBack(out[hi - 1], out[lo], out[lo + 1], tol)) { lo++; changed = true; }
  }
  let r = lo || hi < out.length ? out.slice(lo, hi) : out;
  // (once round: the shortest run of points the ring is that run repeated, found as the longest of its
  // starts that also ends it)
  const key = (p: PointLike) => `${Math.round(p[0] / tol)},${Math.round(p[1] / tol)}`;
  const keys = r.map(key), fail = new Int32Array(keys.length);
  for (let i = 1, k = 0; i < keys.length; i++) {
    while (k && keys[i] !== keys[k]) k = fail[k - 1];
    if (keys[i] === keys[k]) k++;
    fail[i] = k;
  }
  const period = keys.length - (keys.length ? fail[keys.length - 1] : 0);
  if (period < keys.length && keys.length % period === 0) r = r.slice(0, period);
  return r.length === ring.length ? (ring as P[]) : r;
}

/** Rings as tidyRing leaves them, without those of fewer than three points or that repeat an earlier ring (the same points, either way round). */
export function tidyRings<P extends PointLike>(rings: readonly (readonly P[])[], tol = 0.01): P[][] {
  const key = (p: PointLike) => `${Math.round(p[0] / tol)},${Math.round(p[1] / tol)}`;
  // (a ring's points from its least, either way round: the same ring gives the same text)
  const canon = (r: readonly P[]) => {
    const ks = r.map(key);
    let at = 0;
    for (let i = 1; i < ks.length; i++) if (ks[i] < ks[at]) at = i;
    const fwd = [...ks.slice(at), ...ks.slice(0, at)], back = [fwd[0], ...fwd.slice(1).reverse()];
    const a = fwd.join(';'), b = back.join(';');
    return a < b ? a : b;
  };
  // (the same ring has the same points, in any order: their count and the sums of a hash of each point's
  // key tell rings apart at once, and only rings alike in those are compared as text)
  const sig = (r: readonly P[]) => {
    let a = 0, b = 0;
    for (const p of r) {
      const x = Math.round(p[0] / tol), y = Math.round(p[1] / tol);
      const hx = (x | 0) ^ ((x / 4294967296) | 0), hy = (y | 0) ^ ((y / 4294967296) | 0);
      a += Math.imul(hx ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(hy, 0xc2b2ae35);
      b += Math.imul(hy ^ 0x7f4a7c15, 0x27d4eb2f) ^ Math.imul(hx, 0x165667b1);
    }
    return `${r.length};${a};${b}`;
  };
  const alike = new Map<string, { r: P[]; c?: string }[]>(), out: P[][] = [];
  for (const ring of rings) {
    const r = tidyRing(ring, tol);
    if (r.length < 3) continue;
    const k = sig(r), kin = alike.get(k);
    if (kin) {
      const c = canon(r);
      for (const x of kin) if (x.c === undefined) x.c = canon(x.r);
      if (kin.some((x) => x.c === c)) continue;
      kin.push({ r, c });
    } else alike.set(k, [{ r }]);
    out.push(r);
  }
  return out;
}

// The edges of closed rings in a grid of about as many cells as edges: each edge in the cells it passes
// through, `pad` around it too. The grid spans where the middles of all but the outermost hundredth of
// the edges lie on each side, so that a few far points do not leave the rest in one cell; an edge beyond
// it is put in the cells at the grid's edge. A cell that many edges pass through (where the points of a
// ring are bunched: a finely rounded corner, say) is split in four, and those again, down to a part of
// few edges or a sixteenth split: `lists` are the edges of each cell or part that is not split further.
// Null for edges whose extent is not a finite number.
function edgeGrid(rings: readonly (readonly PointLike[])[], pad = 0) {
  const segs: [number, number, number, number][] = [];
  for (const r of rings) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; segs.push([p[0], p[1], q[0], q[1]]); }
  const n = segs.length;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [ax, ay, bx, by] of segs) {
    minX = Math.min(minX, ax, bx); minY = Math.min(minY, ay, by); maxX = Math.max(maxX, ax, bx); maxY = Math.max(maxY, ay, by);
  }
  if (!Number.isFinite(maxX - minX) || !Number.isFinite(maxY - minY)) return null;
  // (the middles of the edges, sorted, read at a hundredth from each end)
  const mx = new Float64Array(n), my = new Float64Array(n);
  for (let s = 0; s < n; s++) { const e = segs[s]; mx[s] = (e[0] + e[2]) / 2; my[s] = (e[1] + e[3]) / 2; }
  mx.sort(); my.sort();
  const cut = Math.floor(n / 100), x0 = mx[cut], y0 = my[cut], x1 = mx[n - 1 - cut], y1 = my[n - 1 - cut];
  const side = Math.max(1, Math.ceil(Math.sqrt(n))), w = (x1 - x0) / side || 1, h = (y1 - y0) / side || 1;
  const col = (x: number) => Math.max(0, Math.min(side - 1, Math.floor((x - x0) / w)));
  const row = (y: number) => Math.max(0, Math.min(side - 1, Math.floor((y - y0) / h)));
  // (about how many places the edges take, each its columns and its rows, counted before any is placed)
  let places = 0;
  for (const [ax, ay, bx, by] of segs) {
    places += col(Math.max(ax, bx) + pad) - col(Math.min(ax, bx) - pad) + row(Math.max(ay, by) + pad) - row(Math.min(ay, by) - pad) + 2;
  }
  const none: number[][] = [];
  if (places > MOST_CELL_ENTRIES) return { segs, lists: none, pairs: Infinity };
  const cells = new Map<number, number[]>();
  let placed = 0;
  const put = (k: number, s: number) => { placed++; const l = cells.get(k); if (l) l.push(s); else cells.set(k, [s]); };
  for (let s = 0; s < n; s++) {
    // (edges that each run across much of the grid fill it in time that grows faster than their number:
    // past MOST_CELL_ENTRIES, the grid is not made further and counts as too much work)
    if (placed > MOST_CELL_ENTRIES) return { segs, lists: none, pairs: Infinity };
    const [ax, ay, bx, by] = segs[s];
    const lo = Math.min(ax, bx), hi = Math.max(ax, bx);
    // (column by column, the rows the edge passes through in that column; the first and last columns
    // run on past the grid's sides)
    for (let c = col(lo - pad), c1 = col(hi + pad); c <= c1; c++) {
      const xa = Math.max(lo, c ? x0 + c * w : -Infinity), xb = Math.min(hi, c < side - 1 ? x0 + (c + 1) * w : Infinity);
      const yAt = (x: number) => (bx === ax ? ay : ay + ((by - ay) * (Math.max(lo, Math.min(hi, x)) - ax)) / (bx - ax));
      const ya = bx === ax ? Math.min(ay, by) : yAt(xa), yb = bx === ax ? Math.max(ay, by) : yAt(xb);
      for (let r = row(Math.min(ya, yb) - pad), r1 = row(Math.max(ya, yb) + pad); r <= r1; r++) put(r * side + c, s);
    }
  }
  // (a crowded cell split in four: an edge is put in each part it passes through or comes within `pad` of, so two
  // edges that cross, or come within `pad` of each other, are both in the part that holds where they do. A part is
  // kept whole once it holds few edges, or where each of its parts would hold all of them)
  const lox = new Float64Array(n), hix = new Float64Array(n), loy = new Float64Array(n), hiy = new Float64Array(n);
  for (let s = 0; s < n; s++) {
    const [ax, ay, bx, by] = segs[s];
    lox[s] = Math.min(ax, bx) - pad; hix[s] = Math.max(ax, bx) + pad; loy[s] = Math.min(ay, by) - pad; hiy[s] = Math.max(ay, by) + pad;
  }
  const meets = (s: number, ax: number, ay: number, bx: number, by: number) => {
    if (lox[s] > bx || hix[s] < ax || loy[s] > by || hiy[s] < ay) return false;
    return edgeMeetsBox(segs[s], ax - pad, ay - pad, bx + pad, by + pad);
  };
  let lists: number[][] = [];
  let more = 0;
  const split = (list: number[], ax: number, ay: number, bx: number, by: number, depth: number) => {
    if (list.length <= FEW_IN_A_CELL || depth >= DEEPEST_SPLIT || more > MOST_SPLIT_ENTRIES) { lists.push(list); return; }
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const parts: number[][] = [[], [], [], []];
    for (const s of list) {
      if (meets(s, ax, ay, mx, my)) parts[0].push(s);
      if (meets(s, mx, ay, bx, my)) parts[1].push(s);
      if (meets(s, ax, my, mx, by)) parts[2].push(s);
      if (meets(s, mx, my, bx, by)) parts[3].push(s);
    }
    if (parts.every((q) => q.length === list.length)) { lists.push(list); return; }
    more += parts[0].length + parts[1].length + parts[2].length + parts[3].length - list.length;
    split(parts[0], ax, ay, mx, my, depth + 1); split(parts[1], mx, ay, bx, my, depth + 1);
    split(parts[2], ax, my, mx, by, depth + 1); split(parts[3], mx, my, bx, by, depth + 1);
  };
  for (const [k, list] of cells) {
    if (list.length <= FEW_IN_A_CELL) { lists.push(list); continue; }
    // (the part of the cell its edges take: the grid's outer cells run on past its sides)
    const r = Math.floor(k / side), c = k - r * side;
    let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
    for (const s of list) { ax = Math.min(ax, lox[s]); bx = Math.max(bx, hix[s]); ay = Math.min(ay, loy[s]); by = Math.max(by, hiy[s]); }
    if (c) ax = Math.max(ax, x0 + c * w);
    if (c < side - 1) bx = Math.min(bx, x0 + (c + 1) * w);
    if (r) ay = Math.max(ay, y0 + r * h);
    if (r < side - 1) by = Math.min(by, y0 + (r + 1) * h);
    split(list, ax, ay, bx, by, 0);
  }
  // (splitting that would place more than MOST_SPLIT_ENTRIES more is given up: the cells are tried whole)
  if (more > MOST_SPLIT_ENTRIES) lists = [...cells.values()];
  // (how many pairs of edges share a cell or part of one: the work of trying them against one another)
  let pairs = 0;
  for (const l of lists) pairs += (l.length * (l.length - 1)) / 2;
  return { segs, lists, pairs };
}

/**
 * Whether the edge [ax, ay, bx, by] passes through the box from (x0, y0) to (x1, y1), its sides included: the
 * edge is clipped to the box's sides one pair at a time, and meets it where some part of it is left.
 */
function edgeMeetsBox(e: readonly number[], x0: number, y0: number, x1: number, y1: number) {
  const span = [0, 1];
  return clipSpan(span, e[2] - e[0], x0 - e[0], x1 - e[0]) && clipSpan(span, e[3] - e[1], y0 - e[1], y1 - e[1]);
}

/** Narrows span, the part [t0, t1] of an edge kept, to where d * t lies from lo to hi: false when none is left. */
function clipSpan(span: number[], d: number, lo: number, hi: number) {
  if (d === 0) return lo <= 0 && hi >= 0;
  const a = lo / d, b = hi / d;
  span[0] = Math.max(span[0], Math.min(a, b)); span[1] = Math.min(span[1], Math.max(a, b));
  return span[0] <= span[1];
}

/** A cell of the grid of edges with no more edges than this is not split. */
const FEW_IN_A_CELL = 32;
/** The most places splitting crowded cells may add to the grid of edges; past it, the cells are tried whole. */
const MOST_SPLIT_ENTRIES = 200000;
/** How many times a cell of the grid of edges may be split in four, and its parts again. */
const DEEPEST_SPLIT = 16;

/** The most places in the grid the edges of crossings and simpleRing may be put in, all told. */
const MOST_CELL_ENTRIES = 1000000;
/** The most pairs of edges that crossings and simpleRing try against one another; past it, an outline is not worked out. */
export const MOST_EDGE_PAIRS = 2000000;

/**
 * How many times the edges of these closed rings cross one another, counted up to `most` (past it, the
 * count stops at most + 1). Edges that meet at a corner they share do not count. Each edge is put in the
 * cells of a grid it passes through, and only the edges that share a cell are tried against one another;
 * a pair of edges that cross is counted once, whichever cells they share. Where more than MOST_EDGE_PAIRS pairs share cells,
 * the count is most + 1 too: too many to work out.
 */
export function crossings(rings: readonly (readonly PointLike[])[], most = MOST_CROSSINGS): number {
  if (rings.reduce((n, r) => n + r.length, 0) < 4) return 0;
  const grid = edgeGrid(rings);
  if (!grid || grid.pairs > MOST_EDGE_PAIRS) return most + 1; // (not numbers, too far apart to grid, or too much work)
  const { segs, lists } = grid, n = segs.length, crossed = new Set<number>();
  for (const list of lists) {
    for (let i = 0; i < list.length; i++) {
      const [ax, ay, bx, by] = segs[list[i]];
      for (let j = i + 1; j < list.length; j++) {
        const [cx, cy, dx, dy] = segs[list[j]];
        if ((ax === cx && ay === cy) || (ax === dx && ay === dy) || (bx === cx && by === cy) || (bx === dx && by === dy)) continue;
        const hit = segSeg([ax, ay], [bx, by], [cx, cy], [dx, dy], 0);
        if (!hit || hit.t <= 0 || hit.t >= 1 || hit.u <= 0 || hit.u >= 1) continue;
        crossed.add(Math.min(list[i], list[j]) * n + Math.max(list[i], list[j])); // (counted once, in whichever cell)
        if (crossed.size > most) return crossed.size;
      }
    }
  }
  return crossed.size;
}

/**
 * Whether a closed ring is simple: no edge comes within `gap` of another, but where two edges that follow
 * one another share their corner (and even there, neither folds back to within `gap` of the other). A
 * simple ring encloses the area it goes round, as it is, with nothing for a clipper to split. A ring with
 * more than MOST_EDGE_PAIRS pairs of edges to try is not taken as simple.
 */
export function simpleRing(ring: readonly PointLike[], gap = 0.01): boolean {
  const n = ring.length;
  if (n < 3) return false;
  const grid = edgeGrid([ring], gap);
  if (!grid || grid.pairs > MOST_EDGE_PAIRS) return false;
  const near = (p: PointLike, a: PointLike, b: PointLike) => distToSeg(p, a, b) <= gap;
  for (const list of grid.lists) {
    for (let i = 0; i < list.length; i++) {
      const s = list[i], a = ring[s], b = ring[(s + 1) % n];
      for (let j = i + 1; j < list.length; j++) {
        const t = list[j], c = ring[t], d = ring[(t + 1) % n];
        if (t === (s + 1) % n) { if (near(d, a, b) || near(a, c, d)) return false; continue; } // (s, then t from b)
        if (s === (t + 1) % n) { if (near(b, c, d) || near(c, a, b)) return false; continue; } // (t, then s from d)
        if (segSeg(a, b, c, d, 0) || near(a, c, d) || near(b, c, d) || near(c, a, b) || near(d, a, b)) return false;
      }
    }
  }
  return true;
}

// The fields of a record that hold a ring (a list of points) or a list of rings, as ringsProblem reads them.
const RING_FIELDS = new Set(['boundary', 'holes', 'outer', 'loops', 'profile', 'base', 'top', 'path']);
const isPoint3 = (p: unknown) => Array.isArray(p) && p.length >= 2 && p.length <= 3 && !p.some(Array.isArray);
// (a list with any point in it is a ring: a point that is not one, among the rest, does not hide it)
const isPointList = (v: unknown): v is unknown[] => Array.isArray(v) && v.length > 0 && v.some(isPoint3);
// The rings of a list of rings, or of shapes ({ outer, holes }, as a terrain's boundary may be given: an outline and its
// holes each), or 0 where it holds neither. (Anything else among them counts as one.)
const isShape = (v: unknown): v is { outer: unknown[]; holes?: unknown } => !!v && Array.isArray((v as { outer?: unknown }).outer);
const ringCount = (list: unknown[]) => (list.some((v) => isPointList(v) || isShape(v))
  ? list.reduce<number>((n, v) => n + 1 + (isShape(v) && Array.isArray(v.holes) ? v.holes.length : 0), 0) : 0);
/**
 * What makes a value from a file (a record, an object definition) one whose rings cannot be worked out:
 * a ring of more than MOST_RING_POINTS points, or a list of more than MOST_RINGS rings (or shapes with more, their
 * holes counted), under a field that holds rings, at any depth; null when there is none. `what` names the value in the sentence. (A list of more than
 * MOST_OUTLINE_POINTS points in all is not refused here, but where it is worked out: the element is kept, and not drawn.)
 */
export function ringsProblem(value: unknown, what: string): string | null {
  const n = (x: number) => x.toLocaleString('en');
  const stack: unknown[] = [value];
  for (let v = stack.pop(); v !== undefined; v = stack.pop()) {
    if (!v || typeof v !== 'object') continue;
    for (const [k, x] of Object.entries(v as { [field: string]: unknown })) {
      if (!x || typeof x !== 'object') continue;
      if (RING_FIELDS.has(k) && Array.isArray(x)) {
        const rings: unknown[] = x, tooLong = (r: unknown) => isPointList(r) && r.length > MOST_RING_POINTS;
        const long = tooLong(rings) ? rings : (rings.find(tooLong) as unknown[] | undefined);
        if (long) return `${what} has an outline of ${n(long.length)} points, more than the ${n(MOST_RING_POINTS)} one may have`;
        const count = ringCount(rings);
        if (count > MOST_RINGS) return `${what} has ${n(count)} outlines in one, more than the ${n(MOST_RINGS)} it may have`;
      }
      stack.push(x);
    }
  }
  return null;
}
