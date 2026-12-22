// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 3D helpers for IFC import readers (ifc.import.register in src/kernel/api.js): vectors, rigid
// frames, and rounding to the precision the model keeps. Kept in core rather than in
// plugins/io-ifc-import so a class's plugin can write its reader without depending on it.

/** A point or a direction in space, [x, y, z], as these helpers make them. */
                                            
/** A point or a direction as these helpers take them: [x, y, z], or [x, y] where a missing z counts as 0 (fx). */
                                    
/** A rigid frame: its origin o and its axes x, y and z. */
                                                         

export const v3 = {
  add: (a     , b     )       => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a     , b     )       => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a     , s        )       => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a     , b     )         => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a     , b     )       => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a     )       => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
// Rigid frame { o, x, y, z }: apply(p) = o + x*p0 + y*p1 + z*p2.
export const IDENT        = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
export const fx = {
  apply: (F       , p     )       => v3.add(F.o, v3.add(v3.mul(F.x, p[0]), v3.add(v3.mul(F.y, p[1]), v3.mul(F.z, p[2] || 0)))),
  dir: (F       , d     )       => v3.add(v3.mul(F.x, d[0]), v3.add(v3.mul(F.y, d[1]), v3.mul(F.z, d[2] || 0))),
  compose: (A       , B       )        => ({ o: fx.apply(A, B.o), x: fx.dir(A, B.x), y: fx.dir(A, B.y), z: fx.dir(A, B.z) }),
};

// ------------------------------------------------------------------ rounding
export const round1 = (v        ) => Math.round(v * 10) / 10;
export const round6 = (v        ) => Math.round(v * 1e6) / 1e6;
export const round2 = (p     )                   => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];

// ------------------------------------------------------------------ lists
// Smallest and largest of a list of numbers (Math.min(...list) throws on very long lists: a large IFC
// element's mesh has hundreds of thousands of coordinates).
export function lowOf(a                   ) { let m = Infinity; for (let i = 0; i < a.length; i++) if (a[i] < m) m = a[i]; return m; }
export function highOf(a                   ) { let m = -Infinity; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; }
