// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Terrain: the existing-ground TIN from survey points, graded to the pads and road
// formations that sit on it, with contours, daylight lines and a solid body down to the
// type's thickness below the lowest point. Points are absolute [x, y, z] in mm.
import * as G from '../../src/core/geom.js';
import { buildTIN, tinZ, contours, grade, volumeBetween, tinSolid, MOST_SURVEY_POINTS } from '../../src/geometry/tin.js';

export { MOST_SURVEY_POINTS };
import { listed } from '../../src/plugin.js';
import { partFailed } from '../../src/plugin/geometry.js';
import { rl } from './catalog.js';
import type { BBox } from '../../src/core/geom.js';
import type { Contour, GradeRegion, PartData, Tin, Vec2, Vec3 } from '../../src/plugin/geometry.js';
import type { ElementRecord, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { PlanContext, ViewRange } from '../../src/plugin/views.js';

/** A terrain: an element of the class 'topo', its survey points absolute [x, y, z] (mm), and the outline it is kept within. */
export interface TopoRecord extends ElementRecord { points?: Vec3[]; noGrading?: boolean; surveyOffset?: Vec2 }
/** A region that grades a terrain (terrainRegions): the region, by the id of what makes it, and how it grades (src/geometry/tin.js). */
export interface TerrainRegion extends GradeRegion { id: string }
/** What grades terrains (terrainRegions.add): of(regen, hits) gives the regions, hits(bbox) saying whether a footprint touches the terrain. */
export interface TerrainRegions { order: number; of(regen: Regen, hits: (bbox: BBox | null | undefined) => boolean | null | undefined): TerrainRegion[] }
/** Earthworks between the existing and the graded ground: cut and fill (mm³) and the area compared (mm²). */
export interface Earthworks { cut: number; fill: number; area: number }
/** A terrain's geometry (topoGeo), in mm. */
export interface TopoGeo {
  /** The graded ground, and the ground as surveyed. */
  tin: Tin;
  existing: Tin;
  /** The ids of the regions that grade it. */
  regions: string[];
  /** Where the grading meets the existing ground, and the footprints it grades to. */
  daylight: Vec3[][];
  footprints: Vec2[][];
  contours: Contour[];
  interval: number;
  boundary: Vec2[];
  /** The bottom of its body, under the lowest point by its type's thickness. */
  base: number;
  z0: number;
  z1: number;
  mat: string;
  topMat: string;
  bbox: BBox;
  sig: string;
  /** The earthworks, once worked out (topoVolumes). */
  _vol?: Earthworks;
  /** Its 3D parts, once made (topoParts). */
  _parts?: PartData[];
}

const sig = (v: unknown) => JSON.stringify(v);
// every survey point counts in the signature (not only the first and the last), kept short as a hash
function pointsHash(points: readonly (readonly number[])[]) {
  let h = 2166136261;
  for (const p of points) for (const v of p) { h ^= Math.round(v * 10); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Existing ground (before grading). Roads that follow the terrain sample this one, so a
// road never depends on the grading it causes.
export const existingTIN = (regen: Regen, el: TopoRecord) => existingGround(regen, el).tin;
// (and why there is none, where its surface could not be made: the terrain's geometry says so, topoGeo)
function existingGround(regen: Regen, el: TopoRecord): { el: TopoRecord; tin: Tin | null; err?: unknown } {
  regen.ground ||= { existing: new Map() };
  const hit = regen.ground.existing.get(el.id);
  if (hit && hit.el === el) return hit;
  let tin: Tin | null = null, err: unknown;
  if ((el.points?.length ?? 0) >= 3) {
    try { tin = buildTIN(el.points, (el.boundary?.length ?? 0) >= 3 ? { boundary: el.boundary } : {}); } catch (e) { err = e; }
  }
  const kept = { el, tin, err };
  regen.ground.existing.set(el.id, kept);
  return kept;
}
/** The regen with the surfaces it keeps for terrains (existingGround). */
interface GroundRegen extends Regen { ground?: { existing: Map<string, { el: TopoRecord }> } }
/** Another project is open in the regen (docattach): the surfaces kept for terrains that are not its own go. */
export function forgetGround(regen: GroundRegen): void {
  const existing = regen.ground?.existing;
  if (!existing) return;
  for (const [id, kept] of existing) if (regen.doc.el(id) !== kept.el) existing.delete(id);
}

// What grades a terrain: terrainRegions.add({ order, of(regen, hits) -> [region] }). A region is
// { id, boundary3d, interior, cutSlope, fillSlope }; hits(bbox) says whether a footprint touches
// this terrain. Regions are applied lowest order first.
export const terrainRegions = listed<TerrainRegions>('civil.terrain.regions');
function regionsOn(regen: Regen, _el: TopoRecord, box: BBox) {
  const hits = (b: BBox | null | undefined) => b && !(b.maxX < box.minX || b.minX > box.maxX || b.maxY < box.minY || b.minY > box.maxY);
  return terrainRegions.all().sort((a, b) => a.order - b.order).flatMap((r) => r.of(regen, hits));
}

export function topoGeo(regen: Regen, el: TopoRecord): TopoGeo | null {
  const { tin: existing, err } = existingGround(regen, el);
  if (err) throw new Error(`its surface could not be made from its points (${err instanceof Error ? err.message : String(err)})`);
  if (!existing?.tris?.length) return null;
  if (existing._info?.widened) {
    partFailed('its boundary runs far past its survey points, or has far more corners than there are points, so it is laid out with points'
      + ` ${(existing._info.widened / 1000).toFixed(1)} m apart, wider than the survey's, and its levels beyond the survey are less exact`);
  }
  const doc = regen.doc;
  const t: Partial<TypeRecord> = doc.type(el.typeId) || {};
  const regions = el.noGrading ? [] : regionsOn(regen, el, existing.bbox);
  let tin = existing, daylight: Vec3[][] = [], footprints: Vec2[][] = [];
  if (regions.length) {
    try {
      const gr = grade(el.points, regions, { ground: existing });
      const graded = buildTIN(gr.points, { boundary: existing.boundary });
      if (graded?.tris?.length) { tin = graded; daylight = gr.daylight || []; footprints = gr.footprints || []; }
    } catch (err) { partFailed('its grading could not be worked out, so it is drawn ungraded', err); }
  }
  const interval = Math.max(50, t.contour || 500);
  const bb = tin.bbox;
  const base = Math.min(bb.minZ, existing.bbox.minZ) - (t.thk || 3000);
  const g = {
    tin, existing, regions: regions.map((r) => r.id), daylight, footprints,
    contours: contours(tin, interval, { majorEvery: t.majorEvery || 5 }),
    interval, boundary: tin.boundary, base, z0: base, z1: bb.maxZ,
    mat: t.mat || 'm-earth', topMat: t.topMat || 'm-grass',
  } as TopoGeo;
  g.bbox = { minX: bb.minX, minY: bb.minY, maxX: bb.maxX, maxY: bb.maxY };
  const P = el.points ?? [];
  g.sig = sig([P.length, pointsHash(P), el.boundary, regions.map((r) => [r.boundary3d.length, r.boundary3d[0]]), base, g.mat, g.topMat, bb.minZ, bb.maxZ]);
  return g;
}

// Earthworks between the existing and graded surfaces (mm³), computed on demand.
export function topoVolumes(g: TopoGeo | null | undefined, cell = 1000): Earthworks | null {
  if (!g) return null;
  if (g.tin === g.existing) return { cut: 0, fill: 0, area: 0 };
  g._vol ||= volumeBetween(g.existing, g.tin, cell);
  return g._vol;
}

// 3D: the surface in the top material, the sides and bottom in the body material.
export function topoParts(g: TopoGeo) {
  if (g._parts) return g._parts;
  const pos = tinSolid(g.tin, g.base);
  const top: number[] = [], body: number[] = [];
  const eps = 0.5;
  for (let i = 0; i < pos.length; i += 9) {
    const onBase = Math.abs(pos[i + 2] - g.base) < eps || Math.abs(pos[i + 5] - g.base) < eps || Math.abs(pos[i + 8] - g.base) < eps;
    const dst = onBase ? body : top;
    for (let k = 0; k < 9; k++) dst.push(pos[i + k]);
  }
  g._parts = [{ mat: g.topMat, pos: top }, { mat: g.mat, pos: body }].filter((p) => p.pos.length);
  return g._parts;
}

// Plan: boundary, contours (major ones heavier and labelled), daylight lines dashed. In site
// plans everything shows; in other plans only the ground between the view depth and the cut.
const MINOR = '#9b8467', MAJOR = '#6b5238', DAYLIGHT = '#2e7d32';
export function drawTopo(el: TopoRecord, g: TopoGeo, push: PlanContext['push'], pt: PlanContext['pt'], seg: PlanContext['seg'], paper: PlanContext['paper'], R: ViewRange, opts: { site?: boolean; halftone?: boolean } = {}) {
  const id = el.id;
  const site = opts.site;
  const lo = site ? -Infinity : R.depth ?? R.bottom ?? -Infinity;
  const hi = site ? Infinity : R.cut;
  const ht = opts.halftone;
  const loops = (Array.isArray(g.boundary?.[0]?.[0]) ? g.boundary : [g.boundary]) as Vec2[][];
  for (const b of loops) {
    if (!b || b.length < 3) continue;
    const b2 = b.map((p) => [p[0], p[1]]);
    push({ id, cat: 'topo', t: 'poly', pts: b2, stroke: ht ? '#a0a0a0' : '#505050', w: 'proj', z: 6, pick: 'edge' });
    for (let i = 0; i < b2.length; i++) seg(b2[i], b2[(i + 1) % b2.length], id);
  }
  const size = paper(1.8);
  for (const c of g.contours) {
    if (c.z < lo || c.z > hi) continue;
    const stroke = ht ? '#b8b8b8' : c.major ? MAJOR : MINOR;
    let longest: Vec2[] | null = null, best = 0;
    for (const line of c.lines) {
      if (line.length < 2) continue;
      push({ id, cat: 'topo', t: 'pl', pts: line, stroke, w: c.major ? 'thin' : 'fine', z: 7, pick: 'edge' });
      if (c.major) {
        let L = 0;
        for (let i = 1; i < line.length; i++) L += G.dist(line[i - 1], line[i]);
        if (L > best) { best = L; longest = line; }
      }
    }
    // label the longest piece of each major contour at its middle, reading uphill-ish
    if (longest && best > paper(30)) {
      let acc = 0, half = best / 2;
      for (let i = 1; i < longest.length; i++) {
        const a = longest[i - 1], b = longest[i], d = G.dist(a, b);
        if (acc + d >= half) {
          const p = G.add(a, G.mul(G.sub(b, a), (half - acc) / (d || 1)));
          let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
          if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
          push({ id, cat: 'topo', t: 'text', p, text: rl(c.z), size, rot: ang, align: 'center', base: 'middle', color: stroke, z: 88, pick: 'none' });
          break;
        }
        acc += d;
      }
    }
  }
  for (const d of g.daylight) {
    if (!d || d.length < 2) continue;
    const pts = d.map((p) => [p[0], p[1]]);
    push({ id, cat: 'topo', t: 'pl', pts, stroke: ht ? '#b8b8b8' : DAYLIGHT, w: 'fine', dash: 'dash', z: 8, pick: 'none' });
  }
  const P = el.points ?? [];
  if (site) for (const p of P.length <= 400 ? P : []) pt([p[0], p[1]], 'end', id);
}

// Survey points as small crosses, for the point editor and selected terrain.
export function topoPointMarks(el: TopoRecord) {
  return (el.points || []).map((p) => [p[0], p[1], p[2]]);
}

export { tinZ };

// Where the ground is (regen.ground): the graded surface of the terrain under a point, and the
// existing ground there.
export const ground = {
  at(regen: Regen, x: number, y: number) {
    for (const t of regen.doc.byCat('topo')) {
      const g: TopoGeo | null = regen.get(t.id);
      if (!g || x < g.bbox.minX || x > g.bbox.maxX || y < g.bbox.minY || y > g.bbox.maxY) continue;
      const z = tinZ(g.tin, x, y);
      if (z != null) return z;
    }
    return null;
  },
  existing(regen: Regen, x: number, y: number) {
    for (const t of regen.doc.byCat('topo')) {
      const tin = existingTIN(regen, t);
      if (!tin) continue;
      const z = tinZ(tin, x, y);
      if (z != null) return z;
    }
    return null;
  },
};
