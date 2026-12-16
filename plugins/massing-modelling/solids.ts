// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Masses, site limits, zones and context as triangle parts: each floor of a mass is a prism in
// its function's colour (so floor lines show as edges), roofs and gable ends on top; a site
// limit is a thin red band on the ground with its zoning envelope; context buildings are grey
// blocks, roads a draped band, trees a trunk and a crown.
import * as THREE from 'three';
import * as G from '../../src/core/geom.js';
import { entryIn } from '../../src/plugin/model.js';
import { fnMatId } from './catalog.js';
import type { PointLike } from '../../src/core/geom.js';
import type { ShapeIn } from '../../src/core/clip.js';
import type { Vec3Like } from '../../src/core/vec3.js';
import type { MassGeo } from './geom.js';

const area2 = (r: readonly PointLike[]) => G.polyArea(r);

function tris2(outer: readonly PointLike[], holes: readonly (readonly PointLike[])[]): number[][] {
  try {
    return THREE.ShapeUtils.triangulateShape(outer.map((p) => new THREE.Vector2(p[0], p[1])), holes.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1]))));
  } catch { return []; }
}

export class Part {
  /** The material's id. */
  declare mat: string;
  /** The triangles, nine numbers each (x, y, z of three corners, in mm). */
  declare pos: number[];
  constructor(mat: string) { this.mat = mat; this.pos = []; }
  tri(a: Vec3Like, b: Vec3Like, c: Vec3Like) { this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); }
  quad(a: Vec3Like, b: Vec3Like, c: Vec3Like, d: Vec3Like) { this.tri(a, b, c); this.tri(a, c, d); }
  get empty() { return this.pos.length === 0; }
}

// A plan shape lifted to z = zf(p) (top, facing up) — `down` flips it to face down.
export function sheet(part: Part, shape: ShapeIn, zf: (p: PointLike) => number, down = false) {
  const outer = area2(shape.outer) < 0 ? [...shape.outer].reverse() : shape.outer;
  const holes = (shape.holes || []).filter((h) => h.length >= 3).map((h) => (area2(h) > 0 ? [...h].reverse() : h));
  const all = [...outer, ...holes.flat()];
  for (const [a, b, c] of tris2(outer, holes)) {
    const P = [all[a], all[b], all[c]].map((p) => [p[0], p[1], zf(p)]);
    const ccw = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]) > 0;
    if (ccw !== down) part.tri(P[0], P[1], P[2]); else part.tri(P[0], P[2], P[1]);
  }
  return { outer, holes };
}

export function prismPart(part: Part, shape: ShapeIn, z0: number, z1: number) {
  const { outer, holes } = sheet(part, shape, () => z1);
  sheet(part, shape, () => z0, true);
  for (const ring of [outer, ...holes]) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      part.quad([p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]);
    }
  }
  return part;
}

// Planar 3D polygon (roof face, gable end), triangulated in its own plane.
function face3(part: Part, pts: readonly Vec3Like[]) {
  if (pts.length < 3) return;
  const n = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  }
  const ax = Math.abs(n[0]) > Math.abs(n[1]) && Math.abs(n[0]) > Math.abs(n[2]) ? 0 : Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2;
  const [i0, i1] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
  const flat = pts.map((p) => [p[i0], p[i1]]);
  const flip = area2(flat) < 0;
  for (const [a, b, c] of tris2(flip ? [...flat].reverse() : flat, [])) {
    const P = flip ? [...pts].reverse() : pts;
    part.tri(P[a], P[b], P[c]);
  }
}

export function massParts(g: MassGeo) {
  const out = new Map<string, Part>();
  const part = (mat: string) => entryIn(out, mat, () => new Part(mat));
  for (const f of g.floors) for (const s of f.shapes) prismPart(part(fnMatId(f.fn)), s, g.base + f.z0, g.base + f.z1);
  const topFn = g.floors[g.floors.length - 1]?.fn || g.fn;
  for (const r of g.roofs) {
    for (const f of r.faces) face3(part('m-mass-roof'), f.pts);
    for (const w of r.walls) face3(part(fnMatId(topFn)), w);
  }
  return [...out.values()].filter((p) => !p.empty);
}
