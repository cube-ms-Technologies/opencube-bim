// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A wall's 3D parts: one for each layer of its type (one for the whole at Low detail), each the
// wall's elevation shape swept between two faces, a finish turned in at the openings where the type
// wraps it there (below). A curtain wall's are its grid, panels and bars.
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { arcParam, taperDepth, wallEndCut } from '../../src/geometry/regen.js';
import { facade } from './facade.js';
import { curtainParts } from './curtain.js';
import { Part, addShape, faceOutward, windRings } from '../../src/geometry/solids.js';
import type { Detail, Layer, PartData, Shape, Vec2, Vec3, WallCorners, WallTaperEnd } from '../../src/plugin/geometry.js';
import type { TypeRec } from '../../src/plugin/model.js';
import type { WallG } from './geom.js';

// A wall layer is its elevation shape (u along the centre line, z) swept between two faces:
// the faces are at depths o0 and o1 from the exterior face. Ends follow the mitred corners
// (u = 0 / u = L map to each face's own end), curved walls are triangulated in narrow strips.
// Tapered and slanted walls (and walls joined to them) have their faces placed at the bottom and
// the top and blended in between: the faces are planes (cones on curved walls).
function faceMapper(g: WallG, o: number): (u: number, z: number) => Vec3 {
  if (!g.taper) {
    const m = facePlan(g, g, { xE: 0, xI: g.T }, g.extOff - g.s * o, o / g.T, o);
    return (u, z) => [...m(u), z];
  }
  const { bot, top } = g.taper;
  const at = (s: WallTaperEnd) => { const x = taperDepth(g, s.sec, o); return facePlan(g, s, s.sec, g.extOff - g.s * x, (x - s.sec.xE) / (s.sec.xI - s.sec.xE), x - s.sec.xE); };
  const mb = at(bot), mt = at(top);
  const dz = top.z - bot.z || 1;
  return (u, z) => {
    const t = (z - bot.z) / dz, p = mb(u), q = mt(u);
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, z];
  };
}

// Plan position along one face: offset `off` from the location line, ends where the end cut lines
// (between the corners in C) are crossed at fraction f of the thickness from the exterior face (`depth`
// in section `sec`; an end through the point where three or more walls meet is crossed where
// wallEndCut says).
function facePlan(g: WallG, C: WallCorners, sec: { xE: number; xI: number }, off: number, f: number, depth: number): (u: number) => Vec2 {
  const extIsLeft = g.s > 0;
  const atEnd = (Lp: Vec2, Rp: Vec2) => (extIsLeft ? G.lerp(Lp, Rp, f) : G.lerp(Rp, Lp, f));
  const S = C.Hs ? wallEndCut(g, C, sec, 's').at(depth) : atEnd(C.Ls, C.Rs);
  const E = C.He ? wallEndCut(g, C, sec, 'e').at(depth) : atEnd(C.Le, C.Re);
  if (g.arc) {
    const A = g.arc;
    const r = A.R + A.sigma * off;
    const dir = A.sweep >= 0 ? 1 : -1;
    const uS = arcParam(A, S) * A.rc, uE = arcParam(A, E) * A.rc;
    const fix = (u: number) => (u <= 0.5 ? uS : u >= g.L - 0.5 ? uE : u);
    return (u) => { const a = A.a0 + (dir * fix(u)) / A.rc; return [A.c[0] + Math.cos(a) * r, A.c[1] + Math.sin(a) * r]; };
  }
  const uS = G.dot(G.sub(S, g.a), g.d), uE = G.dot(G.sub(E, g.a), g.d);
  const fix = (u: number) => (u <= 0.5 ? uS : u >= g.L - 0.5 ? uE : u);
  return (u) => { const uu = fix(u); return [g.a[0] + g.d[0] * uu + g.n[0] * off, g.a[1] + g.d[1] * uu + g.n[1] * off]; };
}

function stripCuts(g: WallG, rc: number): number[] {
  const step = Math.max(50, rc * ((4 * Math.PI) / 180));
  const n = Math.max(1, Math.ceil(g.L / step));
  const cuts = [];
  for (let i = 0; i <= n; i++) cuts.push((g.L * i) / n);
  return cuts;
}

function subdivideRing(ring: Vec2[], cuts: number[]): Vec2[] {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    out.push(p);
    const lo = Math.min(p[0], q[0]), hi = Math.max(p[0], q[0]);
    const inner = cuts.filter((c) => c > lo + 0.01 && c < hi - 0.01);
    if (p[0] > q[0]) inner.reverse();
    for (const c of inner) { const t = (c - p[0]) / (q[0] - p[0]); out.push([c, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}

// Where an end runs through the point where three or more walls meet (Hs, He) and that point is a corner
// of the layer between depths o0 and o1 (wallEndCut, at the foot of a leaning wall), the end bends
// there: (z) -> the point at height z. Otherwise null.
function hubMapper(g: WallG, end: 's' | 'e', o0: number, o1: number): ((z: number) => Vec3) | null {
  const k = end === 's' ? 'Hs' : 'He';
  const C0 = g.taper ? g.taper.bot : g;
  if (!C0[k]) return null;
  const sec = g.taper ? C0.sec : { xE: 0, xI: g.T };
  const r0 = taperDepth(g, sec, o0) - sec.xE, r1 = taperDepth(g, sec, o1) - sec.xE;
  if (!wallEndCut(g, C0, sec, end).inBand(r0, r1)) return null;
  const h = C0[k];
  if (!h) return null;
  if (!g.taper) return (z) => [h[0], h[1], z];
  const { bot, top } = g.taper, dz = top.z - bot.z || 1, ht = top[k];
  if (!ht) return null;
  return (z) => { const t = (z - bot.z) / dz; return [h[0] + (ht[0] - h[0]) * t, h[1] + (ht[1] - h[1]) * t, z]; };
}

function wallLayer(g: WallG, pieces: LayerPiece[], mat: string | undefined): Part {
  const part = new Part(mat ?? '');
  for (const piece of pieces) addPiece(g, piece, part);
  faceOutward(part);
  return part;
}

function addPiece(g: WallG, { o0, o1, shape, ends }: LayerPiece, part: Part): void {
  const F0 = faceMapper(g, o0), F1 = faceMapper(g, o1);
  const hubS = hubMapper(g, 's', o0, o1), hubE = hubMapper(g, 'e', o0, o1);
  // (the faces look out of the layer: its outline counter-clockwise, one face wound the other way round,
  // and the whole turned round at the end where the faces' mapping mirrors the elevation)
  const shapes = shape.map(windRings);
  const cuts = g.arc ? stripCuts(g, g.arc.rc) : null;
  for (const F of [F0, F1]) {
    const map = (p: Vec2) => F(p[0], p[1]), back = F === F0, end = ends[back ? 0 : 1], face = end === shape ? shapes : end.map(windRings);
    if (!cuts) { for (const s of face) addShape(part, s.outer, s.holes, map, back); continue; }
    for (let i = 0; i + 1 < cuts.length; i++) {
      const strip = [[cuts[i], g.z0 - 10], [cuts[i + 1], g.z0 - 10], [cuts[i + 1], g.z1 + 10], [cuts[i], g.z1 + 10]];
      for (const s of C.intersection(face, [strip])) addShape(part, s.outer, s.holes, map, back);
    }
  }
  // A side of an end that bends, from a face to the point: the neighbour at the point has the same four
  // corners. Upright, they lie in a plane; on a leaning wall they twist between foot and top, and split
  // along one diagonal here and the other there they left slivers between the walls: so the diagonal is
  // the one through the lowest corner (then the one furthest west, then south), which both walls take.
  const below = (u: Vec3, v: Vec3) => (u[2] !== v[2] ? u[2] < v[2] : Math.abs(u[0] - v[0]) > 1e-6 ? u[0] < v[0] : u[1] < v[1]);
  const bend = !g.taper ? (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => part.quad(a, b, c, d) : (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => {
    const low = [b, c, d].reduce((m, x) => (below(x, m) ? x : m), a);
    if (low === a || low === c) part.quad(a, b, c, d);
    else part.quad(b, c, d, a);
  };
  // the end a point of the elevation shape is on, where that end bends (hubMapper)
  const bendOf = (p: Vec2) => (p[0] <= 0.5 ? hubS : p[0] >= g.L - 0.5 ? hubE : null);
  for (const s of shapes) {
    for (const ring of [s.outer, ...(s.holes || [])]) {
      const rr = cuts ? subdivideRing(ring, cuts) : ring;
      const n = rr.length;
      // an edge along an end that bends goes from one face to the point and on to the other face
      const bent = (i: number) => { const h = bendOf(rr[i]); return h && h === bendOf(rr[(i + 1) % n]) ? h : null; };
      for (let i = 0; i < n; i++) {
        const p = rr[i], q = rr[(i + 1) % n];
        const H = bent(i);
        if (!H) part.quad(F0(p[0], p[1]), F0(q[0], q[1]), F1(q[0], q[1]), F1(p[0], p[1]));
        else { bend(F0(p[0], p[1]), F0(q[0], q[1]), H(q[1]), H(p[1])); bend(H(p[1]), H(q[1]), F1(q[0], q[1]), F1(p[0], p[1])); }
        // where the outline leaves such an end, a triangle closes the corner between the faces and the point
        const Hq = bendOf(q), next = bent((i + 1) % n);
        if (Hq && (H === Hq) !== (next === Hq)) {
          if (H === Hq) part.tri(F0(q[0], q[1]), F1(q[0], q[1]), Hq(q[1]));
          else part.tri(F1(q[0], q[1]), F0(q[0], q[1]), Hq(q[1]));
        }
      }
    }
  }
}

export function wallParts(g: WallG | null, detail: Detail = 'medium'): PartData[] {
  if (!g) return [];
  if (g.curtain) return g.facade && facade.parts ? facade.parts(g) : curtainParts(g); // its facade (facade.js), or the plain kind
  if (detail === 'coarse' || g.layerPolys.length === 1) {
    const core = g.layers.find((l) => l.core) || g.layers[0];
    return [wallLayer(g, [{ o0: 0, o1: g.T, shape: g.shape2d, ends: [g.shape2d, g.shape2d] }], core.mat)];
  }
  return g.layerPolys.map((l) => wallLayer(g, layerPieces(g, l.o0, l.o1), l.mat));
}

// Layers wrapped at openings and at ends (a wall type's `wrapOpenings` and `wrapEnds`): at a door, a
// window or an opening, and at an end no other wall covers, a finish layer turns in, as thick as it is,
// from its face to the middle of the wall, where frames stand; the layers behind it stop short by as
// much, so that none of them shows.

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
