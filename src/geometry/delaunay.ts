// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Constrained Delaunay triangulation of points in plan, for the terrain's TINs (src/geometry/tin.js):
//   delaunay(pts2d, { tol, edges })            -> [[i, j, k], ...] wound counter-clockwise
// Pure functions on plain arrays; no DOM, no three.js. Millimetres, X/Y plan.
import type { Tri, Vec2 } from './solids.js';

// The half-edge mesh a triangulation is built in (makeMesh): the points (x, y) and the same relative to
// the middle of their extent (tx, ty), the triangles' corners T and twins H, an edge leaving each
// point, the hull's edges while the sweep runs, and the constraints (by ekey).
interface Mesh {
  x: Float64Array; y: Float64Array; tx: Float64Array; ty: Float64Array; nPts: number; n: number;
  T: Int32Array; H: Int32Array; vEdge: Int32Array; hullEdge: Int32Array | null; cset: Set<number>; stack: number[];
}
// What triangulateXY gives: the triangles as flat index triples, each point's representative (-1 where
// it is not finite), the mesh, and how many points and constraint edges could not be placed.
interface Triangulated { flat: Int32Array | null; rep: Int32Array; failedPoints: number; failedEdges: number; M?: Mesh }

// ================================================================================================
// Delaunay core
// ================================================================================================
// Orientation tests are exact on the input doubles (a floating-point filter with an error-free
// expansion fallback), so hull walking, flip convexity and constrained-edge insertion never suffer
// from rounding: collinear input stays collinear and every triangle is strictly CCW. The in-circle
// test is a filtered floating-point test; it only asks for a flip when the point is clearly inside,
// so cocircular sets such as survey grids never flip back and forth (the result may then be any of
// the equally valid Delaunay choices). The sweep's ordering heuristics use coordinates relative to
// the bbox centre (tx, ty); they only affect speed, never validity.

export const nxt = (e: number): number => (e % 3 === 2 ? e - 2 : e + 1);
const prv = (e: number): number => (e % 3 === 0 ? e + 2 : e - 1);

const SPLIT = 134217729; // 2^27 + 1, Dekker split
function twoProd(a: number, b: number, out: number[]): void {
  const x = a * b;
  let c = SPLIT * a;
  const ah = c - (c - a), al = a - ah;
  c = SPLIT * b;
  const bh = c - (c - b), bl = b - bh;
  out.push(al * bl - (x - ah * bh - al * bh - ah * bl), x);
}
function twoDiff(a: number, b: number): [number, number] {
  const x = a - b, bv = a - x, av = x + bv;
  return [x, (a - av) + (bv - b)];
}
// Sign of an exact sum of doubles (Shewchuk grow-expansion with zero elimination).
function sumSign(terms: number[]): number {
  let e: number[] = [];
  for (const t of terms) {
    if (t === 0) continue;
    let q = t;
    const f: number[] = [];
    for (const ei of e) {
      const s = q + ei, bv = s - q, av = s - bv, err = (q - av) + (ei - bv);
      if (err !== 0) f.push(err);
      q = s;
    }
    if (q !== 0) f.push(q);
    e = f;
  }
  return e.length ? Math.sign(e[e.length - 1]) : 0;
}
function orientExact(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  const A = twoDiff(bx, ax), B = twoDiff(cy, ay), C = twoDiff(by, ay), D = twoDiff(cx, ax);
  const terms: number[] = [];
  for (const p of A) for (const q of B) twoProd(p, q, terms);
  for (const p of C) for (const q of D) twoProd(-p, q, terms);
  return sumSign(terms);
}

// > 0 when a, b, c turn counter-clockwise, < 0 clockwise, exactly 0 when collinear.
function orient(M: Mesh, a: number, b: number, c: number): number {
  const X = M.x, Y = M.y;
  // (three points on one line along an axis, as those put along a rectangular boundary are: collinear, with nothing to work out)
  if ((Y[a] === Y[b] && Y[b] === Y[c]) || (X[a] === X[b] && X[b] === X[c])) return 0;
  const l = (X[b] - X[a]) * (Y[c] - Y[a]), r = (Y[b] - Y[a]) * (X[c] - X[a]);
  const det = l - r;
  if (Math.abs(det) > 1e-15 * (Math.abs(l) + Math.abs(r))) return det;
  return orientExact(X[a], Y[a], X[b], Y[b], X[c], Y[c]);
}

// True when d is clearly inside the circumcircle of the CCW triangle a, b, c: the determinant must
// beat ~10x its worst-case rounding error, so exactly cocircular points never flip.
function inCircle(M: Mesh, a: number, b: number, c: number, d: number): boolean {
  const X = M.x, Y = M.y;
  const dx = X[a] - X[d], dy = Y[a] - Y[d];
  const ex = X[b] - X[d], ey = Y[b] - Y[d];
  const fx = X[c] - X[d], fy = Y[c] - Y[d];
  const ap = dx * dx + dy * dy, bp = ex * ex + ey * ey, cp = fx * fx + fy * fy;
  const det = dx * (ey * cp - bp * fy) - dy * (ex * cp - bp * fx) + ap * (ex * fy - ey * fx);
  if (!(det > 0)) return false;
  const perm = Math.abs(dx) * (Math.abs(ey * cp) + Math.abs(bp * fy))
    + Math.abs(dy) * (Math.abs(ex * cp) + Math.abs(bp * fx))
    + ap * (Math.abs(ex * fy) + Math.abs(ey * fx));
  return det > perm * 1e-14;
}

function circum(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): [number, number, number] {
  const dx = bx - ax, dy = by - ay, ex = cx - ax, ey = cy - ay;
  const bl = dx * dx + dy * dy, cl = ex * ex + ey * ey, d = 0.5 / (dx * ey - dy * ex);
  const x = (ey * bl - dy * cl) * d, y = (dx * cl - ex * bl) * d;
  return [ax + x, ay + y, x * x + y * y];
}

function pseudoAngle(dx: number, dy: number): number {
  const s = Math.abs(dx) + Math.abs(dy);
  if (s === 0) return 0;
  const p = dx / s;
  return (dy > 0 ? 3 - p : 1 + p) / 4; // monotonic in angle, [0, 1)
}

// Half-edge mesh: half-edge e runs T[e] -> T[nxt(e)], H[e] is its twin (-1 on the hull).
function makeMesh(x: Float64Array, y: Float64Array, tx: Float64Array, ty: Float64Array, nPts: number): Mesh {
  const cap = Math.max(2 * nPts, 4) * 3;
  return {
    x, y, tx, ty, nPts, n: 0,
    T: new Int32Array(cap), H: new Int32Array(cap).fill(-1),
    vEdge: new Int32Array(nPts).fill(-1), // some half-edge leaving each vertex
    hullEdge: null, cset: new Set(), stack: [],
  };
}

const ekey = (M: Mesh, a: number, b: number): number => (a < b ? a * M.nPts + b : b * M.nPts + a);
function link(M: Mesh, a: number, b: number): void { M.H[a] = b; if (b !== -1) M.H[b] = a; }

function addTri(M: Mesh, a: number, b: number, c: number, ha: number, hb: number, hc: number): number {
  const t = M.n;
  M.T[t] = a; M.T[t + 1] = b; M.T[t + 2] = c;
  link(M, t, ha); link(M, t + 1, hb); link(M, t + 2, hc);
  M.vEdge[a] = t; M.vEdge[b] = t + 1; M.vEdge[c] = t + 2;
  M.n += 3;
  return t;
}

// Flip the edge of half-edge a. Before: A = (u, v, w) in slots a, an, ap and B = (v, u, x) in
// b, bn, bp. After: A = (u, x, w) and B = (w, x, v) in the same slots.
function flip(M: Mesh, a: number): void {
  const T = M.T, H = M.H;
  const b = H[a], an = nxt(a), ap = prv(a), bn = nxt(b), bp = prv(b);
  const u = T[a], v = T[an], w = T[ap], x = T[bp];
  const hVW = H[an], hUX = H[bn], hXV = H[bp];
  T[an] = x; T[b] = w; T[bn] = x; T[bp] = v;
  link(M, a, hUX); link(M, bn, hXV); link(M, bp, hVW); link(M, an, b);
  const he = M.hullEdge;
  if (he) {
    if (hUX === -1) he[u] = a;
    if (hXV === -1) he[x] = bn;
    if (hVW === -1) he[v] = bp;
  }
  M.vEdge[u] = a; M.vEdge[x] = an; M.vEdge[w] = ap; M.vEdge[v] = bp;
}

// Lawson flips from the given edge(s). With all=false the vertex opposite each edge is the newly
// inserted point, so only the two far edges need re-checking after a flip.
function legalize(M: Mesh, start: number | number[], all: boolean): void {
  const T = M.T, H = M.H, st = M.stack;
  st.length = 0;
  if (typeof start === 'number') st.push(start); else for (const e of start) st.push(e);
  const cs = M.cset.size ? M.cset : null;
  let guard = 0;
  const lim = 64 * M.n + 100000;
  while (st.length && guard++ < lim) {
    const a = st.pop();
    if (a === undefined) break;
    const b = H[a];
    if (b === -1) continue;
    const an = nxt(a), ap = prv(a), bp = prv(b);
    const u = T[a], v = T[an], w = T[ap], x = T[bp];
    if (cs?.has(ekey(M, u, v))) continue;
    if (!inCircle(M, u, v, w, x)) continue;
    if (orient(M, u, x, w) <= 0 || orient(M, x, v, w) <= 0) continue; // keep every triangle valid
    const bn = nxt(b);
    flip(M, a);
    if (all) st.push(a, ap, bn, bp); else st.push(a, bn);
  }
}

// Sweep-hull triangulation of the unique points `ids`. Returns points it could not place.
function sweep(M: Mesh, ids: number[]): number[] {
  const X = M.tx, Y = M.ty, m = ids.length;
  if (m < 3) return [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const i of ids) {
    if (X[i] < minX) minX = X[i]; if (X[i] > maxX) maxX = X[i];
    if (Y[i] < minY) minY = Y[i]; if (Y[i] > maxY) maxY = Y[i];
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  let i0 = -1, i1 = -1, i2 = -1, best = Infinity;
  for (const i of ids) { const d = (X[i] - cx) ** 2 + (Y[i] - cy) ** 2; if (d < best) { best = d; i0 = i; } }
  best = Infinity;
  for (const i of ids) {
    if (i === i0) continue;
    const d = (X[i] - X[i0]) ** 2 + (Y[i] - Y[i0]) ** 2;
    if (d > 0 && d < best) { best = d; i1 = i; }
  }
  if (i1 < 0) return [];
  best = Infinity;
  for (const i of ids) {
    if (i === i0 || i === i1 || orient(M, i0, i1, i) === 0) continue;
    const r = circum(X[i0], Y[i0], X[i1], Y[i1], X[i], Y[i])[2];
    if (r < best) { best = r; i2 = i; }
  }
  if (i2 < 0) return []; // every point is collinear
  if (orient(M, i0, i1, i2) < 0) { const t = i1; i1 = i2; i2 = t; }
  const [ccx, ccy] = circum(X[i0], Y[i0], X[i1], Y[i1], X[i2], Y[i2]);

  const dd = new Float64Array(M.nPts), order: number[] = [];
  for (const i of ids) {
    if (i === i0 || i === i1 || i === i2) continue;
    dd[i] = (X[i] - ccx) ** 2 + (Y[i] - ccy) ** 2;
    order.push(i);
  }
  const ord = Int32Array.from(order).sort((a, b) => dd[a] - dd[b]);

  const N = M.nPts;
  const hullNext = new Int32Array(N), hullPrev = new Int32Array(N), onHull = new Uint8Array(N);
  const he = new Int32Array(N).fill(-1);
  M.hullEdge = he;
  const hashSize = Math.max(1, Math.ceil(Math.sqrt(m)));
  const hash = new Int32Array(hashSize).fill(-1);
  const hkey = (i: number) => Math.floor(pseudoAngle(X[i] - ccx, Y[i] - ccy) * hashSize) % hashSize;

  hullNext[i0] = i1; hullNext[i1] = i2; hullNext[i2] = i0;
  hullPrev[i1] = i0; hullPrev[i2] = i1; hullPrev[i0] = i2;
  onHull[i0] = onHull[i1] = onHull[i2] = 1;
  hash[hkey(i0)] = i0; hash[hkey(i1)] = i1; hash[hkey(i2)] = i2;
  const t0 = addTri(M, i0, i1, i2, -1, -1, -1);
  he[i0] = t0; he[i1] = t0 + 1; he[i2] = t0 + 2;
  let last = i2;
  const skipped: number[] = [];

  for (let k = 0; k < ord.length; k++) {
    const p = ord[k];
    // A hull vertex near p's direction, then walk to the first hull edge p can see.
    let start = -1;
    const k0 = hkey(p);
    for (let j = 0; j < hashSize; j++) {
      const s = hash[(k0 + j) % hashSize];
      if (s !== -1 && onHull[s]) { start = s; break; }
    }
    if (start === -1) start = last;
    start = hullPrev[start];
    let e = start, q: number;
    for (;;) {
      q = hullNext[e];
      if (orient(M, e, q, p) < 0) break;
      e = q;
      if (e === start) { e = -1; break; }
    }
    if (e === -1) { skipped.push(p); continue; } // inside or on the hull: placed afterwards

    let t = addTri(M, e, p, q, -1, -1, he[e]);
    he[e] = t; he[p] = t + 1;
    legalize(M, t + 2, false);

    let n = q;
    for (;;) {
      const nn = hullNext[n];
      if (n === e || orient(M, n, nn, p) >= 0) break;
      t = addTri(M, n, p, nn, he[p], -1, he[n]);
      he[p] = t + 1; onHull[n] = 0; he[n] = -1;
      legalize(M, t + 2, false);
      n = nn;
    }
    if (e === start) {
      for (;;) {
        const pv = hullPrev[e];
        if (pv === n || orient(M, pv, e, p) >= 0) break;
        t = addTri(M, pv, p, e, -1, he[e], he[pv]);
        he[pv] = t; onHull[e] = 0; he[e] = -1;
        legalize(M, t + 2, false);
        e = pv;
      }
    }
    hullPrev[p] = e; hullNext[e] = p; hullNext[p] = n; hullPrev[n] = p; onHull[p] = 1;
    hash[hkey(p)] = p; hash[hkey(e)] = e;
    last = p;
  }
  M.hullEdge = null;
  return skipped;
}

// Insert a point lying inside (or on an edge of) the triangulation.
function insertInside(M: Mesh, p: number): boolean {
  const T = M.T;
  for (let t = 0; t < M.n; t += 3) {
    const a = T[t], b = T[t + 1], c = T[t + 2];
    const o0 = orient(M, a, b, p), o1 = orient(M, b, c, p), o2 = orient(M, c, a, p);
    if (o0 < 0 || o1 < 0 || o2 < 0) continue;
    const zeros = ((o0 === 0) as unknown as number) + ((o1 === 0) as unknown as number) + ((o2 === 0) as unknown as number); // (true counts as 1)
    if (zeros >= 2) return false; // coincides with a vertex
    if (zeros === 0) split3(M, t, p);
    else splitEdge(M, o0 === 0 ? t : o1 === 0 ? t + 1 : t + 2, p);
    return true;
  }
  return false;
}

function split3(M: Mesh, t: number, p: number): void {
  const T = M.T, H = M.H;
  const a = T[t], b = T[t + 1], c = T[t + 2];
  const hb = H[t + 1], hc = H[t + 2];
  T[t + 2] = p; // t becomes (a, b, p)
  const t1 = addTri(M, b, c, p, hb, -1, t + 1);
  const t2 = addTri(M, c, a, p, hc, t + 2, t1 + 1);
  M.vEdge[a] = t;
  legalize(M, [t, t1, t2], false);
}

function splitEdge(M: Mesh, e: number, p: number): void {
  const T = M.T, H = M.H;
  const en = nxt(e), ep = prv(e);
  const u = T[e], v = T[en], w = T[ep];
  const b = H[e], hEp = H[ep];
  T[e] = p; // A becomes (p, v, w)
  const a2 = addTri(M, u, p, w, -1, ep, hEp);
  const fix = [en, a2 + 2];
  if (b !== -1) {
    const bn = nxt(b), bp = prv(b);
    const x = T[bp], hBn = H[bn];
    T[bn] = p; // B becomes (v, p, x)
    const b2 = addTri(M, p, u, x, a2, hBn, bn);
    M.vEdge[x] = bp;
    fix.push(bp, b2 + 1);
  }
  M.vEdge[p] = e; M.vEdge[w] = ep; M.vEdge[v] = en;
  legalize(M, fix, false);
}

// Visit the half-edges leaving vertex a (fn returns true to stop). Returns the stopping edge or -1.
function forEachOut(M: Mesh, a: number, fn: (e: number) => boolean): number {
  const H = M.H, e0 = M.vEdge[a];
  if (e0 < 0) return -1;
  let e = e0;
  for (let g = 0; g < M.n; g++) {
    if (fn(e)) return e;
    const t = H[prv(e)];
    if (t === -1) break;
    e = t;
    if (e === e0) return -1;
  }
  e = e0;
  for (let g = 0; g < M.n; g++) {
    const t = H[e];
    if (t === -1) return -1;
    e = nxt(t);
    if (e === e0) return -1;
    if (fn(e)) return e;
  }
  return -1;
}

function findEdge(M: Mesh, p: number, q: number): number {
  const T = M.T;
  let r = -1;
  forEachOut(M, p, (e) => {
    if (T[nxt(e)] === q) { r = e; return true; }
    if (T[prv(e)] === q) { r = prv(e); return true; }
    return false;
  });
  return r;
}

// Force the segment a-b into the triangulation (Sloan's flip method). Returns false when it would
// cross an existing constraint or cannot be placed.
function insertConstraint(M: Mesh, a0: number, b: number): boolean {
  const T = M.T, H = M.H, X = M.x, Y = M.y;
  let a = a0;
  for (let outer = 0; a !== b; outer++) {
    if (outer > M.nPts + 5) return false;
    let kind = 0, hit = -1;
    forEachOut(M, a, (e) => {
      const v1 = T[nxt(e)], v2 = T[prv(e)];
      if (v1 === b || v2 === b) { kind = 1; return true; }
      const o1 = orient(M, a, v1, b), o2 = orient(M, a, v2, b);
      const ahead = (v: number) => (X[v] - X[a]) * (X[b] - X[a]) + (Y[v] - Y[a]) * (Y[b] - Y[a]) > 0;
      if (o1 === 0 && ahead(v1)) { kind = 2; hit = v1; return true; }
      if (o2 === 0 && ahead(v2)) { kind = 2; hit = v2; return true; }
      if (o1 > 0 && o2 < 0) { kind = 3; hit = nxt(e); return true; }
      return false;
    });
    if (kind === 0) return false;
    if (kind === 1) { M.cset.add(ekey(M, a, b)); return true; }
    if (kind === 2) { M.cset.add(ekey(M, a, hit)); a = hit; continue; }
    // Walk the triangles crossed by a-b, collecting the crossed edges (right vertex -> left vertex).
    const crossing: number[] = [];
    let h = hit, end = -1;
    for (let g = 0; ; g++) {
      if (g > M.n) return false;
      const p = T[h], q = T[nxt(h)];
      if (M.cset.size && M.cset.has(ekey(M, p, q))) return false;
      crossing.push(p, q);
      const t = H[h];
      if (t === -1) return false;
      const r = T[prv(t)];
      if (r === b) { end = b; break; }
      const o = orient(M, a, b, r);
      if (o === 0) { end = r; break; }
      h = o < 0 ? prv(t) : nxt(t);
    }
    if (!resolveCrossings(M, a, end, crossing)) return false;
    M.cset.add(ekey(M, a, end));
    a = end;
  }
  return true;
}

function resolveCrossings(M: Mesh, a: number, b: number, crossing: number[]): boolean {
  const T = M.T, H = M.H;
  const queue: number[] = [];
  for (let i = 0; i < crossing.length; i += 2) queue.push(crossing[i], crossing[i + 1]);
  const limit = 200 + 40 * queue.length * queue.length;
  let head = 0;
  for (let g = 0; head < queue.length; g++) {
    if (g > limit) return false;
    const p = queue[head++], q = queue[head++];
    const e = findEdge(M, p, q);
    if (e < 0 || H[e] < 0) return false;
    const u = T[e], v = T[nxt(e)], w = T[prv(e)], x = T[prv(H[e])];
    if (orient(M, u, x, w) > 0 && orient(M, x, v, w) > 0) {
      flip(M, e);
      const ox = orient(M, a, b, x), ow = orient(M, a, b, w);
      if (ox !== 0 && ow !== 0 && (ox > 0) !== (ow > 0)) {
        const oa = orient(M, x, w, a), ob = orient(M, x, w, b);
        if (oa !== 0 && ob !== 0 && (oa > 0) !== (ob > 0)) queue.push(x, w);
      }
    } else queue.push(p, q);
  }
  return true;
}

// Triangulate points (xs[i], ys[i]); non-finite entries are ignored. Duplicates (identical, or
// within `tol` mm) map to their first occurrence. `edges` are constraint index pairs.
function triangulateXY(xs: Float64Array, ys: Float64Array, tol = 0, edges: readonly (readonly number[] | null | undefined)[] | null | undefined = null): Triangulated {
  const n = xs.length;
  const rep = new Int32Array(n).fill(-1);
  const res: Triangulated = { flat: null, rep, failedPoints: 0, failedEdges: 0 };
  const valid: number[] = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = xs[i], y = ys[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    valid.push(i);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  // Exact duplicates: sort by position, every run maps to its lowest index.
  const sorted = valid.slice().sort((i, j) => xs[i] - xs[j] || ys[i] - ys[j] || i - j);
  let first = -1;
  for (const i of sorted) {
    if (first >= 0 && xs[i] === xs[first] && ys[i] === ys[first]) rep[i] = first;
    else { rep[i] = i; first = i; }
  }
  // Near duplicates within tol (in input order, so the first occurrence wins).
  if (tol > 0) {
    const span = Math.max(maxX - minX, maxY - minY);
    const cs = Math.max(tol, span / 1e6), W = Math.floor(span / cs) + 3, cells = new Map<number, number[]>(), t2 = tol * tol;
    for (const i of valid) {
      if (rep[i] !== i) continue;
      const cx = Math.floor((xs[i] - minX) / cs) + 1, cy = Math.floor((ys[i] - minY) / cs) + 1;
      let r = -1;
      for (let dy = -1; dy <= 1 && r < 0; dy++) {
        for (let dx = -1; dx <= 1 && r < 0; dx++) {
          const list = cells.get((cy + dy) * W + cx + dx);
          if (!list) continue;
          for (const j of list) {
            const ex = xs[j] - xs[i], ey = ys[j] - ys[i];
            if (ex * ex + ey * ey <= t2) { r = j; break; }
          }
        }
      }
      if (r >= 0) { rep[i] = r; continue; }
      const key = cy * W + cx;
      let list = cells.get(key);
      if (!list) { list = []; cells.set(key, list); }
      list.push(i);
    }
    for (const i of valid) rep[i] = rep[rep[i]];
  }
  const uniq = valid.filter((i) => rep[i] === i);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const tx = new Float64Array(n), ty = new Float64Array(n);
  for (const i of valid) { tx[i] = xs[i] - cx; ty[i] = ys[i] - cy; }

  const M = makeMesh(xs, ys, tx, ty, n);
  res.M = M;
  const skipped = sweep(M, uniq);
  if (M.n === 0) { res.flat = new Int32Array(0); return res; }
  for (const p of skipped) if (!insertInside(M, p)) res.failedPoints++;
  if (edges?.length) {
    for (const ed of edges) {
      if (!ed) continue;
      const a = rep[ed[0]], b = rep[ed[1]];
      if (a === undefined || b === undefined || a < 0 || b < 0 || a === b) continue;
      if (M.vEdge[a] < 0 || M.vEdge[b] < 0) { res.failedEdges++; continue; }
      if (!insertConstraint(M, a, b)) res.failedEdges++;
    }
    if (M.cset.size) {
      const st: number[] = [];
      for (let e = 0; e < M.n; e++) if (M.H[e] > e) st.push(e);
      legalize(M, st, true);
    }
  }
  res.flat = M.T.subarray(0, M.n);
  return res;
}

const toTris = (flat: ArrayLike<number> | null): Tri[] => {
  if (!flat) return []; // (fewer than three points apart, or all in a line)
  const out: Tri[] = new Array(flat.length / 3);
  for (let t = 0, k = 0; k < flat.length; t++, k += 3) out[t] = [flat[k], flat[k + 1], flat[k + 2]];
  return out;
};

export function triangulatePts(pts: Vec2[], edges: readonly (readonly number[])[] | null): { tris: Tri[]; failedEdges: number; failedPoints: number } {
  const n = pts.length, xs = new Float64Array(n), ys = new Float64Array(n);
  for (let i = 0; i < n; i++) { xs[i] = pts[i][0]; ys[i] = pts[i][1]; }
  const r = triangulateXY(xs, ys, 0, edges);
  return { tris: toTris(r.flat), failedEdges: r.failedEdges, failedPoints: r.failedPoints };
}

/**
 * Delaunay triangulation of 2D points ([x, y] or [x, y, z]; extra values ignored).
 * Returns CCW triangles [[i, j, k], ...] indexing pts2d. Duplicates (identical, or within opts.tol
 * mm) are represented by their first occurrence; non-finite points are ignored; an all-collinear
 * set gives []. opts.edges = [[i, j], ...] are forced in as constraints (constrained Delaunay).
 */
export function delaunay(pts2d: readonly (Vec2 | null | undefined)[] | null | undefined, opts: { tol?: number; edges?: readonly (readonly number[] | null | undefined)[] | null } = {}): Tri[] {
  const n = pts2d ? pts2d.length : 0;
  const xs = new Float64Array(n), ys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = pts2d?.[i];
    xs[i] = p ? +p[0] : NaN; ys[i] = p ? +p[1] : NaN;
  }
  const tol = opts.tol ?? 0;
  return toTris(triangulateXY(xs, ys, tol > 0 ? tol : 0, opts.edges).flat);
}
