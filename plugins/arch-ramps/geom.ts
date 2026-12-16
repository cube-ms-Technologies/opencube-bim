// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Ramps: one or more straight runs sketched in plan from the base (storey + offset) up to the top
// (storey + offset, or a free height), rising evenly, so the slope is the rise over the length
// drawn. The type's Maximum Slope (1 : x) says how much run the rise needs and its Maximum Run
// Length how long one run may be before a landing. Flat landings join consecutive runs. Shape
// Thick is a sloped slab of the type's thickness (meeting the base where it starts); Solid fills
// down to the base.
import * as G from '../../src/core/geom.js';
import { sweep, prism } from '../../src/plugin/geometry.js';
import type { BBox, PointLike, Vec2 } from '../../src/core/geom.js';
import type { Part } from '../../src/geometry/solids.js';
import type { DisplayItem } from '../../src/plugin/model.js';
import type { Doc, ElementRecord, Regen, TypeRecord } from '../../src/plugin-api/declared.js';

/** A run as it is sketched: its start and end in plan (on its centreline). */
export interface RunEnds { a: PointLike; b: PointLike }
/** What a ramp's sketch needs (rampNeeds). */
export interface RampNeeds {
  /** Its rise (mm). */
  H: number;
  /** The x of its type's maximum slope 1 : x. */
  x: number;
  /** The run length the rise needs at that slope, what is drawn, and what remains. */
  need: number; placed: number; remaining: number;
  /** The longest a run may be before a landing (Infinity when the type says none). */
  maxRun: number;
  /** The heights of its base and its top. */
  z0: number; zTop: number;
}
/** What a ramp's geometry, its sketch and its parameters read of it: the ramp element, or the one a tool would make. */
export interface RampSpec { typeId?: string; baseLevel?: string; baseOffset?: number; topLevel?: string | null; topOffset?: number; height?: number; runs?: RunEnds[]; [field: string]: unknown }
/** A run of a ramp: its ends, direction and normal in plan, its length, the heights at its start and end, and its cross-section in (u along it, z). */
export interface RampRun { a: Vec2; b: Vec2; d: Vec2; nrm: Vec2; len: number; zs: number; ze: number; prof?: Vec2[] }
/** A landing: its outline, its height, the run it follows, whether the ramp turns on it and toward which side (+1 left, -1 right), its area and the height of its underside. */
export interface RampLanding { poly: Vec2[]; z: number; after: number; turn: boolean; toward: number; area: number; zb?: number }
/** A ramp's geometry. */
export interface RampGeo {
  ramp: true; z0: number; z1: number; zTop: number; H: number; x: number; need: number; slope: number; maxRun: number;
  len: number; total: number; width: number; w: number; runs: RampRun[]; landings: RampLanding[];
  thickness: number; T: number; shape: string; mat: string; area: number; volume: number;
  bbox?: BBox; sig?: string;
}
/** Where a ramp's plan puts its snap points and segments. */
interface Snaps { pt(p: PointLike, kind: string, id: string): unknown; seg(a: PointLike, b: PointLike, id: string): unknown }

const BLACK = '#000000';

// The x of the type's "1 : x" maximum slope.
export const rampX = (t: Partial<TypeRecord>) => { const x = t?.maxSlope ?? 0; return x > 0 ? x : 12; };

// "1 : 12" (or "1 : 12.5") for a rise-over-run slope.
export function slopeText(slope: number) {
  if (!(slope > 0)) return '';
  const x = 1 / slope;
  const r = Math.abs(x - Math.round(x)) < 0.05 ? Math.round(x) : Math.round(x * 10) / 10;
  return `1 : ${r}`;
}

// Rise, target length and what is drawn, for the tool and Properties. `runs` are {a, b}.
export function rampNeeds(doc: Doc, s: RampSpec, runs: RunEnds[] = s.runs || []): RampNeeds {
  const t: Partial<TypeRecord> = doc.type(s.typeId) || {};
  const z0 = doc.elev(s.baseLevel) + (s.baseOffset || 0);
  const zTop = s.topLevel ? doc.elev(s.topLevel) + (s.topOffset || 0) : z0 + (s.height ?? 600);
  const H = Math.max(zTop - z0, 1);
  const x = rampX(t);
  const need = H * x;
  const placed = runs.reduce((a, r) => a + G.dist(r.a, r.b), 0), mr = t.maxRun ?? 0;
  return { H, x, need, placed, remaining: Math.max(0, need - placed), maxRun: mr > 0 ? mr : Infinity, z0, zTop };
}

// Cross-section of a run in (u along the run, z): the walking surface on top, and below it the
// soffit (Thick: the slab's underside, never below the base) or the base (Solid). CCW.
function runProfile(r: RampRun, slope: number, z0: number, tv: number, solid: boolean) {
  const bot = (u: number) => (solid ? z0 : Math.max(z0, r.zs + slope * u - tv));
  const pts: Vec2[] = [[0, bot(0)]];
  if (!solid && slope > 0) {
    const uk = (z0 + tv - r.zs) / slope; // where the soffit leaves the base
    if (uk > 0.5 && uk < r.len - 0.5) pts.push([uk, z0]);
  }
  pts.push([r.len, bot(r.len)], [r.len, r.ze], [0, r.zs]);
  return G.cleanPoly(pts, 0.01);
}

export function rampGeo(regen: Regen, s: ElementRecord): RampGeo | null {
  const doc = regen.doc;
  const t: Partial<TypeRecord> = doc.type(s.typeId) || {};
  const src = (s.runs || []).filter((r: RunEnds) => r?.a && r?.b && G.dist(r.a, r.b) > 1);
  if (!src.length) return null;
  const nd = rampNeeds(doc, s, src);
  const { z0, H, x } = nd;
  const width = s.width || t.width || 1200;
  const hw = width / 2;
  const total = nd.placed;
  // a ramp still being drawn (the 3D preview) climbs at the type's slope as far as it goes;
  // a finished one spreads its rise over the runs it has
  const slope = s.partial ? Math.min(1 / x, H / total) : H / total;
  const runs: RampRun[] = [];
  let zs = z0;
  for (const r of src) {
    const d = G.norm(G.sub(r.b, r.a));
    const len = G.dist(r.a, r.b);
    const ze = zs + slope * len;
    runs.push({ a: r.a as Vec2, b: r.b as Vec2, d, nrm: G.perp(d), len, zs, ze });
    zs = ze;
  }
  const landings: RampLanding[] = [];
  for (let i = 0; i + 1 < runs.length; i++) {
    const r = runs[i], q = runs[i + 1];
    const pts = [G.add(r.b, G.mul(r.nrm, hw)), G.add(r.b, G.mul(r.nrm, -hw)), G.add(q.a, G.mul(q.nrm, hw)), G.add(q.a, G.mul(q.nrm, -hw))];
    // a turn gets a landing a run width deep beyond the end of the one run and before the start
    // of the next (a square corner for a quarter turn, the full width of both for a half turn)
    const turn = Math.abs(G.cross(r.d, q.d)) > 0.1 || G.dot(r.d, q.d) < -0.5;
    if (turn) {
      const e1 = G.add(r.b, G.mul(r.d, width)), e2 = G.sub(q.a, G.mul(q.d, width));
      pts.push(G.add(e1, G.mul(r.nrm, hw)), G.add(e1, G.mul(r.nrm, -hw)), G.add(e2, G.mul(q.nrm, hw)), G.add(e2, G.mul(q.nrm, -hw)));
    }
    const poly = G.convexHull(pts);
    const area = poly.length >= 3 ? Math.abs(G.polyArea(poly)) : 0;
    if (area < 1000) continue; // the next run carries straight on from this one: no landing
    // the side the ramp turns toward (+1 left, -1 right); the railing on the other side goes round
    const toward = Math.abs(G.cross(r.d, q.d)) > 0.1 ? Math.sign(G.cross(r.d, q.d)) : Math.sign(G.dot(G.sub(q.a, r.b), r.nrm)) || 1;
    landings.push({ poly, z: r.ze, after: i, turn, toward, area });
  }
  const tk = t.thickness ?? 0, T = tk > 0 ? tk : 150;
  const tv = T * Math.sqrt(1 + slope * slope); // vertical depth of a slab T thick on the slope
  const solid = t.shape === 'solid';
  let volume = 0, area = 0;
  for (const r of runs) {
    r.prof = runProfile(r, slope, z0, tv, solid);
    volume += Math.abs(G.polyArea(r.prof)) * width;
    area += r.len * width;
  }
  for (const l of landings) {
    l.zb = solid ? z0 : Math.max(z0, l.z - T);
    volume += l.area * (l.z - l.zb);
    area += l.area;
  }
  const all: Vec2[] = [];
  for (const r of runs) all.push(G.add(r.a, G.mul(r.nrm, hw)), G.add(r.a, G.mul(r.nrm, -hw)), G.add(r.b, G.mul(r.nrm, hw)), G.add(r.b, G.mul(r.nrm, -hw)));
  for (const l of landings) all.push(...l.poly);
  const z1 = runs[runs.length - 1].ze;
  const g: RampGeo = {
    ramp: true, z0, z1, zTop: nd.zTop, H, x, need: nd.need, slope, maxRun: nd.maxRun, len: total, total, width, w: width,
    runs, landings, thickness: T, T, shape: solid ? 'solid' : 'thick', mat: t.mat || 'm-concrete', area, volume,
  };
  g.bbox = G.bbox(all);
  g.sig = JSON.stringify([runs.map((r) => [r.a, r.b, r.zs, r.ze]), landings.map((l) => l.poly), z0, z1, width, T, g.shape, g.mat], (_k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v));
  return g;
}

// ---------------------------------------------------------------- solids
function runFrame(r: RampRun, hw: number) {
  return (u: number, z: number, s: number) => [r.a[0] + r.d[0] * u + r.nrm[0] * (s ? hw : -hw), r.a[1] + r.d[1] * u + r.nrm[1] * (s ? hw : -hw), z];
}

// The solid of run i (for IFC flights) and of a landing.
export function rampRunPart(g: RampGeo, i: number) {
  const r = g.runs[i], prof = r?.prof;
  if (!r || !prof || prof.length < 3) return null;
  return sweep(g.mat, G.ccw(prof), [], runFrame(r, g.width / 2));
}
export function rampLandingPart(g: RampGeo, l: RampLanding) {
  const zb = l.zb;
  if (zb === undefined || l.z - zb < 0.5) return null;
  return prism(g.mat, G.ccw(l.poly), [], zb, l.z);
}
export function rampParts(g: RampGeo | null | undefined) {
  if (!g) return [];
  return [...g.runs.map((_, i) => rampRunPart(g, i)), ...g.landings.map((l) => rampLandingPart(g, l))].filter((p) => p && !p.empty) as Part[];
}

// Elevation of the ramp's surface over plan point p (null when p is off the ramp).
export function rampZAt(g: RampGeo, p: PointLike) {
  for (const r of g.runs) {
    const u = G.dot(G.sub(p, r.a), r.d), v = G.dot(G.sub(p, r.a), r.nrm);
    if (u >= -0.5 && u <= r.len + 0.5 && Math.abs(v) <= g.width / 2 + 0.5) return r.zs + (r.ze - r.zs) * G.clamp(u / r.len, 0, 1);
  }
  for (const l of g.landings) if (G.pointInPoly(p, l.poly)) return l.z;
  return null;
}

// ---------------------------------------------------------------- railings
// Path [x, y, z] of a railing on one side of a ramp, inset from its edge and following the slope.
// Where the ramp turns, the outside railing goes round the landing (route(hull, a, b, inset) walks
// its edge) and the inside one cuts across; on a straight landing both carry straight on.
export function rampRailPath(g: RampGeo, side: string, route: (hull: Vec2[], a: Vec2, b: Vec2, inset: number) => Vec2[], inset = 50) {
  const s = side === 'right' ? -1 : 1;
  const out: number[][] = [];
  g.runs.forEach((r, i) => {
    const off = G.mul(r.nrm, s * (g.width / 2 - inset));
    const p0 = G.add(r.a, off), p1 = G.add(r.b, off);
    out.push([p0[0], p0[1], r.zs], [p1[0], p1[1], r.ze]);
    const land = g.landings.find((l) => l.after === i);
    const q = g.runs[i + 1];
    if (!land || !q || !land.turn || land.toward === s) return;
    const q0 = G.add(q.a, G.mul(q.nrm, s * (g.width * 0.5 - inset)));
    for (const p of route(insetConvex(land.poly, inset), p1, q0, inset).slice(1, -1)) out.push([p[0], p[1], land.z]);
  });
  return out;
}

// A convex polygon with every edge moved in by d.
function insetConvex(poly: Vec2[], d: number) {
  const P = G.ccw(poly);
  const n = P.length;
  const edges = P.map((a, i) => { const dir = G.norm(G.sub(P[(i + 1) % n], a)); return { p: G.add(a, G.mul(G.perp(dir), d)), dir }; });
  return P.map((p, i) => { const e0 = edges[(i - 1 + n) % n], e1 = edges[i]; return G.lineIntersect(e0.p, e0.dir, e1.p, e1.dir) || p; });
}

// ---------------------------------------------------------------- plan
// Outline of the runs and landings up to the cut plane, a break line where the cut crosses a
// run, and the run arrow from the bottom with its UP text (DN, from the top, in the plan of the
// level the ramp arrives at, where the whole ramp shows).
export function planRamp(el: ElementRecord, g: RampGeo, R: { lv: number; cut: number }, push: (item: DisplayItem) => unknown, paper: (mm: number) => number, snap: Snaps | null = null) {
  const id = el.id, cat = 'ramp';
  const hw = g.width / 2;
  const arrives = Math.abs(g.z1 - R.lv) < 1 && g.z0 < R.lv - 1;
  const line = (a: Vec2, b: Vec2) => push({ id, cat, t: 'line', a, b, stroke: BLACK, w: 'proj', z: 43, pick: 'edge' });
  const walk: Vec2[] = [];
  let cut: { at: (u: number, v: number) => Vec2; u: number } | null = null;
  for (let i = 0; i < g.runs.length; i++) {
    const r = g.runs[i];
    if (!arrives && r.zs >= R.cut - 0.5) break;
    const at = (u: number, v: number) => G.add(G.add(r.a, G.mul(r.d, u)), G.mul(r.nrm, v));
    const uc = arrives || r.ze <= R.cut || !(g.slope > 0) ? r.len : (R.cut - r.zs) / g.slope;
    const u1 = G.clamp(uc, 0, r.len);
    push({ id, cat, t: 'poly', pts: [at(0, -hw), at(u1, -hw), at(u1, hw), at(0, hw)], z: 42, pick: 'area' });
    line(at(0, -hw), at(u1, -hw));
    line(at(0, hw), at(u1, hw));
    line(at(0, -hw), at(0, hw));
    const whole = u1 >= r.len - 0.5;
    if (whole) line(at(r.len, -hw), at(r.len, hw));
    if (snap) {
      for (const p of [at(0, -hw), at(0, hw), ...(whole ? [at(r.len, -hw), at(r.len, hw)] : [])]) snap.pt(p, 'end', id);
      snap.seg(at(0, -hw), at(u1, -hw), id); snap.seg(at(0, hw), at(u1, hw), id);
      snap.pt(r.a, 'mid', id);
    }
    walk.push(at(0, 0), at(u1, 0));
    if (!whole) { cut = { at, u: u1 }; break; }
    const land = g.landings.find((l) => l.after === i);
    if (!land) continue;
    push({ id, cat, t: 'poly', pts: land.poly, z: 42, pick: 'area' });
    push({ id, cat, t: 'pl', pts: land.poly, closed: true, stroke: BLACK, w: 'proj', z: 43, pick: 'edge' });
    if (snap) for (const p of land.poly) snap.pt(p, 'end', id);
    // the arrow turns where the run lines meet on a turning landing
    const q = g.runs[i + 1];
    const X = land.turn && q ? G.lineLine(r.a, r.b, q.a, q.b) : null;
    if (X && G.pointInPoly(X, land.poly)) walk.push(X);
  }
  if (cut) {
    const k = Math.min(paper(1.5), Math.max(hw * 0.4, 50));
    const { at, u } = cut;
    push({ id, cat, t: 'pl', pts: [at(u - k, -hw - 50), at(u - 0.25 * k, -hw * 0.15), at(u + k * 0.25, hw * 0.15), at(u + k, hw + 50)], stroke: BLACK, w: 'proj', z: 44, pick: 'none' });
  }
  let pts = walk.filter((p, i) => { return i === 0 || G.dist(p, walk[i - 1]) > 1; });
  if (pts.length < 2) return;
  if (arrives) pts = pts.reverse();
  push({ id, cat, t: 'pl', pts, stroke: BLACK, w: 'thin', z: 44, pick: 'none' });
  const end = pts[pts.length - 1], prev = pts[pts.length - 2];
  const dir = G.norm(G.sub(end, prev));
  const ah = paper(2.5);
  const p1 = G.add(G.sub(end, G.mul(dir, ah)), G.mul(G.perp(dir), ah * 0.4));
  const p2 = G.sub(G.sub(end, G.mul(dir, ah)), G.mul(G.perp(dir), ah * 0.4));
  push({ id, cat, t: 'poly', pts: [end, p1, p2], fill: BLACK, z: 44, pick: 'none' });
  const label = arrives ? el.textDown ?? 'DN' : el.textUp ?? 'UP';
  if (label) push({ id, cat, t: 'text', p: pts[0], text: label, size: paper(2.2), align: 'center', base: 'top', color: BLACK, z: 44, pick: 'none' });
}
