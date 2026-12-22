// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 3-vectors and planes in model millimetres: what placing on a plane, picking in a view and the
// working plane share. A plane is a frame { o, u, v, n }: o a point on it, u and v unit directions
// in it (u level wherever the plane is not), n its unit normal; (s, t) are coordinates along u and v.
import * as G from './geom.js';
                                                 

/** A point or a direction in space, in model millimetres, as the functions here make one: [x, y, z]. */
                                                     
/** A 3-vector as the functions here read one: its first three numbers are x, y and z. */
                                         
/** A plane: o a point on it, u and v unit directions in it, n its unit normal. */
                                                             
/** A plane as what needs no directions in it reads one (a Frame is one): a point on it (o) and its unit normal (n). */
                                                                         

export const X3       = [1, 0, 0], Y3       = [0, 1, 0], Z3       = [0, 0, 1];
export const add3 = (a          , b          )       => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub3 = (a          , b          )       => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul3 = (a          , k        )       => [a[0] * k, a[1] * k, a[2] * k];
export const dot3 = (a          , b          ) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a          , b          )       => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len3 = (a          ) => Math.hypot(a[0], a[1], a[2]);
export function norm3(a          )       { const l = len3(a); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; }

/** The frame of a plane through o with normal n: u level (along X for a level plane), v = n × u. */
export function frameOf(o      , n      )        {
  n = norm3(n);
  let u = Math.abs(n[2]) > 0.999 ? X3 : norm3(cross3(Z3, n));
  if (n[2] < -0.999) u = X3;
  const v = norm3(cross3(n, u));
  return { o: [...o], u, v, n };
}

/** Plane coordinates (s, t) of model point P, and back (w out along the normal). */
export const toPlane = (F       , P          )       => { const d = sub3(P, F.o); return [dot3(d, F.u), dot3(d, F.v)]; };
export const fromPlane = (F       , s        , t        , w = 0) => add3(add3(add3(F.o, mul3(F.u, s)), mul3(F.v, t)), mul3(F.n, w));
/** The point of the plane nearest P. */
export const ontoPlane = (F           , P          ) => sub3(P, mul3(F.n, dot3(sub3(P, F.o), F.n)));
/** Where the line through P along dir meets the plane (null when it runs along it). */
export function rayPlane(F           , P          , dir          ) {
  const den = dot3(dir, F.n);
  if (Math.abs(den) < 1e-9) return null;
  return add3(P, mul3(dir, dot3(sub3(F.o, P), F.n) / den));
}
/** The plane's elevation at plan point p (null for a vertical plane). */
export function planeZAt(F           , p           ) {
  if (Math.abs(F.n[2]) < 1e-6) return null;
  return F.o[2] - ((p[0] - F.o[0]) * F.n[0] + (p[1] - F.o[1]) * F.n[1]) / F.n[2];
}

/**
 * Where a horizontal plane at elevation z cuts the working plane, as a plan line [a, b] through the
 * point nearest `near` (null for a horizontal plane). For a vertical plane this is its trace.
 */
export function traceAt(F           , z        , near            = [F.o[0], F.o[1]], half = 1e5)                      {
  const dir = cross3(F.n, Z3);
  if (len3(dir) < 1e-6) return null;
  const d = G.norm([dir[0], dir[1]]);
  // a point on both planes: from o, move across the plane (level-most) to elevation z
  const n2 = G.norm([F.n[0], F.n[1]]);
  const k = Math.hypot(F.n[0], F.n[1]);
  const shift = Math.abs(F.n[2]) < 1e-9 ? 0 : -((z - F.o[2]) * F.n[2]) / k; // along n2, keeping dot(P - o, n) = 0
  const P0 = G.add([F.o[0], F.o[1]], G.mul(n2, shift));
  const c = G.add(P0, G.mul(d, G.dot(G.sub(near, P0), d)));
  return [G.sub(c, G.mul(d, half)), G.add(c, G.mul(d, half))];
}
