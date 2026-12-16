// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Arcs of wall location lines, by DXF bulge, in a module with no other dependencies, so the IFC
// import can run in a worker (regen.js pulls in three.js, which a module worker cannot resolve
// without an import map). geometry/regen.js offers the same functions from here.
import * as G from './geom.js';
import type { PointLike, Vec2 } from './geom.js';

/** An arc of a location line: centre c, radius R, start angle a0 and sweep (radians, positive CCW), sigma as arcFromBulge says. */
export interface Arc { c: Vec2; R: number; a0: number; sweep: number; sigma: number }

// Arc of a location line from a to b with a DXF bulge, or null when straight.
// sigma: +1 when a positive (left) offset increases the radius, -1 when it decreases it.
export function arcFromBulge(a: PointLike, b: PointLike, bulge: number | null | undefined): Arc | null {
  if (!bulge || Math.abs(bulge) < 1e-6) return null;
  const chord = G.sub(b, a);
  const L = G.len(chord);
  if (L < 1e-6) return null;
  const theta = 4 * Math.atan(Math.abs(bulge));
  const R = L / (2 * Math.sin(theta / 2));
  const sgn = bulge > 0 ? 1 : -1;
  const c = G.add(G.mid(a, b), G.mul(G.perp(G.mul(chord, 1 / L)), sgn * R * Math.cos(theta / 2)));
  return { c, R, a0: Math.atan2(a[1] - c[1], a[0] - c[0]), sweep: sgn * theta, sigma: sgn > 0 ? -1 : 1 };
}

export function circumcenter(a: PointLike, b: PointLike, c: PointLike): Vec2 | null {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = a[0] * a[0] + a[1] * a[1], b2 = b[0] * b[0] + b[1] * b[1], c2 = c[0] * c[0] + c[1] * c[1];
  return [(a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d, (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d];
}

// Bulge of the arc from a to b passing through m (0 when the three points are collinear).
export function bulgeThrough(a: PointLike, b: PointLike, m: PointLike) {
  const cr = G.cross(G.sub(b, a), G.sub(m, a));
  if (Math.abs(cr) < 1e-6 * G.dist(a, b) * G.dist(a, b)) return 0;
  const c = circumcenter(a, b, m);
  if (!c) return 0;
  const ang = (p: PointLike) => Math.atan2(p[1] - c[1], p[0] - c[0]);
  const ccw = cr < 0; // m to the right of a->b: the arc runs counter-clockwise
  let sweep = ang(b) - ang(a);
  if (ccw) { while (sweep <= 0) sweep += Math.PI * 2; } else { while (sweep >= 0) sweep -= Math.PI * 2; }
  return Math.tan(sweep / 4);
}

// Angle travelled from the arc start to point p (0 .. |sweep|; negative just before the start).
export function arcParam(A: { c: PointLike; a0: number; sweep: number }, p: PointLike) {
  const dir = A.sweep >= 0 ? 1 : -1;
  let d = (Math.atan2(p[1] - A.c[1], p[0] - A.c[0]) - A.a0) * dir;
  while (d < 0) d += Math.PI * 2;
  while (d >= Math.PI * 2) d -= Math.PI * 2;
  if (d > Math.abs(A.sweep) + (Math.PI * 2 - Math.abs(A.sweep)) / 2) d -= Math.PI * 2;
  return d;
}
