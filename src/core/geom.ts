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
// rail keeps to the edge of a landing, or straight across when a and b are close.
export function hullRoute<P extends PointLike>(hull: readonly P[] | null | undefined, a: P, b: P, inset: number): P[] {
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
  const f = walk(1), r = walk(-1);
  const lenOf = (pl: P[]) => pl.reduce((s, p, i) => (i ? s + dist(pl[i - 1], p) : 0), 0);
  // A direct connection is used when a and b are close (inner side of a U stair).
  if (dist(a, b) < 6 * inset) return [a, b];
  const pick = lenOf(f) > lenOf(r) ? f : r;
  return pick;
}
