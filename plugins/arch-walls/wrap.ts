// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Layers wrapped at openings and at ends (a wall type's `wrapOpenings` and `wrapEnds`): at a door, a
// window or an opening, and at an end no other wall covers, a finish layer turns in, as thick as it is,
// from its face to the middle of the wall, where frames stand; the layers behind it stop short by as
// much, so that none of them shows.
import * as C from '../../src/core/clip.js';
import type { Layer, Shape, Vec2 } from '../../src/plugin/geometry.js';
import type { TypeRec } from '../../src/plugin/model.js';
import type { WallG } from './geom.js';

/** Which finish layers of a wall type turn in (its Wrap Layers at Openings, and at Ends). */
export const WRAPS: [string, string][] = [['none', 'None'], ['exterior', 'Exterior'], ['interior', 'Interior'], ['both', 'Both']];

/**
 * A finish turned in: it is `thk` thick, up to depth `o` from the exterior face (from it, the interior one); `lining`, the part of the
 * wall's elevation shape it takes behind that, and `rest`, what the layers there keep; and the outlines it goes round.
 */
export interface Turned { thk: number; o: number; lining: Shape[]; rest: Shape[]; rings: Vec2[][] }
/** What a wall's finishes do at its openings and ends: the depth they meet at, the one from outside and the one from inside, and the wall's whole shape. */
export interface Wrap { mid: number; ext: Turned | null; int: Turned | null; all: Shape[] }

/**
 * The wraps of a wall of a type with layers `layers` (their thicknesses add up to T): its elevation shape, the outlines of its
 * openings, and outlines past its ends, those no wall covers.
 */
export function wrapOf(t: TypeRec | undefined, layers: Layer[], T: number, shape2d: Shape[], openings: Vec2[][], ends: Vec2[][]): Wrap | null {
  if (layers.length < 2 || !(t?.wrapOpenings || t?.wrapEnds)) return null;
  // what a finish goes round: the openings, and the ends, as the type says for each
  const says = (mode: string | undefined, side: string) => mode === side || mode === 'both';
  const round = (side: string) => [...(says(t.wrapOpenings, side) ? openings : []), ...(says(t.wrapEnds, side) ? ends : [])];
  const mid = T / 2, last = layers[layers.length - 1];
  const turned = (l: Layer, o: number, fits: boolean, rings: Vec2[][]): Turned | null => {
    if (!rings.length || l.core || !(l.thk > 0) || !fits) return null; // (a wall without that finish, or one that reaches past the middle by itself)
    const wide = rings.flatMap((r) => C.offset([{ outer: r, holes: [] }], l.thk));
    return { thk: l.thk, o, lining: C.intersection(shape2d, wide), rest: C.difference(shape2d, wide), rings };
  };
  const ext = turned(layers[0], layers[0].thk, layers[0].thk < mid, round('exterior'));
  const int = turned(last, T - last.thk, T - last.thk > mid, round('interior'));
  if (!ext && !int) return null;
  // (each shape with the corners the others have on its sides, so that the pieces made of them meet corner to corner)
  const all = [shape2d, ...[ext, int].flatMap((t) => (t ? [t.lining, t.rest] : []))], points = all.flat().flatMap((s) => [s.outer, ...s.holes].flat());
  const met = (shapes: Shape[]) => shapes.map((s) => ({ outer: withCorners(s.outer, points), holes: s.holes.map((h) => withCorners(h, points)) }));
  for (const t of [ext, int]) if (t) Object.assign(t, { lining: met(t.lining), rest: met(t.rest) });
  return { mid, ext, int, all: met(shape2d) };
}

// A ring with those of `points` that are on one of its sides as corners of it.
function withCorners(ring: Vec2[], points: Vec2[]): Vec2[] {
  return ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), on: [number, Vec2][] = [];
    if (L > 0.02) {
      for (const p of points) {
        const u = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L;
        if (u > 0.01 && u < L - 0.01 && Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / L < 0.001) on.push([u, p]);
      }
    }
    on.sort((p, q) => p[0] - q[0]);
    return [a, ...on.filter((p, k) => !k || p[0] - on[k - 1][0] > 0.01).map((p) => p[1])];
  });
}

/** What of its wraps changes how a wall looks (part of its signature). */
export const wrapKey = (w: Wrap | null) => w && [w.ext, w.int].map((t) => t && [t.o, t.rings]);

/** A length of a layer between two depths: its elevation shape, and what of its two ends (at o0, at o1) shows. */
export interface LayerPiece { o0: number; o1: number; shape: Shape[]; ends: [Shape[], Shape[]] }

/** The pieces a layer between depths o0 and o1 is made of, one behind the other. */
export function layerPieces(g: WallG, o0: number, o1: number): LayerPiece[] {
  if (!g.wrap) return [{ o0, o1, shape: g.shape2d, ends: [g.shape2d, g.shape2d] }];
  const { mid, ext, int, all } = g.wrap;
  if (ext && o0 < 0.01) return [{ o0, o1, shape: all, ends: [all, ext.rest] }, { o0: o1, o1: mid, shape: ext.lining, ends: [[], ext.lining] }];
  if (int && o1 > g.T - 0.01) return [{ o0: mid, o1: o0, shape: int.lining, ends: [int.lining, []] }, { o0, o1, shape: all, ends: [int.rest, all] }];
  const front = ext?.rest ?? all, back = int?.rest ?? all;
  if (o1 <= mid + 0.01) return [{ o0, o1, shape: front, ends: [front, front] }];
  if (o0 >= mid - 0.01) return [{ o0, o1, shape: back, ends: [back, back] }];
  return [
    { o0, o1: mid, shape: front, ends: [front, int ? C.difference(front, back) : []] },
    { o0: mid, o1, shape: back, ends: [ext ? C.difference(back, front) : [], back] },
  ];
}
