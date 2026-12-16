// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Picking in a view, in model millimetres: the face under the pointer in a 3D view or a section,
// the direction a view looks in, the ray of a screen point, and the point of a plane at a pointer
// event. Face finishes, 3D Text and the working plane's tools pick with these.
import * as THREE from 'three';
import { app } from '../ctx.js';
import { sub3, dot3, norm3, ontoPlane, rayPlane, planeZAt } from '../core/vec3.js';
import type { Frame, Vec3 } from '../core/vec3.js';
import type { PointerInput } from '../plugin-api/tools.js';
import type { ViewRec } from '../model/doc.js';
import type { Camera, Hit } from './scene3d.js';

/** A section's geometry as picking reads it (its controller's geometry()): where it starts (a), its direction along (d), and the way it looks. */
interface SectionGeometry { a: readonly number[]; d: readonly number[]; look: readonly number[] }

/** A view's controller as picking reads it: a 3D view (src/views/view3d.js), a section, or a plan. */
export interface PickView {
  /** 'plan', 'section', '3d' or a plugin's kind. */
  kind: string;
  /** The view's size in CSS pixels. */
  W: number;
  H: number;
  /** The view record it shows (a plan's storey: its levelId). */
  view?: ViewRec;
  /** A 3D view: its camera, once it has drawn, and the face under a point. */
  cam?: Camera | null;
  pick?(sx: number, sy: number): Hit | null;
  /** A section: the face under a point, and where the section is. */
  pick3d?(sx: number, sy: number): Hit | null;
  geometry?(): SectionGeometry | null;
}

/** A face under the pointer (faceHit): its element, the point (model mm) and its outward normal, and the hit it was read from. */
export interface FaceHit { id: string; P: Vec3; n: Vec3; hit: Hit }

/** A pointer event as pointOnPlane reads it: the point under the pointer (plan, or along a section and up), and the pointer in the view. */
type PlaneEvent = Pick<PointerInput, 'p' | 'raw'> & { sx?: number; sy?: number };

// ---------------------------------------------------------------- picking in views
/** The model point and outward normal of the face under (sx, sy) in a 3D view or a section. */
export function faceHit(v: PickView, sx: number, sy: number): FaceHit | null {
  const hit = v.kind === '3d' ? v.pick?.(sx, sy) : v.pick3d?.(sx, sy);
  if (!hit?.face) return null;
  const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  const look = viewLook(v);
  if (look && n.x * look[0] + n.y * look[1] + n.z * look[2] > 0) n.negate(); // the side it is seen from
  return { id: hit.object.userData.id, P: [hit.point.x * 1000, hit.point.y * 1000, hit.point.z * 1000], n: [n.x, n.y, n.z], hit };
}

/** The direction a view looks in, in the model (3D views: the camera's; sections: into the view). */
export function viewLook(v: PickView): Vec3 | null {
  if (v.kind === '3d' && v.cam) { const m = v.cam.matrixWorld.elements; return norm3([-m[8], -m[9], -m[10]]); }
  if (v.kind === 'section') { const g = v.geometry?.(); return g ? [g.look[0], g.look[1], 0] : null; }
  return [0, 0, -1];
}

/** The ray under (sx, sy) in a 3D view: { P, dir } in millimetres. */
export function screenRay(v: PickView, sx: number, sy: number): { P: Vec3; dir: Vec3 } | null {
  if (!v.cam) return null;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((sx / v.W) * 2 - 1, -(sy / v.H) * 2 + 1), v.cam);
  const o = ray.ray.origin, d = ray.ray.direction;
  return { P: [1000 * o.x, o.y * 1000, o.z * 1000], dir: [d.x, d.y, d.z] };
}

/**
 * The point of a view's working plane F at a pointer event: a plan click (its snapped point; on an
 * upright plane, moved onto it at the storey), a section click (along the view direction onto the
 * plane), or a 3D pointer (where its ray meets the plane). null where it cannot reach the plane.
 */
export function pointOnPlane(
  F: Frame & { vertical?: boolean }, v: PickView, e: PlaneEvent | null | undefined, sx = e?.sx ?? NaN, sy = e?.sy ?? NaN,
): number[] | null {
  if (v.kind === 'plan') {
    const p = e?.p || e?.raw;
    if (!p) return null;
    if (F.vertical) {
      const z = app.doc.elev(v.view?.levelId);
      return ontoPlane(F, [p[0], p[1], z]).map((x, i) => (i === 2 ? z : x));
    }
    const z = planeZAt(F, p);
    return [p[0], p[1], z ?? app.doc.elev(v.view?.levelId)];
  }
  if (v.kind === 'section') {
    const geo = v.geometry?.();
    const p = e?.p || e?.raw;
    if (!geo || !p) return null;
    const P0 = [geo.a[0] + geo.d[0] * p[0], geo.a[1] + geo.d[1] * p[0], p[1]];
    return rayPlane(F, P0, [geo.look[0], geo.look[1], 0]) || P0;
  }
  if (v.kind === '3d') {
    const r = screenRay(v, sx, sy);
    if (!r) return null;
    const P = rayPlane(F, r.P, r.dir);
    if (!P || dot3(sub3(P, r.P), r.dir) < 0) return null; // behind the camera
    return P;
  }
  return null;
}
