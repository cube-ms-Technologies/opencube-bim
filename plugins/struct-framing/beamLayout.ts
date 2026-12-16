// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Beam Layouts: a set of parallel beams laid out inside a boundary by a spacing rule. The layout is
// an element of its own (cat 'beamLayout') that owns real beams (it is each beam's hostId;
// layoutIdx is the beam's place in the layout). Whenever the layout changes its beams are laid out
// again in the same undoable step, keeping their ids. Removing a layout keeps or deletes its beams;
// deleting it deletes them.
//
//   { cat: 'beamLayout', levelId, offset, boundary: [[x, y]...], holes, dirEdge,
//     rule: 'fixed' | 'number' | 'max' | 'clear', spacing, count, just: 'start' | 'center' | 'end' | 'edge',
//     beamType, usage, slope (radians), slopeEdge, name, mark, comments }
//
// Beams run parallel to the direction edge (boundary edge dirEdge). Across them, measured square to
// that edge from it into the boundary (0 .. W):
//   fixed  - one every `spacing` (centre to centre);
//   clear  - `spacing` clear between the beams' faces (and from the start to the first face): one
//            every spacing plus the beam type's width;
//   number - `count` beams, evenly spaced;
//   max    - the fewest evenly spaced beams with no gap over `spacing`.
// Fixed and clear spacing run from the start of the layout across, from its end, centred in it, or
// from the direction edge itself both ways (where the boundary reaches past the edge) by `just`.
// Each layout keeps these as its own properties: changing one lays its beams out again.
// Beam tops are at the storey plus `offset`; a `slope` raises them going away from the slope edge
// (the direction edge unless slopeEdge names another), so a layout can follow a pitched roof.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { sig } from '../../src/plugin/geometry.js';
import { E, T, label, psetName } from '../../src/plugin/io.js';
import type { BBox, PointLike, Vec2 } from '../../src/core/geom.js';
import type { Choice, DisplayItem, DraftOf, Param, ParamCtx, PtMap, XfOpts } from '../../src/plugin/model.js';
import type { Doc, ElementRecord, Regen, Transaction, TypeRecord, ViewRecord } from '../../src/plugin-api/declared.js';
import type { IfcProduct, IfcWriter } from './ifc.js';

/** A layout's direction frame: o the start of the direction edge, d along it, nrm into the boundary, w0..w1 across; edge its index. */
export interface LayoutFrame { o: Vec2; d: Vec2; nrm: Vec2; w0: number; w1: number; edge: number }
/** A layout's geometry: its height, extent and frame. */
export interface LayoutGeo { z0: number; z1: number; bbox: BBox; frame: LayoutFrame | null; sig: string }
/** A beam axis a layout makes, in plan, and its offset across the layout. */
export interface LayoutLine { a: Vec2; b: Vec2; w: number }
/** What a new layout is made from (newLayout fills in the rest). */
export interface LayoutProps {
  levelId: string; offset?: number; boundary: PointLike[]; holes?: PointLike[][]; dirEdge?: number;
  rule?: string; spacing?: number; count?: number; just?: string; beamType?: string; usage?: string;
  slope?: number; slopeEdge?: number; name?: string; mark?: string;
}
/** What exportBeamLayoutsIfc uses of the IFC export (./ifc.js), with the IFC values it writes. */
type IfcLayoutWriter = Pick<IfcWriter, 'S' | 'gid' | 'pgid' | 'oh' | 'count' | 'pset' | 'storeyOf' | 'placeIn' | 'productOf' | 'elements' | 'doc'> & { E: typeof E; T: typeof T; label: typeof label };

export const SPACING_RULES: [value: string, label: string][] = [['fixed', 'Spacing'], ['number', 'Number of Beams'], ['max', 'Spacing at Most'], ['clear', 'Clear Spacing']];
export const JUSTIFICATIONS: [value: string, label: string][] = [['start', 'Start'], ['center', 'Centre'], ['end', 'End'], ['edge', 'Direction Edge']];
/** Rules that take a justification (the others spread their beams evenly). */
export const justified = (rule: string | undefined) => (rule || 'fixed') === 'fixed' || rule === 'clear';
export const LAYOUT_USAGES: [value: string, label: string][] = [['joist', 'Joist'], ['girder', 'Girder'], ['purlin', 'Purlin'], ['other', 'Other']];
const MAX_BEAMS = 500;
const MIN_BEAM = 50; // mm: shorter pieces are left out

/**
 * What else a mirror changes on a layout (ops.transform): its outline is reversed (src/model/ops.js), and it keeps
 * its direction (and slope) edge on the reversed outline.
 */
export function layoutXf(el: ElementRecord, _map: PtMap, opts: XfOpts = {}) {
  if (opts.mirror == null || !el.boundary) return {};
  const n = el.boundary.length;
  return { dirEdge: (n - 2 - (el.dirEdge || 0) + 2 * n) % n, ...(el.slopeEdge != null ? { slopeEdge: (n - 2 - el.slopeEdge + 2 * n) % n } : {}) };
}

/** The direction frame of a layout: o (start of the direction edge), d along it, nrm into the boundary, w0..w1 across. */
export function layoutFrame(el: ElementRecord, edge: number = el.dirEdge || 0): LayoutFrame | null {
  const pts: Vec2[] = el.boundary || [];
  const n = pts.length;
  if (n < 3) return null;
  const i = ((edge % n) + n) % n;
  const a = pts[i], b = pts[(i + 1) % n];
  if (G.dist(a, b) < 1) return null;
  const d = G.norm(G.sub(b, a));
  let nrm = G.perp(d);
  // into the boundary: most of the outline lies on that side of the edge
  const ws = pts.map((p) => G.dot(G.sub(p, a), nrm));
  if (Math.abs(Math.min(...ws)) > Math.abs(Math.max(...ws))) nrm = G.mul(nrm, -1);
  const w = pts.map((p) => G.dot(G.sub(p, a), nrm));
  return { o: a, d, nrm, w0: Math.min(...w), w1: Math.max(...w), edge: i };
}

/** A beam type's width across (mm): its flange, or its breadth. */
export function beamTypeWidth(t: TypeRecord | null | undefined) {
  const w = t && ['I', 'C', 'L'].includes(t.shape as string) ? t.bf : t?.shape === 'round' ? t.d : t?.b;
  return Number(w) > 0 ? Number(w) : 230;
}

/**
 * Offsets across the layout (from the direction edge) at which beams run. `width` is the beams'
 * width (Clear Spacing measures between their faces).
 */
export function layoutOffsets(el: ElementRecord, F: LayoutFrame | null = layoutFrame(el), width = 0): number[] {
  if (!F) return [];
  const W = F.w1 - F.w0;
  if (!(W > 1)) return [];
  const rule = el.rule || 'fixed';
  const s = Math.max(1, el.spacing || 1500);
  const out: number[] = [];
  const eps = 0.5;
  if (rule === 'number') {
    const n = Math.min(MAX_BEAMS, Math.max(1, Math.round(el.count || 1)));
    for (let k = 1; k <= n; k++) out.push(F.w0 + (W * k) / (n + 1));
    return out;
  }
  if (rule === 'max') {
    const n = Math.min(MAX_BEAMS, Math.max(0, Math.ceil(W / s - 1e-9) - 1));
    for (let k = 1; k <= n; k++) out.push(F.w0 + (W * k) / (n + 1));
    return out;
  }
  // fixed distance (centre to centre), or clear spacing (face to face: the pitch takes the width)
  const b = rule === 'clear' ? Math.max(0, Number(width) || 0) : 0;
  const pitch = s + b;
  const first = s + b / 2; // the first beam's centre from where the spacing starts
  const just = el.just || 'start';
  if (just === 'edge') {
    // from the direction edge itself (offset 0), both ways where the boundary reaches past it
    for (const dir of [1, -1]) {
      for (let k = 0; k < MAX_BEAMS && out.length < MAX_BEAMS; k++) {
        const w = dir * (first + k * pitch);
        if (dir > 0 ? w + b / 2 >= F.w1 - eps : w - b / 2 <= F.w0 + eps) break; // past the boundary's far side
        out.push(w);
      }
    }
    return out.sort((x, y) => x - y);
  }
  // as many as fit with the beam inside the boundary, spaced from the start
  const n = Math.min(MAX_BEAMS, Math.max(0, Math.ceil((W - eps - first - b / 2) / pitch - 1e-9)));
  if (just === 'end') for (let k = 0; k < n; k++) out.push(F.w1 - first - pitch * k);
  else if (just === 'center') { const c0 = F.w0 + (W - (n - 1) * pitch) / 2; for (let k = 0; k < n; k++) out.push(c0 + pitch * k); }
  else for (let k = 0; k < n; k++) out.push(F.w0 + first + pitch * k);
  return out.sort((x, y) => x - y);
}

// Where the line across at offset w is inside the boundary (with its holes): [t0, t1] pairs along d.
function spansAt(el: ElementRecord, F: LayoutFrame, w: number): [number, number][] {
  const rings = [el.boundary, ...(el.holes || [])].filter((r): r is Vec2[] => (r?.length ?? 0) >= 3);
  const ts: number[] = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 1) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      const wp = G.dot(G.sub(p, F.o), F.nrm), wq = G.dot(G.sub(q, F.o), F.nrm);
      if ((wp < w) === (wq < w)) continue; // half-open: a vertex on the line counts once
      const k = (w - wp) / (wq - wp);
      const X = G.lerp(p, q, k);
      ts.push(G.dot(G.sub(X, F.o), F.d));
    }
  }
  ts.sort((x, y) => x - y);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1] - ts[i] >= MIN_BEAM) out.push([ts[i], ts[i + 1]]);
  return out;
}

/** A layout's geometry: its height, extent and frame. It draws nothing in 3D: its beams do. */
export function layoutGeo(regen: Regen, el: ElementRecord): LayoutGeo | null {
  const B = el.boundary;
  if (!B || B.length < 3) return null;
  const z = regen.elev(el.levelId) + (el.offset || 0);
  return { z0: z, z1: z, bbox: G.bbox(B), frame: layoutFrame(el), sig: sig([el.boundary, z]) };
}

/** The beam axes a layout makes, in plan: [{ a, b, w }], in order across the layout (`width`: the beams', for Clear Spacing). */
export function layoutLines(el: ElementRecord, width = 0): LayoutLine[] {
  const F = layoutFrame(el);
  if (!F) return [];
  const out: LayoutLine[] = [];
  for (const w of layoutOffsets(el, F, width)) {
    const base = G.add(F.o, G.mul(F.nrm, w));
    for (const [t0, t1] of spansAt(el, F, w)) out.push({ a: G.add(base, G.mul(F.d, t0)), b: G.add(base, G.mul(F.d, t1)), w });
    if (out.length >= MAX_BEAMS) break;
  }
  return out;
}

/** Height above the layout's storey at plan point p: its offset, raised by its slope. */
export function layoutHeight(el: ElementRecord, p: PointLike): number {
  const off = el.offset || 0;
  if (!el.slope) return off;
  const S = layoutFrame(el, el.slopeEdge ?? el.dirEdge ?? 0);
  if (!S) return off;
  return off + Math.tan(el.slope) * Math.max(0, G.dot(G.sub(p, S.o), S.nrm));
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const rp = (p: PointLike): Vec2 => [r1(p[0]), r1(p[1])];

/** The beam elements a layout makes now (plain objects, not added). */
export function layoutBeams(doc: Doc, el: ElementRecord): DraftOf<'elements'>[] {
  const typeId = doc.type(el.beamType)?.cat === 'beam' ? el.beamType : doc.defaultType('beam')?.id;
  return layoutLines(el, beamTypeWidth(doc.type(typeId))).map((l, k) => ({
    cat: 'beam', typeId, a: rp(l.a), b: rp(l.b), levelId: el.levelId,
    offA: r1(layoutHeight(el, l.a)), offB: r1(layoutHeight(el, l.b)),
    usage: el.usage || 'joist', hostId: el.id, layoutIdx: k,
  }));
}

/** The width of a layout's beams (its beam type's, else the default beam type's). */
export function layoutWidth(doc: Doc | null | undefined, el: ElementRecord) {
  const t = doc?.type(el.beamType)?.cat === 'beam' ? doc.type(el.beamType) : doc?.defaultType('beam');
  return beamTypeWidth(t);
}

/** The beams a layout owns now, in layout order. */
export const layoutMembers = (doc: Pick<Doc, 'byCat'>, id: string) => doc.byCat('beam').filter((b) => b.hostId === id).sort((x, y) => (x.layoutIdx ?? 0) - (y.layoutIdx ?? 0));

const KEYS = ['typeId', 'a', 'b', 'levelId', 'offA', 'offB', 'usage', 'layoutIdx'];
const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);

/**
 * Lay a layout's beams out again (inside a transaction): beams it already has are moved, new ones
 * added, those no longer needed deleted. Returns { added, changed, removed }.
 */
export function syncLayoutBeams(doc: Doc, id: string) {
  const el = doc.el(id);
  const res = { added: 0, changed: 0, removed: 0 };
  if (el?.cat !== 'beamLayout') return res;
  const want = layoutBeams(doc, el);
  const have = layoutMembers(doc, id);
  for (let k = 0; k < Math.max(want.length, have.length); k++) {
    const w = want[k], h = have[k];
    if (w && h) {
      const patch: { [key: string]: unknown } = {};
      for (const key of KEYS) if (!same(h[key], w[key])) patch[key] = w[key];
      if (Object.keys(patch).length) { doc.setEl(h.id, patch); res.changed++; }
    } else if (w) { doc.addEl(w); res.added++; } else { doc.delEl(h.id); res.removed++; }
  }
  return res;
}

/** New layout element from a sketch (plain object): defaults filled in. */
export function newLayout(doc: Doc, props: LayoutProps) {
  const n = doc.byCat('beamLayout').length + 1;
  return {
    cat: 'beamLayout', levelId: props.levelId, offset: props.offset ?? 0, boundary: props.boundary, holes: props.holes?.length ? props.holes : undefined,
    dirEdge: props.dirEdge || 0, rule: props.rule || 'fixed', spacing: props.spacing ?? 1500, count: props.count ?? 5, just: props.just || 'start',
    beamType: props.beamType || doc.defaultType('beam')?.id, usage: props.usage || 'joist', slope: props.slope || undefined, slopeEdge: props.slopeEdge ?? undefined,
    name: props.name || `Beam Layout ${n}`, mark: props.mark || '',
  };
}

/** Add a layout and its beams (inside a transaction); returns the layout's id. */
export function addLayout(doc: Doc, props: LayoutProps): string {
  const el = doc.addEl(newLayout(doc, props));
  syncLayoutBeams(doc, el.id);
  return el.id;
}

/** Remove a layout (inside a transaction), keeping its beams as ordinary beams or deleting them. */
export function removeLayout(doc: Doc, id: string, keepBeams = true) {
  const members = layoutMembers(doc, id);
  for (const b of members) {
    if (keepBeams) doc.setEl(b.id, { hostId: undefined, layoutIdx: undefined });
    else doc.delEl(b.id);
  }
  doc.delEl(id);
  return members.length;
}

/**
 * At the end of every edit (Doc.settle): layouts that changed lay their beams out again; a deleted
 * layout takes the beams it still owns with it. Beams follow a storey on their own (offsets).
 */
export function settleBeamLayouts(doc: Doc, _regen: Regen, tx: Transaction) {
  const touched = new Set<string>(), gone = new Set<string>(), copies: ElementRecord[] = [];
  let pasted = false;
  for (const ch of tx.changes.values()) {
    if (ch.coll !== 'elements') continue;
    const now = doc.el(ch.id);
    if (now?.cat === 'beamLayout') { touched.add(ch.id); if (!ch.before) pasted = true; }
    else if (!now && ch.before?.cat === 'beamLayout') gone.add(ch.id);
    else if (now?.cat === 'beam' && now.hostId && !ch.before) copies.push(now);
  }
  // beams copied or pasted from a layout this edit did not touch: with a layout pasted too they are
  // that layout's old beams (it lays out its own), otherwise they stay as ordinary beams
  for (const b of copies) {
    if (touched.has(b.hostId as string)) continue;
    if (pasted) doc.delEl(b.id);
    else doc.setEl(b.id, { hostId: undefined, layoutIdx: undefined });
  }
  if (!touched.size && !gone.size) return;
  for (const id of gone) for (const b of layoutMembers(doc, id)) doc.delEl(b.id);
  for (const id of touched) syncLayoutBeams(doc, id);
}

// ---------------------------------------------------------------- plans
/** A layout in plan: its outline dashed, the direction edge marked by two arrows, its name. */
export function planBeamLayouts(doc: Doc, view: ViewRecord, push: (item: DisplayItem) => unknown, shown: (el: ElementRecord) => boolean, paper: (mm: number) => number,
  pt: (p: PointLike, kind: string, id: string) => unknown, seg: (a: PointLike, b: PointLike, id: string) => unknown) {
  for (const el of doc.byCat('beamLayout')) {
    const B = el.boundary;
    if (el.levelId !== view.levelId || !shown(el) || !B || B.length < 3) continue;
    const color = '#7a4fb3';
    push({ id: el.id, cat: 'beamLayout', t: 'pl', pts: el.boundary, closed: true, stroke: color, w: 'thin', dash: 'dash', z: 46, pick: 'edge' });
    for (const h of el.holes || []) push({ id: el.id, cat: 'beamLayout', t: 'pl', pts: h, closed: true, stroke: color, w: 'thin', dash: 'dash', z: 46, pick: 'edge' });
    B.forEach((p: Vec2, i: number) => { pt(p, 'end', el.id); seg(p, B[(i + 1) % B.length], el.id); });
    const F = layoutFrame(el);
    if (!F) continue;
    const a = B[F.edge], b = B[(F.edge + 1) % B.length];
    const m = G.mid(a, b);
    const L = Math.min(paper(9), G.dist(a, b) / 3);
    // the direction: a double-headed arrow along the edge, just inside it
    const c = G.add(m, G.mul(F.nrm, paper(3)));
    const p0 = G.sub(c, G.mul(F.d, L / 2)), p1 = G.add(c, G.mul(F.d, L / 2));
    const hd = paper(1.4);
    push({ id: el.id, cat: 'beamLayout', t: 'line', a: p0, b: p1, stroke: color, w: 'medium', z: 46, pick: 'edge' });
    for (const [tip, s] of [[p0, 1], [p1, -1]] as [Vec2, number][]) {
      push({ id: el.id, cat: 'beamLayout', t: 'poly', pts: [tip, G.add(G.add(tip, G.mul(F.d, s * hd * 1.6)), G.mul(F.nrm, hd * 0.6)), G.add(G.add(tip, G.mul(F.d, s * hd * 1.6)), G.mul(F.nrm, -hd * 0.6))], fill: color, z: 46, pick: 'none' });
    }
    const n = layoutLines(el, layoutWidth(doc, el)).length;
    push({ id: el.id, cat: 'beamLayout', t: 'text', p: G.add(c, G.mul(F.nrm, paper(2.4))), text: `${el.name || 'Beam Layout'} (${n})`, size: paper(2), rot: Math.atan2(F.d[1], F.d[0]), align: 'center', base: 'middle', color, z: 46, pick: 'area' });
  }
}

// ---------------------------------------------------------------- Properties
const lenP = (key: string, label: string, group: string, extra: Partial<Param> = {}): Param => ({ key, label, group, kind: 'len', get: (e) => e[key] ?? 0, set: (v) => ({ [key]: v }), ...extra });
const edgeOptions = (e: ElementRecord | null, none?: string): Choice[] => [...(none ? [['', none] as Choice] : []), ...(e?.boundary || []).map((_: Vec2, i: number): Choice => [String(i), `Edge ${i + 1}`])];

export const BEAM_LAYOUT_INSTANCE: Param[] = [
  { key: 'levelId', label: 'Storey', group: 'Placement', kind: 'level', get: (e) => e.levelId, set: (v) => (v ? { levelId: v } : null) },
  lenP('offset', 'Height Offset From Storey', 'Placement'),
  { key: 'slope', label: 'Slope', group: 'Placement', kind: 'angle', get: (e) => e.slope || 0, set: (v) => ({ slope: Math.abs(v) > 1e-6 && Math.abs(v) < 1.4 ? v : undefined }) },
  { key: 'slopeEdge', label: 'Slope Rises From', group: 'Placement', kind: 'enum', options: () => [], get: (e) => (e.slopeEdge == null ? '' : String(e.slopeEdge)), set: (v) => ({ slopeEdge: v === '' ? undefined : Number(v) }), when: (e) => !!e.slope },
  { key: 'dirEdge', label: 'Beam Direction Edge', group: 'Layout', kind: 'enum', options: () => [], get: (e) => String(e.dirEdge || 0), set: (v) => ({ dirEdge: Number(v) || 0 }) },
  { key: 'rule', label: 'Spacing Rule', group: 'Layout', kind: 'enum', options: () => SPACING_RULES, get: (e) => e.rule || 'fixed', set: (v) => ({ rule: v }) },
  { ...lenP('spacing', 'Spacing', 'Layout'), get: (e) => e.spacing ?? 1500, set: (v) => (v >= 50 ? { spacing: v } : null), when: (e) => (e.rule || 'fixed') !== 'number' },
  { key: 'count', label: 'Number of Beams', group: 'Layout', kind: 'num', get: (e) => e.count ?? 5, set: (v) => (v >= 1 ? { count: Math.min(MAX_BEAMS, Math.round(v)) } : null), when: (e) => e.rule === 'number' },
  { key: 'just', label: 'Justification', group: 'Layout', kind: 'enum', options: () => JUSTIFICATIONS, get: (e) => e.just || 'start', set: (v) => ({ just: v }), when: (e) => justified(e.rule) },
  { key: 'beamType', label: 'Beam Type', group: 'Beams', kind: 'enum', options: (c) => (c?.doc?.typesOf('beam') || []).map((t) => [t.id, `${t.family}: ${t.name}`]), get: (e) => e.beamType || '', set: (v) => ({ beamType: v }) },
  { key: 'usage', label: 'Structural Usage', group: 'Beams', kind: 'enum', options: () => LAYOUT_USAGES, get: (e) => e.usage || 'joist', set: (v) => ({ usage: v }) },
  { key: 'beams', label: 'Beams', group: 'Beams', kind: 'ro', readonly: true, get: (e, c) => String(c?.doc ? layoutMembers(c.doc, e.id).length : layoutLines(e).length) },
  { key: 'width', label: 'Width Across', group: 'Dimensions', kind: 'len', readonly: true, get: (e) => { const F = layoutFrame(e); return F ? F.w1 - F.w0 : 0; } },
  { key: 'area', label: 'Area', group: 'Dimensions', kind: 'area', readonly: true, get: (e) => Math.abs(G.polyArea(e.boundary || [])) - (e.holes || []).reduce((s: number, h: Vec2[]) => s + Math.abs(G.polyArea(h)), 0) },
  { key: 'remove', label: 'Remove Layout', group: 'Beams', kind: 'button', button: 'Remove...', action: 'cmd:removeBeamLayout' },
  { key: 'name', label: 'Name', group: 'Identification', kind: 'text', get: (e) => e.name || '', set: (v) => ({ name: v }) },
  { key: 'mark', label: 'Mark', group: 'Identification', kind: 'text', get: (e) => e.mark || '', set: (v) => ({ mark: v }) },
  { key: 'comments', label: 'Comments', group: 'Identification', kind: 'text', get: (e) => e.comments || '', set: (v) => ({ comments: v }) },
];
// edge lists depend on the element shown (Properties passes the context, not the element: read the selection's)
for (const p of BEAM_LAYOUT_INSTANCE) {
  if (p.key === 'dirEdge') p.options = (c) => edgeOptions(selectedLayout(c));
  if (p.key === 'slopeEdge') p.options = (c) => edgeOptions(selectedLayout(c), 'The direction edge');
}
function selectedLayout(c?: ParamCtx & { selection?: Iterable<string> | null }) {
  const sel = c?.selection || app.selection;
  const doc = c?.doc || app.doc;
  if (!doc || !sel) return null;
  for (const id of sel) { const e = doc.el(id); if (e?.cat === 'beamLayout') return e; }
  return null;
}

/**
 * A beam's Properties: the layout it belongs to (its host) and, for a beam of a layout, the layout's
 * own Spacing Rule, Spacing or Number of Beams, Justification and Beam Type, changed right there:
 * they change the layout, which lays all its beams out again.
 */
const layoutOfBeam = (e: ElementRecord | null | undefined, c?: ParamCtx) => { const L = (e?.hostId && (c?.doc || app.doc)?.el(e.hostId as string)) as ElementRecord | undefined; return L?.cat === 'beamLayout' ? L : null; };
const viaLayout = (key: string): Param => {
  const p = BEAM_LAYOUT_INSTANCE.find((q) => q.key === key);
  if (!p) throw new Error(`A beam layout has no parameter ${key}`);
  return {
    ...p, key: `layout.${key}`, group: 'Beam Layout',
    get: (e, c) => { const L = layoutOfBeam(e, c); return L ? p.get?.(L, c) : undefined; },
    set: undefined,
    apply: (v, e, c) => { const L = layoutOfBeam(e, c); const patch = L && p.set?.(v, L, c); if (patch) c.doc.setEl(L.id, patch); },
    when: (e, c) => { const L = layoutOfBeam(e, c); return !!L && (!p.when || p.when(L, c)); },
  };
};
export const BEAM_OF_LAYOUT_PS: Param[] = [
  { key: 'layoutOf', label: 'Beam Layout', group: 'Beam Layout', kind: 'ro', readonly: true, get: (e, c) => (e.hostId ? c?.doc?.el(e.hostId as string)?.name || 'Beam Layout' : 'None') },
  viaLayout('rule'), viaLayout('spacing'), viaLayout('count'), viaLayout('just'),
  { ...viaLayout('beamType'), label: 'Layout Beam Type' },
  { key: 'selectLayout', label: 'All of Its Properties', group: 'Beam Layout', kind: 'button', button: 'Select Layout', action: 'cmd:selectBeamLayout', when: (e, c) => !!layoutOfBeam(e, c) },
];
/** The first of them: the layout a beam belongs to. */
export const BEAM_OF_LAYOUT_P = BEAM_OF_LAYOUT_PS[0];

// ---------------------------------------------------------------- IFC
/**
 * Each layout is an IfcElementAssembly (BEAM_GRID) in its storey, aggregating its beams (which then
 * leave the storey's own list: a part is placed through the assembly it belongs to).
 */
export function exportBeamLayoutsIfc(x: IfcLayoutWriter) {
  const { S, E, T, label, gid, pgid, oh, count, pset, storeyOf, placeIn, productOf, elements, doc } = x;
  for (const el of elements) {
    if (el.cat !== 'beamLayout') continue;
    const parts = layoutMembers(doc, el.id).map((b) => productOf.get(b.id)).filter(Boolean) as IfcProduct[];
    if (!parts.length) continue;
    const st = storeyOf(el.levelId);
    const asm = S.add('IFCELEMENTASSEMBLY', pgid(el), oh, el.name || 'Beam Layout', null, 'Beam Layout', placeIn(st), null, el.mark || null, E('SITE'), E('BEAM_GRID'));
    count('IfcElementAssembly');
    st.contained.push(asm);
    for (const p of parts) {
      const list = p.st?.contained;
      const i = list ? list.indexOf(p.ent) : -1;
      if (list && i >= 0) list.splice(i, 1);
    }
    S.add('IFCRELAGGREGATES', gid(`${el.id}|beams`), oh, null, null, asm, parts.map((p) => p.ent));
    const rule = SPACING_RULES.find(([k]) => k === (el.rule || 'fixed'))?.[1];
    pset(asm, psetName('BeamLayout'), {
      SpacingRule: label(rule), ...(el.rule !== 'number' ? { Spacing: T('IFCPOSITIVELENGTHMEASURE', Math.max(el.spacing || 1500, 1)) } : {}),
      NumberOfBeams: T('IFCCOUNTMEASURE', parts.length), Justification: label(JUSTIFICATIONS.find(([k]) => k === (el.just || 'start'))?.[1] || ''),
      ElementId: T('IFCIDENTIFIER', el.id),
    });
  }
}

/** The IFC pass of beam layouts (after every beam is written: order 200). */
export function ifcBeamLayouts(ifc: IfcWriter) {
  const { S, gid, pgid, oh, count, pset, storeyOf, placeIn, productOf, elements, doc } = ifc;
  exportBeamLayoutsIfc({ S, E, T, label, gid, pgid, oh, count, pset, storeyOf, placeIn, productOf, elements, doc });
}
