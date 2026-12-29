// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Whether a point is inside any of many shapes, for many points: a terrain's survey points and triangles
// against the shapes of its boundary (src/geometry/tin.js).
import { inRing } from './ringIndex.js';
import type { RingIndex } from './ringIndex.js';
import type { Box, Shape } from './solids.js';

/** A shape with its extent, and its outline and holes with their edges listed by strips. */
export interface BoxedShape extends Shape { bb: Box; inside: RingIndex[] }
/** Shapes listed by the cells of a grid their extents are in, so that a point tries only those of its cell. */
export interface ShapeGrid { shapes: BoxedShape[]; minX: number; minY: number; w: number; h: number; k: number; cells: BoxedShape[][] }

/** The shapes (one at least) listed so. */
export function shapeGrid(shapes: BoxedShape[]): ShapeGrid {
  const bb = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const { bb: b } of shapes) {
    bb.minX = Math.min(bb.minX, b.minX); bb.minY = Math.min(bb.minY, b.minY); bb.maxX = Math.max(bb.maxX, b.maxX); bb.maxY = Math.max(bb.maxY, b.maxY);
  }
  // (as many cells as shapes, or fewer where large shapes would be listed in many of them)
  for (let k = Math.ceil(Math.sqrt(shapes.length)); ; k = k >> 1) {
    const w = (bb.maxX - bb.minX) / k || 1, h = (bb.maxY - bb.minY) / k || 1;
    const at = (v: number, lo: number, size: number) => { const i = Math.floor((v - lo) / size); return i >= 0 ? Math.min(i, k - 1) : 0; };
    const spans = shapes.map(({ bb: b }) => [at(b.minX, bb.minX, w), at(b.maxX, bb.minX, w), at(b.minY, bb.minY, h), at(b.maxY, bb.minY, h)]);
    if (k > 1 && spans.reduce((n, [x0, x1, y0, y1]) => n + (x1 - x0 + 1) * (y1 - y0 + 1), 0) > 8 * shapes.length) continue;
    const cells = Array.from({ length: k * k }, (): BoxedShape[] => []);
    spans.forEach(([x0, x1, y0, y1], i) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells[y * k + x].push(shapes[i]); });
    return { shapes, minX: bb.minX, minY: bb.minY, w, h, k, cells };
  }
}

/** Whether (x, y) is inside one of the shapes, as pointInPoly says of its outline and of each hole. */
export function inShapes(grid: ShapeGrid, x: number, y: number): boolean {
  const cx = Math.floor((x - grid.minX) / grid.w), cy = Math.floor((y - grid.minY) / grid.h);
  // (a point past the last cell's side by a rounding, or on it, is that cell's)
  const at = Math.max(0, Math.min(cy, grid.k - 1)) * grid.k + Math.max(0, Math.min(cx, grid.k - 1));
  for (const s of grid.cells[at] || []) {
    if (x < s.bb.minX || x > s.bb.maxX || y < s.bb.minY || y > s.bb.maxY) continue;
    if (inRing(s.inside[0], x, y) && !s.inside.slice(1).some((h) => inRing(h, x, y))) return true;
  }
  return false;
}
