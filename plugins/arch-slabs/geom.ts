// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The geometry of a floor or a ceiling (its outline less the shafts through it, its layers, its
// heights, a shaped top) and of a shaft. Regen keeps the layers of a type and the top or underside
// at a point, which walls connect to.
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { buildTIN, tinZ as tinAt } from '../../src/geometry/tin.js';
import { slabCutsOf } from './edgeProfile.js';
import { sig } from '../../src/plugin/geometry.js';
import type { ElementRecord, Regen } from '../../src/plugin-api/declared.js';
import type { BBox, PointLike } from '../../src/core/geom.js';
import type { Shape } from '../../src/core/clip.js';
import type { Layer, TinSurface, Vec3 } from '../../src/plugin/geometry.js';

/** A layer of a slab's or ceiling's type, top first: a Variable one takes up the heights of a shaped top. */
export type SlabLayer = Layer & { mat: string; variable?: boolean };
/** A shaped top (Edit Shape): its triangles (heights as z), the Variable layer's index (-1: none) and thickness, and the change of the top a point's height gives. */
export interface SlabShape { tin: TinSurface; variable: number; tVar: number; dzOf(dz: number): number }
/** The geometry of a floor or a ceiling. */
export interface SlabGeo {
  kind: string;
  /** What it covers: its outline less its holes and the shafts through it, perhaps in pieces. */
  shapes: Shape<number[]>[];
  z0: number;
  z1: number;
  /** Its thickness: its type's layers together. */
  T: number;
  layers: SlabLayer[];
  slope: unknown;
  /** A ceiling's grid spacing (0: none). */
  grid: number;
  bbox: BBox;
  area: number;
  perimeter: number;
  zMin: number;
  zMax: number;
  /** A shaped top, and its height (and its underside's) at a point inside the slab, or null outside. */
  shape?: SlabShape;
  dzAt?(p: PointLike): number | null;
  topAt?(p: PointLike): number | null;
  bottomAt?(p: PointLike): number | null;
  thkMin?: number;
  thkMax?: number;
  volume?: number;
  sig?: string;
  /** The recesses Edge Profiles cut along its edges, each a closed mesh (./edgeProfile.js). */
  cuts?: number[][];
}
/** The geometry of a shaft: the heights it runs between. */
export interface ShaftGeo { z0: number; z1: number; bbox: BBox; sig: string }

// ---------------------------------------------------------------- which shafts cut a slab
// (each as the area its outline goes round, the same way round as the others, so that where two
// overlap the overlap is cut too)
function shaftsFor(regen: Regen, z0: number, z1: number) {
  const out: Shape<number[]>[] = [];
  for (const s of regen.doc.byCat('shaft')) {
    const sg: ShaftGeo | null = regen.get(s.id);
    if (sg && Math.min(z1, sg.z1) - Math.max(z0, sg.z0) > 1) out.push(...C.outlineShapes(s.boundary as number[][]).shapes);
  }
  return out;
}

export function slabGeo(regen: Regen, el: ElementRecord, kind: string): SlabGeo {
  const t = regen.doc.type(el.typeId);
  const layers: SlabLayer[] = regen.layersOf(t);
  const T = layers.reduce((s, l) => s + l.thk, 0);
  const lv = regen.elev(el.levelId);
  let z0: number, z1: number;
  if (kind === 'ceiling') { z0 = lv + (el.offset ?? 2700); z1 = z0 + T; }
  else { z1 = lv + (el.offset || 0); z0 = z1 - T; }
  // (an outline that crosses itself, or holes across it, outside it or overlapping, are redrawn as
  // the area they enclose, which may be in pieces: everything here and every user of g.shapes takes
  // the pieces, as it does those a shaft leaves)
  let shapes: Shape<number[]>[] = C.outlineShapes(el.boundary as number[][], el.holes).shapes;
  const shafts = shaftsFor(regen, z0, z1);
  if (shafts.length) shapes = C.difference(shapes, shafts);
  const g = { kind, shapes, z0, z1, T, layers, slope: el.slope || null, grid: t?.grid || 0 } as SlabGeo;
  g.bbox = G.bbox(el.boundary ?? []);
  g.area = shapes.reduce((s, sh) => s + C.shapeArea(sh), 0);
  g.perimeter = shapes.reduce((s, sh) => s + G.polyPerimeter(sh.outer), 0);
  g.zMin = z0; g.zMax = z1;
  // a shaped slab (Edit Shape): its top follows the heights of its points
  const tin = kind === 'floor' ? slabShapeTIN(el, shapes) : null;
  if (tin) {
    const vi = layers.findIndex((l) => l.variable);
    const tVar = vi >= 0 ? layers[vi].thk : 0;
    // a Variable layer takes up the change, down to nothing, and the underside stays flat
    const dzOf = (dz: number) => (vi >= 0 ? Math.max(dz, -tVar) : dz);
    g.shape = { tin, variable: vi, tVar, dzOf };
    const dzAt = (p: PointLike): number | null => { const dz = tinAt(tin, p[0], p[1]); return dz == null ? null : dzOf(dz); };
    g.dzAt = dzAt;
    g.topAt = (p) => { const dz = dzAt(p); return dz == null ? null : z1 + dz; };
    g.bottomAt = (p) => { const dz = dzAt(p); return dz == null ? null : vi >= 0 ? z0 : z0 + dz; };
    const dzs = tin.pts.map((q) => dzOf(q[2]));
    g.zMax = z1 + Math.max(0, ...dzs);
    g.zMin = vi >= 0 ? z0 : z0 + Math.min(0, ...dzs);
    g.thkMin = T + Math.min(0, ...dzs.map((d) => (vi >= 0 ? d : 0)));
    g.thkMax = T + Math.max(0, ...dzs.map((d) => (vi >= 0 ? d : 0)));
    if (vi >= 0) {
      // what the Variable layer adds or takes away, triangle by triangle
      let extra = 0;
      for (const [i, j, k] of tin.tris) {
        const a = tin.pts[i], b = tin.pts[j], c = tin.pts[k];
        const A = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
        extra += (A * (dzOf(a[2]) + dzOf(b[2]) + dzOf(c[2]))) / 3;
      }
      g.volume = g.area * T + extra;
    }
  }
  g.sig = sig([shapes, z0, z1, layers.map((l) => [l.mat, l.thk, !!l.variable]), tin ? el.spts : null]);
  if (kind === 'floor') slabCutsOf(regen, el, g); // recesses along its edges (./edgeProfile.js)
  return g;
}

export function shaftGeo(regen: Regen, s: ElementRecord): ShaftGeo {
  const z0 = regen.elev(s.baseLevel) + (s.baseOffset || 0);
  const z1 = s.topLevel ? regen.elev(s.topLevel) + (s.topOffset || 0) : z0 + (s.height || 3000);
  return { z0, z1, bbox: G.bbox(s.boundary ?? []), sig: sig([s.boundary, z0, z1]) };
}

// ---------------------------------------------------------------- shaped slabs
// A floor's top can be shaped (Edit Shape, ./shape.js): spts are points [x, y, dz] that
// raise (dz > 0) or lower its top there; a corner without one stays at the slab's own height. The
// top runs straight between the points, in triangles; a point inside the slab is a peak or a drain.
// Returns the triangles of the top over the slab's shapes (heights as z), or null for a flat slab.
export function slabShapeTIN(el: ElementRecord, shapes: Shape<number[]>[]): TinSurface | null {
  const spts: Vec3[] = (el.spts || []).filter((q: Vec3) => Number.isFinite(q?.[0]) && Number.isFinite(q?.[1]) && Number.isFinite(q?.[2]));
  if (!spts.some((q) => Math.abs(q[2]) > 0.01) || !shapes?.length) return null;
  const at = (p: PointLike) => spts.find((q) => Math.abs(q[0] - p[0]) < 1 && Math.abs(q[1] - p[1]) < 1);
  // the outline with its corners' heights, and points on its edges put into it
  const ring: Vec3[] = [];
  const b: number[][] = el.boundary ?? [];
  for (let i = 0; i < b.length; i++) {
    const p = b[i], q = b[(i + 1) % b.length];
    ring.push([p[0], p[1], at(p)?.[2] ?? 0]);
    const along = spts.filter((s) => !at(p) || s !== at(p))
      .filter((s) => G.distToSeg([s[0], s[1]], p, q) < 1 && G.dist([s[0], s[1]], p) > 1 && G.dist([s[0], s[1]], q) > 1)
      .sort((u, v) => G.dist(u, p) - G.dist(v, p));
    for (const s of along) ring.push([s[0], s[1], s[2]]);
  }
  const onRing = (s: Vec3) => ring.some((r) => Math.abs(r[0] - s[0]) < 1 && Math.abs(r[1] - s[1]) < 1);
  const inside = spts.filter((s) => !onRing(s) && G.pointInPoly([s[0], s[1]], b));
  const pts = [...ring, ...inside];
  const lines = [[...ring, ring[0]]];
  // the triangles whose middles are in the slab (the outline is a breakline, so none cross it)
  const keep = (tin: TinSurface, isIn: (m: number[]) => boolean): TinSurface => ({ pts: tin.pts, tris: tin.tris.filter(([i, j, k]) => {
    const a = tin.pts[i], q = tin.pts[j], c = tin.pts[k];
    return isIn([(a[0] + q[0] + c[0]) / 3, (a[1] + q[1] + c[1]) / 3]);
  }) });
  const base = keep(buildTIN(pts, { breaklines: lines, tol: 0.5 }), (m) => G.pointInPoly(m, b));
  if (!base.tris.length) return null;
  if (shapes.length === 1 && !shapes[0].holes.length && shapes[0].outer.length === b.length) return base;
  // holes and shafts: their edges are breaklines at the top's height there
  for (const sh of shapes) {
    for (const r of [sh.outer, ...sh.holes]) {
      const r3 = r.map((q) => [q[0], q[1], tinAt(base, q[0], q[1]) ?? 0]);
      lines.push([...r3, r3[0]]);
    }
  }
  const inShapes = (m: number[]) => shapes.some((sh) => G.pointInPoly(m, sh.outer) && !sh.holes.some((hh) => G.pointInPoly(m, hh)));
  const tin = keep(buildTIN(pts, { breaklines: lines, tol: 0.5 }), inShapes);
  return tin.tris.length ? tin : null;
}
