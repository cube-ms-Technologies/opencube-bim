// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The layout of a dimension: where each of its references is in the view (a wall's face or
// centreline, a grid, a door's edge, a column's centre, a storey in a section), the points along
// the dimension line, the witness starts and the length of each segment. The drawing, the
// Dimension tool and the constraints (locks and equal spacing, ./constraints.js) read it.
import * as G from '../../src/core/geom.js';
import { fmtLen } from '../../src/core/units.js';
import { sectionGeometry } from '../../src/plugin/views.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { Doc, ElementRecord, Regen, ViewRecord } from '../../src/plugin-api/declared.js';
import type { SectionGeometry } from '../../src/plugin/views.js';
import { hasEnds } from '../../src/plugin/model.js';

/** A section's line in plan, as far as a dimension needs it (src/views/display.js, sectionGeometry): from a, along d. */
export type SectionLine = Pick<SectionGeometry, 'a' | 'd'>;

/**
 * One reference of a dimension: the element measured to (none for a point), which line or point of
 * it (k: a wall's 'L', 'R' or 'C' face or line, 'end0' or 'end1'; a door's 'e0', 'e1' or 'c'; a
 * column's 'c'; in a section, the edge of its cut, sectionEdge: a wall's 'L', 'R' or 'C', an
 * element's 'top' or 'base'), the point picked p (and p0, a column's point then), and o: in a
 * section, where that edge of the element was (sectionAnchor) when the dimension was made.
 */
export interface DimRef { id?: string; k?: string; p: PointLike; p0?: PointLike; o?: PointLike }

/** A segment of a dimension: its ends on the dimension line and its length. */
export interface DimSeg { a: Vec2; b: Vec2; value: number }

/** Where a dimension's parts are (dimLayout). */
export interface DimLayout {
  /** Along the dimension line, and across it (unit vectors). */
  D: Vec2;
  N: Vec2;
  /** Each reference's point. */
  raw: PointLike[];
  /** How far along D each one is. */
  s: number[];
  /** Each one's point on the dimension line. */
  onLine: Vec2[];
  segs: DimSeg[];
  total: number;
}

// Where an element is in a section or elevation (u along the section line, z up): the point a
// dimension there measures to moves with it. Its location line where it crosses the section line
// (walls, beams, grids, lines), else its point projected onto the section line, else the middle of
// its outline (a slab, a roof) projected so, and its base. For an edge of its cut (k, sectionEdge),
// that edge: a straight wall's face ('L', 'R') where it crosses the section line, its top ('top') or
// base ('base'), each at the point p of the section where it has a shape of its own (a sloped roof).
// A 2D line drawn in the section is in the section's own coordinates. geo: sectionGeometry, if known.
export function sectionAnchor(doc: Doc, regen: Regen, el: ElementRecord | null | undefined, view: ViewRecord | null | undefined, geo?: SectionLine | null, k?: string, p?: PointLike): PointLike | null {
  if (!el || !view) return null;
  if (el.viewId === view.id) return el.a || el.p || null;
  geo = geo || sectionGeometry(doc, regen, view);
  if (!geo) return null;
  const g = regen.get(el.id);
  const toU = (p: PointLike) => G.dot(G.sub([p[0], p[1]], geo.a), geo.d);
  let line: PointLike[] | null = null, pt: PointLike | null = null;
  const face = el.cat === 'wall' && g?.a && g?.b && !g.arc ? ({ L: g.leftOff, R: g.rightOff } as { [k: string]: number })[k as string] : undefined;
  if (face != null) line = [G.add(g.a, G.mul(g.n, face)), G.add(g.b, G.mul(g.n, face))];
  else if (el.cat === 'wall' && g?.center) line = g.center;
  else if (el.cat === 'beam' && g?.a && g?.b) line = [g.a, g.b];
  else if (el.a && el.b && !el.hostId) line = [el.a, el.b];
  else { const bd = el.boundary; pt = g?.c || g?.p || el.p || (bd && bd.length > 2 ? G.polyCentroid(bd) : null); }
  let u: number | null = null;
  if (line) {
    const X = G.len(G.sub(line[1], line[0])) > 1e-6 && Math.abs(G.cross(G.norm(G.sub(line[1], line[0])), geo.d)) > 0.05 ? G.lineLine(geo.a, G.add(geo.a, geo.d), line[0], line[1]) : null;
    u = toU(X || line[0]);
  } else if (pt) u = toU(pt);
  if (u == null || !Number.isFinite(u)) return null;
  const at = p && (k === 'top' || k === 'base') && G.add(geo.a, G.mul(geo.d, p[0]));
  const shaped = at && (k === 'top' ? g?.topAt?.(at) : g?.bottomAt?.(at));
  const z = Number.isFinite(shaped) ? shaped : k === 'top' && Number.isFinite(g?.z1) ? g.z1 : Number.isFinite(g?.z0) ? g.z0 : 0;
  return [u, z];
}

// Which edge of an element's cut in a section the segment seg of it is, at the point p on it (a
// reference's k there, sectionAnchor): a level one is its top or base, whichever is nearer; an
// upright one of a straight wall the face or centreline nearest ('L', 'R', 'C'); else none.
export function sectionEdge(doc: Doc, regen: Regen, el: ElementRecord, view: ViewRecord, seg: { a: PointLike; b: PointLike }, p: PointLike, geo?: SectionLine | null): string | undefined {
  const g = regen.get(el.id);
  const du = Math.abs(seg.b[0] - seg.a[0]), dz = Math.abs(seg.b[1] - seg.a[1]);
  geo = geo || sectionGeometry(doc, regen, view);
  const near = (ks: string[], i: number) => {
    let best: { k: string; d: number } | undefined;
    for (const k of ks) {
      const q = sectionAnchor(doc, regen, el, view, geo, k, p);
      if (q && (!best || Math.abs(p[i] - q[i]) < best.d)) best = { k, d: Math.abs(p[i] - q[i]) };
    }
    return best?.k;
  };
  if (dz <= du * 0.02 && Number.isFinite(g?.z0) && Number.isFinite(g?.z1)) return near(['top', 'base'], 1);
  if (du <= dz * 0.02 && el.cat === 'wall' && g && !g.arc) return near(['L', 'R', 'C'], 0);
  return undefined;
}

// Resolve one dimension reference to a point in view coordinates (plan XY or section UZ). In a
// section, a reference to a level stays at its height, and one to an element (ref.o: where the
// element, or its edge ref.k, was, sectionAnchor, when the dimension was made) moves as that has
// moved since.
export function refPoint(doc: Doc, regen: Regen, ref: DimRef, view?: ViewRecord | null, geo?: SectionLine | null): PointLike {
  if (!ref.id) return ref.p;
  const el = doc.el(ref.id);
  if (!el) return ref.p;
  if (view && view.kind === 'section') {
    if (el.cat === 'level') return [ref.p[0], el.elevation ?? 0];
    if (ref.o) {
      const q = sectionAnchor(doc, regen, el, view, geo, ref.k, ref.p);
      if (q) return [ref.p[0] + q[0] - ref.o[0], ref.p[1] + q[1] - ref.o[1]];
    }
    return ref.p;
  }
  const g = regen.get(ref.id);
  if (el.cat === 'wall' && g) {
    if (ref.k === 'end0') return g.a;
    if (ref.k === 'end1') return g.b;
    const off = ({ L: g.leftOff, R: g.rightOff, C: g.cOff } as { [k: string]: number })[ref.k as string] ?? g.cOff;
    const base = G.add(g.a, G.mul(g.n, off));
    return G.projectOnLine(ref.p, base, G.add(base, g.d)).p;
  }
  if ((el.cat === 'grid' || el.cat === 'refplane' || el.cat === 'roomSep' || el.cat === 'modelLine' || el.cat === 'dline') && hasEnds(el)) {
    return G.projectOnLine(ref.p, el.a, el.b).p;
  }
  if ((el.cat === 'door' || el.cat === 'window' || el.cat === 'opening') && g) {
    if (ref.k === 'e0') return G.sub(g.c, G.mul(g.d, g.w / 2));
    if (ref.k === 'e1') return G.add(g.c, G.mul(g.d, g.w / 2));
    return g.c;
  }
  if ((el.cat === 'column' || el.cat === 'acolumn') && g) {
    if (ref.k === 'c' || !ref.k) return g.p;
    return G.add(g.p, G.sub(ref.p, ref.p0 || g.p));
  }
  if (el.cat === 'beam' && g) {
    return G.projectOnLine(ref.p, g.a, g.b).p;
  }
  return ref.p;
}

const { isPoint } = G;

export function dimLayout(doc: Doc, regen: Regen, dim: ElementRecord, view?: ViewRecord | null): DimLayout {
  // (what a file says of a dimension is taken as far as it makes sense: its references that have a point,
  // a direction that is one, a line that is somewhere)
  const D = G.norm(isPoint(dim.D) && (dim.D[0] || dim.D[1]) ? dim.D : [1, 0]);
  const N = G.perp(D);
  const refs = (Array.isArray(dim.refs) ? dim.refs : []).filter((r: DimRef | null) => !!r && typeof r === 'object' && isPoint(r.p));
  const geo = view?.kind === 'section' && refs.some((r: DimRef) => r.o) ? sectionGeometry(doc, regen, view) : null;
  const raw: PointLike[] = refs.map((r: DimRef) => { const q = refPoint(doc, regen, r, view, geo); return isPoint(q) ? q : r.p; });
  const s = raw.map((p) => G.dot(p, D));
  const lineOff = isPoint(dim.off) ? G.dot(dim.off, N) : 0;
  const onLine = s.map((si) => G.add(G.mul(D, si), G.mul(N, lineOff)));
  const segs: DimSeg[] = [];
  for (let i = 0; i + 1 < s.length; i++) segs.push({ a: onLine[i], b: onLine[i + 1], value: Math.abs(s[i + 1] - s[i]) });
  return { D, N, raw, s, onLine, segs, total: s.length ? Math.abs(s[s.length - 1] - s[0]) : 0 };
}

export function fmtDim(v: number) { return fmtLen(v, { trim: false }); }
