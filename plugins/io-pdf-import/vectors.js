// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The lines of a PDF page, for snapping and for tools that pick lines (Align, Pick Lines). Paths
// the page strokes or fills are read from pdf.js's operator list as straight segments (curves as
// short chords) in page points from the page centre, y up. Text and pictures are left out.
import { apply } from './geom.js';
import { walkable } from '../../src/core/geom.js';
                                                              
                                                      

/** A page's lines: [x0, y0, x1, y1, ...] in page points, how many, and whether there were more than are kept. */
                                                                                
/** A point snapping is offered: where, what it is ('end', 'mid'), and the element. */
                                                                     
/** A line snapping is offered, and the element. */
                                                                       

export const MAX_SEGMENTS = 250000;

const mul = (m                   , n                   ) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

// How pdf.js (5 and later) writes a path's parts into the flat buffer it hands with OPS.constructPath: a code, then
// that part's points. These are pdf.js's own DrawOPS, which it does not export (in its source, the file shared/util.js
// under src).
const MOVE = 0, LINE = 1, CURVE = 2, QUAD = 3, CLOSE = 4;

/**
 * Segments of a pdf.js page: { segs: Float32Array [x0, y0, x1, y1, ...], n, capped }. pdf.js gives each path as one
 * OPS.constructPath, [how it is painted (OPS.stroke, OPS.fill, ...; OPS.endPath for a clipping path, not drawn),
 * [its parts, as DrawOPS codes and points in the page's user space], its bounds]; rectangles come as four lines, and
 * the shorthand curves as full ones.
 */
export async function extractSegments(lib          , page           , max = MAX_SEGMENTS)                        {
  const OPS = lib.OPS;
  const ol = await page.getOperatorList();
  const vp = page.getViewport({ scale: 1 });
  const W = vp.width, H = vp.height;
  // user space -> shown page (y down) -> page points from the centre, y up
  const view = mul([1, 0, 0, -1, -W / 2, H / 2], vp.transform);
  const out = new Float32Array(max * 4);
  let n = 0, capped = false;
  let m = [1, 0, 0, 1, 0, 0];
  const stack             = [];
  const PAINT = new Set([OPS.stroke, OPS.closeStroke, OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const push = (a           , b           ) => {
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 0.02) return;
    if (n >= max) { capped = true; return; }
    out[n * 4] = a[0]; out[n * 4 + 1] = a[1]; out[n * 4 + 2] = b[0]; out[n * 4 + 3] = b[1];
    n++;
  };
  for (let i = 0; i < ol.fnArray.length && !capped; i++) {
    const fn = ol.fnArray[i], args = ol.argsArray[i];
    if (fn === OPS.save) stack.push(m);
    else if (fn === OPS.restore) m = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.transform) m = mul(m, args);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(m); if (Array.isArray(args?.[0]) || ArrayBuffer.isView(args?.[0])) m = mul(m, [...args[0]            ]); }
    else if (fn === OPS.paintFormXObjectEnd) m = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.constructPath) {
      const paint = args?.[0], c                                       = args?.[1]?.[0];
      if (!PAINT.has(paint) || !c) continue;
      const T = mul(view, m);
      const P = (x        , y        ) => apply(T, [x, y]);
      let cur              = null, start              = null;
      for (let j = 0; j < c.length && !capped;) {
        const op = c[j++];
        if (op === MOVE) { cur = P(c[j], c[j + 1]); start = cur; j += 2; }
        else if (op === LINE) { const q = P(c[j], c[j + 1]); if (cur) push(cur, q); cur = q; if (!start) start = q; j += 2; }
        else if (op === CURVE || op === QUAD) {
          const k0 = j, quad = op === QUAD;
          j += quad ? 4 : 6;
          const p3 = P(c[j - 2], c[j - 1]);
          const p0       = cur || p3;
          // a quadratic curve as the cubic it is: its control point two thirds of the way from each end
          const q1 = P(c[k0], c[k0 + 1]);
          const p1 = quad ? [p0[0] + (2 / 3) * (q1[0] - p0[0]), p0[1] + (2 / 3) * (q1[1] - p0[1])] : q1;
          const p2 = quad ? [p3[0] + (2 / 3) * (q1[0] - p3[0]), p3[1] + (2 / 3) * (q1[1] - p3[1])] : P(c[k0 + 2], c[k0 + 3]);
          let prev            = p0;
          for (let k = 1; k <= 4; k++) {
            const t = k / 4, u = 1 - t;
            const q = [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]];
            push(prev, q); prev = q;
          }
          cur = p3; if (!start) start = p0;
        } else if (op === CLOSE) { if (cur && start) push(cur, start); cur = start; }
        else break; // a code this does not know: the rest of the buffer cannot be read
      }
    }
  }
  return { segs: out.slice(0, n * 4), n, capped };
}

// ---------------------------------------------------------------- finding lines near a point
/**
 * The page's segments placed by m (page points -> view coordinates), in a grid for quick lookup.
 * near() hands snapping the segments and ends close to a point; nearest() the closest segment.
 */
export class VectorIndex {
  /** The size of a grid cell. */
                       
  /** The segments in each cell, by cell (y * nx + x). */
                                       
  /** The element the lines are of. */
                     
  /** Segments across more cells than is worth listing. */
                         
  /** How many segments. */
                    
                     
                     
  /** Which lookup last tested each segment. */
                             
                       
                     
  /** The segments placed: [x0, y0, x1, y1, ...]. */
                           
                     
  constructor(segs                   , m                   , id        ) {
    this.id = id;
    const n = segs.length / 4;
    const xy = new Float64Array(n * 4);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const a = apply(m, [segs[i * 4], segs[i * 4 + 1]]), b = apply(m, [segs[i * 4 + 2], segs[i * 4 + 3]]);
      xy[i * 4] = a[0]; xy[i * 4 + 1] = a[1]; xy[i * 4 + 2] = b[0]; xy[i * 4 + 3] = b[1];
      minX = Math.min(minX, a[0], b[0]); maxX = Math.max(maxX, a[0], b[0]);
      minY = Math.min(minY, a[1], b[1]); maxY = Math.max(maxY, a[1], b[1]);
    }
    this.xy = xy;
    this.n = n;
    if (!n) return;
    const span = Math.max(maxX - minX, maxY - minY, 1);
    this.cell = span / 256;
    this.x0 = minX; this.y0 = minY;
    this.nx = Math.ceil((maxX - minX) / this.cell) + 1;
    this.ny = Math.ceil((maxY - minY) / this.cell) + 1;
    this.cells = new Map();
    this.long = []; // segments across more cells than is worth listing
    for (let i = 0; i < n; i++) {
      const cx0 = this.cx(Math.min(xy[i * 4], xy[i * 4 + 2])), cx1 = this.cx(Math.max(xy[i * 4], xy[i * 4 + 2]));
      const cy0 = this.cy(Math.min(xy[i * 4 + 1], xy[i * 4 + 3])), cy1 = this.cy(Math.max(xy[i * 4 + 1], xy[i * 4 + 3]));
      if (!walkable(cx0, cx1, cy0, cy1) || (cx1 - cx0 + 1) * (cy1 - cy0 + 1) > 48) { this.long.push(i); continue; }
      for (let x = cx0; x <= cx1; x++) for (let y = cy0; y <= cy1; y++) {
        const k = y * this.nx + x;
        let list = this.cells.get(k);
        if (!list) { list = []; this.cells.set(k, list); }
        list.push(i);
      }
    }
    this.stamp = new Uint32Array(n);
    this.tick = 0;
  }
  cx(x        ) { return Math.max(0, Math.min(this.nx - 1, Math.floor((x - this.x0) / this.cell))); }
  cy(y        ) { return Math.max(0, Math.min(this.ny - 1, Math.floor((y - this.y0) / this.cell))); }

  // indices of segments within tol of p (by grid cell, then distance)
  around(p           , tol        , limit = 200) {
    if (!this.n) return [];
    const out                             = [];
    this.tick = (this.tick + 1) >>> 0 || 1;
    const t = this.tick, xy = this.xy;
    const test = (i        ) => {
      if (this.stamp[i] === t) return;
      this.stamp[i] = t;
      const ax = xy[i * 4], ay = xy[i * 4 + 1], bx = xy[i * 4 + 2], by = xy[i * 4 + 3];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      let u = L2 > 0 ? ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2 : 0;
      u = Math.max(0, Math.min(1, u));
      const d = Math.hypot(p[0] - (ax + u * dx), p[1] - (ay + u * dy));
      if (d <= tol) out.push({ i, d });
    };
    const x0 = this.cx(p[0] - tol), x1 = this.cx(p[0] + tol), y0 = this.cy(p[1] - tol), y1 = this.cy(p[1] + tol);
    if (!walkable(x0, x1, y0, y1) || (x1 - x0 + 1) * (y1 - y0 + 1) > 400) return out; // zoomed far out (or far off): too many to be useful
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (const i of this.cells.get(y * this.nx + x) || []) test(i);
    for (const i of this.long) test(i);
    out.sort((a, b) => a.d - b.d);
    return out.slice(0, limit);
  }
  seg(i        )                       { const xy = this.xy; return { a: [xy[4 * i], xy[i * 4 + 1]], b: [xy[i * 4 + 2], xy[i * 4 + 3]] }; }

  /** Snapping near p: adds { p, kind, id } ends and mids to pts and { a, b, id } to segs. */
  near(p           , tol        , pts             , segs               ) {
    for (const { i } of this.around(p, tol, 60)) {
      const s = this.seg(i);
      segs.push({ a: s.a, b: s.b, id: this.id });
      pts.push({ p: s.a, kind: 'end', id: this.id }, { p: s.b, kind: 'end', id: this.id }, { p: [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2], kind: 'mid', id: this.id });
    }
  }

  /** The segment nearest p within tol: { a, b, d } or null. */
  nearest(p           , tol        ) {
    const hit = this.around(p, tol, 1)[0];
    return hit ? { ...this.seg(hit.i), d: hit.d } : null;
  }
}
