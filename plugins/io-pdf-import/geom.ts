// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Where an imported PDF page sits. Page points are measured from the page's centre in PDF points
// (1/72 inch), x to the right and y up as the page is shown (after its own rotation).
//
// A PDF element (cat 'pdf'):
//   fileId, page        the project file (files collection) and its page (1-based)
//   w, h                the page's size in points
//   scale               model millimetres per point (25.4 / 72 x the drawing's scale)
//   p                   plan position of the page's centre (mm)
//   levelId, offset     the storey it belongs to, and its height above it (mm)
//   rot                 lying flat: the page's turn in plan; upright: the direction its x axis faces in plan
//   upright, spin       upright pages stand in a vertical plane (sections and elevations) and can turn in it
//   mirrored            shown back to front
//   viewId              lying flat: shown in this plan view only (otherwise in every plan of its storey)
//   show3d, transparency (0-100), knock (white shows see-through), grey
import * as G from '../../src/core/geom.js';
import type { ElementRec } from '../../src/plugin/model.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import { hasPoint } from '../../src/plugin/model.js';

/** What placing a page reads of the project: the heights of its storeys. */
export interface StoreyHeights { elev(levelId: string | undefined): number }
/** A page in 3D (mm): its centre o, and the model vectors of one point along its x and y. */
export interface PageAxes { o: number[]; ex: number[]; ey: number[] }
/** A section's line as Import PDF reads it (a section view's geometry()): its start a, its direction d, the direction it looks in, and how deep it sees. */
export interface SectionGeometry { a: PointLike; d: PointLike; look: PointLike; depth?: number }
/** What moving, turning or scaling a page changes of it. */
export type PagePatch = { scale?: number; p?: PointLike; rot?: number; spin?: number; offset?: number };

export const PT_MM = 25.4 / 72;

/** The page corners in page points, counter-clockwise from bottom left. */
export const pageCorners = (el: ElementRec): Vec2[] => {
  const w = (el.w || 0) / 2, h = (el.h || 0) / 2;
  return [[-w, -h], [w, -h], [w, h], [-w, h]];
};

/** In 3D (mm): the page centre o and the model vectors of one point along the page's x and y. */
export function axes3d(doc: StoreyHeights | null | undefined, el: ElementRec): PageAxes {
  const s = el.scale || 1, mir = el.mirrored ? -1 : 1;
  const c = Math.cos(el.rot || 0), sn = Math.sin(el.rot || 0);
  const z = (doc?.elev?.(el.levelId) || 0) + (el.offset || 0);
  const o = [el.p?.[0] || 0, el.p?.[1] || 0, z];
  if (!el.upright) return { o, ex: [c * s * mir, sn * s * mir, 0], ey: [-sn * s, c * s, 0] };
  const cs = Math.cos(el.spin || 0), ss = Math.sin(el.spin || 0);
  return { o, ex: [c * cs * s * mir, sn * cs * s * mir, ss * s * mir], ey: [-c * ss * s, -sn * ss * s, cs * s] };
}

/** A point of the page in 3D (mm). */
export function pagePoint3d(A: PageAxes, q: PointLike) {
  return [A.o[0] + A.ex[0] * q[0] + A.ey[0] * q[1], A.o[1] + A.ex[1] * q[0] + A.ey[1] * q[1], A.o[2] + A.ex[2] * q[0] + A.ey[2] * q[1]];
}

// An affine map [a, b, c, d, e, f]: (qx, qy) -> (a qx + c qy + e, b qx + d qy + f).
export const apply = (m: readonly number[], q: PointLike): Vec2 => [m[0] * q[0] + m[2] * q[1] + m[4], m[1] * q[0] + m[3] * q[1] + m[5]];
export function invert(m: readonly number[]) {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) return null;
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}

/** Page points -> plan (mm), for a page lying flat. */
export function planMatrix(doc: StoreyHeights | null | undefined, el: ElementRec) {
  const A = axes3d(doc, el);
  return [A.ex[0], A.ex[1], A.ey[0], A.ey[1], A.o[0], A.o[1]];
}

/** The plan footprint of an upright page: the segment it stands on, and its height range. */
export function uprightFootprint(doc: StoreyHeights | null | undefined, el: ElementRec) {
  const A = axes3d(doc, el);
  const H = [Math.cos(el.rot || 0), Math.sin(el.rot || 0)];
  let t0 = Infinity, t1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const q of pageCorners(el)) {
    const P = pagePoint3d(A, q);
    const t = G.dot(G.sub([P[0], P[1]], [A.o[0], A.o[1]]), H);
    t0 = Math.min(t0, t); t1 = Math.max(t1, t);
    z0 = Math.min(z0, P[2]); z1 = Math.max(z1, P[2]);
  }
  const o = [A.o[0], A.o[1]];
  return { a: G.add(o, G.mul(H, t0)), b: G.add(o, G.mul(H, t1)), z0, z1 };
}

/**
 * Page points -> a section's (u along it, z) for an upright page standing parallel to it in front of
 * its depth, or null when the section does not see it face on.
 */
export function sectionMatrix(doc: StoreyHeights | null | undefined, el: ElementRec, geo: SectionGeometry | null | undefined) {
  if (!el.upright || !geo) return null;
  const H = [Math.cos(el.rot || 0), Math.sin(el.rot || 0)];
  if (Math.abs(G.cross(H, geo.d)) > 0.003) return null; // not parallel to the view
  const A = axes3d(doc, el);
  const w = G.dot(G.sub([A.o[0], A.o[1]], geo.a), geo.look);
  if (w < -50 || w > (geo.depth || 10000) + 1) return null;
  const u = (v: readonly number[]) => G.dot([v[0], v[1]], geo.d);
  return [u(A.ex), A.ex[2], u(A.ey), A.ey[2], G.dot(G.sub([A.o[0], A.o[1]], geo.a), geo.d), A.o[2]];
}

/** Where a page's centre is in plan (one from a damaged file, without it, at the origin). */
const pageAt = (el: ElementRec): PointLike => (hasPoint(el) ? el.p : [0, 0]);

/** The page's centre and a placement patch from where its centre goes in a view. */
export function centreFromSection(doc: StoreyHeights, el: ElementRec, geo: SectionGeometry, uz: PointLike) {
  const w = G.dot(G.sub(pageAt(el), geo.a), geo.look);
  const xy = G.add(G.add(geo.a, G.mul(geo.d, uz[0])), G.mul(geo.look, w));
  return { p: xy, offset: uz[1] - (doc.elev(el.levelId) || 0) };
}

/**
 * The patch that applies a similarity (rotation `ang` about nothing, scale k, then the centre moved
 * to `centre`) given in the coordinates of the view the page is seen in. Lying flat in plans and
 * 3D: view = plan. Upright in its section: view = (u, z) of that section (geo).
 */
export function similarityPatch(doc: StoreyHeights, el: ElementRec, { centre, ang = 0, k = 1 }: { centre: PointLike; ang?: number; k?: number }, geo: SectionGeometry | null = null) {
  const patch: PagePatch = {};
  if (k !== 1) patch.scale = (el.scale || 1) * k;
  if (!el.upright) {
    patch.p = centre;
    if (ang) patch.rot = (el.rot || 0) + ang;
    return patch;
  }
  if (!geo) return patch; // (an upright page is placed in its section: without one, only its size and turn change)
  Object.assign(patch, centreFromSection(doc, el, geo, centre)); // (an upright page is placed in its section)
  // the page's x runs along the view, or against it when the view sees its back
  const along = G.dot([Math.cos(el.rot || 0), Math.sin(el.rot || 0)], geo.d) >= 0 ? 1 : -1;
  if (ang) patch.spin = (el.spin || 0) + ang * along;
  return patch;
}

/** Where the page centre is in a view: plan point, or (u, z) in a section. */
export function centreIn(doc: StoreyHeights, el: ElementRec, geo: SectionGeometry | null = null) {
  const at = pageAt(el);
  if (!el.upright || !geo) return [at[0], at[1]];
  const m = sectionMatrix(doc, el, geo) || [0, 0, 0, 0, G.dot(G.sub(at, geo.a), geo.d), (doc.elev(el.levelId) || 0) + (el.offset || 0)];
  return [m[4], m[5]];
}

/** A key that changes whenever the page moves, turns, scales or flips. */
export const placementKey = (doc: StoreyHeights | null | undefined, el: ElementRec) => [el.p?.[0], el.p?.[1], el.rot || 0, el.spin || 0, el.scale, el.offset || 0, doc?.elev?.(el.levelId) || 0, !!el.upright, !!el.mirrored, el.w, el.h].join('|');
