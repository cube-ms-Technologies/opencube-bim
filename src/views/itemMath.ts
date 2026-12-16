// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Display-list items moved, scaled and clipped as geometry (for exports where the drawing
// cannot clip or transform them itself, such as DXF sheets).
import { arcSpan } from '../core/geom.js';
import type { BBox, PointLike, Vec2 } from '../core/geom.js';
import type { Item, ItemShape } from './painter.js';
import { hasEnds, hasPoint } from '../model/fields.js';

/** An item with its points mapped by P and its sizes (radius, text, dash lengths) scaled by s. */
export function mapItem(it: Item, P: (p: PointLike) => PointLike, s: number): Item {
  const o = { ...it };
  if (it.a) o.a = P(it.a);
  if (it.b) o.b = P(it.b);
  if (it.pts) o.pts = it.pts.map(P);
  if (it.segs) o.segs = it.segs.map(([a, b]) => [P(a), P(b)]);
  if (it.shapes) o.shapes = it.shapes.map((sh) => ({ outer: sh.outer.map(P), holes: (sh.holes || []).map((h) => h.map(P)) }));
  if (it.c) o.c = P(it.c);
  if (it.r != null) o.r = it.r * s;
  if (it.p) o.p = P(it.p);
  if (it.size != null) o.size = it.size * s;
  if (it.dashMM) o.dashMM = it.dashMM.map((x) => x * s);
  return o;
}

const inside = (p: PointLike, r: BBox) => p[0] >= r.minX - 1e-9 && p[0] <= r.maxX + 1e-9 && p[1] >= r.minY - 1e-9 && p[1] <= r.maxY + 1e-9;

/** The part of segment a-b inside the rectangle (Liang-Barsky), or null. */
export function clipSeg(a: PointLike, b: PointLike, r: BBox): [Vec2, Vec2] | null {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const tests = [[-dx, a[0] - r.minX], [dx, r.maxX - a[0]], [-dy, a[1] - r.minY], [dy, r.maxY - a[1]]];
  for (const [p, q] of tests) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return [[a[0] + dx * t0, a[1] + dy * t0], [a[0] + dx * t1, a[1] + dy * t1]];
}

/** A polyline cut to the rectangle: the runs inside it. */
export function clipPolyline(pts: PointLike[], r: BBox, closed = false): PointLike[][] {
  const runs: PointLike[][] = [];
  let cur: PointLike[] | null = null;
  const n = pts.length;
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const s = clipSeg(pts[i], pts[(i + 1) % n], r);
    if (!s) { if (cur) { runs.push(cur); cur = null; } continue; }
    if (cur && Math.hypot(cur[cur.length - 1][0] - s[0][0], cur[cur.length - 1][1] - s[0][1]) < 1e-9) cur.push(s[1]);
    else { if (cur) runs.push(cur); cur = [s[0], s[1]]; }
  }
  if (cur) runs.push(cur);
  // a closed ring that never left the rectangle joins up again
  if (closed && runs.length > 1) {
    const f = runs[0], l = runs[runs.length - 1];
    if (Math.hypot(f[0][0] - l[l.length - 1][0], f[0][1] - l[l.length - 1][1]) < 1e-9) { runs[0] = [...l, ...f.slice(1)]; runs.pop(); }
  }
  return runs;
}

/** A polygon cut to the rectangle (Sutherland-Hodgman). */
export function clipPolygon(pts: PointLike[], r: BBox): PointLike[] | null {
  let out = pts;
  const edges = [
    (p: PointLike) => p[0] >= r.minX, (p: PointLike) => p[0] <= r.maxX, (p: PointLike) => p[1] >= r.minY, (p: PointLike) => p[1] <= r.maxY,
  ];
  const cross = [
    (a: PointLike, b: PointLike): Vec2 => { const t = (r.minX - a[0]) / (b[0] - a[0]); return [r.minX, a[1] + (b[1] - a[1]) * t]; },
    (a: PointLike, b: PointLike): Vec2 => { const t = (r.maxX - a[0]) / (b[0] - a[0]); return [r.maxX, a[1] + (b[1] - a[1]) * t]; },
    (a: PointLike, b: PointLike): Vec2 => { const t = (r.minY - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, r.minY]; },
    (a: PointLike, b: PointLike): Vec2 => { const t = (r.maxY - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, r.maxY]; },
  ];
  for (let k = 0; k < 4 && out.length; k++) {
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i += 1) {
      const a = inp[i], b = inp[(i + 1) % inp.length];
      const ia = edges[k](a), ib = edges[k](b);
      if (ia) out.push(a);
      if (ia !== ib) out.push(cross[k](a, b));
    }
  }
  return out.length >= 3 ? out : null;
}

const circlePts = (c: PointLike, r: number, a0 = 0, a1 = Math.PI * 2, n = 48) => {
  const out: Vec2[] = [];
  const steps = Math.max(4, Math.ceil((n * Math.abs(a1 - a0)) / (Math.PI * 2)));
  for (let i = 0; i <= steps; i++) { const a = a0 + ((a1 - a0) * i) / steps; out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
  return out;
};

const bboxOf = (pts: PointLike[]): BBox => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) { if (p[0] < minX) minX = p[0]; if (p[1] < minY) minY = p[1]; if (p[0] > maxX) maxX = p[0]; if (p[1] > maxY) maxY = p[1]; }
  return { minX, minY, maxX, maxY };
};
const within = (b: BBox, r: BBox) => b.minX >= r.minX && b.maxX <= r.maxX && b.minY >= r.minY && b.maxY <= r.maxY;
const apart = (b: BBox, r: BBox) => b.maxX < r.minX || b.minX > r.maxX || b.maxY < r.minY || b.minY > r.maxY;

/** Items cut to the rectangle (null: unchanged). Fills are cut as polygons, strokes as runs. */
export function clipItemsToRect(items: Item[], r: BBox | null | undefined): Item[] {
  if (!r) return items;
  const out: Item[] = [];
  for (const it of items) {
    switch (it.t) {
      case 'line': { const s = hasEnds(it) && clipSeg(it.a, it.b, r); if (s) out.push({ ...it, a: s[0], b: s[1] }); break; }
      case 'multi': { const segs = (it.segs ?? []).map(([a, b]) => clipSeg(a, b, r)).filter(Boolean) as [Vec2, Vec2][]; if (segs.length) out.push({ ...it, segs }); break; }
      case 'pl':
      case 'poly': {
        const ps = it.pts;
        if (!ps?.length) break;
        const b = bboxOf(ps);
        if (within(b, r)) { out.push(it); break; }
        if (apart(b, r)) break;
        const closed = it.t === 'poly' || !!it.closed;
        if (it.fill && closed) { const poly = clipPolygon(ps, r); if (poly) out.push({ ...it, t: 'poly', pts: poly, stroke: null }); }
        if (it.stroke || it.t === 'pl') for (const run of clipPolyline(ps, r, closed)) out.push({ ...it, t: 'pl', pts: run, closed: false, fill: null });
        break;
      }
      case 'shapes': {
        const shapesIn = it.shapes ?? [];
        const all = shapesIn.flatMap((s) => [s.outer, ...(s.holes || [])]);
        const b = bboxOf(all.flat());
        if (within(b, r)) { out.push(it); break; }
        if (apart(b, r)) break;
        if (it.fill) {
          const shapes = shapesIn.map((s) => ({ outer: clipPolygon(s.outer, r), holes: (s.holes || []).map((h) => clipPolygon(h, r)).filter(Boolean) })).filter((s) => s.outer) as ItemShape[];
          if (shapes.length) out.push({ ...it, shapes, stroke: null });
        }
        if (it.stroke) for (const ring of all) for (const run of clipPolyline(ring, r, true)) out.push({ ...it, t: 'pl', pts: run, closed: false, fill: null, shapes: undefined });
        break;
      }
      case 'circle':
      case 'arc': {
        const { c, r: rad } = it;
        if (!c || rad === undefined) break;
        const b = { minX: c[0] - rad, maxX: c[0] + rad, minY: c[1] - rad, maxY: c[1] + rad };
        if (within(b, r)) { out.push(it); break; }
        if (apart(b, r)) break;
        let a0 = 0, a1 = Math.PI * 2;
        if (it.t === 'arc') { const span = it.a0 !== undefined && it.a1 !== undefined && arcSpan(it.a0, it.a1); if (!span) break; [a0, a1] = span; }
        const pts = circlePts(c, rad, a0, a1);
        for (const run of clipPolyline(pts, r, false)) out.push({ ...it, t: 'pl', pts: run, closed: false, fill: null, c: undefined, r: undefined });
        break;
      }
      case 'text':
      case 'spot':
        if (hasPoint(it) && inside(it.p, r)) out.push(it);
        break;
      default:
        out.push(it);
    }
  }
  return out;
}
