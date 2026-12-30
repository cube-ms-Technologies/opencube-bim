// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Terrain maths: Delaunay TINs, interpolation, contours, grading of pads and road
// formations, cut/fill volumes and closed solids. Pure functions on plain arrays; no DOM, no three.js,
// so it runs unchanged in the browser and in Node. Millimetres, X/Y plan, Z up.
// Triangles are [i, j, k] index triples wound counter-clockwise in plan.
//
//   delaunay(pts2d, { tol, edges })            -> [[i, j, k], ...]   (src/geometry/delaunay.js)
//   buildTIN(points3d, { tol, boundary, maxEdge, breaklines, boundaryStep })
//                                              -> { pts, tris, boundary, bbox }  (+ hidden _grid, _adj, _info)
//   tinZ(tin, x, y)                            -> z | null
//   contours(tin, interval, { majorEvery, min, max }) -> [{ z, major, lines }]
//   grade(points3d, regions, opts)             -> { points, daylight, footprints }  (+ hidden ground)
//   volumeBetween(tinA, tinB, cell)            -> { cut, fill, area }
//   tinSolid(tin, baseZ)                       -> [x, y, z, ...] closed triangle soup
//   tinEdges(tin)                              -> [[[x, y, z], ...], ...] closed boundary loops

import { cross, crossings, dot, norm, polyArea, pointInPoly, polyDistance, distToSeg, walkable, tidyRing } from '../core/geom.js';
import { MOST_CROSSINGS as MOST_OUTLINE_CROSSINGS } from '../core/geom.js';
import { union, shapeArea } from '../core/clip.js';
import type { Box, Box3, Shape, Soup, Tri, Vec2, Vec3 } from './solids.js';
import { nxt, triangulatePts } from './delaunay.js';
import { entryIn } from '../core/lists.js';
import { idwZ, treeOf } from './nearest.js';
import { ringIndex } from './ringIndex.js';
import { inShapes, shapeGrid } from './shapeGrid.js';
import type { BoxedShape } from './shapeGrid.js';

export { delaunay } from './delaunay.js';

/**
 * Triangles on points [x, y, z]: the lookup grid (_grid) and half-edge twins (_adj) ride along hidden
 * once worked out, and are worked out again where they are missing (after JSON).
 */
export interface TinSurface { pts: Vec3[]; tris: Tri[]; _grid?: Grid | null; _adj?: Int32Array }
/** A TIN (buildTIN): its largest outer outline (2D, CCW), its extent, and what it could not place as asked (_info, hidden). */
export interface Tin extends TinSurface { boundary: Vec2[]; bbox: Box3; _info?: TinInfo }
/** What a TIN could not place of its constraints, and, where its boundary was laid out with points further apart than asked for, how far apart (mm). */
export interface TinInfo { failedEdges: number; failedPoints: number; widened?: number }
/** An outline with holes, as a boundary is given (the holes may be left out). */
export interface Outline { outer: Vec2[]; holes?: Vec2[][] }
/** A boundary to clip a TIN to: a polygon, an outline with holes, or a list of either. */
export type TinBoundary = Vec2[] | Outline | (Vec2[] | Outline)[];
/** What buildTIN takes besides the points. */
export interface TinOptions { tol?: number; boundary?: TinBoundary | null; maxEdge?: number; breaklines?: (Vec3 | null | undefined)[][] | null; boundaryStep?: number }
/** The contours at one height: closed loops repeat their first point. */
export interface Contour { z: number; major: boolean; lines: Vec2[][] }
/** A pad or a road formation to grade into the ground (grade). */
export interface GradeRegion { boundary3d: (Vec3 | null | undefined)[]; interior?: (Vec3 | null | undefined)[] | null; cutSlope?: number; fillSlope?: number }
/** How grade works (each has a default). */
export interface GradeOptions { spacing?: number; step?: number; fanStep?: number; maxDist?: number; clearance?: number; tol?: number; ground?: Tin | null }
/** What grade gives: the points of the proposed surface, each region's daylight line and footprint, and the existing ground (hidden). */
export interface Grading { points: Vec3[]; daylight: Vec3[][]; footprints: Vec2[][]; ground?: Tin }
/** Where two segments cross: t along the first, u along the second (0 to 1). */
export interface Crossing { t: number; u: number }

// The lookup grid of a TIN (buildGrid).
interface Grid {
  minX: number; minY: number; maxX: number; maxY: number; csx: number; csy: number; nx: number; ny: number;
  start: Int32Array; items: Int32Array; C: Float64Array; eps: number;
}
// What march finds along a ray: where it ends, how far out, why it stopped and whether it cut or filled.
interface Ray { p: Vec3; d: number; kind: 'outside' | 'daylight' | 'edge' | 'max'; mode: 'none' | 'cut' | 'fill' }
// How far apart grade puts its rays and steps along them (spacing, step, maxDist in mm; fanStep in radians).
interface GradeSteps { spacing: number; step: number; fanStep: number; maxDist: number }
// A region as graded (gradeRegion).
interface Graded { ring: Vec3[]; pad: Vec2[]; interior: Vec3[]; day: Vec3[]; fp: Vec2[]; bb: Box; padBB: Box; cut: number; fill: number }

// ================================================================================================
// Small helpers
// ================================================================================================

const valid3 = (p: Vec3 | null | undefined): p is Vec3 => !!p && Number.isFinite(+p[0]) && Number.isFinite(+p[1]) && Number.isFinite(+p[2]);
const isPt = (p: unknown): p is Vec2 => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number';
// an option's number where it is one (over 0, 0 or over, any finite), else undefined
const above0 = (v: number | undefined) => (v !== undefined && v > 0 ? v : undefined);
const from0 = (v: number | undefined) => (v !== undefined && v >= 0 ? v : undefined);
const finite = (v: number | undefined) => (v !== undefined && Number.isFinite(v) ? v : undefined);

function hide<T>(obj: object, key: string, value: T): T {
  try { Object.defineProperty(obj, key, { value, writable: true, configurable: true, enumerable: false }); } catch { /* frozen */ }
  return value;
}

function bboxOf(pts: Vec2[]): Box {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
  }
  return { minX, minY, maxX, maxY };
}

const rot = (v: Vec2, a: number): Vec2 => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };

// Merge points closer than tol (first one keeps its position). The first nPrio points are design
// data and keep their z; other merged points average their z.
function merge3(P: Vec3[], tol: number, nPrio = 0): { pts: Vec3[]; map: Int32Array } {
  const n = P.length, map = new Int32Array(n), out: Vec3[] = [], cnt: number[] = [], prio: boolean[] = [];
  if (!n) return { pts: out, map };
  const bb = bboxOf(P);
  const cs = Math.max(tol, Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY) / 1e6, 1e-9);
  const W = Math.floor((bb.maxX - bb.minX) / cs) + 3;
  const cells = new Map<number, number[]>(), t2 = tol * tol;
  for (let i = 0; i < n; i++) {
    const p = P[i];
    const cx = Math.floor((p[0] - bb.minX) / cs) + 1, cy = Math.floor((p[1] - bb.minY) / cs) + 1;
    let hit = -1;
    for (let dy = -1; dy <= 1 && hit < 0; dy++) {
      for (let dx = -1; dx <= 1 && hit < 0; dx++) {
        const list = cells.get((cy + dy) * W + cx + dx);
        if (!list) continue;
        for (const j of list) {
          const q = out[j], ex = q[0] - p[0], ey = q[1] - p[1];
          if (ex * ex + ey * ey <= t2) { hit = j; break; }
        }
      }
    }
    if (hit >= 0) {
      map[i] = hit;
      if (!prio[hit] && i >= nPrio) { out[hit][2] = (out[hit][2] * cnt[hit] + p[2]) / (cnt[hit] + 1); cnt[hit]++; }
      continue;
    }
    map[i] = out.length;
    const key = cy * W + cx;
    let list = cells.get(key);
    if (!list) { list = []; cells.set(key, list); }
    list.push(out.length);
    out.push([p[0], p[1], p[2]]); cnt.push(1); prio.push(i < nPrio);
  }
  return { pts: out, map };
}

// Twin of each half-edge 3t+k (tris[t][k] -> tris[t][(k+1)%3]); -1 on the boundary.
function adjacency(tris: Tri[], nPts: number): Int32Array {
  const H = new Int32Array(tris.length * 3).fill(-1);
  const open = new Map<number, number>();
  for (let t = 0; t < tris.length; t++) {
    const tr = tris[t];
    for (let k = 0; k < 3; k++) {
      const a = tr[k], b = tr[(k + 1) % 3], e = t * 3 + k;
      const r = open.get(b * nPts + a);
      if (r !== undefined) { H[e] = r; H[r] = e; open.delete(b * nPts + a); } else open.set(a * nPts + b, e);
    }
  }
  return H;
}

// Boundary loops as vertex-index lists: outer loops CCW, holes CW. Pinched vertices are followed
// around their own fan, so each loop stays simple.
function boundaryLoops(tris: Tri[], H: Int32Array): number[][] {
  const loops: number[][] = [], seen = new Uint8Array(H.length);
  const vtx = (e: number) => tris[(e / 3) | 0][e % 3];
  for (let e0 = 0; e0 < H.length; e0++) {
    if (H[e0] !== -1 || seen[e0]) continue;
    const loop: number[] = [];
    let e = e0;
    for (let g = 0; g <= H.length; g++) {
      seen[e] = 1; loop.push(vtx(e));
      let f = nxt(e);
      for (let r = 0; H[f] !== -1 && r < H.length; r++) f = nxt(H[f]);
      e = f;
      if (e === e0 || seen[e]) break;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

// The most cells, all triangles together, a TIN's lookup grid lists them in, beyond four for each triangle.
const MOST_GRID_ITEMS = 4e6;
// Uniform grid over the plan extent; each cell lists the triangles whose bbox overlaps it.
// C holds per triangle: x0, y0, the inverse barycentric matrix (4) and the three z values.
function buildGrid(pts: Vec3[], tris: Tri[]): Grid | null {
  const nt = tris.length;
  if (!nt) return null;
  const bb = bboxOf(pts);
  const w = Math.max(bb.maxX - bb.minX, 1e-6), h = Math.max(bb.maxY - bb.minY, 1e-6);
  const cs0 = Math.sqrt((w * h) / Math.max(1, nt / 2));
  let nx = Math.max(1, Math.min(1024, Math.ceil(w / cs0))), ny = Math.max(1, Math.min(1024, Math.ceil(h / cs0)));
  const C = new Float64Array(nt * 9), R = new Int32Array(nt * 4);
  const ci = (v: number, n: number) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  for (let t = 0; t < nt; t++) {
    const a = pts[tris[t][0]], b = pts[tris[t][1]], c = pts[tris[t][2]];
    const x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = c[0] - a[0], y2 = c[1] - a[1];
    const det = x1 * y2 - x2 * y1, o = t * 9;
    C[o] = a[0]; C[o + 1] = a[1];
    if (det !== 0 && Number.isFinite(det)) { C[o + 2] = y2 / det; C[o + 3] = -x2 / det; C[o + 4] = -y1 / det; C[o + 5] = x1 / det; }
    else C[o + 2] = C[o + 3] = C[o + 4] = C[o + 5] = NaN;
    C[o + 6] = a[2]; C[o + 7] = b[2]; C[o + 8] = c[2];
  }
  // (each triangle is listed in every cell its extent covers: where long thin triangles would list more than
  // MOST_GRID_ITEMS in all, the cells are made larger until they do not)
  let csx = w / nx, csy = h / ny;
  for (;;) {
    let total = 0;
    for (let t = 0; t < nt; t++) {
      const a = pts[tris[t][0]], b = pts[tris[t][1]], c = pts[tris[t][2]], r = t * 4;
      R[r] = ci(Math.floor((Math.min(a[0], b[0], c[0]) - bb.minX) / csx), nx);
      R[r + 1] = ci(Math.floor((Math.min(a[1], b[1], c[1]) - bb.minY) / csy), ny);
      R[r + 2] = ci(Math.floor((Math.max(a[0], b[0], c[0]) - bb.minX) / csx), nx);
      R[r + 3] = ci(Math.floor((Math.max(a[1], b[1], c[1]) - bb.minY) / csy), ny);
      total += (R[r + 2] - R[r] + 1) * (R[r + 3] - R[r + 1] + 1);
    }
    if (total <= MOST_GRID_ITEMS + 4 * nt || (nx === 1 && ny === 1)) break;
    nx = Math.max(1, nx >> 1); ny = Math.max(1, ny >> 1); csx = w / nx; csy = h / ny;
  }
  const start = new Int32Array(nx * ny + 1);
  for (let t = 0; t < nt; t++) {
    const r = t * 4;
    for (let y = R[r + 1]; y <= R[r + 3]; y++) for (let x = R[r]; x <= R[r + 2]; x++) start[y * nx + x + 1]++;
  }
  for (let i = 1; i <= nx * ny; i++) start[i] += start[i - 1];
  const items = new Int32Array(start[nx * ny]), fill = start.slice(0, nx * ny);
  for (let t = 0; t < nt; t++) {
    const r = t * 4;
    for (let y = R[r + 1]; y <= R[r + 3]; y++) for (let x = R[r]; x <= R[r + 2]; x++) items[fill[y * nx + x]++] = t;
  }
  const eps = 1e-9 * Math.max(w, h) + 1e-9;
  return { minX: bb.minX, minY: bb.minY, maxX: bb.maxX, maxY: bb.maxY, csx, csy, nx, ny, start, items, C, eps };
}

const gridOf = (tin: TinSurface): Grid | null => tin._grid || (tin.tris?.length ? hide(tin, '_grid', buildGrid(tin.pts, tin.tris)) : null);
const adjOf = (tin: TinSurface): Int32Array => tin._adj || hide(tin, '_adj', adjacency(tin.tris, tin.pts.length));

function finishTIN(pts: Vec3[], tris: Tri[]): Tin {
  if (tris.length) {
    const used = new Int32Array(pts.length).fill(-1);
    for (const t of tris) { used[t[0]] = 0; used[t[1]] = 0; used[t[2]] = 0; }
    const np: Vec3[] = [];
    for (let i = 0; i < pts.length; i++) if (used[i] === 0) { used[i] = np.length; np.push(pts[i]); }
    tris = tris.map((t) => [used[t[0]], used[t[1]], used[t[2]]]);
    pts = np;
  }
  const bbox = { minX: 0, minY: 0, maxX: 0, maxY: 0, minZ: 0, maxZ: 0 };
  if (pts.length) {
    Object.assign(bbox, bboxOf(pts));
    bbox.minZ = Infinity; bbox.maxZ = -Infinity;
    for (const p of pts) { if (p[2] < bbox.minZ) bbox.minZ = p[2]; if (p[2] > bbox.maxZ) bbox.maxZ = p[2]; }
  }
  const tin: Tin = { pts, tris, boundary: [], bbox };
  const H = hide(tin, '_adj', adjacency(tris, pts.length));
  hide(tin, '_grid', buildGrid(pts, tris));
  let bestA = 0;
  for (const loop of boundaryLoops(tris, H)) {
    const poly = loop.map((i) => [pts[i][0], pts[i][1]]);
    const a = polyArea(poly);
    if (a > bestA) { bestA = a; tin.boundary = poly; }
  }
  return tin;
}

// Normalise a boundary (polygon, shape {outer, holes} or a list of either) to simple shapes.
function toShapes(b: TinBoundary): BoxedShape[] {
  let list: (Vec2[] | Outline)[] = [];
  if (Array.isArray(b) && isPt(b[0])) list = [b as Vec2[]];
  else if (b && (b as Outline).outer) list = [b as Outline];
  else if (Array.isArray(b)) list = b as (Vec2[] | Outline)[];
  const xy = (r: Vec2[] | undefined) => (r || []).filter(isPt).map((p) => [+p[0], +p[1]]).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const clean: (Vec2[] | Shape)[] = [];
  for (const s of list) {
    if (Array.isArray(s)) { const r = xy(s); if (r.length >= 3) clean.push(r); }
    else if (s?.outer) { const r = xy(s.outer); if (r.length >= 3) clean.push({ outer: r, holes: (s.holes || []).map(xy).filter((h) => h.length >= 3) }); }
  }
  if (!clean.length) return [];
  // (refused where Clipper could not work it out in time: more points than a boundary may have once each ring
  // is tidied as an outline is, or edges that cross more often than an outline's may. A ring that goes round
  // more than once is joined once round; any other as it is given, so that the surface is as it was.)
  const n = (x: number) => x.toLocaleString('en');
  const once = (r: Vec2[]) => { const t = tidyRing(r); return { t, use: t.length * 2 <= r.length ? t : r }; };
  const tidy = clean.map((s) => (Array.isArray(s) ? [once(s)] : [once(s.outer), ...s.holes.map(once)]));
  const tidied = tidy.flat().map((x) => x.t).filter((r) => r.length >= 3);
  const corners = tidied.reduce((k, r) => k + r.length, 0);
  if (corners > MOST_BOUNDARY_CORNERS) {
    throw new Error(`its boundary has ${n(corners)} points, more than the ${n(MOST_BOUNDARY_CORNERS)} it may have`);
  }
  // (counted on the rings Clipper is given: a ring kept as it was given may cross itself where its tidied one
  // does not, in spikes tidying took out)
  const used = tidy.flat().map((x) => x.use).filter((r) => r.length >= 3);
  if (crossings(used, MOST_OUTLINE_CROSSINGS) > MOST_OUTLINE_CROSSINGS) {
    throw new Error(`its boundary crosses itself more than the ${n(MOST_OUTLINE_CROSSINGS)} times it may`);
  }
  const joined = clean.map((s, i) => {
    const [outer, ...holes] = tidy[i].map((x) => x.use);
    return Array.isArray(s) ? outer : { outer, holes };
  });
  let shapes: Shape[];
  try { shapes = union(joined); } catch { return []; }
  return shapes.filter((s) => shapeArea(s) > 1e-3).map((s) => {
    const holes = s.holes || [];
    return { outer: s.outer, holes, bb: bboxOf(s.outer), inside: [s.outer, ...holes].map(ringIndex) };
  });
}

function segX(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): Crossing | null {
  const rx = a2[0] - a1[0], ry = a2[1] - a1[1], sx = b2[0] - b1[0], sy = b2[1] - b1[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) <= 1e-12 * (Math.abs(rx * sy) + Math.abs(ry * sx)) || den === 0) return null;
  const qx = b1[0] - a1[0], qy = b1[1] - a1[1];
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u };
}

// Iterate the triangles whose grid cells overlap a box.
function trisInBox(g: Grid | null, x0: number, y0: number, x1: number, y1: number, stamp: Int32Array, mark: number, fn: (t: number) => void): void {
  if (!g || x1 < g.minX || x0 > g.maxX || y1 < g.minY || y0 > g.maxY) return;
  const ci = (v: number, n: number) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  const cx0 = ci(Math.floor((x0 - g.minX) / g.csx), g.nx), cx1 = ci(Math.floor((x1 - g.minX) / g.csx), g.nx);
  const cy0 = ci(Math.floor((y0 - g.minY) / g.csy), g.ny), cy1 = ci(Math.floor((y1 - g.minY) / g.csy), g.ny);
  for (let y = cy0; y <= cy1; y++) {
    for (let x = cx0; x <= cx1; x += 1) {
      const c = y * g.nx + x;
      for (let k: number = g.start[c]; k < g.start[c + 1]; k++) {
        const t = g.items[k];
        if (stamp[t] === mark) continue;
        stamp[t] = mark;
        fn(t);
      }
    }
  }
}

// Points along a boundary ring carrying the surface: ring vertices, every crossing with a TIN edge
// (z exact on the edge) and regular subdivisions; outside the hull z comes from the nearest points.
// Extra points within `tol` of a ring vertex are left out so the vertex itself survives merging.
// Each crossing is counted in `crossed`, for all a boundary's rings: an Error once there are more than crossed.most.
function ringOnSurface(ring: Vec2[], tin: TinSurface | null, pts: Vec3[], step: number, tol: number, crossed: { count: number; most: number }): Vec3[] {
  const out: Vec3[] = [], n = ring.length;
  const g = tin ? gridOf(tin) : null;
  const stamp = tin ? new Int32Array(tin.tris.length).fill(-1) : null;
  const zAt = (x: number, y: number) => { const z = tin ? tinZ(tin, x, y) : null; return z !== null ? z : idwZ(treeOf(pts), x, y); };
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const items = [[0, zAt(a[0], a[1])]];
    if (g && tin && stamp) {
      const seen = new Set<number>();
      trisInBox(g, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), stamp, i, (t) => {
        const tr = tin.tris[t];
        for (let k = 0; k < 3; k++) {
          const p = tr[k], q = tr[(k + 1) % 3];
          const key = p < q ? p * tin.pts.length + q : q * tin.pts.length + p;
          if (seen.has(key)) continue;
          seen.add(key);
          const P = tin.pts[p], Q = tin.pts[q];
          const X = segX(a, b, P, Q);
          if (!X || X.t <= 1e-9 || X.t >= 1 - 1e-9) continue;
          items.push([X.t, P[2] + X.u * (Q[2] - P[2])]);
          if (++crossed.count > crossed.most) {
            throw new Error(`its boundary crosses the edges between its points more than the ${crossed.most.toLocaleString('en')} times it may`);
          }
        }
      });
    }
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const m = step > 0 ? Math.min(10000, Math.ceil(len / step)) : 1;
    for (let j = 1; j < m; j++) {
      const t = j / m;
      items.push([t, zAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)]);
    }
    items.sort((p, q) => p[0] - q[0]);
    const keep = Math.max(tol, 1e-9);
    for (const [t, z] of items) {
      if (t > 0 && (t * len <= keep || (1 - t) * len <= keep)) continue;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z]);
    }
  }
  return out;
}

/**
 * The most points one surface is made from (a terrain's survey points): its work grows with them, about a
 * second for each 60,000. A project with an element of more points is refused as it is read, and Import Survey
 * Points refuses more.
 */
export const MOST_SURVEY_POINTS = 1000000;
/** The most points a TIN's boundary may have, all its rings together, each tidied as an outline is. */
export const MOST_BOUNDARY_CORNERS = 50000;
/**
 * The most points the boundary of one TIN is laid out with (its corners and the points put between them, all its rings
 * together), or twice the survey's points where that is more: a boundary round a survey, even one of a long narrow
 * strip, takes fewer than two for each of its points at their spacing. It may cross the surface's edges twice as
 * many times again (a rectangle across a survey of two lines crosses about two for each point).
 */
export const MOST_BOUNDARY_POINTS = 5000;
const mostAlong = (surveyed: number) => Math.max(MOST_BOUNDARY_POINTS, 2 * surveyed);
// The spacing of the points put along a boundary's edges: `step`, or wider where that would put more than `most`
// along all its rings together, its corners among them. A boundary of nearly that many corners or more still has room
// for a tenth of it between them. Where it crosses an edge of the surface a point is put too, besides these.
function boundaryStep(rings: Vec2[][], step: number, most: number): number {
  const edges = rings.flatMap((r) => r.map((a, i) => { const b = r[(i + 1) % r.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }));
  const length = edges.reduce((s, l) => s + l, 0), between = edges.reduce((n, l) => n + Math.max(0, Math.ceil(l / step) - 1), 0);
  // (at a wider step, each edge takes at most length / step of them)
  const room = Math.max(most - edges.length, most / 10);
  return between > room ? Math.max(step, length / room) : step;
}

function meanSpacing(pts: Vec3[], tris: Tri[]): number {
  let area = 0;
  for (const [i, j, k] of tris) {
    const a = pts[i], b = pts[j], c = pts[k];
    area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  }
  if (!(area > 0)) { const bb = bboxOf(pts); area = Math.max((bb.maxX - bb.minX) * (bb.maxY - bb.minY), 1); }
  return Math.sqrt(area / Math.max(pts.length, 1));
}

// Peel triangles with an edge longer than maxEdge from the outside in (no interior holes).
function peel(pts: Vec3[], tris: Tri[], maxEdge: number): Tri[] {
  const H = adjacency(tris, pts.length), alive = new Uint8Array(tris.length).fill(1), m2 = maxEdge * maxEdge;
  const long = (t: number) => {
    const tr = tris[t];
    for (let k = 0; k < 3; k++) {
      const a = pts[tr[k]], b = pts[tr[(k + 1) % 3]];
      if ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 > m2) return true;
    }
    return false;
  };
  const queue: number[] = [];
  for (let e = 0; e < H.length; e++) if (H[e] === -1) queue.push((e / 3) | 0);
  for (let t = queue.pop(); t !== undefined; t = queue.pop()) {
    if (!alive[t] || !long(t)) continue;
    alive[t] = 0;
    for (let k = 0; k < 3; k++) {
      const tw = H[t * 3 + k];
      if (tw === -1) continue;
      H[tw] = -1;
      queue.push((tw / 3) | 0);
    }
  }
  return tris.filter((_, t) => alive[t]);
}

// ================================================================================================
// TIN
// ================================================================================================

/**
 * Build a TIN from [x, y, z] points (mm).
 *   opts.tol        merge distance for near-duplicates, default 1 mm (merged z = mean)
 *   opts.boundary   closed 2D polygon, shape {outer, holes} or list of them; the surface is clipped
 *                   exactly to it (constrained edges along the boundary; boundary points take z from
 *                   the surface, or inverse-distance from the 4 nearest points outside the hull).
 *                   It is cleaned with Clipper (self-intersections resolved, vertices on 0.01 mm).
 *                   Default: the convex hull.
 *   opts.maxEdge    peel hull triangles with any edge longer than this, from the outside in
 *   opts.breaklines [[[x, y, z], ...], ...] polylines forced in as triangle edges (their z wins);
 *                   a segment crossing an earlier constraint is skipped and counted in _info
 *   opts.boundaryStep spacing of extra boundary points, default the mean point spacing
 * Returns { pts, tris, boundary, bbox: {minX, minY, maxX, maxY, minZ, maxZ} }; pts holds only the
 * vertices used (all deduplicated points when nothing triangulates), `boundary` is the largest
 * outer outline (2D, CCW). Non-enumerable _grid (lookup index), _adj (half-edge twins) and _info
 * ({ failedEdges, failedPoints, widened }) ride along; _grid/_adj are rebuilt on demand after JSON.
 * Treat the TIN as immutable.
 */
export function buildTIN(points3d: readonly (Vec3 | null | undefined)[] | null | undefined, opts: TinOptions = {}): Tin {
  const tol = from0(opts.tol) ?? 1;
  const raw: Vec3[] = [];
  for (const p of points3d || []) if (valid3(p)) raw.push([+p[0], +p[1], +p[2]]);
  const prio: Vec3[] = [], bsegs: [number, number][] = [];
  for (const line of opts.breaklines || []) {
    const l = (line || []).filter(valid3);
    if (l.length < 2) continue;
    const base = prio.length;
    for (const p of l) prio.push([+p[0], +p[1], +p[2]]);
    for (let i = 0; i + 1 < l.length; i++) bsegs.push([base + i, base + i + 1]);
  }
  const m0 = merge3(prio.concat(raw), tol, prio.length);
  let pts = m0.pts;
  const cons = bsegs.map(([a, b]) => [m0.map[a], m0.map[b]]).filter(([a, b]) => a !== b);
  let tr = triangulatePts(pts, cons);
  let tris = tr.tris;
  const info: TinInfo = { failedEdges: tr.failedEdges, failedPoints: tr.failedPoints };

  if (opts.boundary) {
    const shapes = toShapes(opts.boundary);
    if (!shapes.length || !pts.length) return finishTIN([], []);
    const tmp = tris.length ? { pts, tris } : null;
    const rings = shapes.flatMap((s) => [s.outer, ...s.holes]);
    const asked = above0(opts.boundaryStep) ?? meanSpacing(pts, tris), most = mostAlong(pts.length);
    const step = boundaryStep(rings, asked, most);
    if (step > asked) info.widened = step;
    const crossed = { count: 0, most: 2 * most };
    const ringPts: Vec3[] = [], ringSegs: [number, number][] = [];
    for (const ring of rings) {
      const dense = ringOnSurface(ring, tmp, pts, step, tol, crossed);
      const base = ringPts.length;
      for (const p of dense) ringPts.push(p);
      for (let i = 0; i < dense.length; i++) ringSegs.push([base + i, base + ((i + 1) % dense.length)]);
    }
    const grid = shapeGrid(shapes);
    const keptIdx = new Int32Array(pts.length).fill(-1), kept: Vec3[] = [];
    pts.forEach((p, i) => { if (inShapes(grid, p[0], p[1])) { keptIdx[i] = kept.length; kept.push(p); } });
    const m1 = merge3(ringPts.concat(kept), tol, ringPts.length);
    const nr = ringPts.length, cons2: number[][] = [];
    for (const [a, b] of ringSegs) { const i = m1.map[a], j = m1.map[b]; if (i !== j) cons2.push([i, j]); }
    for (const [a, b] of cons) {
      if (keptIdx[a] < 0 || keptIdx[b] < 0) continue;
      const i = m1.map[nr + keptIdx[a]], j = m1.map[nr + keptIdx[b]];
      if (i !== j) cons2.push([i, j]);
    }
    pts = m1.pts;
    tr = triangulatePts(pts, cons2);
    info.failedEdges = tr.failedEdges; info.failedPoints = tr.failedPoints;
    tris = tr.tris.filter((t) => {
      const a = pts[t[0]], b = pts[t[1]], c = pts[t[2]];
      return inShapes(grid, (a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3);
    });
  }
  const maxEdge = above0(opts.maxEdge);
  if (maxEdge && tris.length) tris = peel(pts, tris, maxEdge);
  const tin = finishTIN(pts, tris);
  hide(tin, '_info', info); // constraint segments or points that could not be placed
  return tin;
}

/** Z at (x, y) by barycentric interpolation, or null outside the TIN. Grid-indexed. */
export function tinZ(tin: TinSurface | null | undefined, x: number, y: number): number | null {
  const g = tin ? gridOf(tin) : null;
  if (!g || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < g.minX - g.eps || x > g.maxX + g.eps || y < g.minY - g.eps || y > g.maxY + g.eps) return null;
  let cx = Math.floor((x - g.minX) / g.csx), cy = Math.floor((y - g.minY) / g.csy);
  if (cx < 0) cx = 0; else if (cx >= g.nx) cx = g.nx - 1;
  if (cy < 0) cy = 0; else if (cy >= g.ny) cy = g.ny - 1;
  const c = cy * g.nx + cx, C = g.C, items = g.items;
  for (let k = g.start[c], e = g.start[c + 1]; k < e; k += 1) {
    const o = items[k] * 9;
    const dx = x - C[o], dy = y - C[o + 1];
    const l1 = C[o + 2] * dx + C[o + 3] * dy, l2 = C[o + 4] * dx + C[o + 5] * dy, l0 = 1 - l1 - l2;
    if (l0 >= -1e-9 && l1 >= -1e-9 && l2 >= -1e-9) return C[o + 6] * l0 + C[o + 7] * l1 + C[o + 8] * l2;
  }
  return null;
}

// ================================================================================================
// Contours
// ================================================================================================

/**
 * Contours by marching triangles, stitched into continuous polylines through shared TIN edges.
 * Returns [{ z, major, lines: [[[x, y], ...], ...] }] sorted by z, levels with lines only.
 * Closed loops repeat their first point at the end. Lines run with higher ground on their left
 * (so loops round a hill are CCW). A vertex exactly on a level counts as above it (nudge), so
 * contours through vertices stay single and continuous. major: z is a multiple of
 * interval * (opts.majorEvery || 5). opts.min / opts.max limit the levels. At most MOST_LEVELS
 * levels are drawn, and the triangles cross at most MOST_CROSSINGS of them all together: a surface
 * higher than that many intervals, or steep over that many triangles, has its interval widened.
 */
export const MOST_LEVELS = 10000, MOST_CROSSINGS = 1e6;
export function contours(tin: TinSurface | null | undefined, interval: number, opts: { majorEvery?: number; min?: number; max?: number } = {}): Contour[] {
  const out: Contour[] = [];
  const pts = tin?.pts, tris = tin?.tris;
  if (!(interval > 0) || !pts || !tris?.length) return out;
  // (a point far above or below the rest would ask for a level every interval between them: past
  // MOST_LEVELS, the interval is the smallest whole multiple of itself that keeps to that many)
  let zLo = Infinity, zHi = -Infinity;
  for (const p of pts) { if (p[2] < zLo) zLo = p[2]; if (p[2] > zHi) zHi = p[2]; }
  const levelCount = (zHi - zLo) / interval;
  if (!Number.isFinite(levelCount)) return out;
  if (levelCount > MOST_LEVELS) interval *= Math.ceil(levelCount / MOST_LEVELS);
  // (the work is the levels each triangle crosses, all together: past MOST_CROSSINGS, the interval is a
  // whole multiple of itself again, about that many times fewer)
  const zMin = finite(opts.min) ?? -Infinity, zMax = finite(opts.max) ?? Infinity;
  let crossings = 0;
  for (const tr of tris) {
    const z0 = pts[tr[0]][2], z1 = pts[tr[1]][2], z2 = pts[tr[2]][2];
    const lo = Math.max(Math.min(z0, z1, z2), zMin), hi = Math.min(Math.max(z0, z1, z2), zMax);
    if (hi > lo) crossings += Math.floor(hi / interval) - Math.floor(lo / interval);
  }
  if (crossings > MOST_CROSSINGS) interval *= Math.ceil(crossings / MOST_CROSSINGS);
  const me = Math.max(1, Math.round(opts.majorEvery || 5)), N = pts.length;
  const kMin = Number.isFinite(zMin) ? Math.ceil(zMin / interval) : -Infinity;
  const kMax = Number.isFinite(zMax) ? Math.floor(zMax / interval) : Infinity;
  const levels = new Map<number, { s: number[]; e: number[]; ps: Vec2[]; pe: Vec2[] }>(); // k -> { s: [startKey...], e: [endKey...], ps: [pt...], pe: [pt...] }
  const at = (i: number, j: number, L: number): Vec2 => {
    const a = pts[i], b = pts[j], dz = b[2] - a[2];
    let t = dz !== 0 ? (L - a[2]) / dz : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  for (const tr of tris) {
    const z0 = pts[tr[0]][2], z1 = pts[tr[1]][2], z2 = pts[tr[2]][2];
    const lo = Math.min(z0, z1, z2), hi = Math.max(z0, z1, z2);
    const k0 = Math.max(Math.floor(lo / interval), kMin), k1 = Math.min(Math.ceil(hi / interval), kMax);
    if (!walkable(k0, k1)) continue; // (heights so far, or an interval so small, that its contours cannot be counted)
    for (let k = k0; k <= k1; k++) {
      const L = k * interval;
      if (!(lo < L && hi >= L)) continue;
      const up = [z0 >= L, z1 >= L, z2 >= L];
      let sKey = -1, eKey = -1, sPt: Vec2 | null = null, ePt: Vec2 | null = null;
      for (let e = 0; e < 3; e++) {
        const f = (e + 1) % 3;
        if (up[e] === up[f]) continue;
        const i = Math.min(tr[e], tr[f]), j = Math.max(tr[e], tr[f]);
        if (up[e]) { sKey = i * N + j; sPt = at(i, j, L); } else { eKey = i * N + j; ePt = at(i, j, L); }
      }
      if (sKey < 0 || eKey < 0 || !sPt || !ePt) continue;
      const lv = entryIn(levels, k, () => ({ s: [], e: [], ps: [], pe: [] }));
      lv.s.push(sKey); lv.e.push(eKey); lv.ps.push(sPt); lv.pe.push(ePt);
    }
  }
  const same = (a: Vec2, b: Vec2) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
  for (const [k, lv] of [...levels].sort(([a], [b]) => a - b)) {
    const n = lv.s.length;
    const byStart = new Map<number, number>(), ends = new Set(lv.e);
    for (let i = 0; i < n; i++) byStart.set(lv.s[i], i);
    const used = new Uint8Array(n), lines: Vec2[][] = [];
    const walk = (s0: number) => {
      const line = [lv.ps[s0]];
      let s = s0, closed = false;
      for (;;) {
        used[s] = 1;
        line.push(lv.pe[s]);
        const nx = byStart.get(lv.e[s]);
        if (nx === undefined) break;
        if (nx === s0) { closed = true; break; }
        if (used[nx]) break;
        s = nx;
      }
      const clean = [line[0]];
      for (let i = 1; i < line.length; i++) if (!same(line[i], clean[clean.length - 1])) clean.push(line[i]);
      if (closed) {
        if (clean.length > 1 && same(clean[clean.length - 1], clean[0])) clean.pop();
        if (clean.length >= 2) { clean.push(clean[0]); lines.push(clean); }
      } else if (clean.length >= 2) lines.push(clean);
    };
    for (let i = 0; i < n; i++) if (!used[i] && !ends.has(lv.s[i])) walk(i); // open lines first
    for (let i = 0; i < n; i++) if (!used[i]) walk(i); // then closed loops
    if (lines.length) out.push({ z: k * interval, major: ((k % me) + me) % me === 0, lines });
  }
  return out;
}

// ================================================================================================
// Grading
// ================================================================================================

// Walk outward from p (design z = p[2]) along unit u until the design slope meets the ground.
// f scales the slope rate (1 along an edge normal, cos(half angle) on a reflex-corner bisector).
function march(ground: TinSurface, p: Vec3, u: Vec2, f: number, cutS: number, fillS: number, o: GradeSteps): Ray {
  const x0 = p[0], y0 = p[1], z0 = p[2];
  const g0 = tinZ(ground, x0, y0);
  if (g0 === null) return { p: [x0, y0, z0], d: 0, kind: 'outside', mode: 'none' };
  if (Math.abs(g0 - z0) <= 0.5) return { p: [x0, y0, z0], d: 0, kind: 'daylight', mode: 'none' };
  const cut = g0 > z0, sg = cut ? 1 : -1, k = cut ? f / cutS : -f / fillS;
  const mode = cut ? 'cut' : 'fill';
  const F = (d: number) => {
    const g = tinZ(ground, x0 + u[0] * d, y0 + u[1] * d);
    return g === null ? null : { f: sg * (z0 + k * d - g), g };
  };
  const pointAt = (d: number, z: number): Vec3 => [x0 + u[0] * d, y0 + u[1] * d, z];
  const solve = (a: number, fa: number, b: number, fb: number): Ray => {
    let side = 0, c = b, gc: { f?: number; g: number } | null = F(b);
    for (let i = 0; i < 80 && b - a > 0.01; i++) {
      c = fb === fa ? (a + b) / 2 : (a * fb - b * fa) / (fb - fa);
      if (!(c > a && c < b)) c = (a + b) / 2;
      const r = F(c);
      if (!r) { b = c; fb = 0; continue; }
      gc = r;
      if (Math.abs(r.f) < 0.01) break;
      if (r.f >= 0) { b = c; fb = r.f; if (side === -1) fa /= 2; side = -1; }
      else { a = c; fa = r.f; if (side === 1) fb /= 2; side = 1; }
    }
    if (!gc) gc = F(a) || { g: z0 + k * a };
    return { p: pointAt(c, gc.g), d: c, kind: 'daylight', mode };
  };
  let lo = 0, flo = sg * (z0 - g0);
  for (let d = Math.min(o.step, o.maxDist); ; d = Math.min(d + o.step, o.maxDist)) {
    const r = F(d);
    if (r === null) {
      let a = lo, b = d;
      for (let i = 0; i < 50 && b - a > 0.05; i++) { const m = (a + b) / 2; if (F(m) === null) b = m; else a = m; }
      const ra = F(a);
      if (ra && ra.f >= 0) return solve(lo, flo, a, ra.f);
      return { p: pointAt(a, z0 + k * a), d: a, kind: 'edge', mode };
    }
    if (r.f >= 0) return solve(lo, flo, d, r.f);
    if (d >= o.maxDist) return { p: pointAt(d, z0 + k * d), d, kind: 'max', mode };
    lo = d; flo = r.f;
  }
}

function cleanLoop3(list: readonly (Vec3 | null | undefined)[] | null | undefined, tol: number): Vec3[] {
  const out: Vec3[] = [];
  for (const p of list || []) {
    if (!valid3(p)) continue;
    const q = [+p[0], +p[1], +p[2]], l = out[out.length - 1];
    if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > tol) out.push(q);
  }
  while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= tol) out.pop();
  return out;
}

// The cells of a grid (of side cs) a box covers, [x0, y0, x1, y1], or null past `most` of them.
function cellsOf(x0: number, y0: number, x1: number, y1: number, cs: number, most = 4096): number[] | null {
  const c = [Math.floor(x0 / cs), Math.floor(y0 / cs), Math.floor(x1 / cs), Math.floor(y1 / cs)];
  return c.every(Number.isFinite) && (c[2] - c[0] + 1) * (c[3] - c[1] + 1) <= most ? c : null;
}
const meanLength = (P: Vec2[], closed: boolean): number => {
  let s = 0;
  for (let i = 0, n = P.length; i < (closed ? n : n - 1); i++) s += Math.hypot(P[(i + 1) % n][0] - P[i][0], P[(i + 1) % n][1] - P[i][1]);
  return s / Math.max(1, P.length);
};

// The first crossing of a closed loop's segments from segment `from` on: the lowest i, and for it the
// lowest j > i + 1, whose segments cross ({ i, j, X }), or null. As comparing each segment with every
// later one, but only segments whose boxes share a cell of a grid are compared.
export function firstCrossing(P: Vec2[], from: number): { i: number; j: number; X: Crossing } | null {
  const n = P.length;
  const cs = Math.max(meanLength(P, true), 1e-6);
  const cells = new Map<string, number[]>(), wide: number[] = [];
  const box = (k: number): [number, number, number, number] => { const a = P[k], b = P[(k + 1) % n]; return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
  for (let j = 0; j < n; j++) {
    const c = cellsOf(...box(j), cs);
    if (!c) { wide.push(j); continue; }
    for (let x = c[0]; x <= c[2]; x++) for (let y = c[1]; y <= c[3]; y++) {
      const key = `${x},${y}`;
      const list = cells.get(key);
      if (list) list.push(j); else cells.set(key, [j]);
    }
  }
  for (let i = from; i < n; i++) {
    const a1 = P[i], a2 = P[(i + 1) % n];
    const [ax0, ay0, ax1, ay1] = box(i);
    const best: { j: number; X?: Crossing } = { j: -1 };
    const tryJ = (j: number) => {
      if (j < i + 2 || j >= n || (i === 0 && j === n - 1) || (best.j >= 0 && j >= best.j)) return;
      const b1 = P[j], b2 = P[(j + 1) % n];
      if (Math.max(b1[0], b2[0]) < ax0 || Math.min(b1[0], b2[0]) > ax1 || Math.max(b1[1], b2[1]) < ay0 || Math.min(b1[1], b2[1]) > ay1) return;
      const X = segX(a1, a2, b1, b2);
      if (X) { best.j = j; best.X = X; }
    };
    const c = cellsOf(ax0, ay0, ax1, ay1, cs);
    if (!c) for (let j = i + 2; j < n; j++) tryJ(j); // (a segment over many cells: compared with every later one)
    else {
      for (let x = c[0]; x <= c[2]; x++) for (let y = c[1]; y <= c[3]; y++) for (const j of cells.get(`${x},${y}`) || []) tryJ(j);
      for (const j of wide) tryJ(j);
    }
    if (best.X) return { i, j: best.j, X: best.X };
  }
  return null;
}

// Whether every point of `pts` is inside the closed outline `poly` or within d of it: as
// pointInPoly(p, poly) || polyDistance(p, poly) <= d for each, with the same arithmetic, but only from
// the edges that can matter (for the count of crossings, those whose height takes in p's; for the
// distance, those whose box comes within d of p).
export function allInOrNear(pts: Vec2[], poly: Vec2[], d: number): boolean {
  const n = poly.length;
  if (!pts.length) return true;
  if (n < 3) return false;
  const bb = bboxOf(poly);
  const rows = Math.max(1, Math.min(n, 4096)), rh = Math.max(bb.maxY - bb.minY, 1e-9) / rows;
  const rowOf = (y: number) => Math.min(rows - 1, Math.max(0, Math.floor((y - bb.minY) / rh)));
  const byRow: number[][] = Array.from({ length: rows }, () => []);
  const cs = Math.max(meanLength(poly, true), d * 4, 1e-6);
  const cells = new Map<string, number[]>(), wide: number[] = [];
  for (let k = 0; k < n; k += 1) { // (edge k: from poly[k] to poly[k + 1])
    const a = poly[k], b = poly[(k + 1) % n];
    // (a level edge never changes the count: it is left out of the rows)
    if (a[1] !== b[1]) for (let r = rowOf(Math.min(a[1], b[1])); r <= rowOf(Math.max(a[1], b[1])); r++) byRow[r].push(k);
    const c = cellsOf(Math.min(a[0], b[0]) - d, Math.min(a[1], b[1]) - d, Math.max(a[0], b[0]) + d, Math.max(a[1], b[1]) + d, cs);
    if (!c) { wide.push(k); continue; }
    for (let x = c[0]; x <= c[2]; x++) for (let y = c[1]; y <= c[3]; y++) {
      const key = `${x},${y}`;
      const list = cells.get(key);
      if (list) list.push(k); else cells.set(key, [k]);
    }
  }
  const near = (p: Vec2, k: number) => distToSeg(p, poly[k], poly[(k + 1) % n]) <= d;
  return pts.every((p) => {
    if (p[1] >= bb.minY && p[1] <= bb.maxY) {
      let inside = false;
      for (const k of byRow[rowOf(p[1])]) {
        const a = poly[(k + 1) % n], b = poly[k]; // (as pointInPoly takes them)
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      if (inside) return true;
    }
    return (cells.get(`${Math.floor(p[0] / cs)},${Math.floor(p[1] / cs)}`) || []).some((k) => near(p, k)) || wide.some((k) => near(p, k));
  });
}

// Remove self-intersections of a closed loop: at each crossing keep the side with the larger
// signed area (the twisted bow-ties of crossing rays are negative and get dropped).
function untangle(loop: Vec3[]): Vec3[] {
  let P = loop;
  let from = 0;
  for (let guard = 0; guard < 100000; guard++) {
    const n = P.length;
    if (n < 4) return P;
    const found = firstCrossing(P, from);
    if (!found) return P;
    const { i, j, X } = found;
    const a1 = P[i], a2 = P[(i + 1) % n], b1 = P[j], b2 = P[(j + 1) % n];
    const za = a1[2] + (a2[2] - a1[2]) * X.t, zb = b1[2] + (b2[2] - b1[2]) * X.u;
    const x = [a1[0] + (a2[0] - a1[0]) * X.t, a1[1] + (a2[1] - a1[1]) * X.t, (za + zb) / 2];
    const A = cleanLoop3([...P.slice(0, i + 1), x, ...P.slice(j + 1)], 0.5);
    const B = cleanLoop3([x, ...P.slice(i + 1, j + 1)], 0.5);
    if (A.length >= 3 && (B.length < 3 || polyArea(A) >= polyArea(B))) { P = A; from = Math.max(0, i - 1); }
    else { P = B; from = 0; }
  }
  return P;
}

// z at p from the nearest segment of the given closed 3D loops.
function zNearest(p: Vec2, loops: Vec3[][]): number {
  let best = Infinity, z = 0;
  for (const L of loops) {
    for (let i = 0, n = L.length; i < n; i++) {
      const a = L[i], b = L[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      let t = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = (a[0] + dx * t - p[0]) ** 2 + (a[1] + dy * t - p[1]) ** 2;
      if (d < best) { best = d; z = a[2] + (b[2] - a[2]) * t; }
    }
  }
  return z;
}

function gradeRegion(ground: TinSurface, reg: GradeRegion, o: GradeSteps): Graded | null {
  const ring = cleanLoop3(reg.boundary3d, 1);
  if (ring.length < 3 || Math.abs(polyArea(ring)) < 1) return null;
  if (polyArea(ring) < 0) ring.reverse();
  const cutS = above0(reg.cutSlope) ?? 1, fillS = above0(reg.fillSlope) ?? 2;
  const n = ring.length, dense: Vec3[] = [], rays: Ray[] = [];
  const shoot = (p: Vec3, u: Vec2, f: number) => rays.push(march(ground, p, u, f, cutS, fillS, o));
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], pv = ring[(i + n - 1) % n];
    const dIn = norm([a[0] - pv[0], a[1] - pv[1]]), dOut = norm([b[0] - a[0], b[1] - a[1]]);
    const nIn = [dIn[1], -dIn[0]], nOut = [dOut[1], -dOut[0]]; // outward (right) normals of a CCW ring
    const ang = Math.atan2(cross(nIn, nOut), dot(nIn, nOut));
    dense.push(a);
    if (ang > 1e-6) { // convex corner: fan of rays, a cone of slope
      const k = Math.max(1, Math.ceil(ang / o.fanStep - 1e-9));
      for (let j = 0; j <= k; j++) shoot(a, rot(nIn, (ang * j) / k), 1);
    } else if (ang < -1e-6) { // reflex corner: the two slopes meet along the bisector
      const u = norm([nIn[0] + nOut[0], nIn[1] + nOut[1]]);
      shoot(a, u, Math.max(dot(u, nIn), 0.05));
    } else shoot(a, nOut, 1);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const m = Math.max(1, Math.ceil(len / o.spacing - 1e-9));
    for (let j = 1; j < m; j += 1) {
      const t = j / m, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      dense.push(p);
      shoot(p, nOut, 1);
    }
  }
  const raw = rays.map((r) => r.p);
  let loop = untangle(cleanLoop3(raw, 0.5));
  const pad = ring.map((p) => [p[0], p[1]]);
  let fp = loop.map((p) => [p[0], p[1]]);
  const good = loop.length >= 3 && polyArea(fp) > 0 && allInOrNear(pad, fp, 1);
  if (!good) {
    let shapes: Shape[] = [];
    try { shapes = union(loop.length >= 3 ? [fp, pad] : [pad]); } catch { shapes = []; }
    let best: Shape | null = null;
    for (const s of shapes) if (!best || shapeArea(s) > shapeArea(best)) best = s;
    fp = best ? best.outer.map((p) => [p[0], p[1]]) : pad.map((p) => [p[0], p[1]]);
    if (polyArea(fp) < 0) fp.reverse();
    loop = fp.map((p) => [p[0], p[1], zNearest(p, [raw, ring])]);
  }
  const interior: Vec3[] = [];
  for (const p of reg.interior || []) if (valid3(p)) interior.push([+p[0], +p[1], +p[2]]);
  return {
    ring: dense, pad, interior, day: loop, fp, bb: bboxOf(fp), padBB: bboxOf(pad),
    cut: rays.filter((r) => r.mode === 'cut').length, fill: rays.filter((r) => r.mode === 'fill').length,
  };
}

/**
 * Grade building pads and road formations into existing ground.
 *   points3d  existing ground points [[x, y, z], ...]
 *   regions   [{ boundary3d: [[x, y, z], ...] (closed loop, either orientation), interior?: [[x, y, z]],
 *                cutSlope = 1, fillSlope = 2 }]  slopes are horizontal run per unit rise (2 = 2H:1V)
 *   opts      spacing (boundary densify, 1000), step (march step, 250), fanStep (corner fan, 10 deg),
 *             maxDist (100000), clearance (10 mm), tol (ground merge), ground (a prebuilt ground TIN)
 * Each densified edge point marches out along its edge normal (convex corners fan, reflex corners
 * use the bisector) until the cut slope (rising 1/cutSlope) or fill slope (falling 1/fillSlope)
 * meets the ground; it stops at maxDist or where the ground TIN ends. Returns
 *   points     ground points outside every footprint + each region's densified boundary, interior
 *              and daylight points (where regions overlap, a later pad wins over an earlier one and
 *              daylight points inside another region's footprint are dropped)
 *   daylight   per region, the closed daylight polyline [[x, y, z], ...] (first point repeated)
 *   footprints per region, the 2D outline graded (daylight polygon, CCW, simple, contains the pad)
 * A hidden `ground` property holds the existing-ground TIN. Build the proposed surface with
 * buildTIN(result.points); volumeBetween(result.ground, proposed) gives cut and fill.
 */
export function grade(points3d: readonly (Vec3 | null | undefined)[] | null | undefined, regions: readonly (GradeRegion | null | undefined)[] | null | undefined, opts: GradeOptions = {}): Grading {
  const o: GradeSteps = {
    spacing: above0(opts.spacing) ?? 1000,
    step: above0(opts.step) ?? 250,
    fanStep: ((above0(opts.fanStep) ?? 10) * Math.PI) / 180,
    maxDist: above0(opts.maxDist) ?? 100000,
  };
  const cl = from0(opts.clearance) ?? 10;
  const pts0: Vec3[] = [];
  for (const p of points3d || []) if (valid3(p)) pts0.push([+p[0], +p[1], +p[2]]);
  const ground = opts.ground?.tris ? opts.ground : buildTIN(pts0, { tol: opts.tol });
  const R = (regions || []).map((reg) => (reg ? gradeRegion(ground, reg, o) : null));

  const inBB = (p: Vec2, bb: Box, m: number) => p[0] >= bb.minX - m && p[0] <= bb.maxX + m && p[1] >= bb.minY - m && p[1] <= bb.maxY + m;
  const nearOrIn = (p: Vec2, poly: Vec2[], bb: Box) => inBB(p, bb, cl) && (pointInPoly(p, poly) || polyDistance(p, poly) <= cl);
  const deepIn = (p: Vec2, poly: Vec2[], bb: Box) => inBB(p, bb, 0) && pointInPoly(p, poly) && polyDistance(p, poly) > cl;

  const points: Vec3[] = [];
  for (const p of pts0) if (!R.some((r) => r && nearOrIn(p, r.fp, r.bb))) points.push(p);
  R.forEach((r, i) => {
    if (!r) return;
    for (const p of r.ring.concat(r.interior)) {
      if (!R.some((s, j) => s && j > i && deepIn(p, s.pad, s.padBB))) points.push(p.slice());
    }
  });
  R.forEach((r, i) => {
    if (!r) return;
    for (const p of r.day) if (!R.some((s, j) => s && j !== i && deepIn(p, s.fp, s.bb))) points.push(p.slice());
  });
  const result: Grading = {
    points,
    daylight: R.map((r) => (r ? [...r.day.map((p) => p.slice()), r.day[0].slice()] : [])),
    footprints: R.map((r) => (r ? r.fp : [])),
  };
  hide(result, 'ground', ground);
  return result;
}

// ================================================================================================
// Volumes, solids, edges
// ================================================================================================

/**
 * Cut and fill between existing tinA and proposed tinB by sampling cell centres on a grid aligned
 * to multiples of `cell` (mm) wherever both surfaces exist. cut: B below A; fill: B above A.
 * Returns { cut, fill, area } in mm3 and mm2. The cell grows if it would need over 2e7 samples.
 */
export function volumeBetween(tinA: Tin | null | undefined, tinB: Tin | null | undefined, cell = 1000): { cut: number; fill: number; area: number } {
  const res = { cut: 0, fill: 0, area: 0 };
  const a = tinA?.bbox, b = tinB?.bbox;
  if (!tinA || !tinB || !a || !b || !(cell > 0) || !gridOf(tinA) || !gridOf(tinB)) return res;
  const minX = Math.max(a.minX, b.minX), maxX = Math.min(a.maxX, b.maxX);
  const minY = Math.max(a.minY, b.minY), maxY = Math.min(a.maxY, b.maxY);
  if (!(maxX > minX && maxY > minY)) return res;
  let c = cell;
  while (((maxX - minX) / c) * ((maxY - minY) / c) > 2e7) c *= 2;
  const A = c * c;
  const i0 = Math.floor(minX / c), i1 = Math.ceil(maxX / c), j0 = Math.floor(minY / c), j1 = Math.ceil(maxY / c);
  for (let j = j0; j < j1; j++) {
    const y = (j + 0.5) * c;
    if (y < minY || y > maxY) continue;
    for (let i = i0; i < i1; i += 1) {
      const x = (i + 0.5) * c;
      if (x < minX || x > maxX) continue;
      const za = tinZ(tinA, x, y);
      if (za === null) continue;
      const zb = tinZ(tinB, x, y);
      if (zb === null) continue;
      res.area += A;
      const d = za - zb;
      if (d > 0) res.cut += d * A; else res.fill -= d * A;
    }
  }
  return res;
}

/**
 * Closed triangle soup [x, y, z, ...] (9 numbers per triangle): the TIN as the top, vertical walls
 * down every boundary loop (holes included) and a flat bottom at baseZ, all wound outward.
 * baseZ is clamped to the TIN's lowest point so the solid never turns inside out.
 */
export function tinSolid(tin: Tin | null | undefined, baseZ?: number): Soup {
  const out: Soup = [];
  if (!tin?.tris?.length) return out;
  const { pts, tris } = tin;
  const bz = finite(baseZ), b = bz !== undefined ? Math.min(bz, tin.bbox.minZ) : tin.bbox.minZ;
  const push = (p: Vec3, z: number) => out.push(p[0], p[1], z);
  for (const [i, j, k] of tris) {
    push(pts[i], pts[i][2]); push(pts[j], pts[j][2]); push(pts[k], pts[k][2]);
    push(pts[i], b); push(pts[k], b); push(pts[j], b);
  }
  const H = adjOf(tin);
  for (let e = 0; e < H.length; e++) {
    if (H[e] !== -1) continue;
    const tr = tris[(e / 3) | 0], u = pts[tr[e % 3]], v = pts[tr[(e % 3 + 1) % 3]];
    push(u, u[2]); push(u, b); push(v, b);
    push(u, u[2]); push(v, b); push(v, v[2]);
  }
  return out;
}

/** Boundary loops of the TIN as closed 3D polylines (first point repeated): outer CCW, holes CW. */
export function tinEdges(tin: TinSurface | null | undefined): Vec3[][] {
  if (!tin?.tris?.length) return [];
  return boundaryLoops(tin.tris, adjOf(tin)).map((loop) => {
    const l = loop.map((i) => tin.pts[i].slice(0, 3));
    l.push(l[0].slice());
    return l;
  });
}
