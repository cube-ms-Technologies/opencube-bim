// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The geometry of a 3D Line: a line in the model at its storey plus a height at each end. (3D
// views, sections and elevations draw it as a thin bar: src/geometry/planeExtras.js.)
                                                         
                                                   
                                                                             

/** A 3D Line's geometry: its ends in the model, its length, its lowest and highest heights, its middle and box in plan, and its signature. */
                                                                                                                        

const r1 = (x        ) => Math.round(x * 10) / 10;

/** A 3D Line's ends in the model: plan a, b on its storey, offA and offB above it. */
export function modelLineGeo(regen       , el               )                      {
  if (!el.a || !el.b) return null;
  const z = regen.elev(el.levelId);
  const A       = [el.a[0], el.a[1], z + (el.offA || 0)], B       = [el.b[0], el.b[1], z + (el.offB ?? el.offA ?? 0)];
  const L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
  if (L < 0.5) return null;
  const g               = {
    A, B, L, z0: Math.min(A[2], B[2]), z1: Math.max(A[2], B[2]), p: [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2],
    bbox: { minX: Math.min(A[0], B[0]), minY: Math.min(A[1], B[1]), maxX: Math.max(A[0], B[0]), maxY: Math.max(A[1], B[1]) },
  };
  g.sig = `ml|${[...A, ...B].map(r1).join(',')}|${el.lineStyle || ''}`;
  return g;
}
