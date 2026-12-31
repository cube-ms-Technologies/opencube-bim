// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Snapping to the model in 3D views, as measuring tools in Revit and Navisworks do: near the
// pointer, a corner of an element (Endpoint), the middle of one of its edges (Midpoint), a key
// point such as a column's centre (Centre), the nearest point on an edge (On edge), and otherwise
// the face under the pointer (On face). Only what can be seen counts: a corner hidden behind
// another element, or outside the clipping box, is passed over.
//
// The edges are the ones the view draws (each element's feature edges, see scene3d.js), with
// pieces that continue one another along a straight line joined first, so a midpoint is the
// middle of the whole edge and not of a piece of its triangulation. Measure (src/tools/dim.js) uses it.
import * as THREE from 'three';
import { app } from '../ctx.js';
import { drawSnapGlyph } from './painter.js';
import type { PointLike } from '../core/geom.js';
import type { SnapSettings } from '../ctx.js';
import type { Camera, Hit, SceneObj } from './scene3d.js';
import { entryIn } from '../core/lists.js';

/** An edge of an element in 3D (mm). */
export interface Line3 { a: PointLike; b: PointLike; id?: string }

/** A snap in a 3D view: the point (P, mm), what it is (kind: 'end', 'mid', 'center', 'edge' or 'face'), the element and edge it is on, a face's normal. */
export interface Snap3 { P: PointLike; kind: string; id?: string | null; line?: Line3 | null; normal?: PointLike | null }
/** A snap near the pointer (snapCandidates): how far from it (d, px), and its rank (score: lowest first). */
export interface SnapCandidate extends Snap3 { d: number; score: number; line: Line3 | null }

/**
 * What modelSnap reads of a 3D view's controller (src/views/view3d.js): its camera (the last frame's:
 * none before the first) and clipping planes, its size (CSS px), a point (mm) to CSS px with its depth
 * (-1 to 1 in view), what is under a pixel (three's intersection: point in m, object, face), and its
 * key points (a column's centre).
 */
export interface SnapView3d {
  cam?: Camera;
  W: number;
  H: number;
  dpr?: number;
  clipPlanes(): THREE.Plane[];
  project(P: PointLike): PointLike;
  pick(sx: number, sy: number): Hit | null;
  snapPts3d?(): { p: PointLike; z: number; kind: string; id: string }[];
}

/** What each kind of snap is called on screen. */
export const SNAP_LABEL: { [kind: string]: string } = { end: 'Endpoint', mid: 'Midpoint', center: 'Centre', edge: 'On edge', face: 'On face' };
// a corner a little further from the pointer still beats a midpoint or a centre
const RANK: { [kind: string]: number } = { end: 0, center: 1, mid: 2 };
// which snap switch (app.snaps, the Snaps settings) turns each kind on or off
const SWITCH: { [kind: string]: string } = { end: 'end', mid: 'mid', center: 'center', edge: 'near' };
export const SNAP_PX = 10; // corners, middles and centres: how close the pointer must be (px)
export const EDGE_PX = 8; // edges

const sub = (a: PointLike, b: PointLike) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: PointLike, b: PointLike) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: PointLike) => Math.hypot(a[0], a[1], a[2]);
const vkey = (p: PointLike) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;

/**
 * Join segments [a, b] (3D points, mm) that meet end to end along one straight line into one line
 * each: [{ a, b }]. Pieces meet where they share a corner and run on in the same direction.
 */
export function mergeSegments(segs: PointLike[][], tol = 0.1): { a: PointLike; b: PointLike }[] {
  const S: { a: PointLike; b: PointLike; u: number[] }[] = [];
  for (const [a, b] of segs) {
    const d = sub(b, a), L = len(d);
    if (L > tol) S.push({ a, b, u: d.map((x) => x / L) });
  }
  const parent = S.map((_, i) => i);
  const find = (i: number) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  // at each corner, two pieces leaving it in opposite directions are one straight edge
  const at = new Map<string, { i: number; dir: PointLike }[]>();
  S.forEach((s, i) => {
    for (const [p, dir] of [[s.a, s.u], [s.b, s.u.map((x) => -x)]]) {
      const k = vkey(p);
      entryIn(at, k, () => []).push({ i, dir });
    }
  });
  for (const list of at.values()) {
    if (list.length < 2) continue;
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
      if (list[x].i !== list[y].i && dot(list[x].dir, list[y].dir) < -0.99999) parent[find(list[x].i)] = find(list[y].i);
    }
  }
  const groups = new Map<number, typeof S>();
  S.forEach((s, i) => { const r = find(i); entryIn(groups, r, () => []).push(s); });
  const out: { a: PointLike; b: PointLike }[] = [];
  for (const g of groups.values()) {
    const u = g[0].u, o = g[0].a;
    let lo = Infinity, hi = -Infinity, pa: PointLike | null = null, pb: PointLike | null = null;
    for (const s of g) for (const p of [s.a, s.b]) {
      const t = dot(sub(p, o), u);
      if (t < lo) { lo = t; pa = p; }
      if (t > hi) { hi = t; pb = p; }
    }
    if (pa && pb) out.push({ a: pa, b: pb });
  }
  return out;
}

/**
 * The snaps near screen point (sx, sy), best first. lines: [{ a, b, id }] (mm); points: key points
 * [{ P, kind, id }]; project(P) -> [x, y, z] (px, and depth from -1 to 1 in view); onLine(a, b) ->
 * the point of segment ab nearest the pointer's ray (mm), or null; allow(kind) -> is that kind on.
 * Each: { P, kind ('end' | 'mid' | 'center' | 'edge'), d (px from the pointer), id, line }.
 * Corners, middles and centres within SNAP_PX come before edges within EDGE_PX.
 */
export function snapCandidates({ lines = [], points = [], sx, sy, project, onLine, allow = () => true, tolPt = SNAP_PX, tolEdge = EDGE_PX }: {
  lines?: Line3[]; points?: { P: PointLike; kind: string; id?: string }[]; sx: number; sy: number; project: (P: PointLike) => PointLike;
  onLine?: ((a: PointLike, b: PointLike) => PointLike | null) | null; allow?: (kind: string) => boolean; tolPt?: number; tolEdge?: number;
}): SnapCandidate[] {
  const out: SnapCandidate[] = [];
  const inView = (S: PointLike) => S[2] >= -1 && S[2] <= 1;
  const consider = (P: PointLike, kind: string, id: string | undefined, line: Line3 | null) => {
    const S = project(P);
    if (!inView(S)) return;
    const d = Math.hypot(S[0] - sx, S[1] - sy);
    if (d <= tolPt) out.push({ P, kind, d, score: d + (RANK[kind] ?? 1), id, line });
  };
  for (const ln of lines) {
    if (allow('end')) { consider(ln.a, 'end', ln.id, ln); consider(ln.b, 'end', ln.id, ln); }
    if (allow('mid')) consider([(ln.a[0] + ln.b[0]) / 2, (ln.a[1] + ln.b[1]) / 2, (ln.a[2] + ln.b[2]) / 2], 'mid', ln.id, ln);
  }
  for (const q of points) if (allow(q.kind)) consider(q.P, q.kind, q.id, null);
  if (allow('edge') && onLine) {
    for (const ln of lines) {
      const A = project(ln.a), B = project(ln.b);
      if (!inView(A) || !inView(B)) continue;
      // quick test on screen before the exact point on the edge
      const ab = [B[0] - A[0], B[1] - A[1]], L2 = ab[0] * ab[0] + ab[1] * ab[1];
      const t = L2 > 1e-9 ? Math.max(0, Math.min(1, ((sx - A[0]) * ab[0] + (sy - A[1]) * ab[1]) / L2)) : 0;
      if (Math.hypot(A[0] + ab[0] * t - sx, A[1] + ab[1] * t - sy) > tolEdge + 2) continue;
      const P = onLine(ln.a, ln.b);
      if (!P) continue;
      const S = project(P);
      if (!inView(S)) continue;
      const d = Math.hypot(S[0] - sx, S[1] - sy);
      if (d <= tolEdge) out.push({ P, kind: 'edge', d, score: 100 + d, id: ln.id, line: ln });
    }
  }
  out.sort((x, y) => x.score - y.score);
  return out;
}

// ---------------------------------------------------------------- in a 3D view
const cache = new WeakMap<object, { a: PointLike; b: PointLike }[]>(); // edge geometry -> its lines
// where to look for elements near the pointer: on it, and round it at half and the full snap distance
const AROUND = [[0, 0], ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]),
  ...[0, 1, 2, 3].map((i) => [0.5 * Math.cos((i * Math.PI) / 2 + Math.PI / 4), 0.5 * Math.sin((i * Math.PI) / 2 + Math.PI / 4)])];

// The drawn edges of an element (one set for each of its parts), as lines in model millimetres.
// The buffers are in the scene's own coordinates (measured from its origin, a shared shape placed
// by a matrix): the lines are kept in those and put in the model through the edges' world matrix.
const _v = new THREE.Vector3();
function linesOf(o: SceneObj, id: string) {
  const out: Line3[] = [];
  for (const c of o.group.children) {
    if (!c.isLineSegments || !c.userData?.edge) continue;
    const geo = c.geometry;
    let lines = cache.get(geo);
    if (!lines) {
      const pos = geo.attributes.position;
      const segs: PointLike[][] = [];
      for (let i = 0; i + 1 < pos.count; i += 2) segs.push([[pos.getX(i), pos.getY(i), pos.getZ(i)], [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)]]);
      lines = mergeSegments(segs);
      cache.set(geo, lines);
    }
    c.updateWorldMatrix(true, false);
    const M = c.matrixWorld;
    const mm = (p: PointLike) => { _v.set(p[0], p[1], p[2]).applyMatrix4(M); return [_v.x * 1000, _v.y * 1000, _v.z * 1000]; };
    for (const l of lines) out.push({ a: mm(l.a), b: mm(l.b), id });
  }
  return out;
}

/** Can point P (mm) be seen in view v: not behind what the pointer's ray meets first, nor clipped away? */
export function seenIn(v: SnapView3d, P: PointLike, planes = v.clipPlanes()) {
  const W = new THREE.Vector3(P[0] / 1000, P[1] / 1000, P[2] / 1000);
  if (planes.length && !planes.every((pl) => pl.distanceToPoint(W) >= -1e-4)) return false;
  const S = v.project(P);
  const hit = v.pick(S[0], S[1]);
  if (!hit) return true;
  if (!v.cam) return true; // (modelSnap looks only in a view with a camera)
  const inv = v.cam.matrixWorldInverse;
  const depth = (q: THREE.Vector3) => -q.clone().applyMatrix4(inv).z;
  return depth(hit.point) >= depth(W) - 0.03; // 30 mm: a corner on the face the ray meets is seen
}

/**
 * The snap for screen point (sx, sy) in 3D view v: { P (mm), kind, id, line, normal } or null.
 * opts.ignoreIds: elements not to snap to. opts.reach: how many times further it reaches than for a pointer (a finger
 * covers what it points at).
 */
export function modelSnap(
  v: SnapView3d, sx: number, sy: number, opts: { ignoreIds?: ReadonlySet<string | null | undefined>; reach?: number } = {},
): Snap3 | null {
  if (!v.cam) return null;
  const reach = opts.reach ?? 1;
  const S = app.snaps || {};
  const ov = app.snapOverride;
  const on = S.enabled !== false && ov !== 'off';
  const allow = (k: string) => on && (ov ? ov === SWITCH[k] : S[SWITCH[k] as keyof SnapSettings] !== false);
  const planes = v.clipPlanes();
  let cands: SnapCandidate[] = [];
  if (on) {
    // the elements seen at the pointer and around it, within the snap distance
    const seen = new Set<string>();
    for (const [dx, dy] of AROUND) {
      const h = v.pick(sx + dx * SNAP_PX * reach, sy + dy * SNAP_PX * reach);
      const id = h?.object?.userData?.id;
      if (id && !opts.ignoreIds?.has(id)) seen.add(id);
    }
    const lines: Line3[] = [];
    for (const id of seen) {
      const o = app.scene3d.objs.get(id);
      if (!o?.group.visible || o.ghost || o.own) continue; // (not what a plugin builds: an imported PDF)
      for (const l of linesOf(o, id)) lines.push(l);
    }
    const points = (v.snapPts3d?.() || []).filter((q) => seen.has(q.id)).map((q) => ({ P: [q.p[0], q.p[1], q.z], kind: q.kind, id: q.id }));
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((sx / v.W) * 2 - 1, -(sy / v.H) * 2 + 1), v.cam);
    const onSeg = new THREE.Vector3();
    const onLine = (a: PointLike, b: PointLike) => {
      ray.ray.distanceSqToSegment(new THREE.Vector3(a[0] / 1000, a[1] / 1000, a[2] / 1000), new THREE.Vector3(b[0] / 1000, b[1] / 1000, b[2] / 1000), undefined, onSeg);
      return [onSeg.x * 1000, onSeg.y * 1000, onSeg.z * 1000];
    };
    cands = snapCandidates({ lines, points, sx, sy, project: (P) => v.project(P), onLine, allow, tolPt: SNAP_PX * reach, tolEdge: EDGE_PX * reach });
  }
  // the nearest that can be seen (a few tries: each is a ray through the model)
  for (const c of cands.slice(0, 12)) if (seenIn(v, c.P, planes)) return c;
  const hit = v.pick(sx, sy);
  if (!hit) return null;
  const id = hit.object?.userData?.id || null;
  if (opts.ignoreIds?.has(id)) return null;
  const n = hit.face?.normal;
  return { P: [hit.point.x * 1000, hit.point.y * 1000, hit.point.z * 1000], kind: 'face', id, normal: n ? [n.x, n.y, n.z] : null };
}

/**
 * Draw snap s (from modelSnap) over 3D view v, on a context set to CSS pixels: the edge it is on,
 * its marker (a square on a corner, a triangle on a midpoint, a circle on a centre, an hourglass
 * on an edge, a ring with the face's normal on a face) and its name beside the cursor.
 */
export function drawSnap3d(ctx: CanvasRenderingContext2D, v: Pick<SnapView3d, 'project' | 'dpr'>, s: Snap3 | null | undefined) {
  if (!s?.P) return;
  const H = v.project(s.P);
  if (H[2] < -1 || H[2] > 1) return;
  const blue = '#1f6fe5';
  ctx.save();
  ctx.setLineDash([]);
  if (s.line) {
    const A = v.project(s.line.a), B = v.project(s.line.b);
    if (A[2] >= -1 && A[2] <= 1 && B[2] >= -1 && B[2] <= 1) {
      ctx.strokeStyle = blue; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.75;
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  if (s.kind === 'face') {
    ctx.strokeStyle = blue; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(H[0], H[1], 5, 0, Math.PI * 2); ctx.stroke();
    if (s.normal) {
      const N = v.project([s.P[0] + s.normal[0] * 300, s.P[1] + s.normal[1] * 300, s.P[2] + s.normal[2] * 300]);
      const dx = N[0] - H[0], dy = N[1] - H[1], L = Math.hypot(dx, dy);
      if (L > 1) { ctx.beginPath(); ctx.moveTo(H[0], H[1]); ctx.lineTo(H[0] + (dx / L) * 14, H[1] + (dy / L) * 14); ctx.stroke(); }
    }
  } else {
    const dpr = v.dpr || 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawSnapGlyph(ctx, s.kind === 'edge' ? 'near' : s.kind, [H[0] * dpr, H[1] * dpr], dpr);
    ctx.restore();
  }
  const label = SNAP_LABEL[s.kind];
  if (label) {
    ctx.font = '600 11px "Source Sans 3", "Segoe UI", sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(label).width + 10, x = H[0] + 12, y = H[1] + 16;
    ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.strokeStyle = blue; ctx.lineWidth = 1;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y - 9, w, 18, 4); else ctx.rect(x, y - 9, w, 18);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0b4fd1'; ctx.fillText(label, x + 5, y + 0.5);
  }
  ctx.restore();
}
