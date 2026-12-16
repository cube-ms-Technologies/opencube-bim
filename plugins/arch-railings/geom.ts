// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A railing's geometry: its path (sketched at a storey, or along the stair or ramp it is on) and
// what stands on it: round rails and square balusters, or rails and balusters swept from the
// type's profiles.
import * as G from '../../src/core/geom.js';
import { regenPaths } from '../../src/kernel/api.js';
import { sig } from '../../src/plugin/geometry.js';
import { railingProfiles } from '../profiles/profiles.js';
import { Part, box, beamBox, X, Y, Z } from '../../src/geometry/solids.js';
import { sweepPos, extrudeUp } from '../../src/geometry/sweep.js';
import type { BBox } from '../../src/core/geom.js';
import type { Regen } from '../../src/plugin-api/declared.js';
import type { PartData, Vec2, Vec3 } from '../../src/plugin/geometry.js';
import type { ElementRec } from '../../src/plugin/model.js';

/** An intermediate rail of a railing type: its name, its height above the path, its offset to the left, its profile. */
export interface RailDef { name?: string; h: number; off?: number; profile?: string }
/** A railing type's construction (a type of class 'railing'): its height, top rail, intermediate rails, balusters, glass and material. */
export type RailingType = {
  name?: string;
  height?: number;
  railDia?: number;
  balSpacing?: number;
  balSize?: number;
  glass?: boolean;
  mat?: string;
  topRailProfile?: string;
  balProfile?: string;
  rails?: RailDef[];
};
/** A section a rail or a baluster is swept from: a profile's (its id and name), or a square. */
export interface Section { id?: string; name?: string | null; outer: Vec2[]; holes: Vec2[][] }
/** What a railing type built on profiles is made of (railingProfiles in plugins/profiles): its top rail, its rails, its baluster, their sizes and spacing, its glass. */
export interface RailingProfiles {
  top: Section | null;
  topSize: number;
  rails: { name: string; h: number; off: number; shape: Section }[];
  bal: Section | null;
  balSize: number;
  balSpacing: number;
  glass: boolean;
}
/** A railing's geometry (railingGeo): its path along its foot, its height, its type, its bottom and top, and its profiles where its type is built on them. */
export interface RailingGeo { path: Vec3[]; height: number; t: RailingType; z0: number; z1: number; bbox: BBox; prof: RailingProfiles | null; sig: string }
// A segment of a railing's path (railingLayout): its ends, its length and direction in plan, and how much longer it is on its slope.
interface PathSeg { a: Vec3; b: Vec3; Lp: number; ax: number[]; k: number }

/** Balusters along one segment of a railing, at most: a segment that would take more has them further apart. */
export const MOST_BALUSTERS = 5000;

// The path of a railing: points [x, y, z] along its foot.
export function railingGeo(regen: Regen, rl: ElementRec): RailingGeo | null {
  const t: RailingType = regen.doc.type(rl.typeId) || {};
  const height = t.height || 1050;
  let path3: Vec3[] = [];
  if (rl.hostId) {
    // on a stair or a ramp: along it, where its class says (regen.path in src/kernel/api.js)
    const hg = regen.get(rl.hostId as string);
    const hostCat = regen.doc.el(rl.hostId as string)?.cat;
    const along = hostCat ? regenPaths.get(hostCat) : undefined;
    if (!hg || !along) return null;
    path3 = along(regen, hg, { side: rl.side as 'left' | 'right' });
  } else {
    const z = regen.elev(rl.levelId) + (rl.offset || 0);
    path3 = (rl.path || []).map((p: Vec2) => [p[0], p[1], z]);
  }
  if (path3.length < 2) return null;
  const g = { path: path3, height, t, z0: Math.min(...path3.map((p) => p[2])), z1: Math.max(...path3.map((p) => p[2])) + height } as RailingGeo;
  g.bbox = G.bbox(path3.map((p) => [p[0], p[1]]));
  // rails and balusters swept from the type's profiles (null: round rails, square balusters);
  // the signature carries the type's sizes and profile shapes so edits to them redraw
  g.prof = railingProfiles(regen.doc, t);
  g.sig = sig([path3, rl.typeId, height, t.railDia, t.balSpacing, t.balSize, !!t.glass, t.mat, g.prof]);
  return g;
}

export function railingParts(g: RailingGeo | null): PartData[] {
  if (!g) return [];
  if (g.prof) return profileRailingParts(g);
  const t = g.t || {};
  const rail = new Part(t.mat || 'm-steel');
  const parts = [rail];
  const H = g.height;
  const path = g.path;
  for (let i = 0; i + 1 < path.length; i++) {
    const p = path[i], q = path[i + 1];
    beamBox(rail, [p[0], p[1], p[2] + H], [q[0], q[1], q[2] + H], t.railDia || 50, t.railDia || 50);
  }
  const bsp = t.balSpacing ?? 0, sp = bsp > 0 ? Math.max(10, bsp) : 150, bs = t.balSize || 20; // (a spacing of 0 or less is the default's)
  let carry = 0;
  const glass = t.glass ? new Part('m-glass') : null;
  for (let i = 0; i + 1 < path.length; i++) {
    const p = path[i], q = path[i + 1];
    const L2 = G.dist(p, q);
    if (L2 < 1) continue;
    for (let s = carry, k = 0; s <= L2 && k < 5000; s += sp, k++) {
      const f = s / L2;
      const x = p[0] + (q[0] - p[0]) * f, y = p[1] + (q[1] - p[1]) * f, z = p[2] + (q[2] - p[2]) * f;
      box(null, [x, y, z + H / 2], X, Y, Z, bs / 2, bs / 2, H / 2, rail);
    }
    carry = (sp - ((L2 - carry) % sp)) % sp;
    if (glass) {
      const dz = 100;
      const quad = (pp: Vec3, qq: Vec3) => glass.quad([pp[0], pp[1], pp[2] + dz], [qq[0], qq[1], qq[2] + dz], [qq[0], qq[1], qq[2] + H - 80], [pp[0], pp[1], pp[2] + H - 80]);
      quad(p, q);
    }
  }
  if (glass) parts.push(glass);
  return parts;
}

// ---------------------------------------------------------------- railings built on profiles
const SQ = (s: number): Section => ({ outer: [[-s / 2, -s / 2], [s / 2, -s / 2], [s / 2, s / 2], [-s / 2, s / 2]], holes: [] });

// What a profile railing is made of (g from railingGeo with g.prof): rails swept along the
// path at their heights, balusters standing on the path up to the top rail (at every corner and
// evenly between, no further apart than the baluster spacing), glass panels per segment.
const NO_PROFILES: RailingProfiles = { top: null, topSize: 50, rails: [], bal: null, balSize: 20, balSpacing: 0, glass: false };
export function railingLayout(g: RailingGeo) {
  const pr = g.prof ?? NO_PROFILES, H = g.height, path = g.path;
  const top = pr.top || SQ(pr.topSize || 50);
  const topMinY = Math.min(...top.outer.map((p) => p[1]));
  const rails = [{ name: 'Top Rail', shape: top, path: path.map((p) => [p[0], p[1], p[2] + H]), off: [0, 0] }];
  for (const r of pr.rails || []) {
    if (!(r.h > 0) || !r.shape) continue;
    rails.push({ name: r.name || 'Rail', shape: r.shape, path: path.map((p) => [p[0], p[1], p[2] + r.h]), off: [r.off || 0, 0] });
  }
  // plan direction and slope of each segment
  const segs: (PathSeg | null)[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1];
    const Lp = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (Lp < 1) { segs.push(null); continue; }
    segs.push({ a, b, Lp, ax: [(b[0] - a[0]) / Lp, (b[1] - a[1]) / Lp], k: Math.hypot(Lp, b[2] - a[2]) / Lp });
  }
  const bal = pr.bal || SQ(pr.balSize || 20);
  const sp = pr.balSpacing > 0 ? Math.max(10, pr.balSpacing) : 1000; // (as a plain railing's, closer than 10 mm is 10 mm)
  const balusters: { p: number[]; ax: number[]; z0: number; z1: number }[] = [];
  const valid = segs.filter(Boolean) as PathSeg[];
  const topAt = (z: number, k: number) => z + H + topMinY * k;
  valid.forEach((s, i) => {
    const n = Math.min(MOST_BALUSTERS, Math.max(1, Math.ceil(s.Lp / sp - 1e-6))); // (more are spaced out further)
    for (let j = 0; j < n; j++) {
      const f = j / n;
      const p = [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f];
      const z = s.a[2] + (s.b[2] - s.a[2]) * f;
      const prev = j === 0 ? valid[i - 1] : null;
      const ax = prev ? G.norm(G.add(prev.ax, s.ax)) : s.ax;
      const k = prev ? Math.max(prev.k, s.k) : s.k;
      balusters.push({ p, ax: ax[0] || ax[1] ? ax : s.ax, z0: z, z1: topAt(z, k) - 1 });
    }
    if (i === valid.length - 1) balusters.push({ p: [s.b[0], s.b[1]], ax: s.ax, z0: s.b[2], z1: topAt(s.b[2], s.k) - 1 });
  });
  const panels = [];
  if (pr.glass) {
    for (const s of valid) {
      const top1 = H + topMinY * s.k - 20;
      if (top1 - 100 < 50) continue;
      panels.push({ shape: { outer: [[-6, 100], [6, 100], [6, top1], [-6, top1]], holes: [] }, path: [s.a, s.b] });
    }
  }
  return { rails, balusters: balusters.filter((b) => b.z1 - b.z0 > 1), bal, panels };
}

export function profileRailingParts(g: RailingGeo): PartData[] {
  const mat = g.t?.mat || 'm-steel';
  const L = railingLayout(g);
  const rail: PartData = { mat, pos: [] };
  for (const r of L.rails) rail.pos.push(...sweepPos(r.path, r.shape, { mode: 'normal', off: r.off }));
  const bal: PartData = { mat, pos: [] };
  for (const b of L.balusters) bal.pos.push(...extrudeUp(L.bal, b.p, b.ax, b.z0, b.z1));
  const out = [rail, bal];
  if (L.panels.length) {
    const glass: PartData = { mat: 'm-glass', pos: [] };
    for (const p of L.panels) glass.pos.push(...sweepPos(p.path, p.shape, { mode: 'vertical', joins: 'butt' }));
    out.push(glass);
  }
  return out.filter((p) => p.pos.length);
}
