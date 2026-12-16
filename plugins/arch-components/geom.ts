// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A placed object's geometry: from its object definition (or a library's), else one of the simple
// built-in shapes (table, chair, bed, sofa, water closet) sized by its type; and its 3D parts.
import * as G from '../../src/core/geom.js';
import { libraryFamily } from '../../src/model/library.js';
import { sig } from '../../src/plugin/geometry.js';
import { Part, box, mapParts, turnedOver, Z } from '../../src/geometry/solids.js';
import type { BBox, PointLike, Vec2 } from '../../src/core/geom.js';
import type { Box3, PartData } from '../../src/plugin/geometry.js';
import type { ElementRec } from '../../src/plugin/model.js';
import type { Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { Item } from '../../src/plugin/views.js';
import { hasPoint } from '../../src/plugin/model.js';

/** What an object definition (or a library's object) gives a placed object (objects.runtime): its extent, its 3D parts, its plan symbol, and the library it is from. */
export interface FamilyGeo { bbox: Box3; parts: PartData[]; plan?: Item[]; lib?: unknown }
/** A placed object's geometry (furnitureGeo): where it stands and how it is turned, its size, its bottom and top (and its storey's height, zBase, for one from a definition), its outline in plan, its shape ('family' or a built-in one), its material, its definition's geometry. */
export interface FurnitureGeo { p: PointLike; rot: number; w: number; d: number; h: number; z0: number; z1: number; zBase?: number; rect: Vec2[]; shape: string; mat: string; family?: FamilyGeo; bbox: BBox; sig: string }

// A placed object mirrored (Mirror: turnOver in src/model/ops.js) is turned over left to right in its own frame
// (mirrored) and turned by the rotation that puts it where the mirror does: the built-in shapes are the same both
// sides (a chair's back, a bed's head, a sofa's back and a water closet's cistern are at its back, +y), so they show
// turned only; an object from a definition is drawn turned over.
export function furnitureGeo(regen: Regen, f: ElementRec): FurnitureGeo {
  if (!hasPoint(f)) throw new Error(`${f.cat} ${f.id} has no point`); // (from a damaged file: it is not built)
  const at = f.p;
  const t = regen.doc.type(f.typeId) || {} as TypeRecord;
  // types from a library of objects (t.lib) give family-shaped geometry from the library
  const own = t.lib ? libraryFamily(t) : regen.familyOf(t, f);
  const fam = own && f.mirrored ? turnedOver(own as FamilyGeo) : own;
  if (fam) {
    const z0 = regen.elev(f.levelId) + (f.offset || 0);
    const b = fam.bbox;
    const rect = [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]].map((p) => G.add(G.rotate(p, f.rot || 0), at));
    const g: Partial<FurnitureGeo> = { p: at, rot: f.rot || 0, w: b.maxX - b.minX, d: b.maxY - b.minY, h: b.maxZ, z0: z0 + b.minZ, z1: z0 + b.maxZ, zBase: z0, rect, shape: 'family', mat: t.mat || 'm-wood', family: fam };
    g.bbox = G.bbox(rect);
    const rev = t.familyId ? regen.doc.family(t.familyId)?.rev : undefined;
    g.sig = sig([rect, z0, t.familyId, t.values, f.values, rev, t.lib && [t.lib, t.h, t.mirror, t.mat], !!f.mirrored]);
    return g as FurnitureGeo;
  }
  const w = t.w || 1000, dd = t.d || 600, h = t.h || 750;
  const z0 = regen.elev(f.levelId) + (f.offset || 0);
  const rect = [[-w / 2, -dd / 2], [w / 2, -dd / 2], [w / 2, dd / 2], [-w * 0.5, dd / 2]].map((p) => G.add(G.rotate(p, f.rot || 0), at));
  const g: Partial<FurnitureGeo> = { p: at, rot: f.rot || 0, w, d: dd, h, z0, z1: z0 + h, rect, shape: t.shape || 'table', mat: t.mat || 'm-wood' };
  g.bbox = G.bbox(rect);
  g.sig = sig([rect, z0, h, g.shape, g.mat]);
  return g as FurnitureGeo;
}

export function furnitureParts(g: FurnitureGeo | null): PartData[] {
  if (!g) return [];
  if (g.family) {
    const c = Math.cos(g.rot), s = Math.sin(g.rot), zb = g.zBase ?? 0;
    return mapParts(g.family.parts, (x, y, z) => [g.p[0] + x * c - y * s, g.p[1] + x * s + y * c, zb + z]);
  }
  const part = new Part(g.mat);
  const ax = [Math.cos(g.rot), Math.sin(g.rot), 0], ay = [-Math.sin(g.rot), Math.cos(g.rot), 0];
  const at = (x: number, y: number, z: number) => [g.p[0] + ax[0] * x + ay[0] * y, g.p[1] + ax[1] * x + ay[1] * y, g.z0 + z];
  const B = (x: number, y: number, z: number, hx: number, hy: number, hz: number) => box(null, at(x, y, z), ax, ay, Z, hx, hy, hz, part);
  const w = g.w / 2, d = g.d / 2, h = g.h;
  switch (g.shape) {
    case 'chair':
      B(0, 0, 450, w, d, 20); B(0, d - 20, 650, w, 20, 200);
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(x * (w - 20), y * (d - 20), 215, 20, 20, 215);
      break;
    case 'bed':
      B(0, 0, 200, w, d, 200); B(0, 0, 450, w - 10, d - 10, 50); B(0, d - 30, 500, w, 30, 500);
      break;
    case 'sofa':
      B(0, 0, 220, w, d, 220); B(0, d - 100, 550, w, 100, 250); B(-w + 90, -50, 450, 90, d - 50, 150); B(w - 90, -50, 450, 90, d - 50, 150);
      break;
    case 'wc':
      B(0, d - 90, 400, w - 20, 90, 400); B(0, -60, 200, w - 40, d - 140, 200);
      break;
    default:
      B(0, 0, h - 20, w, d, 20);
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(x * (w - 40), y * (d - 40), (h - 40) / 2, 25, 25, (h - 40) / 2);
  }
  return [part];
}
