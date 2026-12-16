// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Riser Numbers: an annotation tied to one stair in one plan or section view. The numbers come from
// the stair's geometry each time the view is drawn (stairGeo in plugins/arch-stairs/geom.js: runs of
// n risers, `tread` apart, rising R each), so they follow the stair; the annotation is deleted with
// it (deleteElements in src/model/ops.js).
//   { cat: 'riserNum', viewId, hostId (the stair), start (first number), reverse (count from the top),
//     size (paper mm), across ('left' | 'center' | 'right' of the run), along ('front' | 'middle' | 'back' of the tread) }
import * as G from '../../src/core/geom.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { Param } from '../../src/plugin/model.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';

/** A run of a stair's geometry (plugins/arch-stairs/geom.js): n risers from a to b along d (nrm across it), len long, starting at height zs. */
export interface StairRun { n: number; a: Vec2; b: Vec2; d: Vec2; nrm: Vec2; len: number; zs: number }

/** A stair's geometry as riser numbers read it: its runs, its width, its going (tread), its riser height (R) and its top. */
export interface StairGeo { runs: StairRun[]; width: number; tread: number; R: number; z1: number }

/** A plan's cut: its storey's elevation and its cut height. */
export interface PlanCut { lv: number; cut: number }

/** A riser's number and where it goes: i counted from the bottom, n written, at p (turned by rot in a plan). */
export interface RiserMark { i: number; n: number; p: Vec2; rot?: number }

export const ACROSS: [value: string, label: string][] = [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']];
export const ALONG: [value: string, label: string][] = [['front', 'Near the Nosing'], ['middle', 'Middle'], ['back', 'Near the Back']];
const ACROSS_K: { [across: string]: number } = { left: 0.55, center: 0, right: -0.55 };
const ALONG_K: { [along: string]: number } = { front: 0.25, middle: 0.5, back: 0.75 };

/** The number written on the riser with index i (0 = the bottom riser) of n. */
export function riserNumber(note: ElementRecord | null | undefined, i: number, n: number) {
  const start = Number.isFinite(Number(note?.start)) ? Math.round(Number(note?.start)) : 1;
  return note?.reverse ? start + (n - 1 - i) : start + i;
}

const upright = (a: number) => { let r = a; while (r > Math.PI / 2 + 1e-6) r -= Math.PI; while (r <= -Math.PI / 2 + 1e-6) r += Math.PI; return r; };

/**
 * Riser numbers of stair geometry `g` in a plan: [{ i, n, p, rot }], i counted from the bottom.
 * cut ({ lv, cut }: the plan's storey elevation and cut height) leaves out the risers above the cut,
 * as the plan does (none left out without it).
 */
export function planRiserMarks(note: ElementRecord | null | undefined, g: StairGeo | null | undefined, cut: PlanCut | null = null): RiserMark[] {
  if (!g?.runs?.length) return [];
  const N = g.runs.reduce((s, r) => s + r.n, 0);
  const hw = g.width / 2;
  const across = (ACROSS_K[note?.across as string] ?? 0) * hw;
  const along = (ALONG_K[note?.along as string] ?? 0.5) * g.tread;
  const arrives = !cut || Math.abs(g.z1 - cut.lv) < 1;
  const cz = cut?.cut ?? Infinity;
  const out: RiserMark[] = [];
  let gi = 0, cutDone = false;
  for (const r of g.runs) {
    const first = gi;
    gi += r.n;
    if (cutDone) continue;
    const uc = arrives ? Infinity : ((cz - r.zs) / g.R) * g.tread;
    const uMax = Math.min(r.len, Math.max(0, uc));
    if (!arrives && !(r.zs < cz)) continue;
    const rot = upright(Math.atan2(r.nrm[1], r.nrm[0]));
    for (let k = 0; k < r.n; k++) {
      const u = k * g.tread;
      if (u > uMax + 0.5) break;
      const p = G.add(G.add(r.a, G.mul(r.d, u + along)), G.mul(r.nrm, across));
      out.push({ i: first + k, n: riserNumber(note, first + k, N), p, rot });
    }
    if (!arrives && uc < r.len) cutDone = true;
  }
  return out;
}

/**
 * Riser numbers in a section or elevation (geo from sectionGeometry: a, d, look, L, depth): each
 * number sits on its tread, just above it, for runs that go along the view (runs seen end on are
 * left out). [{ i, n, p: [u, z] }]
 */
export function sectionRiserMarks(note: ElementRecord | null | undefined, g: StairGeo | null | undefined, geo: { a: PointLike; d: PointLike; look: PointLike; L: number; depth?: number } | null | undefined, scale = 100): RiserMark[] {
  if (!g?.runs?.length || !geo) return [];
  const N = g.runs.reduce((s, r) => s + r.n, 0);
  const hw = g.width / 2;
  const along = ALONG_K[note?.along as string] ?? 0.5;
  const lift = 0.8 * scale;
  const out: RiserMark[] = [];
  let gi = 0;
  for (const r of g.runs) {
    const first = gi;
    gi += r.n;
    const c = G.dot(r.d, geo.d);
    if (Math.abs(c) < 0.3) continue;
    const ws = [r.a, r.b].flatMap((q) => [-1, 1].map((s) => G.dot(G.sub(G.add(q, G.mul(r.nrm, s * hw)), geo.a), geo.look)));
    if (Math.max(...ws) < -1 || Math.min(...ws) > (geo.depth ?? Infinity) + 1) continue;
    for (let k = 0; k < r.n; k++) {
      const P = G.add(r.a, G.mul(r.d, k * g.tread));
      const u = G.dot(G.sub(P, geo.a), geo.d) + c * along * g.tread;
      if (u < -1 || u > geo.L + 1) continue;
      out.push({ i: first + k, n: riserNumber(note, first + k, N), p: [u, r.zs + (k + 1) * g.R + lift] });
    }
  }
  return out;
}

/** Properties of riser numbers. */
export const RISER_INSTANCE: Param[] = [
  { key: 'start', label: 'First Number', group: 'Numbering', kind: 'num', get: (e) => e.start ?? 1, set: (v) => (Number.isFinite(v) ? { start: Math.round(v) } : null) },
  { key: 'reverse', label: 'Count from the Top', group: 'Numbering', kind: 'bool', get: (e) => !!e.reverse, set: (v) => ({ reverse: v || undefined }) },
  { key: 'size', label: 'Text Size (paper mm)', group: 'Text', kind: 'num', get: (e) => e.size || 2, set: (v) => (v > 0.5 ? { size: v } : null) },
  { key: 'across', label: 'Across the Run', group: 'Position', kind: 'enum', options: () => ACROSS, get: (e) => e.across || 'center', set: (v) => ({ across: v }) },
  { key: 'along', label: 'Along the Tread', group: 'Position', kind: 'enum', options: () => ALONG, get: (e) => e.along || 'middle', set: (v) => ({ along: v }) },
];
