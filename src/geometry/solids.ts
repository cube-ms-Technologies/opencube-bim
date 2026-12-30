// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Turns derived geometry (regen.js) into triangle "parts": { mat, pos: number[] } with
// flat triangles in millimetres. Used by the 3D/section views, the slicer and IFC export.
import * as THREE from 'three';
import * as G from '../core/geom.js';
import { solids as solidsOf, solidsOverrides, categories } from '../kernel/api.js';
import type { Cat, ElementRecord, Part as ApiPart, SolidsOptions } from '../plugin-api/declared.js';
import type { Geo } from './regen.js';
import { entryIn } from '../core/lists.js';

// Points, vectors and triangles are plain arrays of numbers, in millimetres.
/** A point or a vector in plan: [x, y] (a point in space serves where only its x and y are read). */
export type Vec2 = number[];
/** A point or a vector in space: [x, y, z]. */
export type Vec3 = number[];
/** Triangles as one flat list: the x, y, z of each corner in turn, nine numbers to a triangle. */
export type Soup = number[];
/** A triangle as three indices into a list of points. */
export type Tri = [number, number, number];
/** A shape in plan: an outline and the holes in it, each a closed ring of points. */
export interface Shape { outer: Vec2[]; holes: Vec2[][] }
/** An extent in plan. */
export interface Box { minX: number; minY: number; maxX: number; maxY: number }
/** An extent in plan and in height. */
export interface Box3 extends Box { minZ: number; maxZ: number }
/** A 2D shape in triangles: its points (the outline's, then the holes') and the triangles on them. */
export interface Triangulation { pts: Vec2[]; tris: Tri[] }
/** A mesh in one material as plain data: what a Part holds, without its methods. */
export interface PartData { mat: string; pos: number[] }
/** How finely a view asks for an element's parts. */
export type Detail = 'coarse' | 'medium' | 'fine';

export class Part {
  /** The material's id. */
  declare mat: string;
  /** Triangles, as flat x, y, z coordinates (mm). */
  declare pos: number[];
  constructor(mat: string) { this.mat = mat; this.pos = []; }
  tri(a: Vec3, b: Vec3, c: Vec3): void { this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); }
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3): void { this.tri(a, b, c); this.tri(a, c, d); }
  get empty(): boolean { return this.pos.length === 0; }
}

// Triangulate a 2D shape; returns triangles as index triples into the flat point list.
export function triangulate(outer: Vec2[], holes: Vec2[][] = []): Triangulation {
  const o = outer.map((p) => { return new THREE.Vector2(p[0], p[1]); });
  const hs = holes.filter((h) => h.length >= 3).map((h) => h.map((p) => new THREE.Vector2(p[0], p[1])));
  const tris = THREE.ShapeUtils.triangulateShape(o, hs) as Tri[]; // (index triples: its declarations say number[][])
  const rings = [outer, ...holes.filter((h) => h.length >= 3)], pts = rings.flat();
  return { pts, tris: pts.length > 4 ? meeting(pts, rings, tris) : tris };
}

// Triangles that meet corner to corner: where a side of one runs past a corner of others (windows in a row, whose sills are in one
// line), it is split there. A side left without its pair would be drawn as a line across the face, and leave the solid open.
function meeting(pts: Vec2[], rings: Vec2[][], tris: Tri[]): Tri[] {
  const n = pts.length, sides = new Set<number>(), next: number[] = [];
  for (const r of rings) { const at = next.length; r.forEach((_, i) => { next.push(at + ((i + 1) % r.length)); }); }
  for (const t of tris) for (let k = 0; k < 3; k++) sides.add(t[k] * n + t[(k + 1) % 3]);
  // (a side with no pair that is not one of the outline's)
  const alone = (a: number, b: number) => !sides.has(b * n + a) && next[a] !== b && next[b] !== a;
  let left = 1e6; // (corners looked at, at most: an outline of very many points in rows keeps its triangles)
  const past = (a: number, b: number): number[] => {
    const [ax, ay] = pts[a], dx = pts[b][0] - ax, dy = pts[b][1] - ay, L = Math.hypot(dx, dy), on: [number, number][] = [];
    left -= n;
    if (!(L > 0.01) || left < 0) return [];
    for (let i = 0; i < n; i++) {
      const x = pts[i][0] - ax, y = pts[i][1] - ay, u = (x * dx + y * dy) / L;
      if (u > 0.01 && u < L - 0.01 && Math.abs(x * dy - y * dx) / L < 0.001) on.push([u, i]);
    }
    return on.sort((p, q) => p[0] - q[0]).filter((p, i) => !i || p[0] - on[i - 1][0] > 0.01).map((p) => p[1]);
  };
  const out: Tri[] = [], todo = [...tris];
  for (let t = todo.pop(); t; t = todo.pop()) {
    let split = false;
    for (let k = 0; k < 3 && !split; k++) {
      const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3];
      if (!sides.has(a * n + b) || !alone(a, b)) continue;
      const on = past(a, b);
      if (!on.length) continue;
      split = true;
      [a, ...on].forEach((p, i) => { todo.push([p, on[i] ?? b, c]); });
    }
    if (!split) out.push(t);
  }
  return out.reverse();
}

// (`back`: the triangles wound the other way, for a face that looks the other way)
export function addShape(part: Part, outer: Vec2[], holes: Vec2[][] | undefined, map: (p: Vec2) => Vec3, back = false): void {
  const { pts, tris } = triangulate(outer, holes);
  const P = pts.map(map);
  for (const [a, b, c] of tris) if (back) part.tri(P[a], P[c], P[b]); else part.tri(P[a], P[b], P[c]);
}

export function ringSides(part: Part, ring: Vec2[], lo: (p: Vec2) => Vec3, hi: (p: Vec2) => Vec3): void {
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    part.quad(lo(p), lo(q), hi(q), hi(p));
  }
}

// (a ring the way round asked for: G.polyArea is positive for one that runs counter-clockwise)
const wound = (r: Vec2[], ccw: boolean) => ((G.polyArea(r) > 0) === ccw ? r : [...r].reverse());

/** Turns every triangle of a mesh the other way round, in place. */
export function flipSoup(pos: Soup): void {
  for (let i = 0; i + 8 < pos.length; i += 9) for (let k = 3; k < 6; k++) [pos[i + k], pos[i + k + 3]] = [pos[i + k + 3], pos[i + k]];
}
/** A shape's rings wound as a solid's sides want them: the outline counter-clockwise, its holes clockwise. */
export function windRings(s: Shape): Shape {
  return { outer: wound(s.outer, true), holes: (s.holes || []).filter((h) => h.length >= 3).map((h) => wound(h, false)) };
}
/** Turns a closed part's faces to look out of it where they look in (its volume says which), in place. */
export function faceOutward(part: PartData): void { if (soupVolume(part.pos) < 0) flipSoup(part.pos); }

// A solid between two placements of an outline and its holes, its faces looking out of it (as IFC, the
// 3D view and the booleans take them): the outline counter-clockwise and the holes clockwise, the end
// at `lo` facing away from the one at `hi`, and the whole turned round where the placements mirror the
// outline or run the other way (its volume says so).
function between(mat: string, outer: Vec2[], holes: Vec2[][], lo: (p: Vec2) => Vec3, hi: (p: Vec2) => Vec3): Part {
  const { outer: o, holes: hs } = windRings({ outer, holes });
  const part = new Part(mat);
  addShape(part, o, hs, hi);
  addShape(part, o, hs, lo, true);
  for (const ring of [o, ...hs]) ringSides(part, ring, lo, hi);
  faceOutward(part);
  return part;
}

export function prism(mat: string, outer: Vec2[], holes: Vec2[][], z0: number, z1: number): Part {
  return between(mat, outer, holes, (p) => [p[0], p[1], z0], (p) => [p[0], p[1], z1]);
}

// Sweep a 2D profile (x, y) between two placements given by map(x, y, s) with s in {0, 1}.
export function sweep(mat: string, outer: Vec2[], holes: Vec2[][], map: (x: number, y: number, s: number) => Vec3): Part {
  return between(mat, outer, holes, (p) => map(p[0], p[1], 0), (p) => map(p[0], p[1], 1));
}

// Axis-aligned-to-frame box: center c (3D), unit axes ax, ay, az, half sizes hx, hy, hz.
export function box(mat: string, c: Vec3, ax: Vec3, ay: Vec3, az: Vec3, hx: number, hy: number, hz: number): Part;
// (added to a part given, it is in the part's material: none is needed)
export function box(mat: string | null, c: Vec3, ax: Vec3, ay: Vec3, az: Vec3, hx: number, hy: number, hz: number, part: Part): Part;
export function box(mat: string | null, c: Vec3, ax: Vec3, ay: Vec3, az: Vec3, hx: number, hy: number, hz: number, part: Part = new Part(mat ?? '')): Part {
  const P = (sx: number, sy: number, sz: number): Vec3 => [
    c[0] + ax[0] * hx * sx + ay[0] * hy * sy + az[0] * hz * sz,
    c[1] + ax[1] * hx * sx + ay[1] * hy * sy + az[1] * hz * sz,
    c[2] + ax[2] * hx * sx + ay[2] * hy * sy + az[2] * hz * sz,
  ];
  const v = [P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)];
  // (the faces look out of it: axes that make a left-handed frame, as a wall's direction and the normal
  // on one side of it do with Z, mirror it, so its faces are wound the other way round)
  const left = ax[0] * (ay[1] * az[2] - ay[2] * az[1]) - ax[1] * (ay[0] * az[2] - ay[2] * az[0]) + ax[2] * (ay[0] * az[1] - ay[1] * az[0]) < 0;
  const quad = left ? (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => part.quad(d, c, b, a) : (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => part.quad(a, b, c, d);
  quad(v[0], v[3], v[2], v[1]);
  quad(v[4], v[5], v[6], v[7]);
  quad(v[0], v[1], v[5], v[4]);
  quad(v[1], v[2], v[6], v[5]);
  quad(v[2], v[3], v[7], v[6]);
  quad(v[3], v[0], v[4], v[7]);
  return part;
}

// Box between two 3D points with a rectangular section (w across, h vertical).
export function beamBox(part: Part, p: Vec3, q: Vec3, w: number, h: number): void {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  if (L < 1e-3) return;
  const ax = [d[0] / L, d[1] / L, d[2] / L];
  let ay = [-ax[1], ax[0], 0];
  const la = Math.hypot(ay[0], ay[1]);
  ay = la < 1e-6 ? [1, 0, 0] : [ay[0] / la, ay[1] / la, 0];
  const az = [ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0]];
  const c = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
  box(part.mat, c, ax, ay, az, L / 2, w / 2, h / 2, part);
}

export const X: Vec3 = [1, 0, 0], Y: Vec3 = [0, 1, 0], Z: Vec3 = [0, 0, 1];
export const d3 = (d: Vec2): Vec3 => [d[0], d[1], 0];

// (Wall parts live in plugins/arch-walls; door, window and opening parts in plugins/arch-openings.)
// ------------------------------------------------------------------ parts of an object placed
// Family parts from a local frame to the model: map(x, y, z) -> [X, Y, Z].
export function mapParts(parts: readonly PartData[] | null | undefined, map: (x: number, y: number, z: number) => Vec3): Part[] {
  return (parts || []).map((src) => {
    const part = new Part(src.mat);
    const P = src.pos;
    for (let i = 0; i < P.length; i += 3) { const q = map(P[i], P[i + 1], P[i + 2]); part.pos.push(q[0], q[1], q[2]); }
    return part;
  });
}

// An object placed mirrored (its element's `mirrored`, as its class's ops.transform sets it) is drawn turned over
// left to right in its own frame: x the other way.
/** Triangles turned over left to right: x the other way, each triangle's corners the other way round so that it still faces out. */
export function turnedOverPos(P: ArrayLike<number>): number[] {
  const pos = Array.from(P);
  for (let i = 0; i < pos.length; i += 3) pos[i] = -pos[i];
  for (let i = 0; i + 8 < pos.length; i += 9) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; }
  return pos;
}

/** A mark of an object's plan symbol, in its own frame (a line, polyline, circle, arc or text), as turnedOver reads it. */
export interface FrameMark { t: string; a?: readonly number[]; b?: readonly number[]; c?: readonly number[]; p?: readonly number[]; pts?: readonly (readonly number[])[]; a0?: number; a1?: number }

/** An object's geometry in its own frame (its triangles, its plan symbol and its extent) turned over left to right. */
export function turnedOver<F extends { bbox: Box3; parts: PartData[]; plan?: readonly FrameMark[] }>(fam: F): F {
  const X = (p: readonly number[]): Vec2 => [-p[0], p[1]];
  const parts = fam.parts.map((part) => ({ ...part, pos: turnedOverPos(part.pos) }));
  const plan = fam.plan?.map((it) => ({
    ...it,
    ...(it.a ? { a: X(it.a) } : {}), ...(it.b ? { b: X(it.b) } : {}), ...(it.c ? { c: X(it.c) } : {}), ...(it.p ? { p: X(it.p) } : {}),
    ...(it.pts ? { pts: it.pts.map(X) } : {}),
    ...(it.t === 'arc' && it.a0 != null && it.a1 != null ? { a0: Math.PI - it.a1, a1: Math.PI - it.a0 } : {}),
  }));
  const b = fam.bbox;
  return { ...fam, parts, plan, bbox: { ...b, minX: -b.maxX, maxX: -b.minX } };
}

// ------------------------------------------------------------------ the parts of any element
// From whatever its class registered (solids.register(cat, fn(el, geo, detail) -> parts) in
// src/kernel/api.js), unless another plugin answers for this one (solids.override).
export function partsFor(el: ElementRecord, g: Geo | null | undefined, detail: Detail = 'medium'): ApiPart[] | null {
  if (!g) return [];
  for (const over of solidsOverrides.of(el.cat)) { const parts = over(el, g, detail); if (parts) return parts; }
  const def = solidsFor(el.cat);
  return def ? def.parts(el, g, detail) : [];
}

// The parts as a 3D view holds them, for a class that gives them so (solids.register's `instanced`: a part
// with `matrices` is one shape drawn at each), or null: then the view takes partsFor, as everything else does.
export function instancedParts(el: ElementRecord, g: Geo | null | undefined, detail: Detail = 'medium'): ApiPart[] | null {
  const def = g && solidsFor(el.cat);
  if (!def?.instanced || solidsOverrides.of(el.cat).length) return null; // (an override answers for the parts)
  return def.instanced(el, g, detail);
}

// What a class registered for its elements' solids (solids.register), as the kernel keeps it: the parts
// of an element from its geometry, and how views treat them.
export interface SolidsDef {
  parts(el: ElementRecord, g: Geo, detail: Detail): ApiPart[] | null;
  in3d: boolean;
  cut: boolean;
  meshPick: boolean;
  instanced?: SolidsOptions['instanced'];
}

// What stands in for the solids of a class that is not registered (its plugin is not loaded): the
// parts of the shape saved for the element, shown in 3D, cut by sections and picked by their mesh.
const FOREIGN_SOLIDS: SolidsDef = {
  parts: (_el, g) => (g?.foreign ? g.parts.map((q: PartData) => { const p = new Part(q.mat); p.pos = q.pos; return p; }) : []),
  in3d: true, cut: true, meshPick: true,
};
/** How a class's elements are solids: what it registered (solids.register), or the stand-in where the class is not registered. */
export const solidsFor = (cat: Cat): SolidsDef | undefined => solidsOf.get(cat) || (cat && !categories.has(cat) ? FOREIGN_SOLIDS : undefined);

// ------------------------------------------------------------------ slicing (section poché)
// Slice triangle soup with plane (p0, nrm). Returns closed loops of 3D points.
export function slice(pos: ArrayLike<number>, p0: Vec3, nrm: Vec3): Vec3[][] {
  const segs: Vec3[][] = [];
  const sd = (i: number) => (pos[i] - p0[0]) * nrm[0] + (pos[i + 1] - p0[1]) * nrm[1] + (pos[i + 2] - p0[2]) * nrm[2];
  for (let i = 0; i < pos.length; i += 9) {
    const d = [sd(i), sd(i + 3), sd(i + 6)];
    const pts: Vec3[] = [];
    for (let k = 0; k < 3; k++) {
      const a = k, b = (k + 1) % 3;
      if ((d[a] < 0 && d[b] > 0) || (d[a] > 0 && d[b] < 0)) {
        const t = d[a] / (d[a] - d[b]);
        const ia = i + a * 3, ib = i + b * 3;
        pts.push([pos[ia] + (pos[ib] - pos[ia]) * t, pos[ia + 1] + (pos[ib + 1] - pos[ia + 1]) * t, pos[ia + 2] + (pos[ib + 2] - pos[ia + 2]) * t]);
      }
    }
    if (pts.length === 2) segs.push(pts);
  }
  // chain segments into loops
  const key = (p: Vec3) => `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)},${Math.round(p[2] * 20)}`;
  const adj = new Map<string, [number, number][]>();
  segs.forEach((s, i) => {
    for (const e of [0, 1]) {
      const k = key(s[e]);
      entryIn(adj, k, () => []).push([i, e]);
    }
  });
  const used = new Uint8Array(segs.length);
  const loops: Vec3[][] = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const loop = [segs[i][0], segs[i][1]];
    let cur = segs[i][1];
    for (let guard = 0; guard < segs.length; guard += 1) {
      const cands = adj.get(key(cur)) || [];
      const nx = cands.find(([j]) => !used[j]);
      if (!nx) break;
      const [j, e] = nx;
      used[j] = 1;
      cur = segs[j][1 - e];
      if (key(cur) === key(loop[0])) break;
      loop.push(cur);
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

// Signed volume of a closed triangle soup (positive when the normals face outwards).
export function soupVolume(pos: ArrayLike<number>): number {
  let v = 0;
  const ox = pos[0] || 0, oy = pos[1] || 0, oz = pos[2] || 0; // (about a corner of it: no precision lost far from the origin)
  for (let i = 0; i + 8 < pos.length; i += 9) {
    const ax = pos[i] - ox, ay = pos[i + 1] - oy, az = pos[i + 2] - oz;
    const bx = pos[i + 3] - ox, by = pos[i + 4] - oy, bz = pos[i + 5] - oz;
    const cx = pos[i + 6] - ox, cy = pos[i + 7] - oy, cz = pos[i + 8] - oz;
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}
