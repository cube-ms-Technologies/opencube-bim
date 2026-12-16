// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Derived geometry of masses, site limits, zones and context. Everything in millimetres.
//
// A mass is a footprint (sketched `boundary` + `holes`, or a parametric generator `gen`) and a
// floor stack: groups from the ground up, each { fn, n floors, h floor-to-floor, inset } where
// the inset shrinks that group's floor plates from the footprint (podiums, towers, terraces).
// The roof (flat, gable, hip or shed) sits on the top floor plate.
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { TYPOLOGIES } from './catalog.js';
import { entryIn } from '../../src/plugin/model.js';
import type { BBox, PointLike, Vec2 } from '../../src/core/geom.js';
import type { Shape } from '../../src/core/clip.js';
import type { Vec3 } from '../../src/core/vec3.js';
import type { ElementRecord, Regen } from '../../src/plugin-api/declared.js';
import type { TypologyDims } from './catalog.js';

/** Where a line building's band lies: centred on its path, or to its left or right. */
export type PathAlign = 'center' | 'left' | 'right';
/** A parametric footprint: its typology (TYPOLOGIES), centre and turn, its sizes (mm), and a line building's path. */
export interface MassGen extends TypologyDims { type: string; c?: Vec2; rot?: number; path?: Vec2[]; align?: PathAlign }
/** A group of a floor stack: its function, how many floors, their height and the inset of their plates (mm). */
export interface StackGroup { fn: string; n: number; h: number; inset?: number }
// A mass's fields (its footprint's outline and holes, and its storeys and base, are the core's: src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    gen?: MassGen | null;
    stack?: StackGroup[] | null;
    fn?: string;
    floors?: number;
    floorH?: number;
    floorFns?: { [floor: number]: string } | null;
    roof?: string;
    pitch?: number;
    onTerrain?: boolean;
    /** Its structure's id, and its window-to-wall ratio (0 to 1), for the energy estimate. */
    structure?: string;
    wwr?: number;
    /** A site's role, and the limits it sets: floor area ratio, height, setback. */
    role?: string;
    far?: number;
    maxHeight?: number;
    setback?: number;
  }
}
/** A mass: an element of the class 'mass', its footprint a generator or a sketched outline, its floors a stack (or, as it was before stacks, one count, height and function, with functions painted on single floors). */
export type MassRecord = ElementRecord;
/** What a footprint is made from (footprintOf): a mass, or a generator alone. */
export type MassFootprint = Pick<MassRecord, 'gen' | 'boundary' | 'holes'>;
/** A floor of a mass from the ground up: its bottom and top above the mass's base, height, function, inset, plates and their area. */
export interface MassFloor { i: number; z0: number; z1: number; h: number; fn: string; inset: number; shapes: Shape[]; area: number }
/** An oriented frame of a polygon (obb): u along its long side, v across, its extent along each, and that box's area. */
export interface Obb { u: Vec2; v: Vec2; u0: number; u1: number; v0: number; v1: number; area: number }
/** A face of a roof, as a 3D polygon. */
export interface RoofFace { pts: Vec3[] }
/** The roof over a floor plate (roofOf): the kind built (`asked` the one asked for, when it did not fit), its faces, its walls (gable ends, shed sides) and its rise. */
export interface MassRoof { kind: string; faces: RoofFace[]; walls: Vec3[][]; rise: number; asked?: string }
/** A mass's geometry (massGeo), in mm, mm² and mm³: its footprint, floors, base, top, roofs, areas by function and in all. */
export interface MassGeo {
  cat: 'mass'; foot: Shape[]; footArea: number; floors: MassFloor[]; base: number; top: number; height: number; rise: number; roofs: MassRoof[];
  byFn: { [fn: string]: number }; gfa: number; facade: number; volume: number; roofArea: number; z0: number; z1: number; bbox: BBox; fn: string; sig?: string;
}

export const sig = (v: unknown) => JSON.stringify(v);
const D2R = Math.PI / 180;

// ------------------------------------------------------------------ footprints
const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// A polyline buffered to a band of width W: centred on the path or to its left or right.
export function bufferPath(path: readonly PointLike[], W: number, align: PathAlign = 'center'): Shape[] {
  const pts: Vec2[] = [];
  for (const p of path) if (!pts.length || G.dist(pts[pts.length - 1], p) > 1) pts.push([p[0], p[1]]);
  if (pts.length < 2) return [];
  const wl = align === 'left' ? W : align === 'right' ? 0 : W / 2;
  const wr = W - wl;
  const side = (d: number) => {
    const out: Vec2[] = [];
    for (let i = 0; i < pts.length; i += 1) {
      const prev = i > 0 ? G.norm(G.sub(pts[i], pts[i - 1])) : null;
      const next = i < pts.length - 1 ? G.norm(G.sub(pts[i + 1], pts[i])) : null;
      const n0 = prev ? G.perp(prev) : null, n1 = next ? G.perp(next) : null;
      const n: Vec2 = n0 && n1 ? G.norm(G.add(n0, n1)) : (n0 ?? n1 ?? [0, 0]); // (a path of one point: no side)
      const cos = n0 && n1 ? G.dot(n, n0) : 1;
      const k = Math.min(1 / Math.max(cos, 0.25), 4); // miter, limited at sharp turns
      out.push(G.add(pts[i], G.mul(n, d * k)));
    }
    return out;
  };
  const L = side(wl), R = side(-wr);
  const poly = [...R, ...L.reverse()];
  const u = C.union([poly]);
  return u.length ? u.sort((a, b) => C.shapeArea(b) - C.shapeArea(a)) : [];
}

// Footprint shapes of a generator in its local frame (origin at the centre), before placement.
function genLocal(g: MassGen): Shape[] {
  const d: TypologyDims = TYPOLOGIES[g.type]?.def || {};
  const L = g.L ?? d.L ?? 30000, W = Math.min(g.W ?? d.W ?? 14000, L), L2 = g.L2 ?? d.L2 ?? L;
  switch (g.type) {
    case 'cylinder': {
      const R = g.R ?? d.R ?? 12000, n = 32;
      return [{ outer: Array.from({ length: n }, (_, i) => G.fromAngle((i / n) * 2 * Math.PI, R)), holes: [] }];
    }
    case 'L': {
      const w = Math.min(W, L2);
      return C.union([rect(0, 0, L, w), rect(0, 0, w, L2)]).map((s) => shift(s, [-L * 0.5, -L2 / 2]));
    }
    case 'U': {
      const w = Math.min(W, L / 2 - 1, L2);
      return C.union([rect(0, 0, L, w), rect(0, 0, w, L2), rect(L - w, 0, L, L2)]).map((s) => shift(s, [-L / 2, -L2 / 2]));
    }
    case 'courtyard': {
      const w = Math.min(W, L / 2 - 1, L2 / 2 - 1);
      const hole = L - 2 * w > 1000 && L2 - 2 * w > 1000 ? [rect(w, w, L - w, L2 - w).reverse()] : [];
      return [shift({ outer: rect(0, 0, L, L2), holes: hole }, [-L / 2, -L2 / 2])];
    }
    default:
      return [{ outer: rect(-L / 2, -W / 2, L / 2, W / 2), holes: [] }];
  }
}

function shift(s: Shape, d: PointLike): Shape { return { outer: s.outer.map((p) => G.add(p, d)), holes: s.holes.map((h) => h.map((p) => G.add(p, d))) }; }
function place(s: Shape, c: PointLike | undefined, rot: number | undefined): Shape {
  const f = (p: PointLike) => G.add(G.rotate(p, rot || 0), c || [0, 0]);
  return { outer: s.outer.map(f), holes: s.holes.map((h) => { return h.map(f); }) };
}

// The footprint of a mass: one or more shapes { outer, holes }, outers counter-clockwise.
export function footprintOf(el: MassFootprint): Shape[] {
  let shapes: Shape[];
  if (el.gen?.type === 'line') shapes = bufferPath(el.gen.path || [], el.gen.W ?? 12000, el.gen.align);
  else if (el.gen) { const gen = el.gen; shapes = genLocal(gen).map((s) => place(s, gen.c, gen.rot)); }
  else {
    const B = el.boundary;
    shapes = B && B.length >= 3 ? [{ outer: B as Vec2[], holes: (el.holes || []) as Vec2[][] }] : [];
  }
  return shapes.filter((s) => s.outer.length >= 3).map(orient);
}

export function orient<P extends PointLike>(s: { outer: P[]; holes?: P[][] | null }): Shape<P> {
  const outer = G.polyArea(s.outer) < 0 ? [...s.outer].reverse() : s.outer;
  return { outer, holes: (s.holes || []).map((h) => (G.polyArea(h) > 0 ? [...h].reverse() : h)) };
}

// ------------------------------------------------------------------ floor stack
/** Floors of a mass, at most: all the groups of its stack together, and groups in its stack. */
export const MOST_FLOORS = 1000;
export function stackOf(el: MassRecord): Required<StackGroup>[] {
  if (Array.isArray(el.stack) && el.stack.length) {
    // (a file can list any number of groups, each of any number of floors: past MOST_FLOORS in all, the
    // groups above have none, and groups past that many are left out)
    let left = MOST_FLOORS;
    return el.stack.slice(0, MOST_FLOORS).map((g) => {
      const want = Math.round(Number(g?.n ?? 1)), n = Math.min(left, want > 0 ? want : 0);
      left -= n;
      return { fn: g?.fn || 'unspecified', n, h: g?.h > 0 ? g.h : 3000, inset: g?.inset || 0 };
    });
  }
  const fh = el.floorH ?? 0;
  return [{ fn: el.fn || 'residential', n: Math.min(MOST_FLOORS, Math.max(1, Math.round(el.floors ?? 4))), h: fh > 0 ? fh : 3000, inset: 0 }];
}

/**
 * A stack made as many floors in all as asked (Floors in Properties, a suggestion's floors): more than the groups below
 * the top have, and the top group takes the difference; fewer, and the groups are taken off from the top down to as
 * many floors as asked, the last of them cut to fit (a ground floor of its own is kept).
 */
export function withFloors(st: Required<StackGroup>[], floors: number): StackGroup[] {
  const n = Math.max(1, Math.round(floors)), below = st.slice(0, -1).reduce((s, g) => s + g.n, 0);
  if (n > below) return [...st.slice(0, -1), { ...st[st.length - 1], n: n - below }];
  const kept: StackGroup[] = [];
  for (let left = n, i = 0; left > 0 && i < st.length; left -= st[i].n, i++) kept.push({ ...st[i], n: Math.min(st[i].n, left) });
  return kept;
}

// Floors from the ground up: { i, z0, z1 (relative to the base), h, fn, inset, shapes, area }.
// Per-floor overrides in el.floorFns ({ index: fn }) recolour single floors (painting a function onto
// a floor).
export function floorsOf(el: MassRecord, foot = footprintOf(el)): MassFloor[] {
  const out: MassFloor[] = [];
  const byInset = new Map<number, Shape[]>();
  const shapesAt = (inset: number) => entryIn(byInset, inset, () => (inset > 0 ? C.offset(foot, -inset, 'miter') : foot));
  let z = 0, i = 0;
  for (const g of stackOf(el)) {
    for (let k = 0; k < g.n; k++, i++) {
      const shapes = shapesAt(g.inset);
      const fn = el.floorFns?.[i] || g.fn;
      out.push({ i, z0: z, z1: z + g.h, h: g.h, fn, inset: g.inset, shapes, area: shapes.reduce((s, x) => s + C.shapeArea(x), 0) });
      z += g.h;
    }
  }
  return out.filter((f) => f.area > 1e5); // floors that vanished under a large inset are dropped
}

// ------------------------------------------------------------------ roofs
// Oriented frame of a polygon from its longest edge: { u (along), v (across), c, min/max }.
export function obb(pts: readonly PointLike[]): Obb | null {
  let best: Obb | null = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const u = G.norm(G.sub(b, a)), v = G.perp(u);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of pts) { const du = G.dot(p, u), dv = G.dot(p, v); u0 = Math.min(u0, du); u1 = Math.max(u1, du); v0 = Math.min(v0, dv); v1 = Math.max(v1, dv); }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area - 1) best = { u, v, u0, u1, v0, v1, area };
  }
  if (best && best.u1 - best.u0 < best.v1 - best.v0) {
    // keep u along the long side
    const { u, v, u0, u1, v0, v1 } = best;
    best = { u: v, v: G.mul(u, -1), u0: v0, u1: v1, v0: -u1, v1: -u0, area: best.area };
  }
  return best;
}

const isConvex = (pts: readonly PointLike[]) => {
  let sgn = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i], b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length];
    const cr = G.cross(G.sub(b, a), G.sub(c, b));
    if (Math.abs(cr) < 1) continue;
    if (sgn && Math.sign(cr) !== sgn) return false;
    sgn = Math.sign(cr);
  }
  return true;
};

// Roof surfaces over a floor plate: { kind, faces: [{ pts: [[x,y,z]...] }], walls (gable ends
// and shed sides as 3D polygons), rise }. Plates with courtyards, and hip roofs on non-convex
// plates, use what fits (flat, or gable).
export function roofOf(kind: string | undefined, shape: Shape | null | undefined, top: number, pitchDeg = 30): MassRoof {
  const flat: MassRoof = { kind: 'flat', faces: [], walls: [], rise: 0 };
  if (!kind || kind === 'flat' || !shape || shape.holes?.length) return { ...flat, asked: kind && kind !== 'flat' ? kind : undefined };
  const pts = G.cleanPoly(shape.outer, 1);
  if (pts.length < 3) return flat;
  const t = Math.tan(Math.max(1, Math.min(75, pitchDeg)) * D2R);
  const F = obb(pts);
  if (!F) return flat;
  const lift = (zf: (p: Vec2) => number) => (p: Vec2): Vec3 => [p[0], p[1], zf(p)];
  if (kind === 'hip' && isConvex(pts)) {
    const n = pts.length;
    const edges = pts.map((a, i) => { const b = pts[(i + 1) % n]; const nn = G.perp(G.norm(G.sub(b, a))); return { n: nn, c: G.dot(nn, a) }; });
    // inside distance to edge i: dot(n_i, p) - c_i (outer is counter-clockwise, so perp points in)
    const faces: RoofFace[] = [];
    let rise = 0;
    for (let i = 0; i < n; i++) {
      let poly = pts;
      for (let j = 0; j < n && poly.length >= 3; j++) {
        if (j === i) continue;
        poly = G.clipHalfPlane(poly, G.sub(edges[i].n, edges[j].n), edges[i].c - edges[j].c);
      }
      poly = G.cleanPoly(poly, 0.5);
      if (poly.length < 3) continue;
      const zf = (p: Vec2) => top + (G.dot(edges[i].n, p) - edges[i].c) * t;
      for (const p of poly) rise = Math.max(rise, zf(p) - top);
      faces.push({ pts: poly.map(lift(zf)) });
    }
    return { kind: 'hip', faces, walls: [], rise };
  }
  const half = (F.v1 - F.v0) / 2, vc = (F.v0 + F.v1) / 2;
  if (kind === 'shed') {
    const zf = (p: Vec2) => top + (G.dot(p, F.v) - F.v0) * t;
    const walls: Vec3[][] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if (zf(a) - top < 1 && zf(b) - top < 1) continue;
      walls.push([[a[0], a[1], top], [b[0], b[1], top], [b[0], b[1], zf(b)], [a[0], a[1], zf(a)]]);
    }
    return { kind: 'shed', faces: [{ pts: pts.map(lift(zf)) }], walls, rise: (F.v1 - F.v0) * t };
  }
  // gable (also hip on a non-convex plate): ridge along the long axis
  const zf = (p: Vec2) => top + (half - Math.abs(G.dot(p, F.v) - vc)) * t;
  const faces: RoofFace[] = [], walls: Vec3[][] = [];
  for (const s of [1, -1]) {
    // side s keeps points where s * (dot(v, p) - vc) >= 0
    const poly = G.cleanPoly(G.clipHalfPlane(pts, G.mul(F.v, -s), -s * vc), 0.5);
    if (poly.length < 3) continue;
    faces.push({ pts: poly.map(lift(zf)) });
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const onRidge = Math.abs(G.dot(a, F.v) - vc) < 1 && Math.abs(G.dot(b, F.v) - vc) < 1;
      if (onRidge || (zf(a) - top < 1 && zf(b) - top < 1)) continue;
      walls.push([[a[0], a[1], top], [b[0], b[1], top], [b[0], b[1], zf(b)], [a[0], a[1], zf(a)]]);
    }
  }
  return { kind: 'gable', faces, walls, rise: half * t, asked: kind === 'hip' ? 'hip' : undefined };
}

// ------------------------------------------------------------------ masses
// Base elevation: the storey (plus offset), or the lowest ground under the footprint when the
// mass sits on the terrain and there is terrain there.
function baseZ(regen: Regen, el: MassRecord, foot: Shape[]) {
  const lv = regen.elev(el.levelId) + (el.baseOffset || 0);
  if (el.onTerrain === false || !foot.length) return lv;
  let zmin: number | null = null;
  for (const s of foot) for (const p of [...s.outer, G.polyCentroid(s.outer)]) {
    const z = regen.groundZ(p[0], p[1]);
    if (z != null) zmin = zmin == null ? z : Math.min(zmin, z);
  }
  return zmin == null ? lv : zmin + (el.baseOffset || 0);
}

export function massGeo(regen: Regen, el: MassRecord): MassGeo | null {
  const foot = footprintOf(el);
  if (!foot.length) return null;
  const floors = floorsOf(el, foot);
  const base = baseZ(regen, el, foot);
  const top = floors.length ? floors[floors.length - 1].z1 : 0;
  const topShape = floors.length ? floors[floors.length - 1].shapes : foot;
  const roofs = topShape.map((s) => roofOf(el.roof, s, base + top, el.pitch ?? 30));
  const rise = Math.max(0, ...roofs.map((r) => r.rise));
  const byFn: { [fn: string]: number } = {};
  let gfa = 0, facade = 0, volume = 0, roofArea = 0;
  for (const f of floors) {
    byFn[f.fn] = (byFn[f.fn] || 0) + f.area;
    gfa += f.area;
    volume += f.area * f.h;
    for (const s of f.shapes) facade += (G.polyPerimeter(s.outer) + s.holes.reduce((a, h) => a + G.polyPerimeter(h), 0)) * f.h;
  }
  // exposed roof: every floor plate's area not covered by the floor above
  for (let i = 0; i < floors.length; i++) {
    const above = floors[i + 1];
    roofArea += above ? Math.max(0, floors[i].area - above.area) : floors[i].area;
  }
  const footArea = foot.reduce((s, x) => s + C.shapeArea(x), 0);
  const bb = G.bbox(foot.flatMap((s) => s.outer));
  const g: MassGeo = {
    cat: 'mass', foot, footArea, floors, base, top: base + top, height: top, rise, roofs, byFn, gfa, facade, volume, roofArea,
    z0: base, z1: base + top + rise, bbox: bb, fn: floors[0]?.fn || 'unspecified',
  };
  g.sig = sig([foot, floors.map((f) => [f.z0, f.h, f.fn, f.inset]), base, el.roof, el.pitch]);
  return g;
}
