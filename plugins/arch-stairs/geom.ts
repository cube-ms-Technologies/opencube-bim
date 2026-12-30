// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A stair's geometry: its flights and landings worked out from the runs drawn, the storeys it joins
// and its type's riser and tread; the 3D parts; the line a railing follows up one side.
import * as G from '../../src/core/geom.js';
import { sig, sweepPath, sweepTriangles } from '../../src/plugin/geometry.js';
import { Part, prism, sweep, box, d3, Z } from '../../src/geometry/solids.js';
import type { ElementRecord, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { BBox, PointLike, Vec2 } from '../../src/core/geom.js';
import type { Vec3 } from '../../src/plugin/geometry.js';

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

/** Which side a stair turns to on the landing between two flights: 1 left, -1 right, 0 where it runs straight on. */
function turnOf(r: StairRun, q: StairRun): number {
  const across = G.cross(r.d, q.d);
  if (Math.abs(across) > 0.1) return Math.sign(across);
  return G.dot(r.d, q.d) > 0 ? 0 : Math.sign(G.dot(G.sub(q.a, r.b), r.nrm)) || 1;
}

/**
 * The line in plan along one side (s: 1 left, -1 right) of the landing after flight i, `inset` in from its edge (out, where
 * negative), from the flight that arrives to the one that leaves: round the outside of a turn, straight on where the stair runs
 * straight on. Inside a turn it goes from one flight to the other, `onto` that far onto the landing.
 */
function landingWay(sg: StairGeo, i: number, s: number, inset: number, onto = 0): Vec2[] {
  const r = sg.runs[i], q = sg.runs[i + 1], v = s * (sg.width / 2 - inset), turn = turnOf(r, q);
  const from = G.add(r.b, G.mul(r.nrm, v)), to = G.add(q.a, G.mul(q.nrm, v)), land = sg.landings.find((l) => l.after === i);
  if (!turn || !land) return [from, to];
  if (turn !== s) return G.hullRoute(G.insetConvex(land.poly, inset), from, to, inset, s > 0 ? -1 : 1);
  if (!onto) return [from, to];
  if (Math.abs(G.cross(r.d, q.d)) <= 0.1) return [from, G.add(from, G.mul(r.d, onto)), G.sub(to, G.mul(q.d, onto)), to];
  const x = G.lineIntersect(from, r.d, to, q.d);
  return x && G.dot(G.sub(x, from), r.d) >= 0 && G.dot(G.sub(to, x), q.d) >= 0 ? [from, x, to] : [from, to];
}

// How far before a flight a line along a landing (landingWay) runs the flight's way, up to one tread: over it a rail or a stringer
// already goes with the flight, whose slope meets the landing's height one tread before its first riser.
function runIn(sg: StairGeo, way: Vec2[], q: StairRun): number {
  const to = way[way.length - 1], prev = way[way.length - 2], leg = G.dist(prev, to);
  return leg > 1 && G.dot(G.sub(to, prev), q.d) > leg * 0.99 ? Math.min(sg.tread, leg) : 0;
}

// The line a railing follows up a stair on one side: [x, y, z] along the noses of the flights, and along the edge of the landings
// (inside a turn, from one flight to the next) at their height.
export function stairRailPath(sg: StairGeo, side: string, inset = 50) {
  const s = side === 'right' ? -1 : 1;
  const path: number[][] = [];
  const put = (p: PointLike, z: number) => {
    const last = path[path.length - 1];
    if (!last || Math.hypot(last[0] - p[0], last[1] - p[1], last[2] - z) > 1) path.push([p[0], p[1], z]);
  };
  sg.runs.forEach((r, i) => {
    const off = G.mul(r.nrm, s * (sg.width / 2 - inset)), q = sg.runs[i + 1];
    if (!i) put(G.add(r.a, off), r.zs + sg.R);
    put(G.add(r.b, off), r.ze);
    if (!q) return;
    const way = landingWay(sg, i, s, inset, Math.min(sg.tread, sg.width / 2)), to = way[way.length - 1], back = runIn(sg, way, q);
    for (const p of way.slice(1, -1)) put(p, r.ze);
    if (back) put(G.sub(to, G.mul(q.d, back)), r.ze);
    if (back < sg.tread - 1) put(to, r.ze + sg.R);
  });
  return path;
}

/** The height of the tread or the landing under a point [x, y, z] over a stair; null beside it. */
export function stairFoot(sg: StairGeo, [x, y, z]: readonly number[]): number | null {
  const under = [...sg.landings.filter((l) => G.pointInPoly([x, y], l.poly)).map((l) => l.z)];
  for (const r of sg.runs) {
    const p = G.sub([x, y], r.a), u = G.dot(p, r.d);
    if (Math.abs(G.dot(p, r.nrm)) <= sg.width / 2 + 1 && u >= -1 && u <= r.len + 1) under.push(r.zs + Math.min(r.n, Math.floor((u + 1) / sg.tread) + 1) * sg.R);
  }
  const feet = under.filter((f) => f <= z + 1);
  return feet.length ? Math.max(...feet) : null;
}

// ---------------------------------------------------------------- the sides of a stair of steel
/** A stringer's plate: its thickness, its depth square to the flight, and how far its middle is over the line through the treads' backs. */
const PLATE = 12, DEEP = 250, OVER = 60;

// The stringers of flight i, one on each side, put into `body`: cut plumb at their ends and level on the floor, with those of the landing
// before the flight, which run on round its edge and meet the next flight's one tread before it.
function stringers(g: StairGeo, i: number, body: Part) {
  const r = g.runs[i], prev = g.runs[i - 1], slope = g.R / g.tread, half = (DEEP / 2) * Math.hypot(1, slope), v = g.width / 2 + PLATE / 2;
  const mid = (u: number) => r.zs + u * slope + OVER, low = (u: number) => Math.max(i ? -Infinity : r.zs, mid(u) - half);
  for (const s of [-1, 1]) {
    let back = 0;
    if (prev) {
      const way = landingWay(g, i - 1, s, -PLATE / 2), z = r.zs - g.R + OVER;
      if (turnOf(prev, r) !== s) { back = runIn(g, way, r); way.push(G.sub(way.pop() as Vec2, G.mul(r.d, back))); }
      const plate = { outer: [[-PLATE / 2, -half], [PLATE / 2, -half], [PLATE / 2, half], [-PLATE / 2, half]] };
      body.pos.push(...sweepTriangles(sweepPath(way.map((p) => [p[0], p[1], z]), plate, { mode: 'vertical' })));
    }
    if (r.len + back < 1) continue;
    const toe = i ? 0 : (half - OVER) / slope; // (where the first flight's underside leaves the floor)
    const ring = G.cleanPoly([[-back, low(-back)], ...(toe > 0 && toe < r.len ? [[toe, r.zs]] : []), [r.len, low(r.len)], [r.len, mid(r.len) + half],
      [-back, mid(-back) + half]], 0.01);
    const at = (u: number, z: number, w: number): Vec3 => [r.a[0] + r.d[0] * u + r.nrm[0] * w, r.a[1] + r.d[1] * u + r.nrm[1] * w, z];
    for (const c of sweep(null as unknown as string, ring, [], (u, z, k) => at(u, z, s * v + (k ? PLATE / 2 : -PLATE / 2))).pos) body.pos.push(c);
  }
}

/** The 3D parts of a stair; without the slabs of its landings (slabs: false), as an IFC file has them apart from the flights. */
export function stairParts(g: StairGeo | null | undefined, { slabs = true }: { slabs?: boolean } = {}): Part[] {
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
      stringers(g, ri, body);
      parts.push(tm);
    }
  }
  if (slabs) for (const l of g.landings) parts.push(prism(g.mat, G.ccw(l.poly), [], l.z - g.landingThk, l.z));
  return parts;
}
