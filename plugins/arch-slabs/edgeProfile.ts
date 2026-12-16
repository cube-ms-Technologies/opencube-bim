// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Edge Profiles (class 'slabEdge'): a profile from the project's Profiles swept along edges picked
// on a slab, at its top or its bottom edge, mitred at the corners: upstands, downstands, fascias,
// drip edges, and recesses (a type that cuts takes its section out of the slab instead).
//
// The element keeps { hostId (the slab), edges: [{ loop, i, n, mid }], at: 'top' | 'bottom',
// hOff, vOff, flip }. loop -1 is the slab's outline, k its k-th opening; i is the edge's index in
// that loop (which had n points when it was picked) and mid its middle: while the loop keeps its
// number of points the edge is found by its index, otherwise by its middle. The path is worked
// out from the slab each time, so the profile follows the slab as it changes.
// Section (profile usage 'edge'): x away from the slab (+ outward), y up, origin on the edge;
// hOff moves it outward, vOff up, flip mirrors it onto the slab's side of the edge.
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { profileShape, normalizeShape, shapeArea } from '../profiles/profiles.js';
import { partFailed, sweepPath, sweepTriangles, soupVolume } from '../../src/plugin/geometry.js';
import { subtractMeshes } from '../../src/geometry/csg.js';
import type { Doc, ElementRecord, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { BBox, PointLike } from '../../src/core/geom.js';
import type { PartData, Sweep } from '../../src/plugin/geometry.js';
import type { SlabGeo } from './geom.js';
import { entryIn } from '../../src/plugin/model.js';

/**
 * An edge an Edge Profile runs along, as the element keeps it: its loop (-1 the slab's outline, k its
 * k-th opening), its index in that loop, how many points the loop had, and its middle.
 */
export interface EdgeRef { loop: number; i: number; n: number; mid: number[] }
/** Picked edges that follow one another along a loop of the slab (li: 0 the outline, k + 1 opening k). */
export interface EdgeChain { li: number; pts: number[][]; closed: boolean }
/** An edge section as swept: its outline and holes (x away from the slab, y up), and its name. */
export interface EdgeSection { outer: number[][]; holes: number[][][]; name: string | null }
/** The sweep along each run of edges: the sweep, its path (x, y, z) and whether it closes. */
export interface EdgePiece { sw: Sweep; path: number[][]; closed: boolean }
/** An Edge Profile's sweep on its slab (edgeSweep). */
export interface EdgeSweep { pieces: EdgePiece[]; shape: EdgeSection; at: string; length: number; cut: boolean; mat: string }
/** The geometry of an Edge Profile: its sweeps, its mesh (none of its own where it cuts), its plan lines, its sizes. */
export interface EdgeProfileGeo {
  host: string;
  at: string;
  shape: EdgeSection;
  pieces: EdgePiece[];
  sweeps: Sweep[];
  pos: number[];
  /** Along each run, the section's outermost (a) and innermost (b) points. */
  lines: { closed: boolean; a: number[][]; b: number[][] }[];
  cut: boolean;
  mat: string;
  length: number;
  len: number;
  area: number;
  volume: number;
  z0: number;
  z1: number;
  bbox: BBox;
  edges: number;
  sig?: string;
}

// ---------------------------------------------------------------- what the plan passes draw with
/** The heights a plan shows: its cut plane, how far down it sees, how far up (ceiling plans), its bottom, and its storey's elevation. */
export interface PlanRange { cut: number; depth: number; top: number; bottom: number; lv: number }
/** Adds an item to the plan's display list. */
export type Push = (item: { id: string; cat: string; t: string; [field: string]: unknown }) => void;
/** Adds a point that snaps, of a kind ('end', 'mid'), to an element. */
export type SnapPoint = (p: PointLike, kind: string, id: string) => void;
/** Adds a segment that snaps, to an element. */
export type SnapSegment = (a: PointLike, b: PointLike, id: string) => void;

export const EDGE_AT: [value: string, label: string][] = [['top', 'Top Edge'], ['bottom', 'Bottom Edge']];
const DEFAULT_EDGE = { ...normalizeShape({ outer: [[-150, 0], [0, 0], [0, 300], [-150, 300]] }), name: 'Upstand 150 x 300mm' };
const sig = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 10) / 10 : x));

export const edgeShapeOf = (doc: Doc, t: Partial<TypeRecord> | null | undefined) => profileShape(doc, t?.profile) || DEFAULT_EDGE;
export const edgeAtOf = (doc: Pick<Doc, 'type'>, el: ElementRecord | null | undefined): string => el?.at || doc.type(el?.typeId)?.at || 'top';
const loopsOf = (slab: ElementRecord): number[][][] => [slab.boundary || [], ...(slab.holes || [])];

/** Where a stored edge is in its loop now (an index), or -1. */
export function edgeIndex(loop: readonly PointLike[], e: EdgeRef | null | undefined) {
  const n = loop.length;
  if (n < 2 || !e) return -1;
  if (e.n === n && e.i >= 0 && e.i < n) return e.i;
  if (!Array.isArray(e.mid)) return e.i >= 0 && e.i < n ? e.i : -1;
  let best = -1, bd = Infinity;
  for (let i = 0; i < n; i++) {
    const d = G.dist(G.mid(loop[i], loop[(i + 1) % n]), e.mid);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** An edge of slab loop `loop` (-1: the outline) at index i, as stored. */
export function edgeRef(slab: ElementRecord, loop: number, i: number): EdgeRef {
  const L = loopsOf(slab)[loop < 0 ? 0 : loop + 1];
  return { loop, i, n: L.length, mid: G.mid(L[i], L[(i + 1) % L.length]).map((v) => Math.round(v * 10) / 10) };
}

/** The picked edges as runs along each loop: [{ li, pts, closed }] (li: 0 the outline, k + 1 opening k). */
export function edgeChains(slab: ElementRecord, edges: EdgeRef[] | null | undefined): EdgeChain[] {
  const loops = loopsOf(slab);
  const byLoop = new Map<number, Set<number>>();
  for (const e of edges || []) {
    const li = (e?.loop ?? -1) < 0 ? 0 : e.loop + 1;
    const loop = loops[li];
    if (!loop || loop.length < 3) continue;
    const i = edgeIndex(loop, e);
    if (i < 0) continue;
    entryIn(byLoop, li, () => new Set()).add(i);
  }
  const out: EdgeChain[] = [];
  for (const [li, set] of byLoop) {
    const loop = loops[li], n = loop.length;
    if (set.size === n) { out.push({ li, pts: loop.slice(), closed: true }); continue; }
    for (const i of [...set].sort((a, b) => a - b)) {
      if (set.has((i - 1 + n) % n)) continue; // not where a run starts
      const pts = [loop[i]];
      let k = i;
      while (set.has(k)) { pts.push(loop[(k + 1) % n]); k = (k + 1) % n; if (k === i) break; }
      out.push({ li, pts, closed: false });
    }
  }
  return out;
}

// The section as swept: moved, mirrored, and grown half a millimetre when it cuts (so the cut has
// no faces lying on the slab's own).
function sectionOf(doc: Doc, el: ElementRecord, t: Partial<TypeRecord>): EdgeSection {
  const base = edgeShapeOf(doc, t);
  const fx = el.flip ? -1 : 1, ox = Number(el.hOff) || 0, oy = Number(el.vOff) || 0;
  const tr = (r: number[][]) => r.map(([x, y]) => [fx * x + ox, y + oy]);
  let shape = normalizeShape({ outer: tr(base.outer), holes: (base.holes || []).map(tr) });
  if (t?.cut) { const grown = C.offset([shape], 0.5); if (grown.length) shape = normalizeShape(grown[0]); }
  return { ...shape, name: base.name || null };
}

/**
 * The sweep of an edge profile on slab `slab` whose geometry is `sg` (passed in, so a slab can
 * work out the recesses cut into it without asking for itself): { pieces, shape, at, length } or null.
 */
export function edgeSweep(doc: Doc, el: ElementRecord, slab: ElementRecord | null | undefined, sg: SlabGeo | null | undefined): EdgeSweep | null {
  if (!slab || !sg || !((slab.boundary?.length ?? 0) >= 3)) return null;
  const t: Partial<TypeRecord> = doc.type(el.typeId) || {};
  const at = edgeAtOf(doc, el);
  const shape = sectionOf(doc, el, t);
  const zAt = (p: PointLike) => (at === 'bottom' ? (sg.bottomAt?.(p) ?? sg.z0) : (sg.topAt?.(p) ?? sg.z1));
  const loops = loopsOf(slab);
  const pieces: EdgePiece[] = [];
  let length = 0;
  for (const ch of edgeChains(slab, el.edges)) {
    const area = G.polyArea(loops[ch.li]);
    // outlines anticlockwise and openings clockwise have the slab on their left: +x then goes right
    const slabLeft = ch.li === 0 ? area > 0 : area < 0;
    const path = ch.pts.map((p) => [p[0], p[1], zAt(p)]);
    const sw = sweepPath(path, shape, { closed: ch.closed, mode: 'vertical', flip: slabLeft });
    if (!sw.pieces.length) continue;
    const m = path.length;
    for (let i = 0; i < (ch.closed ? m : m - 1); i++) {
      const a = path[i], b = path[(i + 1) % m];
      length += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
    pieces.push({ sw, path, closed: ch.closed });
  }
  return pieces.length ? { pieces, shape, at, length, cut: !!t.cut, mat: t.mat || 'm-concrete' } : null;
}

export function edgeProfileGeo(regen: Regen, el: ElementRecord): EdgeProfileGeo | null {
  const doc = regen.doc;
  const slab = doc.el(el.hostId as string);
  if (slab?.cat !== 'floor') return null;
  const sg: SlabGeo | null = regen.get(slab.id);
  const S = edgeSweep(doc, el, slab, sg);
  if (!S) return null;
  const pos: number[] = [];
  for (const pc of S.pieces) { const tri = sweepTriangles(pc.sw); for (let i = 0; i < tri.length; i++) pos.push(tri[i]); }
  // plan lines: the section's outermost and innermost points along each piece
  const lines: EdgeProfileGeo['lines'] = [];
  for (const pc of S.pieces) {
    const outer = pc.sw.loops[0];
    let iMin = 0, iMax = 0;
    outer.forEach((p, i) => { if (p[0] < outer[iMin][0]) iMin = i; if (p[0] > outer[iMax][0]) iMax = i; });
    for (const run of pc.sw.pieces) {
      const along = (i: number) => run.rings.map((r) => [r[0][i][0], r[0][i][1]]);
      lines.push({ closed: run.closed, a: along(iMin), b: along(iMax) });
    }
  }
  const ys = S.shape.outer.map((p) => p[1]);
  const zs = S.pieces.flatMap((pc) => pc.path.map((p) => p[2]));
  const g: EdgeProfileGeo = {
    host: slab.id, at: S.at, shape: S.shape, pieces: S.pieces, sweeps: S.pieces.map((pc) => pc.sw), pos, lines, cut: S.cut, mat: S.mat,
    length: S.length, len: S.length, area: shapeArea(S.shape), volume: Math.abs(soupVolume(pos)),
    z0: Math.min(...zs) + Math.min(...ys), z1: Math.max(...zs) + Math.max(...ys), bbox: G.bbox(lines.flatMap((l) => [...l.a, ...l.b])),
    edges: S.pieces.length,
  };
  g.sig = sig([S.pieces.map((pc) => [pc.path, pc.closed]), S.shape.outer, S.shape.holes, S.mat, S.cut]);
  return g;
}

export function edgeProfileParts(g: EdgeProfileGeo | null | undefined): PartData[] {
  // a recess is not a solid of its own: it is cut out of its slab
  return g && !g.cut ? [{ mat: g.mat, pos: g.pos }] : [];
}

// ---------------------------------------------------------------- recesses cut into a slab
// Regen's hook for slabs: the recesses (edge profiles whose type cuts) hosted on slab `el`, as
// closed meshes on g.cuts, and in the slab's signature.
export function slabCutsOf(regen: Regen, el: ElementRecord, g: SlabGeo) {
  const doc = regen.doc;
  const cuts: number[][] = [];
  for (const e of regen.hostedOf ? regen.hostedOf(el.id) : doc.byCat('slabEdge')) {
    if (e.cat !== 'slabEdge' || e.hostId !== el.id || !doc.type(e.typeId)?.cut) continue;
    const S = edgeSweep(doc, e, el, g);
    if (!S) continue;
    for (const pc of S.pieces) cuts.push(sweepTriangles(pc.sw));
  }
  if (cuts.length) { g.cuts = cuts; g.sig = `${g.sig}|cut:${sig(cuts.map((c) => [c.length, c.slice(0, 9)]))}`; }
  return cuts;
}

/** A slab's parts with its recesses taken out. */
export function cutSlabParts(parts: PartData[], cuts: number[][] | null | undefined): PartData[] {
  if (!cuts?.length) return parts;
  return parts.map((p) => {
    try { return { mat: p.mat, pos: subtractMeshes(p.pos, cuts) }; } catch (err) { partFailed('a recess could not be cut from it', err); return p; }
  }).filter((p) => p.pos.length);
}

// ---------------------------------------------------------------- plan
// Its two long edges along the slab edge (heavier where the plan cuts it), dashed when overhead; a
// recess shows its inner edge. The picked edges' points snap.
export function drawEdgeProfile(el: ElementRecord, g: EdgeProfileGeo, push: Push, pt: SnapPoint, seg: SnapSegment, R: PlanRange, opts: { halftone?: boolean } = {}) {
  const id = el.id;
  const ink = opts.halftone ? '#9aa3ad' : '#202020';
  const cut = g.z0 <= R.cut && g.z1 >= R.cut;
  const over = g.z0 > R.cut;
  const w = cut ? 'cut' : 'proj';
  const dash = over ? 'hidden' : null;
  for (const l of g.lines) {
    if (g.cut) { for (const pts of [l.a, l.b]) push({ id, cat: 'slabEdge', t: 'pl', pts, closed: l.closed, stroke: ink, w: 'thin', z: 21, pick: 'edge' }); continue; }
    if (!l.closed && l.a.length >= 2) push({ id, cat: 'slabEdge', t: 'poly', pts: [...l.a, ...l.b.slice().reverse()], fill: cut ? '#8c8c8c' : null, z: 21, pick: 'area' });
    push({ id, cat: 'slabEdge', t: 'pl', pts: l.a, closed: l.closed, stroke: ink, w, dash, z: 22, pick: 'edge' });
    push({ id, cat: 'slabEdge', t: 'pl', pts: l.b, closed: l.closed, stroke: ink, w, dash, z: 22, pick: 'edge' });
    if (!l.closed) for (const k of [0, l.a.length - 1]) push({ id, cat: 'slabEdge', t: 'line', a: l.a[k], b: l.b[k], stroke: ink, w, dash, z: 22, pick: 'edge' });
  }
  for (const pc of g.pieces) {
    const P = pc.path.map((p) => [p[0], p[1]]);
    P.forEach((p, i) => { pt(p, 'end', id); if (i) { seg(P[i - 1], p, id); pt(G.mid(P[i - 1], p), 'mid', id); } });
  }
}

// ---------------------------------------------------------------- 3D views
// A recess has no solid of its own (it is cut out of its slab), so 3D views find it by where it
// is and draw it as an outline.

/** The outline of an Edge Profile in 3D: its section at each corner and the lines along it, [{ pts, closed }]. */
export function edgeOutline3d(g: EdgeProfileGeo | null | undefined) {
  const out: { pts: number[][]; closed: boolean }[] = [];
  for (const sw of g?.sweeps || []) {
    for (const run of sw.pieces || []) {
      const rings = run.rings.map((r) => r[0]).filter((r) => (r?.length ?? 0) >= 3);
      if (!rings.length) continue;
      for (const r of rings) out.push({ pts: r, closed: true });
      for (let j = 0; j < rings[0].length; j++) {
        const pts = rings.map((r) => r[j]).filter(Boolean);
        if (run.closed && pts.length) pts.push(pts[0]);
        if (pts.length >= 2) out.push({ pts, closed: false });
      }
    }
  }
  return out;
}

/**
 * The recess (an Edge Profile whose type cuts) on slab slabId that point P (mm) lies in or on,
 * within tol mm, or null: what a click on a recess's faces in a 3D view picks.
 */
export function recessAt(doc: Doc, regen: Regen, slabId: string, P: PointLike, tol = 3): string | null {
  for (const h of regen.hostedOf ? regen.hostedOf(slabId) : doc.byCat('slabEdge')) {
    const e = doc.el(h.id);
    if (e?.cat !== 'slabEdge' || e.hostId !== slabId || !doc.type(e.typeId)?.cut) continue;
    const g: EdgeProfileGeo | null = regen.get(e.id);
    for (const sw of g?.sweeps || []) {
      for (const run of sw.pieces || []) {
        const R = run.rings.map((r) => r[0]);
        const n = R.length;
        for (let k = 0; k + 1 < n || (run.closed && k < n); k++) {
          const A = R[k], B = R[(k + 1) % n];
          if (!A || !B || A.length !== B.length) continue;
          const ca = centroid3(A), cb = centroid3(B);
          const ax = [cb[0] - ca[0], cb[1] - ca[1]];
          const L = Math.hypot(ax[0], ax[1]);
          if (L < 1e-6) continue;
          const u = [ax[0] / L, ax[1] / L], nrm = [-u[1], u[0]];
          const t = ((P[0] - ca[0]) * u[0] + (P[1] - ca[1]) * u[1]) / L;
          if (t < -tol / L || t > 1 + tol / L) continue;
          const tc = Math.max(0, Math.min(1, t));
          // the section where P is, in its own plane: across the edge and up
          const ring = A.map((a, j) => [a[0] + (B[j][0] - a[0]) * tc, a[1] + (B[j][1] - a[1]) * tc, a[2] + (B[j][2] - a[2]) * tc]);
          const c = [ca[0] + (cb[0] - ca[0]) * tc, ca[1] + (cb[1] - ca[1]) * tc, ca[2] + (cb[2] - ca[2]) * tc];
          const flat = ring.map((q) => [(q[0] - c[0]) * nrm[0] + (q[1] - c[1]) * nrm[1], q[2] - c[2]]);
          const p = [(P[0] - c[0]) * nrm[0] + (P[1] - c[1]) * nrm[1], P[2] - c[2]];
          if (G.pointInPoly(p, flat)) return e.id;
          let d = Infinity;
          for (let j = 0; j < flat.length; j++) d = Math.min(d, G.distToSeg(p, flat[j], flat[(j + 1) % flat.length]));
          if (d <= tol) return e.id;
        }
      }
    }
  }
  return null;
}

function centroid3(pts: number[][]) {
  const c = [0, 0, 0];
  for (const p of pts) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  return c.map((x) => x / pts.length);
}
