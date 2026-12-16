// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A footing's geometry: a pad at a point, a strip under the wall that hosts it, or a raft from its
// outline; and its 3D part.
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { sig, prism } from '../../src/plugin/geometry.js';
import type { BBox, Vec2 } from '../../src/core/geom.js';
import type { Shape } from '../../src/core/clip.js';
import type { ElementRecord, Regen } from '../../src/plugin-api/declared.js';
import { hasPoint } from '../../src/plugin/model.js';

/** A footing's geometry: its form ('isolated', 'wall' or 'slab'), its outlines in plan, the heights it spans, its thickness, material and area. */
export interface FootingGeo {
  form: string; shapes: Shape[]; z0: number; z1: number; thk: number; mat: string;
  /** A pad's point. */
  p?: Vec2;
  bbox?: BBox; area?: number; sig?: string;
}

export function footingGeo(regen: Regen, f: ElementRecord): FootingGeo | null {
  const t = regen.doc.type(f.typeId);
  const form = t?.form || 'isolated';
  const mat = t?.mat || 'm-concrete';
  const thk = f.thk || t?.thk || 450;
  let shapes: Shape[], z1: number;
  if (form === 'wall') {
    const host = regen.doc.el(f.hostId as string);
    const hg = host && regen.get(host.id);
    if (!hg) return null;
    const grow = ((t?.width || 600) - hg.T) / 2;
    shapes = C.offset([hg.poly], grow, 'miter');
    z1 = hg.z0 + (f.offset || 0);
  } else if (form === 'slab') {
    // a raft: the area its outline goes round less the holes drawn in it, in pieces where the outline
    // crosses itself (src/core/clip.js)
    shapes = C.outlineShapes<Vec2>(f.boundary ?? [], f.holes).shapes;
    z1 = regen.elev(f.levelId) + (f.offset || 0);
  } else {
    if (!hasPoint(f)) return null; // (a pad from a damaged file, without its point)
    const w = f.w || t?.w || 1500, l = f.l || t?.l || 1500, at = f.p;
    const outer = [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w * 0.5, l / 2]].map((p) => G.add(G.rotate(p, f.rot || 0), at));
    shapes = [{ outer, holes: [] }];
    z1 = regen.elev(f.levelId) + (f.offset || 0);
  }
  if (!shapes.length) return null;
  const g: FootingGeo = { form, shapes, z0: z1 - thk, z1, thk, mat, p: f.p };
  g.bbox = G.bbox(shapes.flatMap((s) => s.outer));
  g.area = shapes.reduce((s, sh) => s + C.shapeArea(sh), 0);
  g.sig = sig([shapes, g.z0, z1, mat]);
  return g;
}

export function footingParts(g: FootingGeo | null | undefined) {
  if (!g) return [];
  return g.shapes.map((s) => prism(g.mat, s.outer, s.holes, g.z0, g.z1));
}
