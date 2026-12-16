// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Extra triangle parts an element shows over its own in a 3D view: the bar of a 3D Line
// (geometry from plugins/datums) and face finishes (g.finishes, which a plugin adds to an
// element's geometry through regen.after).
import type { ElementRecord } from '../plugin-api/declared.js';
import type { Geo } from './regen.js';
import type { PartData, Soup, Vec3 } from './solids.js';

const BAR = 12; // mm: how thick a 3D Line is drawn in 3D

// a box between two 3D points with a square section of side w
function bar(A: Vec3, B: Vec3, w: number): Soup {
  const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
  const L = Math.hypot(...d);
  const ax = d.map((x) => x / L);
  let ay = [-ax[1], ax[0], 0];
  const la = Math.hypot(ay[0], ay[1]);
  ay = la < 1e-6 ? [1, 0, 0] : [ay[0] / la, ay[1] / la, 0];
  const az = [ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0]];
  const h = w / 2;
  const P = (t: number, sy: number, sz: number): Vec3 => [0, 1, 2].map((i) => (t ? B[i] : A[i]) + ay[i] * h * sy + az[i] * h * sz);
  const v = [P(0, -1, -1), P(0, 1, -1), P(0, 1, 1), P(0, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1)];
  const pos: Soup = [];
  const tri = (a: number, b: number, c: number) => pos.push(...v[a], ...v[b], ...v[c]);
  const quad = (a: number, b: number, c: number, e: number) => { tri(a, b, c); tri(a, c, e); };
  quad(0, 3, 2, 1); quad(4, 5, 6, 7); quad(0, 1, 5, 4); quad(1, 2, 6, 5); quad(2, 3, 7, 6); quad(3, 0, 4, 7);
  return pos;
}

/** Parts an element shows besides its own solid: a 3D Line's bar, and its face finishes. */
export function extraParts(el: ElementRecord, g: Geo | null | undefined): PartData[] {
  if (!g) return [];
  if (el.cat === 'modelLine') return g.A ? [{ mat: '#2b3440', pos: bar(g.A, g.B, BAR) }] : [];
  return g.finishes?.parts || [];
}
