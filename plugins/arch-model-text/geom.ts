// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The geometry and 3D part of 3D Text.
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { sig } from '../../src/plugin/geometry.js';
import { Part, addShape, ringSides } from '../../src/geometry/solids.js';
import { layoutText } from './glyphs.js';
import type { BBox, PointLike, Vec2 } from '../../src/core/geom.js';
import type { Shape } from '../../src/core/clip.js';
import type { ElementRecord, Regen } from '../../src/plugin-api/declared.js';
import type { ModelTextType } from './catalog.js';
import type { PlacedShape } from './glyphs.js';

/** A 3D Text: an element of the class 'modeltext', its words, where it starts (p) and its height over its storey, its turn, working plane ('flat' or 'upright'), depth, alignment and material. */
export interface ModelTextRecord extends ElementRecord { text?: string; p: Vec2; offset?: number; rot?: number; orient?: string; depth?: number; align?: string; mat?: string }
/** The geometry of a 3D Text (modelTextGeo), in mm: its letters in its own plane, that plane's frame (origin, reading direction, up, out of it), its depth and material, and what a plan shows of it. */
export interface ModelTextGeo {
  shapes: PlacedShape[];
  frame: { O: number[]; X: number[]; Y: number[]; N: number[] };
  depth: number;
  mat: string;
  upright: boolean;
  width: number;
  z0: number;
  z1: number;
  bbox: BBox;
  planShapes: Shape[];
  p: Vec2;
  sig?: string;
}

// ---------------------------------------------------------------- 3D text
// Mirrored (Mirror, ops.transform), a text takes the place of its mirror image and still reads forwards: turned
// by 2a - rot + pi (a the mirror's angle), so that it stands up and faces as its mirror image does, and read back
// along its line, its alignment the other way (one that started at its point ends there). Mirrored twice, it is
// as it was.
export function mirrorText(e: ElementRecord, _map: unknown, opts: { mirror?: number | null }) {
  if (opts.mirror == null) return {};
  const r = 2 * opts.mirror - (e.rot || 0) + Math.PI;
  const align = e.align === 'right' ? 'left' : e.align === 'center' ? 'center' : 'right';
  return { rot: Math.atan2(Math.sin(r), Math.cos(r)), align };
}

// 3D letters: the text's outlines (type: font, capital height, bold, italic) extruded by `depth`.
// `flat` text lies on a horizontal plane at the level plus `offset`, reading along `rot`, and
// stands up out of it; `upright` text stands in a vertical plane with its baseline there, facing
// to the right of its reading direction, and stands out of that plane toward its reader.
export function modelTextGeo(regen: Regen, el: ModelTextRecord): ModelTextGeo | null {
  const t: Partial<ModelTextType> = regen.doc.type(el.typeId) || {};
  const f = { font: t.font || 'Arial', size: t.size || 300, bold: !!t.bold, italic: !!t.italic, align: el.align || 'left' };
  const lay = layoutText(el.text, f);
  if (!lay.shapes.length) return null;
  const depth = Math.max(1, el.depth ?? 50);
  const r = el.rot || 0;
  const d = [Math.cos(r), Math.sin(r), 0];
  const upright = el.orient === 'upright';
  const X = d, Y = upright ? [0, 0, 1] : [-d[1], d[0], 0];
  const N = upright ? [d[1], -d[0], 0] : [0, 0, 1];
  const O = [el.p[0], el.p[1], regen.elev(el.levelId) + (el.offset || 0)];
  const at = (x: number, y: number, w = 0) => [O[0] + X[0] * x + Y[0] * y + N[0] * w, O[1] + X[1] * x + Y[1] * y + N[1] * w, O[2] + X[2] * x + Y[2] * y + N[2] * w];
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const s of lay.shapes) for (const [x, y] of s.outer) for (const w of [0, depth]) {
    const q = at(x, y, w);
    minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]); minZ = Math.min(minZ, q[2]); maxZ = Math.max(maxZ, q[2]);
  }
  // seen from above: flat letters show their outlines, upright ones the strip each letter stands on
  const plan = (p: PointLike): Vec2 => { const q = at(p[0], p[1]); return [q[0], q[1]]; };
  const planShapes = upright
    ? C.union(lay.shapes.map((s) => [plan([s.x0, 0]), plan([s.x1, 0]), G.add(plan([s.x1, 0]), [N[0] * depth, N[1] * depth]), G.add(plan([s.x0, 0]), [N[0] * depth, N[1] * depth])]))
    : lay.shapes.map((s) => ({ outer: s.outer.map(plan), holes: s.holes.map((h) => h.map(plan)) }));
  const g: ModelTextGeo = {
    shapes: lay.shapes, frame: { O, X, Y, N }, depth, mat: el.mat || t.mat || 'm-default', upright, width: lay.width,
    z0: minZ, z1: maxZ, bbox: { minX, minY, maxX, maxY }, planShapes, p: el.p,
  };
  g.sig = sig([el.text, f, depth, O, r, upright, g.mat, lay.shapes.length, Math.round(lay.width)]);
  return g;
}

// 3D Text: each letter's outline extruded from its plane by the text's depth.
export function modelTextPart(g: ModelTextGeo) {
  const { O, X, Y, N } = g.frame;
  const map = (w: number) => (p: PointLike) => [O[0] + X[0] * p[0] + Y[0] * p[1] + N[0] * w, O[1] + X[1] * p[0] + Y[1] * p[1] + N[1] * w, O[2] + X[2] * p[0] + Y[2] * p[1] + N[2] * w];
  const part = new Part(g.mat);
  const front = map(g.depth), back = map(0);
  for (const s of g.shapes) {
    addShape(part, s.outer, s.holes, front);
    addShape(part, s.outer, s.holes, back);
    for (const ring of [s.outer, ...s.holes]) ringSides(part, ring, back, front);
  }
  return part;
}
