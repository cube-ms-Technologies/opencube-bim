// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Glazed facades (walls whose type has `curtain`): the grid, panels and profile bars, from the
// type's layout rules and the facade's own edits. Regen (wallGeo) stores the result as g.facade.
//
// Facade coordinates are (u, z, w): u along the wall's centre line from its start (arc length on
// curved walls), z the elevation, w through the facade, + towards its exterior face. The outline
// is the wall's elevation shape (g.shape2d); the grid, panels and bars are clipped to it and a
// border of profile bars runs round it.
//
// The type (t.curtain), per direction:
//   vLayout / hLayout: 'spacing' (vSpacing / hSpacing), 'number' (vCount / hCount, evenly), 'max'
//   (the fewest equal panels no wider than the spacing) or 'none'; vJust / hJust 'start' |
//   'center' | 'end' place an every-spacing pattern.
//   Profile bars: vBar, hBar, edgeBar (a profile's id; '' for the rectangle mullionW x mullionD;
//   'none' for no bar), vBarOff / hBarOff, mullionMat, barsThrough 'v' | 'h' (whose bars run
//   through crossings); border false leaves the border without bars.
//   Panels: panelKind (glass | solid | empty), panelMat / panelThk, solidMat / solidThk.
// The facade's own grid (w.facade, edited with Edit Facade Grid):
//   v / h: [{ id, at, gaps: [[from, to]...], bar }] (at: u, or z above the wall's base; gaps:
//     removed segments, z above the base on a vertical line, u on a horizontal one; bar:
//     undefined for the type's, 'none', or a profile's id).
//   edges: { bottom, top, start, end } the border's profile bars ('none' switches a side off).
//   panels: [{ p: [u, z above the base], kind }] the kind of the panel holding p.
// Bar sections: x across the bar in the facade's plane, y through the facade (+ exterior),
// centred on the grid line; border bars lie inside the outline, their outer edge on it.
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { partFailed, wallFrame, type Regen } from '../../src/plugin/geometry.js';
import { sweepPath, sweepTriangles, shapeTris } from '../../src/geometry/sweep.js';
import { profileShape } from '../profiles/public.js';
import { cellPieces, crossedCells } from './cells.js';
import type { PointLike } from '../../src/core/geom.js';
import type { PartData, SweepOptions, Vec2 } from '../../src/plugin/geometry.js';
import type { Doc, ElementRec, TypeRec } from '../../src/plugin/model.js';
import type { FacadeOf, FacadePiece } from '../arch-walls/facade.js';
import type { WallG } from '../arch-walls/geom.js';
import type { PlanPush } from '../arch-walls/plan.js';

/** A side of a facade's outline (its border), by the way its edge faces. */
export type BorderSide = 'bottom' | 'top' | 'start' | 'end';
/** A direction of grid lines: 'v' (vertical lines, spaced along the facade) or 'h'. */
export type GridDir = 'v' | 'h';
/** A glazed facade type's layout (a wall type's `curtain`), as the header says. */
export interface FacadeSpec {
  vLayout?: string; hLayout?: string; vSpacing?: number; hSpacing?: number; vCount?: number; hCount?: number; vJust?: string; hJust?: string;
  vBar?: string; hBar?: string; edgeBar?: string; vBarOff?: boolean; hBarOff?: boolean; barsThrough?: string; border?: boolean;
  mullionW?: number; mullionD?: number; mullionMat?: string;
  panelKind?: string; panelMat?: string; panelThk?: number; solidMat?: string; solidThk?: number;
}
/** A line of a facade's own grid (w.facade.v / .h): its id, where it is, its removed segments, its profile bar. */
export interface OwnLine { id: string | number; at: number; gaps?: number[][]; bar?: string }
/** A facade's own grid (a wall's `facade`, edited with Edit Facade Grid), as the header says. */
export interface FacadeEdits { v?: OwnLine[]; h?: OwnLine[]; edges?: { [side: string]: string }; panels?: { p: number[]; kind: string }[] }
/** A direction's layout rule (gridRule). */
export interface GridRule { layout: string; spacing: number; count: number; just: string }
/** An outline in facade coordinates (u, z), with its holes. */
export interface FacadeShape { outer: Vec2[]; holes: Vec2[][] }
/** A profile bar's section: a profile's (its id and name) or the type's rectangle; x across the bar, y through the facade. */
export interface BarShape { id?: string; name: string | null; outer: Vec2[]; holes: Vec2[][] }
/** An end of a line's span inside the outline (lineSpans): where along the line, and the outline edge p-q it is on. */
export interface SpanEnd { x: number; p: Vec2; q: Vec2 }
/** A segment of a grid line between crossings: from a to b along it, its middle, whether it is there (not removed), and the outline edge it ends on (null where it ends at a crossing). */
export interface Segment { a: number; b: number; mid: number; on: boolean; endA: SpanEnd | null; endB: SpanEnd | null }
/** A grid line of a layout: its direction, the key it is shown by, where it is (at; abs, as u or z), its removed segments, its profile bar's setting and section, whether the facade's own grid has it, and its segments. */
export interface GridLine { dir: GridDir; key: string; at: number; gaps: unknown[]; bar: string | undefined; own: boolean; abs: number; shape: BarShape | null; segs: Segment[] }
/** A panel of a layout: its key, outline, kind ('glass', 'solid', 'empty'), area, thickness and material. */
export interface Panel { key: string; shape: FacadeShape; kind: string; area: number; thk: number; mat: string }
/** A run of the border with one section: its path, whether it is a closed loop, its section and the sides it runs along. */
export interface BorderRun { path: Vec2[]; closed: boolean; shape: BarShape; sides: string[] }
/** A profile bar of a layout: on a grid line or round the border, its path and section, and its section's offset from the path. */
export interface Bar { kind: 'line' | 'border'; dir: GridDir | null; key: string; path: Vec2[]; closed: boolean; shape: BarShape; off: number[]; sides?: string[] }
/** A facade's layout (facadeLayout): its outline, base, grid lines, panels, profile bars and border, its depth, and what schedules count of it. */
export interface FacadeLayout extends FacadeOf {
  shapes: FacadeShape[];
  base: number;
  lines: { v: GridLine[]; h: GridLine[] };
  panels: Panel[];
  bars: Bar[];
  border: BorderRun[];
  depth: number;
  barLength: number;
  counts: { glass: number; solid: number; empty: number; [kind: string]: number };
  glassArea: number;
  mats: { bar: string };
}
/** A glazed facade's geometry: a wall's, with its layout (facade.of). */
export interface FacadeWall extends WallG { facade?: FacadeLayout | null }
// A grid line as a layout first makes it (makeLines), before it is given its place, its bar's section and its segments.
type NewLine = Omit<GridLine, 'abs' | 'shape' | 'segs'>;
// A bar or panel of a facade as IFC writes it, with the bar or panel it is.
interface Piece extends FacadePiece { bar?: Bar; panel?: Panel }

export const GRID_LAYOUTS: [string, string][] = [['spacing', 'Every Spacing'], ['number', 'Number of Lines'], ['max', 'Equal, Up to Spacing'], ['none', 'None']];
export const V_JUSTIFY: [string, string][] = [['start', 'Start'], ['center', 'Centre'], ['end', 'End']];
export const H_JUSTIFY: [string, string][] = [['start', 'Bottom'], ['center', 'Centre'], ['end', 'Top']];
export const PANEL_KINDS: [string, string][] = [['glass', 'Glass'], ['solid', 'Solid'], ['empty', 'Empty']];
export const BORDER_SIDES: [BorderSide, string][] = [['bottom', 'Bottom'], ['top', 'Top'], ['start', 'Start'], ['end', 'End']];

const EPS = 0.5;
const r1 = (v: number) => Math.round(v * 10) / 10;

// The type's layout rule in one direction ('v': vertical lines, spaced along the facade; 'h').
export function gridRule(cw: FacadeSpec = {}, dir: GridDir): GridRule {
  const v = dir === 'v';
  return {
    layout: cw[v ? 'vLayout' : 'hLayout'] || 'spacing',
    spacing: Number(cw[v ? 'vSpacing' : 'hSpacing']) || 0,
    count: cw[v ? 'vCount' : 'hCount'] ?? 3,
    just: cw[v ? 'vJust' : 'hJust'] || 'start',
  };
}

// Where a rule puts grid lines between lo and hi (not on the ends; none closer than 50 mm to one).
export function gridPositions(rule: GridRule | null | undefined, lo: number, hi: number): number[] {
  const span = hi - lo;
  const out: number[] = [];
  if (!(span > 1) || !rule || rule.layout === 'none') return out;
  if (rule.layout === 'number') {
    const n = Math.max(0, Math.min(500, Math.floor(+rule.count || 0)));
    for (let k = 1; k <= n; k++) out.push(lo + (span * k) / (n + 1));
    return out;
  }
  const s = +rule.spacing;
  if (!(s >= 50) || span / s > 1000) return out; // (closer than 50 mm, or more than 1,000 lines: none, rather than a facade that takes minutes)
  if (rule.layout === 'max') {
    const n = Math.ceil(span / s - 1e-9);
    for (let k = 1; k < n; k += 1) out.push(lo + (span * k) / n);
    return out;
  }
  const tol = Math.min(50, s / 4);
  // (counted rather than stepped: far from the origin a step can be lost in the coordinate)
  if (rule.just === 'end') for (let k = 1; k <= 1000 && hi - k * s > lo + tol; k++) out.unshift(hi - k * s);
  else if (rule.just === 'center') {
    const n = Math.floor(span / s + 1e-9);
    const x0 = lo + (span - n * s) / 2;
    for (let k = 0; k <= n; k++) { const x = x0 + k * s; if (x > lo + tol && x < hi - tol) out.push(x); }
  } else for (let k = 1; k <= 1000 && lo + k * s < hi - tol; k++) out.push(lo + k * s);
  return out;
}

const inGaps = (gaps: unknown[] | undefined, x: number) => (gaps || []).some((q) => Array.isArray(q) && x > Math.min(q[0], q[1]) && x < Math.max(q[0], q[1]));

// Where the line axis = c (axis 0: u = c, a vertical line; 1: z = c, horizontal) runs inside the
// shapes: [[A, B]...] in order along it, each end { x, p, q } with the outline edge p-q it is on.
export function lineSpans(shapes: readonly { outer: Vec2[]; holes?: Vec2[][] }[], axis: 0 | 1, c: number): [SpanEnd, SpanEnd][] {
  const cc = c + 0.0123; // just off any corner
  const hits: SpanEnd[] = [];
  for (const s of shapes) {
    for (const ring of [s.outer, ...(s.holes || [])]) {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        if ((p[axis] - cc) * (q[axis] - cc) < 0) {
          const t = (cc - p[axis]) / (q[axis] - p[axis]);
          hits.push({ x: p[1 - axis] + t * (q[1 - axis] - p[1 - axis]), p, q });
        }
      }
    }
  }
  hits.sort((a, b) => a.x - b.x);
  const out: [SpanEnd, SpanEnd][] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1].x - hits[i].x > 1) out.push([hits[i], hits[i + 1]]);
  return out;
}

// The side of the outline an edge p -> q is on, by the way it faces (outlines run anticlockwise,
// openings in them clockwise, so the facade is on the left of every edge).
export function edgeSide(p: PointLike, q: PointLike): BorderSide {
  const d = G.norm(G.sub(q, p));
  const n = [d[1], -d[0]];
  if (n[1] < -0.7) return 'bottom';
  if (n[1] > 0.3) return 'top';
  return n[0] < 0 ? 'start' : 'end';
}

const halfWidth = (shape: BarShape | null) => (shape ? Math.max(...shape.outer.map((p) => Math.abs(p[0]))) : 0);
const halfDepth = (shape: BarShape | null) => (shape ? Math.max(...shape.outer.map((p) => { return Math.abs(p[1]); })) : 0);

function barShapeOf(doc: Doc, spec: string | undefined, rect: BarShape): BarShape | null {
  if (spec === 'none') return null;
  if (spec) { const s = profileShape(doc, spec); if (s) return s; }
  return rect;
}

// The segments of a line between crossings: [{ a, b, mid, on, endA, endB }] (endA / endB: the
// outline edge the segment ends on, or null where it ends at a crossing line).
function splitLine(shapes: FacadeShape[], axis: 0 | 1, c: number, cross: number[], onAt: (m: number) => boolean): Segment[] {
  const segs: Segment[] = [];
  for (const [A, B] of lineSpans(shapes, axis, c)) {
    const cuts = [A.x, ...cross.filter((x) => x > A.x + EPS && x < B.x - EPS), B.x];
    for (let i = 0; i + 1 < cuts.length; i += 1) {
      const a = cuts[i], b = cuts[i + 1], mid = (a + b) / 2;
      segs.push({ a, b, mid, on: onAt(mid), endA: i === 0 ? A : null, endB: i === cuts.length - 2 ? B : null });
    }
  }
  return segs;
}

/**
 * The panels' cells between the grid lines (at us across and zs up), merged across removed
 * segments and clipped to the outline S: each group of cells, with the cell it starts at and its pieces.
 */
function cellGroups(S: FacadeShape[], lines: { v: GridLine[]; h: GridLine[] }, us: number[], zs: number[], crossed: Uint8Array | null) {
  const nu = us.length - 1, nz = zs.length - 1;
  const par = Array.from({ length: nu * nz }, (_, i) => i);
  const find = (i: number) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) par[Math.max(a, b)] = Math.min(a, b); };
  const cell = (i: number, j: number) => j * nu + i;
  const allOff = (l: GridLine, lo: number, hi: number) => { const ss = l.segs.filter((s) => s.mid > lo && s.mid < hi); return ss.length > 0 && ss.every((s) => !s.on); };
  lines.v.forEach((l, k) => { for (let j = 0; j < nz; j++) if (allOff(l, zs[j], zs[j + 1])) join(cell(k, j), cell(k + 1, j)); });
  lines.h.forEach((l, k) => { for (let i = 0; i < nu; i++) if (allOff(l, us[i], us[i + 1])) join(cell(i, k), cell(i, k + 1)); });
  const groups = new Map<number, { i: number; j: number; pieces: FacadeShape[]; cells: number }>();
  const inside = crossed && cellPieces(S, us, zs, crossed); // (none for a rectangular outline: each cell is a piece whole)
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nu; i++) {
      const pieces = inside ? inside[cell(i, j)] : [{ outer: [[us[i], zs[j]], [us[i + 1], zs[j]], [us[i + 1], zs[j + 1]], [us[i], zs[j + 1]]], holes: [] }];
      if (!pieces) continue;
      const root = find(cell(i, j));
      let gr = groups.get(root);
      if (!gr) { gr = { i, j, pieces: [], cells: 0 }; groups.set(root, gr); }
      gr.pieces.push(...pieces);
      gr.cells++;
    }
  }
  return groups;
}

/**
 * The facade's grid, panels and bars for wall w with geometry g (from wallGeo).
 * Returns { shapes, base, lines: { v, h }, panels, bars, border, depth, barLength, counts, sig }.
 */
export function facadeLayout(doc: Doc, w: ElementRec, g: WallG): FacadeLayout {
  const t: Partial<TypeRec> = (w.typeId && doc.type(w.typeId)) || {};
  const cw: FacadeSpec = t.curtain || {};
  const F: FacadeEdits = w.facade || {};
  const base = g.baseZ ?? g.z0;
  const raw = g.shape2d?.length ? g.shape2d : [{ outer: [[0, g.z0], [g.L, g.z0], [g.L, g.z1], [0, g.z1]], holes: [] }];
  const S = raw.filter((s) => s.outer?.length >= 3).map((s) => ({ outer: G.ccw(s.outer), holes: (s.holes || []).filter((h) => h.length >= 3).map(G.cw) }));
  const bb = G.bbox(S.flatMap((s) => s.outer));
  const mw = Number(cw.mullionW) || 50, md = Number(cw.mullionD) || 150;
  const rect: BarShape = { name: null, outer: [[-mw / 2, -md / 2], [mw / 2, -md / 2], [mw / 2, md / 2], [-mw / 2, md / 2]], holes: [] };
  const typeBar = { v: cw.vBarOff ? null : barShapeOf(doc, cw.vBar, rect), h: cw.hBarOff ? null : barShapeOf(doc, cw.hBar, rect), edge: cw.border === false ? null : barShapeOf(doc, cw.edgeBar, rect) };

  // ---------------------------------------------------------------- grid lines
  const makeLines = (dir: GridDir) => {
    const lo = dir === 'v' ? bb.minX : bb.minY - base, hi = dir === 'v' ? bb.maxX : bb.maxY - base;
    let list: GridLine[];
    if (Array.isArray(F[dir])) {
      list = F[dir].filter((l) => l && Number.isFinite(+l.at)).map((l): NewLine => ({ dir, key: String(l.id), at: +l.at, gaps: l.gaps || [], bar: l.bar, own: true })) as GridLine[];
    } else {
      list = gridPositions(gridRule(cw, dir), lo, hi).map((at, k): NewLine => ({ dir, key: `r${k}`, at: r1(at), gaps: [], bar: undefined, own: false })) as GridLine[];
    }
    list = list.filter((l) => l.at > lo + EPS && l.at < hi - EPS).sort((a, b) => a.at - b.at);
    list = list.filter((l, i) => !i || l.at - list[i - 1].at > EPS);
    for (const l of list) {
      l.abs = dir === 'v' ? l.at : base + l.at;
      l.shape = l.bar === 'none' ? null : l.bar === 'on' ? typeBar[dir] || rect : l.bar ? (profileShape(doc, l.bar) || typeBar[dir]) : typeBar[dir];
    }
    return list;
  };
  const lines = { v: makeLines('v'), h: makeLines('h') };
  // (a facade of more panels than this is laid out as a plain curtain wall: facadeOf)
  if (lines.v.length > 1000 || lines.h.length > 1000 || (lines.v.length + 1) * (lines.h.length + 1) > MOST_PANELS) throw new Error(`more than ${MOST_PANELS} panels`);
  const vAbs = lines.v.map((l) => l.abs), hAbs = lines.h.map((l) => l.abs);
  const rectS = S.length === 1 && !S[0].holes.length && S[0].outer.length === 4
    && S[0].outer.every((p, i, o) => { const q = o[(i + 1) % 4]; return Math.abs(p[0] - q[0]) < 0.01 || Math.abs(p[1] - q[1]) < 0.01; });
  const us = [bb.minX, ...vAbs, bb.maxX], zs = [bb.minY, ...hAbs, bb.maxY];
  // (the cells the outline's edges are in: counted before the lines are cut where they cross it)
  const crossed = rectS ? null : crossedCells(S, us, zs);
  for (const l of lines.v) l.segs = splitLine(S, 0, l.abs, hAbs, (m) => !inGaps(l.gaps, m - base));
  for (const l of lines.h) l.segs = splitLine(S, 1, l.abs, vAbs, (m) => !inGaps(l.gaps, m));

  // ---------------------------------------------------------------- panels
  // the cells between the lines, merged across removed segments, clipped to the outline
  const groups = cellGroups(S, lines, us, zs, crossed);
  const kinds = new Set(PANEL_KINDS.map((k) => k[0]));
  const defKind = cw.panelKind && kinds.has(cw.panelKind) ? cw.panelKind : 'glass';
  const marks = (F.panels || []).filter((q) => q && Array.isArray(q.p) && kinds.has(q.kind));
  const panels: Panel[] = [];
  for (const gr of groups.values()) {
    const shapes = gr.cells > 1 || gr.pieces.length > 1 ? C.union(gr.pieces) : gr.pieces;
    shapes.forEach((s, k) => {
      const shape = { outer: G.ccw(s.outer), holes: (s.holes || []).map(G.cw) };
      let kind = defKind;
      for (const q of marks) if (G.pointInShape([q.p[0], base + q.p[1]], shape)) kind = q.kind;
      const area = C.shapeArea(shape);
      if (area < 100) return;
      panels.push({ key: `${gr.i}.${gr.j}${k ? `#${k}` : ''}`, shape, kind, area, thk: (kind === 'solid' && Number(cw.solidThk)) || Number(cw.panelThk) || 24, mat: kind === 'solid' ? cw.solidMat || 'm-alum' : cw.panelMat || 'm-glass' });
    });
  }

  // ---------------------------------------------------------------- border
  const edgeSpec = F.edges || {};
  const borderOf = (side: BorderSide) => (edgeSpec[side] === 'none' ? null : edgeSpec[side] === 'on' ? typeBar.edge || rect : edgeSpec[side] ? (profileShape(doc, edgeSpec[side]) || typeBar.edge || rect) : typeBar.edge);
  const sideShape = { bottom: borderOf('bottom'), top: borderOf('top'), start: borderOf('start'), end: borderOf('end') };
  const border: BorderRun[] = [];
  for (const s of S) {
    for (const ring of [s.outer, ...s.holes]) {
      const n = ring.length;
      const edges = ring.map((p, i) => { const q = ring[(i + 1) % n]; const side = edgeSide(p, q); return { p, q, side, shape: sideShape[side] }; });
      // runs of edges with one section; a ring with one section all round is a closed loop
      const all = edges[0].shape;
      if (all && edges.every((e) => e.shape === all)) { border.push({ path: ring.slice(), closed: true, shape: all, sides: [...new Set(edges.map((e) => e.side))] }); continue; }
      let k0 = edges.findIndex((e, i) => !e.shape || e.shape !== edges[(i - 1 + n) % n].shape);
      if (k0 < 0) k0 = 0;
      let cur: { path: Vec2[]; closed: boolean; shape: BarShape; sides: Set<string> } | null = null;
      for (let m = 0; m < n; m++) {
        const e = edges[(k0 + m) % n];
        if (cur && cur.shape === e.shape && e.shape) { cur.path.push(e.q); cur.sides.add(e.side); continue; }
        if (cur) border.push({ ...cur, sides: [...cur.sides] });
        cur = e.shape ? { path: [e.p, e.q], closed: false, shape: e.shape, sides: new Set([e.side]) } : null;
      }
      if (cur) border.push({ ...cur, sides: [...cur.sides] });
    }
  }

  // ---------------------------------------------------------------- profile bars on the lines
  // the primary direction's bars run through crossings; the other's stop at them. Both stop
  // short of the border bars where they meet the outline.
  const P = cw.barsThrough === 'h' ? 'h' : 'v', Q = P === 'v' ? 'h' : 'v';
  const along = (dir: GridDir, sgn: number) => (dir === 'v' ? [0, sgn] : [sgn, 0]);
  const outlineTrim = (hit: SpanEnd | null, dir: GridDir, sgn: number) => {
    if (!hit) return 0;
    const sh = sideShape[edgeSide(hit.p, hit.q)];
    if (!sh) return 0;
    const d = G.norm(G.sub(hit.q, hit.p)), nrm = [d[1], -d[0]];
    const comp = Math.abs(G.dot(nrm, along(dir, sgn)));
    return (2 * halfWidth(sh)) / Math.max(comp, 0.25);
  };
  // at a crossing: a line's bar is there (on either side), or runs through it (on both sides)
  const segsAt = (line: GridLine, x: number) => line.segs.filter((q) => x >= q.a - EPS && x <= q.b + EPS);
  const activeAt = (line: GridLine, x: number) => !!line.shape && segsAt(line, x).some((q) => q.on);
  const throughAt = (line: GridLine, x: number) => {
    if (!line.shape) return false;
    const ss = segsAt(line, x);
    return ss.length > 0 && ss.every((q) => q.on) && (ss.length > 1 || (x > ss[0].a + EPS && x < ss[0].b - EPS));
  };
  const lineAt = (list: GridLine[], x: number) => list.find((l) => Math.abs(l.abs - x) <= EPS);
  const pt = (dir: GridDir, at: number, x: number) => (dir === 'v' ? [at, x] : [x, at]);
  const bars: Bar[] = [];
  const lineBars = (dir: GridDir, primary: boolean) => {
    const other = lines[dir === 'v' ? 'h' : 'v'];
    for (const l of lines[dir]) {
      const lineShape = l.shape;
      if (!lineShape) continue;
      // Who has a crossing: a primary bar that runs through it, else a secondary one that does;
      // where neither does (a corner) the primary bar reaches over the secondary one's end.
      const endTrim = (x: number) => {
        const o = lineAt(other, x);
        if (!o || !activeAt(o, l.abs)) return 0;
        const hw = halfWidth(o.shape);
        return primary && !throughAt(o, l.abs) ? -hw : hw;
      };
      const breaksAt = (x: number) => { if (primary) return false; const o = lineAt(other, x); return !!o && throughAt(o, l.abs); };
      let run: { a: number; b: number; trimA: number; trimB: number } | null = null;
      const flush = () => {
        if (run) {
          const a = run.a + run.trimA, b = run.b - run.trimB;
          if (b - a > 1) bars.push({ kind: 'line', dir, key: l.key, path: [pt(dir, l.abs, a), pt(dir, l.abs, b)], closed: false, shape: lineShape, off: [0, 0] });
        }
        run = null;
      };
      for (const s of l.segs) {
        if (!s.on) { flush(); continue; }
        if (run && !s.endA && Math.abs(run.b - s.a) < EPS && !breaksAt(s.a)) run.b = s.b;
        else { flush(); run = { a: s.a, b: s.b, trimA: s.endA ? outlineTrim(s.endA, dir, -1) : endTrim(s.a), trimB: 0 }; }
        run.trimB = s.endB ? outlineTrim(s.endB, dir, 1) : endTrim(s.b);
      }
      flush();
    }
  };
  lineBars(P, true);
  lineBars(Q, false);
  for (const b of border) bars.push({ kind: 'border', dir: null, key: `edge:${b.sides.join('+')}`, path: b.path, closed: b.closed, shape: b.shape, off: [halfWidth(b.shape), 0], sides: b.sides });

  let barLength = 0;
  for (const b of bars) {
    const n = b.path.length;
    for (let i = 0; i < (b.closed ? n : n - 1); i++) barLength += G.dist(b.path[i], b.path[(i + 1) % n]);
  }
  const depth = Math.max(md / 2, Number(cw.panelThk) / 2 || 12, ...bars.map((b) => halfDepth(b.shape)));
  const counts: FacadeLayout['counts'] = { glass: 0, solid: 0, empty: 0 };
  for (const p of panels) counts[p.kind]++;
  const out = {
    shapes: S, base, lines, panels, bars, border, depth, barLength, counts,
    glassArea: panels.filter((p) => p.kind === 'glass').reduce((s, p) => s + p.area, 0),
    mats: { bar: cw.mullionMat || 'm-alum' },
  } as FacadeLayout;
  out.sig = JSON.stringify([lines.v.map((l) => [l.at, l.segs.map((s) => +s.on), l.shape?.id || !!l.shape]), lines.h.map((l) => [l.at, l.segs.map((s) => +s.on), l.shape?.id || !!l.shape]),
    panels.map((p) => p.kind), border.map((b) => [b.shape?.id || 'r', b.path.length, b.closed]), P], (_k, x) => (typeof x === 'number' ? r1(x) : x));
  return out;
}

// Regen's hook: the layout on a glazed facade's geometry, and in its signature.
export function facadeOf(regen: Regen, w: ElementRec, g: FacadeWall): FacadeLayout | null | undefined {
  try {
    g.facade = facadeLayout(regen.doc, w, g);
    g.sig = `${g.sig}|${g.facade.sig}`;
  } catch (err) { partFailed('its facade could not be laid out, so it is drawn as a plain curtain wall', err); g.facade = null; }
  return g.facade;
}

// ---------------------------------------------------------------- 3D
// Facade (u, z, w) to model coordinates.
export function facadeMap(g: WallG): (u: number, z: number, w: number) => number[] {
  const s = g.s || 1;
  return (u, z, w) => { const f = wallFrame(g, u); return [f.p[0] + f.n[0] * s * w, f.p[1] + f.n[1] * s * w, z]; };
}

const mapPos = (pos: number[], M: (u: number, z: number, w: number) => number[]) => {
  const out: number[] = new Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) { const q = M(pos[i], pos[i + 1], pos[i + 2]); out[i] = q[0]; out[i + 1] = q[1]; out[i + 2] = q[2]; }
  return out;
};

/** Panels of a facade, at most, as of a plain curtain wall (plugins/arch-walls/curtain.js). */
export const MOST_PANELS = 20000;

// Steps along u that a curved facade is cut into, so straight pieces follow the arc.
function arcStep(g: WallG) { return g.arc ? Math.max(50, g.arc.rc * ((4 * Math.PI) / 180)) : Infinity; }

// The triangles of one bar in facade coordinates (x = u, y = z, z = w). On a curved facade the
// bars that run along it are cut into short straight pieces.
function barPos(b: Bar, g: WallG): number[] {
  const step = arcStep(g);
  const path3 = (pts: Vec2[]) => pts.map((p) => [p[0], p[1], 0]);
  const opts: SweepOptions = { mode: 'normal', closed: b.closed, off: b.off };
  if (step === Infinity) return sweepTriangles(sweepPath(path3(b.path), b.shape, opts));
  const pos: number[] = [];
  const n = b.path.length;
  for (let i = 0; i < (b.closed ? n : n - 1); i++) {
    const p = b.path[i], q = b.path[(i + 1) % n];
    const k = Math.min(G.MOST_STEPS, Math.max(1, Math.ceil(Math.abs(q[0] - p[0]) / step)));
    for (let j = 0; j < k; j++) {
      const a = G.lerp(p, q, j / k), c = G.lerp(p, q, (j + 1) / k);
      pos.push(...sweepTriangles(sweepPath(path3([a, c]), b.shape, { mode: 'normal', off: b.off })));
    }
  }
  return pos;
}

// A flat plate over a shape in the facade's plane, from w0 to w1 (facade coordinates); `cuts` (u
// values) split it into strips that follow a curved facade.
function platePos(shape: FacadeShape, w0: number, w1: number, cuts: number[] | null): number[] {
  const pos: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  const faces = (s: FacadeShape) => {
    const loops = [s.outer, ...(s.holes || [])];
    const flat = loops.flat();
    for (const [a, b, c] of shapeTris(loops)) {
      tri([...flat[a], w1], [...flat[b], w1], [...flat[c], w1]);
      tri([...flat[a], w0], [...flat[c], w0], [...flat[b], w0]);
    }
  };
  if (!cuts) faces(shape);
  else {
    for (let i = 0; i + 1 < cuts.length; i++) {
      const bb = G.bbox(shape.outer);
      const strip = [[cuts[i], bb.minY - 10], [cuts[i + 1], bb.minY - 10], [cuts[i + 1], bb.maxY + 10], [cuts[i], bb.maxY + 10]];
      for (const s of C.intersection([shape], [strip])) faces(s);
    }
  }
  for (const ring of [shape.outer, ...(shape.holes || [])]) {
    let rr = ring;
    if (cuts) {
      rr = [];
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        rr.push(p);
        const lo = Math.min(p[0], q[0]), hi = Math.max(p[0], q[0]);
        const inner = cuts.filter((c) => c > lo + 0.01 && c < hi - 0.01);
        if (p[0] > q[0]) inner.reverse();
        for (const c of inner) { const t = (c - p[0]) / (q[0] - p[0]); rr.push([c, p[1] + (q[1] - p[1]) * t]); }
      }
    }
    for (let i = 0; i < rr.length; i++) {
      const p = rr[i], q = rr[(i + 1) % rr.length];
      tri([p[0], p[1], w0], [q[0], q[1], w0], [q[0], q[1], w1]);
      tri([p[0], p[1], w0], [q[0], q[1], w1], [p[0], p[1], w1]);
    }
  }
  return pos;
}

function panelPos(p: Panel, g: WallG) {
  const step = arcStep(g);
  let cuts: number[] | null = null;
  if (step !== Infinity) {
    const bb = G.bbox(p.shape.outer);
    const n = Math.min(G.MOST_STEPS, Math.max(1, Math.ceil((bb.maxX - bb.minX) / step)));
    cuts = [];
    for (let i = 0; i <= n; i++) cuts.push(bb.minX + ((bb.maxX - bb.minX) * i) / n);
  }
  return platePos(p.shape, -p.thk / 2, p.thk * 0.5, cuts);
}

/** Each bar and panel of a facade as its own triangles in model coordinates (IFC writes them as parts). */
export function facadePieces(g: FacadeWall): Piece[] {
  const F = g.facade;
  if (!F) return [];
  const M = facadeMap(g);
  const out: Piece[] = [];
  let nb = 0, np = 0;
  for (const b of F.bars) {
    const pos = mapPos(barPos(b, g), M);
    if (pos.length) out.push({ role: 'bar', name: `Profile Bar ${++nb}`, profile: b.shape?.name || null, mat: F.mats.bar, pos, bar: b });
  }
  for (const p of F.panels) {
    if (p.kind === 'empty') continue;
    const pos = mapPos(panelPos(p, g), M);
    if (pos.length) out.push({ role: 'panel', name: `${p.kind === 'solid' ? 'Solid' : 'Glass'} Facade Panel ${++np}`, mat: p.mat, pos, panel: p });
  }
  return out;
}

/** The facade's triangle parts by material: profile bars, glass and solid panels. */
export function facadeParts(g: FacadeWall): PartData[] {
  const byMat = new Map<string, PartData>();
  for (const piece of facadePieces(g)) {
    let part = byMat.get(piece.mat);
    if (!part) { part = { mat: piece.mat, pos: [] }; byMat.set(piece.mat, part); }
    for (let i = 0; i < piece.pos.length; i++) part.pos.push(piece.pos[i]);
  }
  return [...byMat.values()].filter((p) => p.pos.length);
}

// ---------------------------------------------------------------- plan
// A glazed facade where the plan cuts it at cutZ: the facade's band (to pick it), glass panels
// as two thin lines, solid panels filled, and the profile bars the cut passes through.
export function drawFacadePlan(g: FacadeWall, id: string, push: PlanPush, ht: boolean, cutZ: number): boolean {
  const F = g.facade;
  if (!F) return false;
  const s = g.s || 1;
  const at = (u: number, w: number) => { const f = wallFrame(g, u); return G.add(f.p, G.mul(f.n, s * w)); };
  const along = (u0: number, u1: number, w: number) => {
    const n = g.arc ? Math.min(G.MOST_STEPS, Math.max(1, Math.ceil(Math.abs(u1 - u0) / 300))) : 1;
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(at(u0 + ((u1 - u0) * i) / n, w));
    return pts;
  };
  const band = (u0: number, u1: number, w0: number, w1: number) => [...along(u0, u1, w1), ...along(u0, u1, w0).reverse()];
  const BLACK = '#000000';
  for (const [A, B] of lineSpans(F.shapes, 1, cutZ)) push({ id, cat: 'wall', t: 'poly', pts: band(A.x, B.x, -F.depth, F.depth), z: 50, pick: 'area', ht });
  for (const p of F.panels) {
    if (p.kind === 'empty') continue;
    for (const [A, B] of lineSpans([p.shape], 1, cutZ)) {
      if (p.kind === 'solid') push({ id, cat: 'wall', t: 'poly', pts: band(A.x, B.x, -p.thk / 2, p.thk * 0.5), fill: '#9aa0a6', stroke: BLACK, w: 'thin', z: 54, pick: 'none', ht });
      else for (const w of [p.thk / 2, -p.thk / 2]) push({ id, cat: 'wall', t: 'pl', pts: along(A.x, B.x, w), stroke: BLACK, w: 'thin', z: 55, pick: 'none', ht });
    }
  }
  for (const b of F.bars) {
    const n = b.path.length;
    for (let i = 0; i < (b.closed ? n : n - 1); i++) {
      const p = b.path[i], q = b.path[(i + 1) % n];
      if ((p[1] - cutZ) * (q[1] - cutZ) > 0 || Math.abs(q[1] - p[1]) < 1) continue;
      const t = (cutZ - p[1]) / (q[1] - p[1]);
      const u = p[0] + (q[0] - p[0]) * t;
      const dz = G.norm(G.sub(q, p))[1];
      // a horizontal cut through a bar in the facade's plane: x across it lands along u, stretched on a slope
      const pts = b.shape.outer.map(([x, y]) => { const uu = u - (x + b.off[0]) / dz; return at(uu, y); });
      push({ id, cat: 'wall', t: 'poly', pts, fill: '#3a3a3a', stroke: BLACK, w: 'proj', z: 56, pick: 'none', ht });
    }
  }
  return true;
}

// ---------------------------------------------------------------- picking (for the grid editor)
/** The grid line nearest (u, z) within tol (mm): { line, seg, d } or null. */
export function nearestLine(F: FacadeLayout, u: number, z: number, tol: number): { line: GridLine; seg: Segment; d: number } | null {
  let best: { line: GridLine; seg: Segment; d: number } | null = null;
  for (const dir of ['v', 'h'] as const) {
    for (const l of F.lines[dir]) {
      const along = dir === 'v' ? z : u, across = dir === 'v' ? u : z;
      const d = Math.abs(across - l.abs);
      if (d > tol || (best && d >= best.d)) continue;
      const seg = l.segs.find((s) => along >= s.a - tol && along <= s.b + tol);
      if (seg) best = { line: l, seg, d };
    }
  }
  return best;
}

/** The panel holding (u, z), or null. */
export const panelAt = (F: FacadeLayout, u: number, z: number) => F.panels.find((p) => G.pointInShape([u, z], p.shape)) || null;

/** The border side of the outline edge nearest (u, z) within tol: 'bottom' | 'top' | 'start' | 'end' | null. */
export function borderAt(F: FacadeLayout, u: number, z: number, tol: number): BorderSide | null {
  let best: { d: number; side: BorderSide } | null = null;
  for (const s of F.shapes) {
    for (const ring of [s.outer, ...s.holes]) {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        const d = G.distToSeg([u, z], p, q);
        if (d <= tol && (!best || d < best.d)) best = { d, side: edgeSide(p, q) };
      }
    }
  }
  return best?.side || null;
}
