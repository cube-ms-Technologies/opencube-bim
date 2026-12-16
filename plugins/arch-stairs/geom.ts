// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A stair's geometry: its flights and landings worked out from the runs drawn, the storeys it joins
// and its type's riser and tread; the 3D parts; the line a railing follows up one side.
import * as G from '../../src/core/geom.js';
import { sig } from '../../src/plugin/geometry.js';
import { Part, prism, sweep, box, beamBox, d3, Z } from '../../src/geometry/solids.js';
import type { ElementRecord, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { BBox, PointLike, Vec2 } from '../../src/core/geom.js';

// (a stair of more risers than this is a number from a file, not a stair: the count stops there)
export const MOST_RISERS = 2000;

/** A run as drawn: its start and end on the walking line. */
export interface RunDraft { a: PointLike; b: PointLike }
/** A flight: from its first riser (a) to its last tread (b), its direction and its normal, its risers, its length along the plan and the heights it climbs between. */
export interface StairRun { a: PointLike; b: PointLike; d: Vec2; nrm: Vec2; n: number; len: number; zs: number; ze: number }
/** A landing between two flights: its outline, its height, and the flight it follows. */
export interface StairLanding { poly: Vec2[]; z: number; after: number }
/** The geometry of a stair. */
export interface StairGeo {
  z0: number;
  z1: number;
  /** The risers it needs, and their height; the highest a riser may be (its type's). */
  N: number;
  R: number;
  maxRiser: number;
  tread: number;
  width: number;
  runs: StairRun[];
  landings: StairLanding[];
  /** The waist of a concrete stair (0: treads on stringers). */
  waist: number;
  landingThk: number;
  mat: string;
  treadMat: string | null;
  nosing: number;
  /** The risers its flights have (fewer than N while it is drawn). */
  actualRisers: number;
  bbox: BBox | null;
  sig: string;
}

export function stairGeo(regen: Regen, s: ElementRecord): StairGeo {
  const t: Partial<TypeRecord> = regen.doc.type(s.typeId) || {};
  const z0 = regen.elev(s.baseLevel) + (s.baseOffset || 0);
  const z1 = s.topLevel ? regen.elev(s.topLevel) + (s.topOffset || 0) : z0 + (s.height || 3000);
  const H = Math.max(z1 - z0, 100);
  // (a riser below 50 mm or a tread below 50 mm is no stair: a value typed in metres in a project in millimetres)
  const maxR = Math.max(50, t.maxRiser || 175), tread = Math.max(50, t.tread || 250);
  const N = Math.min(MOST_RISERS, Math.max(1, Math.ceil(H / maxR - 1e-6)) || 1);
  const R = H / N;
  const width = s.width || t.width || 1200;
  let remaining = N;
  let zs = z0;
  const runs: StairRun[] = [];
  const srcRuns = s.runs || [];
  srcRuns.forEach((r: RunDraft, i: number) => {
    if (remaining <= 0) return;
    const d = G.norm(G.sub(r.b, r.a));
    const L = G.dist(r.a, r.b);
    let n = Math.max(1, Math.round(L / tread) + 1);
    if (i === srcRuns.length - 1 && !s.partial) n = remaining; // last run takes what is left (not in previews)
    n = Math.min(n, remaining);
    const len = (n - 1) * tread;
    const a = r.a, b = G.add(r.a, G.mul(d, len));
    runs.push({ a, b, d, nrm: G.perp(d), n, len, zs, ze: zs + n * R });
    remaining -= n;
    zs += n * R;
  });
  const landings: StairLanding[] = [];
  for (let i = 0; i + 1 < runs.length; i++) {
    const r = runs[i], q = runs[i + 1];
    const hw = width / 2;
    const pts = [
      G.add(r.b, G.mul(r.nrm, hw)), G.add(r.b, G.mul(r.nrm, -hw)),
      G.add(q.a, G.mul(q.nrm, hw)), G.add(q.a, G.mul(q.nrm, -hw)),
    ];
    // Landing extends one run width beyond the last tread when runs turn.
    const ext = G.add(r.b, G.mul(r.d, width));
    const turn = Math.abs(G.cross(r.d, q.d)) > 0.1 || G.dot(r.d, q.d) < -0.5;
    if (turn) { pts.push(G.add(ext, G.mul(r.nrm, hw)), G.add(ext, G.mul(r.nrm, -hw))); }
    // A U (dog-leg) stair's half landing runs the full width across both flights, not only the first.
    if (G.dot(r.d, q.d) < -0.5) { const ext2 = G.add(q.a, G.mul(r.d, width)); pts.push(G.add(ext2, G.mul(q.nrm, hw)), G.add(ext2, G.mul(q.nrm, -hw))); }
    const hull = G.convexHull(pts);
    landings.push({ poly: hull, z: r.ze, after: i });
  }
  const all: Vec2[] = [];
  for (const r of runs) {
    const hw = width / 2;
    all.push(G.add(r.a, G.mul(r.nrm, hw)), G.add(r.a, G.mul(r.nrm, -hw)), G.add(r.b, G.mul(r.nrm, hw)), G.add(r.b, G.mul(r.nrm, -hw)));
  }
  for (const l of landings) for (const p of l.poly) all.push(p);
  const g = {
    z0, z1, N, R, maxRiser: maxR, tread, width, runs, landings, waist: t.waist ?? 150, landingThk: t.landingThk || 150, mat: t.mat || 'm-concrete',
    treadMat: t.treadMat || null, nosing: t.nosing || 0, actualRisers: runs.reduce((a, r) => a + r.n, 0),
  } as StairGeo;
  g.bbox = all.length ? G.bbox(all) : null;
  g.sig = sig([runs.map((r) => [r.a, r.b, r.n]), landings.map((l) => l.poly), z0, z1, width, g.waist, g.mat, t]); // (the type whole: landing thickness, nosing, materials)
  return g;
}

// The line a railing follows up a stair on one side: [x, y, z] along the flights, round the landings.
export function stairRailPath(sg: StairGeo, side: string, inset = 50) {
  const s = side === 'right' ? -1 : 1;
  const path: number[][] = [];
  for (let i = 0; i < sg.runs.length; i++) {
    const r = sg.runs[i];
    const off = G.mul(r.nrm, s * (sg.width / 2 - inset));
    const slope = sg.R / sg.tread;
    const p0 = G.add(r.a, off), p1 = G.add(r.b, off);
    path.push([p0[0], p0[1], r.zs + sg.R], [p1[0], p1[1], r.zs + sg.R + slope * r.len]);
    const land = sg.landings.find((l) => l.after === i);
    if (land) {
      const q = sg.runs[i + 1];
      const qoff = G.mul(q.nrm, s * (sg.width / 2 - inset));
      const q0 = G.add(q.a, qoff);
      for (const p of G.hullRoute(land.poly, p1, q0, inset)) path.push([p[0], p[1], land.z]);
    }
  }
  return path;
}

export function stairParts(g: StairGeo | null | undefined): Part[] {
  if (!g) return [];
  const body = new Part(g.mat);
  const parts = [body];
  const hw = g.width / 2;
  for (let ri = 0; ri < g.runs.length; ri++) {
    const r = g.runs[ri];
    const R = g.R, T = g.tread, n = r.n;
    const map = (u: number, z: number, v: number) => [r.a[0] + r.d[0] * u + r.nrm[0] * v, r.a[1] + r.d[1] * u + r.nrm[1] * v, z];
    if (g.waist > 0) {
      if (r.len < 1) continue;
      const theta = Math.atan2(R, T);
      const wv = g.waist / Math.cos(theta);
      const soffit = (u: number) => r.zs + (u * R) / T - wv;
      const first = ri === 0;
      const prof: number[][] = [];
      // Bottom: flat start on the floor for the first run, soffit otherwise.
      if (first) prof.push([0, r.zs], [Math.min((wv * T) / R, r.len - 3), r.zs]);
      else prof.push([0, soffit(0)]);
      // End face, final riser (2 mm wide top so the outline never folds back on itself).
      prof.push([r.len, soffit(r.len)], [r.len, r.zs + n * R], [r.len - 2, r.zs + n * R], [r.len - 2, r.zs + (n - 1) * R]);
      for (let k = n - 2; k >= 1; k--) prof.push([k * T, r.zs + (k + 1) * R], [k * T, r.zs + k * R]);
      prof.push([0, r.zs + R]);
      if (!first) prof.push([0, r.zs]);
      const ring = G.cleanPoly(prof, 0.01);
      for (const v of sweep(null as unknown as string, ring, [], (u, z, s) => map(u, z, s ? hw : -hw)).pos) body.pos.push(v);
    } else {
      const tm = new Part(g.treadMat || g.mat);
      for (let k = 0; k < n - 1; k++) {
        box(null, map(k * T + T / 2 - g.nosing / 2, r.zs + (k + 1) * R - 20, 0), d3(r.d), d3(r.nrm), Z, T / 2 + g.nosing / 2, hw, 20, tm);
      }
      for (const side of [-1, 1]) {
        const p = map(0, r.zs, side * (hw + 6)), q = map(r.len, r.zs + n * R - R, side * (hw + 6));
        beamBox(body, [p[0], p[1], p[2] + 60], [q[0], q[1], q[2] + 60], 12, 250);
      }
      parts.push(tm);
    }
  }
  for (const l of g.landings) parts.push(prism(g.mat, G.ccw(l.poly), [], l.z - g.landingThk, l.z));
  return parts;
}
