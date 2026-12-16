// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The geometry of a roof drawn by its outline: each edge that defines a slope gives a face rising
// from it, the faces meet in hips and valleys, and an outline without slopes is a flat roof.
// bottomAt / topAt give the underside and top at a point (walls connect to them).
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { roofFormGeo } from './forms.js';
import { sig } from '../../src/plugin/geometry.js';
import type { BBox, PointLike, Vec2 } from '../../src/core/geom.js';
import type { Shape } from '../../src/core/clip.js';
import type { Layer, PartData } from '../../src/plugin/geometry.js';
import type { ElementRecord, Regen } from '../../src/plugin-api/declared.js';

/**
 * A face of a roof: the area it covers in plan, the edge of the outline it rises from (by outline), its
 * slope (rise over run), the direction it rises toward in plan, a point at its base, and the height of
 * its underside over a plan point.
 */
export interface RoofFace {
  shapes: Shape[];
  edge: number | null;
  k: number;
  nIn: PointLike;
  p0: PointLike;
  z(p: PointLike): number;
  /** On a face: its normal (facing up), whether it is still found on its element, and that element. */
  N?: number[];
  live?: boolean;
  host?: string;
}
/** An edge of a roof's outline: its index, ends, direction, inward normal, and the slope it defines (rise over run, 0 for none). */
export interface RoofEdge { i: number; p: Vec2; q: Vec2; d: Vec2; nIn: Vec2; k: number }
/** A roof's geometry, made by outline (roofGeo), by profile or on faces (./forms.js). */
export interface RoofGeo {
  faces: RoofFace[];
  /** The area it covers in plan, its outline and holes. */
  footprint: Shape[];
  outline: Vec2[];
  holes: Vec2[][];
  edges: RoofEdge[];
  /** The slope of each edge of the outline (degrees, or null). */
  slopes: (number | null)[];
  /** Its base height, its lowest and highest points, and its build-up's thickness. */
  zb: number; z0: number; z1: number; T: number;
  layers: Layer[];
  /** Its underside and its top over a plan point (null off it). */
  bottomAt(p: PointLike): number | null;
  topAt(p: PointLike): number | null;
  bbox?: BBox; area?: number; sig?: string;
  /** 'profile' or 'face' for a roof made those ways. */
  form?: string;
  /** Its parts, made (by profile or on faces). */
  parts?: PartData[];
  /** By profile: its line ([u, z]) and the plane it is drawn in. */
  line?: Vec2[];
  plane?: { a: PointLike; d: Vec2; e: Vec2; w0: number; w1: number };
  slopeArea?: number;
  volume?: number;
  /** The IFC kind of roof it says it is. */
  ifcKind?: string;
  /** On faces: the elements it is on, and whether every face is still found on its element. */
  hosts?: string[];
  live?: boolean;
}

export function roofGeo(regen: Regen, r: ElementRecord): RoofGeo | null {
  if (r.form) return roofFormGeo(regen, r); // Roof by Profile, Roof on Face (./forms.js)
  const t = regen.doc.type(r.typeId);
  const layers: Layer[] = regen.layersOf(t);
  const T = layers.reduce((s, l) => s + l.thk, 0);
  const zb = regen.elev(r.levelId) + (r.baseOffset || 0);
  let pts: Vec2[] = (r.boundary ?? []).map((p: Vec2) => [p[0], p[1]]);
  let slopes: (number | null)[] = (r.slopes || []).slice();
  while (slopes.length < pts.length) slopes.push(null);
  if (G.polyArea(pts) < 0) {
    // Reverse and keep each slope with its edge.
    const n = pts.length;
    const rp: Vec2[] = [], rs: (number | null)[] = [];
    for (let i = 0; i < n; i++) {
      rp.push(pts[(n - i) % n]);
      rs.push(slopes[(n - i - 1 + n) % n]);
    }
    pts = rp; slopes = rs;
  }
  const n = pts.length;
  const edges: RoofEdge[] = [];
  for (let i = 0; i < n; i += 1) {
    const p = pts[i], q = pts[(i + 1) % n];
    const d = G.norm(G.sub(q, p));
    edges.push({ i, p, q, d, nIn: G.perp(d), k: (slopes[i] ?? 0) > 0.01 ? Math.tan((Math.min(slopes[i] ?? 0, 89) * Math.PI) / 180) : 0 }); // (89 degrees at most: tan 90 is 1.6e16)
  }
  const holes: Vec2[][] = (r.holes || []).map(G.cw);
  // what the faces are cut from: the outline and holes as they are, or, where the outline crosses
  // itself or holes cross it, lie outside it or overlap, the area they enclose (src/core/clip.js)
  const footprint = C.outlineShapes(pts, holes).shapes;
  const bb = G.bbox(pts);
  const big = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY) * 4 + 10000;
  const bigRect = G.rectPoly([bb.minX - big, bb.minY - big], [bb.maxX + big, bb.maxY + big]);
  const sloped = edges.filter((e) => e.k > 0);
  const faces: RoofFace[] = [];
  if (!sloped.length) {
    faces.push({ shapes: footprint, edge: null, k: 0, nIn: [0, 0], p0: pts[0] } as Omit<RoofFace, 'z'> as RoofFace);
  } else {
    const wedge = (e: RoofEdge) => {
      let poly = G.clipHalfPlane(bigRect, G.mul(e.nIn, -1), -G.dot(e.nIn, e.p)); // inside edge line
      const nbrs: [RoofEdge, Vec2][] = [[edges[(e.i - 1 + n) % n], e.p], [edges[(e.i + 1) % n], e.q]];
      for (const [o, v] of nbrs) {
        if (o.k <= 0) continue;
        // half-plane g(x) = h_e(x) - h_o(x) with the sign found just inside edge e next to vertex v
        const gx = G.sub(G.mul(e.nIn, e.k), G.mul(o.nIn, o.k));
        const gc = e.k * G.dot(e.nIn, e.p) - o.k * G.dot(o.nIn, o.p);
        const L = G.dist(e.p, e.q);
        const along = v === e.p ? e.d : G.mul(e.d, -1);
        const probe = G.add(G.add(v, G.mul(along, Math.min(L * 0.25, 50))), G.mul(e.nIn, 0.01));
        const sgn = Math.sign(G.dot(gx, probe) - gc) || -1;
        // keep sgn * (gx·x - gc) >= 0  ->  (-sgn*gx)·x <= -sgn*gc
        poly = G.clipHalfPlane(poly, G.mul(gx, -sgn), -sgn * gc);
        if (poly.length < 3) break;
      }
      return poly;
    };
    const wedges = new Map(sloped.map((e) => [e.i, wedge(e)] as const));
    for (const e of sloped) {
      const W = wedges.get(e.i);
      if (!W || W.length < 3) continue;
      let shapes = C.intersection(footprint, [W]);
      const cutters: Vec2[][] = [];
      for (const o of sloped) {
        if (o === e) continue;
        const Wo = wedges.get(o.i);
        if (!Wo || Wo.length < 3) continue;
        // region where o is valid and lower: h_o(x) < h_e(x)
        const gx = G.sub(G.mul(o.nIn, o.k), G.mul(e.nIn, e.k));
        const gc = o.k * G.dot(o.nIn, o.p) - e.k * G.dot(e.nIn, e.p);
        const R = G.clipHalfPlane(Wo, gx, gc - 1e-6);
        if (R.length >= 3) cutters.push(R);
      }
      if (cutters.length && shapes.length) shapes = C.difference(shapes, cutters);
      shapes = shapes.filter((s) => C.shapeArea(s) > 100);
      if (shapes.length) faces.push({ shapes, edge: e.i, k: e.k, nIn: e.nIn, p0: e.p } as Omit<RoofFace, 'z'> as RoofFace);
    }
  }
  const zOf = (f: RoofFace, p: PointLike) => zb + (f.k ? f.k * G.dot(G.sub(p, f.p0), f.nIn) : 0);
  for (const f of faces) f.z = (p) => zOf(f, p);
  let zMax = zb + T;
  for (const f of faces) for (const s of f.shapes) for (const p of s.outer) zMax = Math.max(zMax, f.z(p) + T * Math.hypot(1, f.k)); // (square to the slope: topAt)
  const bottomAt = (p: PointLike) => {
    for (const f of faces) for (const s of f.shapes) if (G.pointInShape(p, s)) return f.z(p);
    // nearest face edge when on a boundary
    let best: number | null = null, bd = 5;
    for (const f of faces) for (const s of f.shapes) {
      const dd = G.polyDistance(p, s.outer);
      if (dd < bd) { bd = dd; best = f.z(p); }
    }
    return best;
  };
  // the top surface: the underside plus the build-up measured square to the slope
  const topAt = (p: PointLike) => {
    for (const f of faces) for (const s of f.shapes) if (G.pointInShape(p, s)) return f.z(p) + T * Math.hypot(1, f.k);
    const b = bottomAt(p);
    return b == null ? null : b + T;
  };
  const g: RoofGeo = { faces, footprint, outline: pts, holes, edges, zb, z0: zb, z1: zMax, T, layers, bottomAt, topAt, slopes };
  g.bbox = bb;
  g.area = footprint.reduce((s, sh) => s + C.shapeArea(sh), 0);
  g.sig = sig([pts, slopes, holes, zb, T, layers.map((l) => l.mat)]);
  return g;
}
