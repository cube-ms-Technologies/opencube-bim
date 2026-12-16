// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How dimensions, spot heights, Slope Indicators and Coordinate Labels draw (registered with
// annotations.register, src/kernel/api.js). `kind` is 'plan', 'section', or 'plain' for 2D views,
// legends and sheets.
import * as G from '../../src/core/geom.js';
import { categories } from '../../src/kernel/api.js';
import { fmtElev, isImperial } from '../../src/core/units.js';
import { dimLayout, refPoint, fmtDim } from './layout.js';
import { viewRange } from '../../src/plugin/views.js';
import { constraints } from './constraints.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { Doc, ElementRecord, Regen, ViewRecord } from '../../src/plugin-api/declared.js';
import type { DimRef } from './layout.js';
import { hasPoint } from '../../src/plugin/model.js';

/** An item an annotation draws (src/views/display.js): what it draws (t), its element, and its kind's own fields. */
export interface AnnoItem { id: string; cat: string; t: string; [field: string]: unknown }

/** Where an annotation's items go. */
export type Push = (it: AnnoItem) => void;

/** Paper millimetres in the view's millimetres. */
export type Paper = (mm: number) => number;

/**
 * What an annotation's drawing is given besides the element (annotations.register in
 * src/kernel/api.js; src/views/display.js, sectionPasses.js and annoDraw.js give it).
 */
export interface AnnotationArgs {
  regen: Regen;
  view: ViewRecord;
  /** 'plan', 'section', or 'plain' for 2D views, legends and sheets. */
  kind: string;
  /** In a plan: the height it is cut at. */
  cut?: number;
  scale?: number;
  /** Something the pointer snaps to: a point of a kind ('end', 'mid', 'center'), of an element. */
  pt(p: PointLike, kind: string, id: string): void;
  /** A segment the pointer snaps to, of an element. */
  seg(a: PointLike, b: PointLike, id: string): void;
}

/** A surface under a point: its height and the element it is the top of (none for the ground). */
interface SurfaceHit { z: number; el: ElementRecord | null }

/** The fall of a surface at a point: downhill (a unit vector, none where it is level), the slope (rise over run), its height and its element. */
interface Fall { dir: Vec2 | null; slope: number; z: number; el: ElementRecord | null }

const BLACK = '#000000';

// ---------------------------------------------------------------- dimensions
// in a plan: witness lines from a gap off what is measured, EQ where the segments are equal
function planDim(doc: Doc, regen: Regen, el: ElementRecord, view: ViewRecord, push: Push, paper: Paper) {
  const L = dimLayout(doc, regen, el, view);
  const id = el.id;
  const ext = paper(1.5), gap = paper(1.5), tick = paper(1.5);
  const first = L.onLine[0], last = L.onLine[L.onLine.length - 1];
  push({ id, cat: 'dim', t: 'line', a: G.sub(first, G.mul(L.D, ext)), b: G.add(last, G.mul(L.D, ext)), stroke: BLACK, w: 'thin', z: 90, pick: 'edge' });
  L.onLine.forEach((q, i) => {
    const r = L.raw[i];
    const v = G.sub(q, r);
    const dl = G.len(v);
    const dirv = dl > 1e-6 ? G.mul(v, 1 / dl) : L.N;
    const start = dl > gap ? G.add(r, G.mul(dirv, gap)) : r;
    push({ id, cat: 'dim', t: 'line', a: start, b: G.add(q, G.mul(dirv, ext)), stroke: BLACK, w: 'thin', z: 90, pick: 'edge' });
    const td = G.norm(G.add(L.D, L.N));
    push({ id, cat: 'dim', t: 'line', a: G.sub(q, G.mul(td, tick / 2)), b: G.add(q, G.mul(td, tick / 2)), stroke: BLACK, w: 'medium', z: 90, pick: 'none' });
  });
  let ang = Math.atan2(L.D[1], L.D[0]);
  let up = L.N;
  if (ang > Math.PI / 2 + 1e-6 || ang <= -Math.PI / 2 + 1e-6) { ang += Math.PI; }
  if (G.dot(up, G.fromAngle(ang + Math.PI / 2)) < 0) up = G.mul(up, -1);
  // EQ only while the segments stay equal, and only where a plugin fills in ./constraints.js
  const eq = !!el.eq && !!constraints.equal?.(L.segs.map((s) => s.value));
  for (const s of L.segs) {
    const m = G.add(G.mid(s.a, s.b), G.mul(up, paper(1)));
    push({ id, cat: 'dim', t: 'text', p: m, text: eq ? 'EQ' : fmtDim(s.value), size: paper(2.2), rot: ang, align: 'center', base: 'bottom', color: BLACK, z: 91, pick: 'area', dimSeg: s });
  }
}

// in a section or elevation
function sectionDim(doc: Doc, regen: Regen, el: ElementRecord, view: ViewRecord, push: Push, paper: Paper) {
  const Ld = dimLayout(doc, regen, el, view);
  const tick = paper(1.5);
  const first = Ld.onLine[0], last = Ld.onLine[Ld.onLine.length - 1];
  push({ id: el.id, cat: 'dim', t: 'line', a: G.sub(first, G.mul(Ld.D, tick)), b: G.add(last, G.mul(Ld.D, tick)), stroke: BLACK, w: 'thin', z: 90, pick: 'edge' });
  Ld.onLine.forEach((q, i) => {
    push({ id: el.id, cat: 'dim', t: 'line', a: Ld.raw[i], b: q, stroke: BLACK, w: 'thin', z: 90, pick: 'edge' });
    const td = G.norm(G.add(Ld.D, Ld.N));
    push({ id: el.id, cat: 'dim', t: 'line', a: G.sub(q, G.mul(td, tick / 2)), b: G.add(q, G.mul(td, tick / 2)), stroke: BLACK, w: 'medium', z: 90, pick: 'none' });
  });
  let ang = Math.atan2(Ld.D[1], Ld.D[0]);
  if (ang > Math.PI / 2 + 1e-6 || ang <= -Math.PI * 0.5 + 1e-6) ang += Math.PI;
  const up = G.fromAngle(ang + Math.PI / 2);
  const eq = !!el.eq && !!constraints.equal?.(Ld.segs.map((s) => s.value)); // (as in a plan)
  for (const s of Ld.segs) push({ id: el.id, cat: 'dim', t: 'text', p: G.add(G.mid(s.a, s.b), G.mul(up, paper(1))), text: eq ? 'EQ' : fmtDim(s.value), size: paper(2.2), rot: ang, align: 'center', base: 'bottom', color: BLACK, z: 91, pick: 'area' });
}

// in a 2D view, a legend or a sheet: between points
function plainDim(doc: Doc, regen: Regen, el: ElementRecord, view: ViewRecord, push: Push, paper: Paper) {
  const L = dimLayout(doc, regen, el, view);
  const ext = paper(1.5), tick = paper(1.5);
  const first = L.onLine[0], last = L.onLine[L.onLine.length - 1];
  push({ id: el.id, cat: 'dim', t: 'line', a: G.sub(first, G.mul(L.D, ext)), b: G.add(last, G.mul(L.D, ext)), stroke: BLACK, w: 'thin', z: 90, pick: 'edge' });
  L.onLine.forEach((q, i) => {
    const r = L.raw[i];
    const v = G.sub(q, r);
    const dl = G.len(v);
    const dirv = dl > 1e-6 ? G.mul(v, 1 / dl) : L.N;
    push({ id: el.id, cat: 'dim', t: 'line', a: dl > paper(1.5) ? G.add(r, G.mul(dirv, paper(1.5))) : r, b: G.add(q, G.mul(dirv, ext)), stroke: BLACK, w: 'thin', z: 90, pick: 'edge' });
    const td = G.norm(G.add(L.D, L.N));
    push({ id: el.id, cat: 'dim', t: 'line', a: G.sub(q, G.mul(td, tick / 2)), b: G.add(q, G.mul(td, tick / 2)), stroke: BLACK, w: 'medium', z: 90, pick: 'none' });
  });
  let ang = Math.atan2(L.D[1], L.D[0]);
  if (ang > Math.PI / 2 + 1e-6 || ang <= -Math.PI * 0.5 + 1e-6) ang += Math.PI;
  const up = G.fromAngle(ang + Math.PI / 2);
  const eq = !!el.eq && !!constraints.equal?.(L.segs.map((s) => s.value)); // (as in a plan)
  for (const s of L.segs) push({ id: el.id, cat: 'dim', t: 'text', p: G.add(G.mid(s.a, s.b), G.mul(up, paper(1))), text: eq ? 'EQ' : fmtDim(s.value), size: paper(2.2), rot: ang, align: 'center', base: 'bottom', color: BLACK, z: 91, pick: 'area' });
}

export function drawDimension(doc: Doc, el: ElementRecord, push: Push, paper: Paper, { regen, view, kind }: AnnotationArgs) {
  (kind === 'plan' ? planDim : kind === 'section' ? sectionDim : plainDim)(doc, regen, el, view, push, paper);
}

/** What a dimension's drawing in a plan reads besides itself: where each of its references is. */
export const dimensionReads = (doc: Doc, el: ElementRecord, { regen, view }: AnnotationArgs) =>
  (Array.isArray(el.refs) ? el.refs : []).map((r: DimRef | null) => (r ? refPoint(doc, regen, r, view) : null));

// ---------------------------------------------------------------- spot heights
/** The elevation a spot height shows in a plan: the highest surface at p up to the plan's cut, else the storey's. */
export function spotElevation(doc: Doc, regen: Regen, p: PointLike, view: ViewRecord) {
  const R = viewRange(doc, view);
  let best = R.lv;
  let found = false;
  for (const el of doc.elements()) {
    const own = categories.get(el.cat)?.surfaceAt; // a class that says where its top is (categories.register in src/kernel/api.js)
    if (!own && el.cat !== 'floor' && el.cat !== 'roof' && el.cat !== 'footing') continue;
    const g = regen.get(el.id);
    if (!g) continue;
    let z: number | null = null;
    if (own) z = own(g, p);
    else if (el.cat === 'roof') { const b = g.bottomAt?.(p); if (b != null) z = b + g.T; }
    else if (g.shapes?.some((s: G.ShapeLike) => G.pointInShape(p, s))) z = g.topAt?.(p) ?? g.z1; // (a slab with a shape of its own: its top there)
    if (z != null && z <= R.cut + 1 && (!found || z > best)) { best = z; found = true; }
  }
  return best;
}

export function drawSpot(doc: Doc, el: ElementRecord, push: Push, paper: Paper, { regen, view, kind }: AnnotationArgs) {
  if (!hasPoint(el)) return;
  if (kind === 'plan') {
    const z = spotElevation(doc, regen, el.p, view);
    const txt = el.prefix ? `${el.prefix} ${fmtElev(z)}` : fmtElev(z);
    push({ id: el.id, cat: 'spot', t: 'spot', p: el.p, text: txt, size: paper(2.2), r: paper(1.5), z: 95, pick: 'area' });
  } else if (kind === 'section') {
    push({ id: el.id, cat: 'spot', t: 'spot', p: el.p, text: fmtElev(el.p[1]), size: paper(2.2), r: paper(1.5), z: 95, pick: 'area' });
  }
}

// ---------------------------------------------------------------- surfaces under a point (plans)
/** The highest slab, roof, ramp or terrain surface at p up to the plan's cut, as { z, el }. */
export function surfaceAt(doc: Doc, regen: Regen, p: PointLike, cutZ = Infinity): SurfaceHit | null {
  let best: SurfaceHit | null = null;
  for (const el of doc.elements()) {
    const own = categories.get(el.cat)?.surfaceAt; // a class that says where its top is (categories.register in src/kernel/api.js)
    if (!own && !['floor', 'roof', 'footing'].includes(el.cat)) continue;
    const g = regen.get(el.id);
    if (!g) continue;
    let z: number | null = null;
    if (own) z = own(g, p);
    else if (el.cat === 'roof') { const b = g.bottomAt?.(p); if (b != null) z = b + g.T; }
    else if (g.shapes?.some((s: G.ShapeLike) => G.pointInShape(p, s))) z = g.topAt?.(p) ?? g.z1;
    if (z != null && z <= cutZ + 1 && (!best || z > best.z)) best = { z, el };
  }
  if (!best && regen.groundZ) {
    const z = regen.groundZ(p[0], p[1]);
    if (z != null && Number.isFinite(z)) best = { z, el: null };
  }
  return best;
}

/** The fall at p: { dir (downhill unit vector), slope (rise over run), z } or null where nothing is under p. */
export function slopeAt(doc: Doc, regen: Regen, p: PointLike, cutZ = Infinity): Fall | null {
  const s0 = surfaceAt(doc, regen, p, cutZ);
  if (!s0) return null;
  const h = 50;
  const zAt = (q: PointLike) => {
    const s = surfaceAt(doc, regen, q, cutZ);
    return s && s.el === s0.el ? s.z : null;
  };
  const zx1 = zAt([p[0] + h, p[1]]), zx0 = zAt([p[0] - h, p[1]]);
  const zy1 = zAt([p[0], p[1] + h]), zy0 = zAt([p[0], p[1] - h]);
  const gx = zx1 != null && zx0 != null ? (zx1 - zx0) / (2 * h) : zx1 != null ? (zx1 - s0.z) / h : zx0 != null ? (s0.z - zx0) / h : 0;
  const gy = zy1 != null && zy0 != null ? (zy1 - zy0) / (2 * h) : zy1 != null ? (zy1 - s0.z) / h : zy0 != null ? (s0.z - zy0) / h : 0;
  const slope = Math.hypot(gx, gy);
  const dir: Vec2 | null = slope > 1e-6 ? [-gx / slope, -gy / slope] : null;
  return { dir, slope, z: s0.z, el: s0.el };
}

export function slopeText(slope: number, mode = 'ratio') {
  if (!(slope > 1e-5)) return 'Level';
  if (mode === 'percent') return `${(slope * 100).toFixed(1)}%`;
  if (mode === 'degrees') return `${((Math.atan(slope) * 180) / Math.PI).toFixed(1)}°`;
  const r = 1 / slope;
  return `1 : ${r >= 100 ? Math.round(r) : r.toFixed(1)}`;
}

/** A slope indicator: an arrow pointing down the slope with its fall written along it. */
export function drawSlope(doc: Doc, regen: Regen, el: ElementRecord, _view: ViewRecord, push: Push, paper: Paper, cutZ: number | undefined) {
  if (!hasPoint(el)) return;
  const s = slopeAt(doc, regen, el.p, cutZ);
  const id = el.id;
  const dir: PointLike = el.dir || s?.dir || [1, 0];
  const L = paper(el.len || 14);
  const a = G.sub(el.p, G.mul(dir, L / 2)), b = G.add(el.p, G.mul(dir, L / 2));
  push({ id, cat: 'slope', t: 'line', a, b, stroke: BLACK, w: 'thin', z: 95, pick: 'edge' });
  const hl = paper(2), hw = paper(0.8);
  const nrm = G.perp(dir);
  push({ id, cat: 'slope', t: 'poly', pts: [b, G.add(G.sub(b, G.mul(dir, hl)), G.mul(nrm, hw)), G.sub(G.sub(b, G.mul(dir, hl)), G.mul(nrm, hw))], fill: BLACK, z: 95, pick: 'none' });
  let ang = Math.atan2(dir[1], dir[0]);
  if (ang > Math.PI / 2 + 1e-6 || ang <= -Math.PI / 2 + 1e-6) ang += Math.PI;
  const up = G.fromAngle(ang + Math.PI / 2);
  const txt = s ? slopeText(el.slope ?? s.slope, el.mode) : 'No surface';
  push({ id, cat: 'slope', t: 'text', p: G.add(el.p, G.mul(up, paper(0.8))), text: txt, size: paper(2.2), rot: ang, align: 'center', base: 'bottom', color: BLACK, z: 95, pick: 'area' });
}

// ---------------------------------------------------------------- coordinate labels
/** Easting and northing of a plan point from the project's survey point (metres, or feet). */
export function coordValues(doc: Doc, p: PointLike) {
  const sv = doc.settings?.survey || {};
  const ang = ((sv.angle || 0) * Math.PI) / 180; // project north to grid north
  const q = G.rotate(p, ang);
  const e = q[0] + (sv.e || 0), n = q[1] + (sv.n || 0);
  if (isImperial()) return { e: `${(e / 304.8).toFixed(2)} ft`, n: `${(n / 304.8).toFixed(2)} ft` };
  return { e: (e / 1000).toFixed(3), n: (n / 1000).toFixed(3) };
}

/** A coordinate label: a leader from the point to a box with its northing and easting. */
export function drawCoord(doc: Doc, regen: Regen, el: ElementRecord, _view: ViewRecord, push: Push, paper: Paper, cutZ: number | undefined) {
  const id = el.id;
  if (!hasPoint(el)) return;
  const c = coordValues(doc, el.p);
  const lines = [`N ${c.n}`, `E ${c.e}`];
  if (el.elev) {
    const s = surfaceAt(doc, regen, el.p, cutZ);
    if (s) lines.push(`EL ${fmtElev(s.z)}`);
  }
  const off: PointLike = el.off || [paper(10), paper(8)];
  const q = G.add(el.p, off);
  const size = paper(2.2);
  const w = Math.max(...lines.map((l) => l.length)) * size * 0.62 + paper(2);
  const hh = lines.length * size * 1.35 + paper(1);
  const right = off[0] >= 0;
  const x0 = right ? q[0] : q[0] - w;
  push({ id, cat: 'coord', t: 'circle', c: el.p, r: paper(0.6), fill: BLACK, z: 95, pick: 'area' });
  push({ id, cat: 'coord', t: 'pl', pts: [el.p, q, [right ? q[0] + w : q[0] - w, q[1]]], stroke: BLACK, w: 'thin', z: 95, pick: 'edge' });
  lines.forEach((ln, i) => { push({ id, cat: 'coord', t: 'text', p: [x0 + paper(1), q[1] - paper(0.8) - i * size * 1.35], text: ln, size, align: 'left', base: 'top', color: BLACK, z: 95, pick: 'area' }); });
  void hh;
}

export function drawSlopeIndicator(doc: Doc, el: ElementRecord, push: Push, paper: Paper, { regen, view, kind, cut, pt }: AnnotationArgs) {
  if (kind !== 'plan') return;
  drawSlope(doc, regen, el, view, push, paper, cut);
  if (hasPoint(el)) pt(el.p, 'end', el.id);
}
export function drawCoordLabel(doc: Doc, el: ElementRecord, push: Push, paper: Paper, { regen, view, kind, cut }: AnnotationArgs) {
  if (kind === 'plan') drawCoord(doc, regen, el, view, push, paper, cut);
}
