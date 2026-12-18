// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Polygon booleans and offsets on top of ClipperLib (vendor/clipper.js, loaded as a classic script).
// Shapes are { outer: [[x,y]...], holes: [[[x,y]...]...] } in millimetres.
import * as G from './geom.js';
import { partFailed } from './failures.js';
import type { PointLike, Vec2 } from './geom.js';
import { entryIn } from './lists.js';

/** A shape: an outline and the holes in it, rings of points in millimetres (P: a point as it is held; [x, y] from Clipper). */
export interface Shape<P extends PointLike = Vec2> { outer: P[]; holes: P[][] }
/** A shape as the functions here read one: its holes may be left out. */
export interface ShapeIn { outer: PointLike[]; holes?: PointLike[][] | null }
/** What the booleans and offsets take: shapes, or rings (an outline with no holes); empty entries are skipped. */
export type ShapeList = readonly (ShapeIn | PointLike[] | null | undefined)[];
/** What outlineShapes finds wrong with an outline and its holes. */
export type OutlineFault = 'cross' | 'hole' | 'overlap' | 'empty' | 'large';

// ClipperLib, as this module uses it: paths of integer points, and the trees its results come in
/** A point of a Clipper path, in Clipper's integers (S of them to the millimetre). */
interface IntPoint { X: number; Y: number }
/** A ring or a line, as Clipper takes and gives them. */
type Path = IntPoint[];
/** A node of a Clipper PolyTree: an outline or a hole, with what lies inside it. */
interface PolyNode { Childs(): PolyNode[]; IsHole(): boolean; Contour(): Path }
/** A Clipper: subject and clip paths in, a boolean of them out. */
interface Clipper {
  StrictlySimple: boolean;
  AddPath(path: Path, polyType: number, closed: boolean): boolean;
  AddPaths(paths: Path[], polyType: number, closed: boolean): boolean;
  Execute(clipType: number, solution: Path[] | PolyNode, subjFillType: number, clipFillType: number): boolean;
}
/** A ClipperOffset: paths in, paths offset by a distance out. */
interface ClipperOffset {
  AddPaths(paths: Path[], joinType: number, endType: number): void;
  Execute(solution: Path[] | PolyNode, delta: number): void;
}
/** ClipperLib (vendor/clipper.js): what the page has as window.ClipperLib. */
interface ClipperLibrary {
  Error: (message: string) => void;
  Clipper: { new (): Clipper; PointInPolygon(pt: IntPoint, path: Path): number; Area(path: Path): number; OpenPathsFromPolyTree(tree: PolyNode): Path[] };
  ClipperOffset: new (miterLimit: number, arcTolerance: number) => ClipperOffset;
  Paths: new () => Path[];
  PolyTree: new () => PolyNode;
  ClipType: { ctIntersection: number; ctUnion: number; ctDifference: number; ctXor: number };
  PolyType: { ptSubject: number; ptClip: number };
  PolyFillType: { pftEvenOdd: number; pftNonZero: number; pftPositive: number; pftNegative: number };
  JoinType: { jtSquare: number; jtRound: number; jtMiter: number };
  EndType: { etOpenSquare: number; etOpenRound: number; etOpenButt: number; etClosedLine: number; etClosedPolygon: number };
}
declare global {
  interface Window {
    /** ClipperLib, from vendor/clipper.js (a classic script the page loads before the app). */
    ClipperLib: ClipperLibrary;
  }
}

const CL: ClipperLibrary = window.ClipperLib;
const S = 100; // integer scale: 0.01 mm
// Clipper's own errors (a coordinate out of its range) are thrown, not shown with alert(): an entry
// point below that meets one gives an empty result and says so (partFailed: the element whose geometry
// it was working out is listed by Model Checks)
class ClipperError extends Error {}
CL.Error = (message) => { throw new ClipperError(message); };
const guarded = <A extends unknown[], R>(_name: string, fn: (...args: A) => R[]) => (...args: A): R[] => {
  try { return fn(...args); } catch (e) {
    if (!(e instanceof ClipperError)) throw e;
    partFailed('an outline could not be worked out', e); // (clip.boolean, offset or clipLines: the console has the error's stack)
    return [];
  }
};

// (a point that is not a finite number is left out: an open path of such points keeps Clipper looping for ever)
const toPath = (poly: readonly PointLike[]): Path => poly.filter((p) => Number.isFinite(+p[0]) && Number.isFinite(+p[1])).map((p) => ({ X: Math.round(p[0] * S), Y: Math.round(p[1] * S) }));
const fromPath = (path: Path) => path.map((p): Vec2 => [p.X / S, p.Y / S]);

function treeToShapes(tree: PolyNode) {
  const shapes: Shape[] = [];
  const walk = (node: PolyNode) => {
    for (const child of node.Childs()) {
      if (!child.IsHole()) {
        const shape: Shape = { outer: fromPath(child.Contour()), holes: [] };
        for (const hole of child.Childs()) {
          shape.holes.push(fromPath(hole.Contour()));
          walk(hole); // islands inside holes
        }
        shapes.push(shape);
      }
    }
  };
  walk(tree);
  return shapes.filter((s) => s.outer.length >= 3);
}

// The shapes of Clipper's paths (outers wound one way, holes the other), as treeToShapes gives them from
// a PolyTree: each hole in the outer round it, each island in its hole, in the same order. Clipper's
// PolyTree works out which hole is in which outer at a cost that grows as their number squared (a
// storey's walls as one outline with 576 rooms in it: 3.8 s, against 21 ms for the paths); here each
// path's parent is the smallest path wound the other way that holds it, found among the larger ones.
// Whether path `outer` holds path `inner` (one Clipper gave: they may touch, not cross): the first of
// its corners not on outer's line says; failing those, the middle of an edge; failing those (every
// one on the line), a point inside inner.
function holds(outer: Path, inner: Path) {
  const pip = (q: IntPoint) => CL.Clipper.PointInPolygon(q, outer);
  for (const q of inner) { const r = pip(q); if (r !== -1) return r === 1; }
  for (let k = 0; k < inner.length; k++) {
    const a = inner[k], b = inner[(k + 1) % inner.length];
    const r = pip({ X: (a.X + b.X) / 2, Y: (a.Y + b.Y) / 2 });
    if (r !== -1) return r === 1;
  }
  for (let k = 1; k + 1 < inner.length; k++) {
    // (the middle of a triangle of corners, when it lies inside inner)
    const q = { X: (inner[0].X + inner[k].X + inner[k + 1].X) / 3, Y: (inner[0].Y + inner[k].Y + inner[k + 1].Y) / 3 };
    if (CL.Clipper.PointInPolygon(q, inner) !== 1) continue;
    const r = pip(q);
    if (r !== -1) return r === 1;
  }
  return true; // (on outer's line all round: the same ring)
}

function pathsToShapes(paths: Path[]) {
  const n = paths.length;
  const area = paths.map((p) => CL.Clipper.Area(p));
  const box = paths.map((p) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of p) { if (q.X < x0) x0 = q.X; if (q.X > x1) x1 = q.X; if (q.Y < y0) y0 = q.Y; if (q.Y > y1) y1 = q.Y; }
    return [x0, y0, x1, y1];
  });
  const order = [...paths.keys()].sort((a, b) => Math.abs(area[a]) - Math.abs(area[b]) || a - b);
  const rank: number[] = new Array(n);
  order.forEach((i, k) => { rank[i] = k; });
  const parent: number[] = new Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const p = paths[i], b = box[i];
    for (let k = rank[i] + 1; k < n; k++) {
      const j = order[k], c = box[j];
      if ((area[j] > 0) === (area[i] > 0) || Math.abs(area[j]) <= Math.abs(area[i])) continue;
      if (b[0] < c[0] || b[1] < c[1] || b[2] > c[2] || b[3] > c[3]) continue;
      if (holds(paths[j], p)) { parent[i] = j; break; }
    }
  }
  const kids = Array.from({ length: n }, (): number[] => []), roots: number[] = [];
  for (let i = 0; i < n; i++) (parent[i] < 0 ? roots : kids[parent[i]]).push(i);
  const shapes: Shape[] = [];
  const walk = (list: number[]) => {
    for (const i of list) {
      if (area[i] < 0) continue;
      const shape: Shape = { outer: fromPath(paths[i]), holes: [] };
      for (const h of kids[i]) {
        shape.holes.push(fromPath(paths[h]));
        walk(kids[h]); // islands inside holes
      }
      shapes.push(shape);
    }
  };
  walk(roots);
  return shapes.filter((s) => s.outer.length >= 3);
}

const flatten = (shapesOrPolys: ShapeList | null | undefined) => {
  const out: PointLike[][] = [];
  for (const s of shapesOrPolys || []) {
    if (!s) continue;
    if (Array.isArray(s)) { if (s.length >= 3) out.push(s); }
    else { if (s.outer?.length >= 3) out.push(s.outer); for (const h of s.holes || []) if (h.length >= 3) out.push(h); }
  }
  return out;
};

const TYPES = { union: CL.ClipType.ctUnion, difference: CL.ClipType.ctDifference, intersection: CL.ClipType.ctIntersection, xor: CL.ClipType.ctXor };

// strict: polygons that touch themselves (along an edge or at a point) come out as separate polygons.
// Without it, Clipper may return two areas that meet only along an edge as one polygon running round
// both, through the edge twice.
export const boolean = guarded('boolean', (op: keyof typeof TYPES, subject: ShapeList, clip: ShapeList = [], fill: 'nonzero' | 'evenodd' = 'nonzero', strict = false) => {
  const c = new CL.Clipper();
  if (strict) c.StrictlySimple = true;
  const ft = fill === 'evenodd' ? CL.PolyFillType.pftEvenOdd : CL.PolyFillType.pftNonZero;
  // Orient subject outers/holes consistently so nonzero fill keeps holes as holes.
  c.AddPaths(orientShapes(subject).map(toPath), CL.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(orientShapes(clip).map(toPath), CL.PolyType.ptClip, true);
  const out = new CL.Paths();
  c.Execute(TYPES[op], out, ft, ft);
  return pathsToShapes(out);
});

// For shapes with holes, outer CCW and holes CW so nonzero filling subtracts holes.
function orientShapes(list: ShapeList | null | undefined) {
  const out: PointLike[][] = [];
  for (const s of list || []) {
    if (!s) continue;
    if (Array.isArray(s)) { if (s.length >= 3) out.push(s); continue; }
    if (s.outer?.length >= 3) out.push(signedArea(s.outer) < 0 ? [...s.outer].reverse() : s.outer);
    for (const h of s.holes || []) if (h.length >= 3) out.push(signedArea(h) > 0 ? [...h].reverse() : h);
  }
  return out;
}

function signedArea(pts: readonly PointLike[]) {
  let a = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

export const union = (shapes: ShapeList) => boolean('union', shapes);
export const difference = (a: ShapeList, b: ShapeList) => boolean('difference', a, b);
export const intersection = (a: ShapeList, b: ShapeList) => boolean('intersection', a, b);

// Polygons ([[x, y], ...]) where a corner of one lies on an edge of another, as where a wall ends against
// another's face: the corner is added to that edge as a point, so that both outlines run through the
// same points after the rounding to Clipper's grid. (Rounded on their own, a corner on a slanted edge can
// fall a fraction of a grid step short of it, and a union then leaves the two apart.) A polygon that
// gets no point comes back as it was. (At most MOST_CHECKS cells are looked in and corners tried against
// edges, in all: past that, the edges left keep the points they have.)
const MOST_CHECKS = 2e6;
export function sharePoints<P extends PointLike>(polys: P[][], tol = 0.001): P[][] {
  const CELL = 1000; // mm
  let checks = 0;
  const cells: Map<string, [P, number][]> = new Map();
  const at = (x: number, y: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
  polys.forEach((p, i) => { for (const q of p) if (Number.isFinite(q[0]) && Number.isFinite(q[1])) { const k = at(q[0], q[1]); entryIn(cells, k, () => []).push([q, i]); } });
  return polys.map((p, i) => {
    let out: P[] | null = null;
    for (let j = 0; j < p.length; j++) {
      const a = p[j], b = p[(j + 1) % p.length];
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      const x0 = Math.floor((Math.min(a[0], b[0]) - tol) / CELL), x1 = Math.floor((Math.max(a[0], b[0]) + tol) / CELL);
      const y0 = Math.floor((Math.min(a[1], b[1]) - tol) / CELL), y1 = Math.floor((Math.max(a[1], b[1]) + tol) / CELL);
      const add: [number, P][] = [];
      if (L > tol && G.walkable(x0, x1, y0, y1) && (x1 - x0 + 1) * (y1 - y0 + 1) <= 1e5 && checks <= MOST_CHECKS) {
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
          const here = cells.get(`${x},${y}`) || [];
          checks += 1 + here.length;
          if (checks > MOST_CHECKS) break;
          for (const [q, k] of here) {
            if (k === i) continue;
            const along = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L;
            if (along <= tol || along >= L - tol || Math.abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / L > tol) continue;
            if (!add.some(([s]) => Math.abs(s - along) <= tol)) add.push([along, q]);
          }
        }
      }
      if (add.length && !out) out = p.slice(0, j);
      if (out) { out.push(a); for (const [, q] of add.sort((m, n) => m[0] - n[0])) out.push(q); }
    }
    return out || p;
  });
}

export const offset = guarded('offset', (shapes: ShapeList, delta: number, join: 'miter' | 'round' | 'square' = 'miter') => {
  const co = new CL.ClipperOffset(4, 0.25 * S);
  const jt = join === 'round' ? CL.JoinType.jtRound : join === 'square' ? CL.JoinType.jtSquare : CL.JoinType.jtMiter;
  co.AddPaths(orientShapes(shapes).map(toPath), jt, CL.EndType.etClosedPolygon);
  const tree = new CL.PolyTree();
  co.Execute(tree, delta * S);
  return treeToShapes(tree);
});

// Clip open polylines against shapes. op 'intersection' keeps the parts inside, 'difference' the parts outside.
export const clipLines = guarded('clipLines', (lines: PointLike[][], shapes: ShapeList, op: 'intersection' | 'difference' = 'intersection') => {
  if (!lines.length) return [];
  if (!shapes.length) return op === 'intersection' ? [] : lines;
  const c = new CL.Clipper();
  for (const l of lines) { const path = toPath(l); if (path.length >= 2) c.AddPath(path, CL.PolyType.ptSubject, false); }
  c.AddPaths(orientShapes(shapes).map(toPath), CL.PolyType.ptClip, true);
  const tree = new CL.PolyTree();
  c.Execute(TYPES[op], tree, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  return CL.Clipper.OpenPathsFromPolyTree(tree).map(fromPath).filter((l) => l.length >= 2);
});

export function shapeArea(shape: ShapeIn) {
  let a = Math.abs(signedArea(shape.outer));
  for (const h of shape.holes || []) a -= Math.abs(signedArea(h));
  return a;
}

export { flatten };

// ---------------------------------------------------------------- an outline with holes
// What a slab, a ceiling, a raft or a roof is drawn from: an outline and holes as the user drew them
// (or a file gave them), made into shapes that triangulate to a closed solid.
const SAME = 0.01; // points closer than this (Clipper's grid) are one point

// The ring without points that are not numbers, and as G.tidyRing leaves it: no point repeating the one
// before (the last repeating the first too), none where it turns back on itself, and once round.
function cleanRing<P extends PointLike>(ring: P[] | null | undefined): P[] {
  const finite = (ring || []).filter((p) => p && Number.isFinite(+p[0]) && Number.isFinite(+p[1]));
  const out = G.tidyRing(finite, SAME);
  return ring && out.length === ring.length ? ring : out;
}

const ringArea = (r: readonly PointLike[]) => Math.abs(signedArea(r));
const areaOf = (shapes: readonly ShapeIn[]) => shapes.reduce((s, sh) => s + shapeArea(sh), 0);
// A ring without the points that lie on a straight line between their neighbours (within SAME).
function straight<P extends PointLike>(ring: P[]) {
  let r = ring;
  for (let changed = true; changed && r.length > 3;) {
    changed = false;
    for (let i = 0; i < r.length && r.length > 3; i++) {
      const a = r[(i + r.length - 1) % r.length], p = r[i], b = r[(i + 1) % r.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const off = len ? Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / len : 0;
      const along = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
      if (off <= SAME && along >= 0 && along <= len * len) { r = [...r.slice(0, i), ...r.slice(i + 1)]; changed = true; i--; }
    }
  }
  return r;
}

// What the subject rings go round less what the clip rings go round, as shapes. Every clip ring is
// taken the same way round, so that where clip rings overlap the fill adds up and they cut as one.
const enclosed = guarded('outlineShapes', (subject: PointLike[][], clip: PointLike[][] = []) => {
  const c = new CL.Clipper();
  c.StrictlySimple = true; // (no piece touching itself at a point: the triangulator wants simple rings)
  c.AddPaths(subject.map(toPath), CL.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(clip.map((r) => toPath(G.ccw(r))), CL.PolyType.ptClip, true);
  const tree = new CL.PolyTree();
  c.Execute(CL.ClipType.ctDifference, tree, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  return treeToShapes(tree);
});

/**
 * An outline with holes as shapes to triangulate: { shapes, faults }. Points that are not numbers,
 * that repeat the one before or where a ring turns back on itself are dropped, a ring that goes round
 * more than once is taken once round, and a hole that repeats another is dropped (G.tidyRing). An
 * outline of more points, holes or crossings than G.MOST_RING_POINTS, G.MOST_RINGS, G.MOST_OUTLINE_POINTS (all its
 * rings' points) and G.MOST_CROSSINGS gives no shapes, and the fault 'large', and so does one whose edges take more work to try against one
 * another than G.crossings does, or more than G.OUTLINE_BUDGET_MS before Clipper is reached. Clipper then reads it as what the outline goes round less
 * what any hole goes round. Where that is the area of the outline less the area of each hole (no ring
 * crosses another or itself, every hole is inside the outline, no two holes overlap; rings may touch),
 * the outline and holes are kept point for point, the outline CCW and the holes CW, as they always
 * were. Otherwise Clipper's shapes are used: a hole outside does nothing, a hole across the outline
 * cuts into its edge, overlapping holes cut as one, and an outline that crosses itself gives the
 * pieces it goes round (a bow tie gives two triangles). faults says what was found: 'cross' (the
 * outline crosses itself), 'hole' (a hole crosses itself or the outline, or is outside it), 'overlap'
 * (holes overlap), 'empty' (no area is left); they are looked for while G.OUTLINE_BUDGET_MS lasts.
 * The way round a ring runs is not a fault.
 */
export function outlineShapes<P extends PointLike>(outer: P[] | null | undefined, holes: P[][] | null | undefined = []): { shapes: Shape<P | Vec2>[]; faults: OutlineFault[] } {
  // (too many points, rings or crossings for Clipper to work out in time: none, and 'large' says why)
  const long = (r: readonly unknown[] | null | undefined) => (r?.length ?? 0) > G.MOST_RING_POINTS;
  const all = (outer?.length ?? 0) + (holes || []).reduce((t, h) => t + (h?.length ?? 0), 0);
  if (long(outer) || (holes?.length ?? 0) > G.MOST_RINGS || (holes || []).some(long) || all > G.MOST_OUTLINE_POINTS) return { shapes: [], faults: ['large'] };
  // (the budget counts from here: the crossings are counted in it, and once it is spent before Clipper
  // starts, which cannot be stopped once started, the outline is too large to work out)
  const spent = G.deadline(G.OUTLINE_BUDGET_MS);
  const o = cleanRing(outer);
  const hs = G.tidyRings((holes || []).map(cleanRing), SAME);
  if (o.length >= 3 && G.crossings([o, ...hs], G.MOST_CROSSINGS, spent) > G.MOST_CROSSINGS) return { shapes: [], faults: ['large'] };
  // (an outline with no holes that touches itself nowhere is what Clipper would give back, point for point,
  // and Clipper's way of finding that out grows with the square of its points: kept as it is)
  if (!hs.length && o.length >= 3 && ringArea(o) > 0.01 + 0.008 * G.polyPerimeter(o) && G.simpleRing(o, SAME)) {
    return { shapes: [{ outer: G.ccw(o), holes: [] }], faults: [] };
  }
  if (spent()) return { shapes: [], faults: ['large'] };
  const shapes = o.length >= 3 ? enclosed([o], hs).map((s) => ({ outer: G.ccw(s.outer), holes: s.holes.map(G.cw) })) : [];
  if (!shapes.length) return { shapes, faults: ['empty'] };
  // (Clipper rounds points to 0.01 mm, which can move an area by up to about 0.007 mm² for each mm of edge)
  const tol = 0.01 + 0.008 * [o, ...hs].reduce((s, r) => s + G.polyPerimeter(r), 0);
  const near = (a: number, b: number) => Math.abs(a - b) <= tol;
  if (near(areaOf(shapes), ringArea(o) - hs.reduce((s, h) => s + ringArea(h), 0))) {
    // Holes that share an edge (or a hole that shares one with the outline) leave the same area but a
    // wall where they meet, on both sides, which left the solid open there: cut as one, as Clipper reads
    // them. A clean outline is kept point for point.
    if (shapes.length === 1 && shapes[0].holes.length === hs.length) return { shapes: [{ outer: G.ccw(o), holes: hs.map(G.cw) }], faults: [] };
    // (where they met, the rings Clipper gives keep points on a straight edge: dropped, as a ring drawn so has none)
    return { shapes: shapes.map((sh) => ({ outer: straight(sh.outer), holes: sh.holes.map(straight) })), faults: [] };
  }
  // (what is wrong, for Model Checks: worked out while the budget lasts, as the shapes are already made)
  const faults: OutlineFault[] = [];
  if (!spent() && !near(areaOf(enclosed([o])), ringArea(o))) faults.push('cross');
  if (hs.some((h) => !spent() && (!near(areaOf(enclosed([h])), ringArea(h)) || areaOf(enclosed([h], [o])) > tol))) faults.push('hole');
  if (hs.length > 1 && !spent() && !near(areaOf(enclosed(hs.map(G.ccw))), hs.reduce((s, h) => s + areaOf(enclosed([h])), 0))) faults.push('overlap');
  return { shapes, faults };
}

/** What outlineShapes finds wrong with an outline and its holes, in words for Model Checks: a sentence each, starting with the element's class (`one`). */
export function outlineWarnings<P extends PointLike>(one: string, outer: P[] | null | undefined, holes?: P[][] | null) {
  const { shapes, faults } = outlineShapes(outer, holes);
  const n = (x: number) => x.toLocaleString('en');
  const said = {
    cross: `${one}: its outline crosses itself, so it is made of the area the outline goes round${shapes.length > 1 ? `, in ${shapes.length} pieces` : ''}.`,
    hole: `${one}: a hole in it crosses itself or the outline, or lies outside it; only what is inside the outline is cut.`,
    overlap: `${one}: holes in it overlap; they are cut as one.`,
    empty: `${one}: its outline encloses no area, so it is not drawn.`,
    large: `${one}: its outline has more points, holes or crossings than can be worked out (${n(G.MOST_RING_POINTS)} points,`
      + ` ${n(G.MOST_RINGS)} holes, ${n(G.MOST_OUTLINE_POINTS)} points in all, ${n(G.MOST_CROSSINGS)} crossings), so it is not drawn.`,
  };
  return faults.includes('large') ? [said.large] : faults.includes('empty') ? [said.empty] : faults.map((f) => said[f]);
}
