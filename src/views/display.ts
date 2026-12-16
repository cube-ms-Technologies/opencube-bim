// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Plan view display lists: the model drawn as 2D drafting primitives following the
// view's range, detail level and visibility settings. Painted by painter.js, also used
// for hit testing, snapping, sheets and DXF export.
import * as G from '../core/geom.js';
import { planDisplay, planKinds, planSolids, planElements, annotations, annotationReads, viewKinds, categories, fillSubjects, viewGraphicsRules } from '../kernel/api.js';
import { plugins } from '../kernel/plugins.js';
import { slice } from '../geometry/solids.js';
import { viewGraphics, filterHidden, applyViewGraphics } from '../model/overrides.js';
import { catOf } from '../model/categories.js';
import { drawDetailMarker } from './annoDraw.js';
import type { BBox, PointLike, Vec2 } from '../core/geom.js';
import type { Doc, ElementRec, ViewRec } from '../model/doc.js';
import type { DisplayItem } from '../model/overrides.js';
import type { Geo, Regen } from '../geometry/regen.js';
import type { Box3 } from '../geometry/solids.js';
import type { Doc as PluginDoc, ElementRecord, Regen as PluginRegen, ViewRecord } from '../plugin-api/declared.js';
import type { Point2 } from '../plugin-api/model.js';
import type { Item, Push } from './painter.js';
import type { Paper, SheetRef } from './annoDraw.js';
import { hasEnds, hasPoint } from '../model/fields.js';

/**
 * A plan's heights, in mm above the project's zero: its storey's (lv), its cut plane, what it shows
 * from bottom to top, and how far below it looks (depth).
 */
export interface ViewRange { lv: number; cut: number; top: number; bottom: number; depth: number }

/** What is hidden or isolated in a view for the while (Temporary Hide/Isolate): elements and classes. */
export interface Temp { hideIds?: Set<string>; hideCats?: Set<string>; isoIds?: Set<string>; isoCats?: Set<string> }

/** A point snapped to: an end, a middle or a centre of what an element draws (id: the element's; null or missing where it is no element's, a sheet's border). */
export interface SnapPt { p: PointLike; kind: string; id?: string | null }
/** A line snapped to (nearest point, perpendicular, intersections); id as a point's. */
export interface SnapSeg { a: PointLike; b: PointLike; id?: string | null }
/** What a display list snaps to: points, lines, and the items a plugin draws that have snaps of their own (display.registerItem). */
export interface Snaps { pts: SnapPt[]; segs: SnapSeg[]; vecs?: Item[] }
/** Adds a point to snap to. */
export type PtFn = (p: PointLike, kind: string, id?: string) => unknown;
/** Adds a line to snap to. */
export type SegFn = (a: PointLike, b: PointLike, id?: string) => unknown;

/**
 * A display list as a 2D view draws it, picks from it and snaps to it: a plan's (buildPlan), a
 * section's, a 2D view's. byId (indexById in src/views/planView.js) gives the items of an element.
 */
export interface DisplayList { items: Item[]; byId?: Map<string, Item[]>; snaps: Snaps; bounds?: BBox | null }

/** A plan's display list (buildPlan): its range besides. */
export interface PlanList extends DisplayList { bounds: BBox | null | undefined; R: ViewRange }

/**
 * What buildPlan is asked: what is hidden for the while (temp), where views are placed (for the
 * bubbles of their markers), the cache a plan view keeps (planCache), and no markers of other views.
 */
export interface PlanOpts { temp?: Temp | null; sheetNumbers?: Map<string, SheetRef> | null; cache?: PlanCache | null; noMarkers?: boolean }

/** What a pass draws with (ctx): the plan, its range and scale, and where what it draws goes. */
export interface PlanContext {
  doc: Doc;
  regen: Regen;
  view: ViewRecord;
  opts: PlanOpts;
  items: Item[];
  snaps: Snaps;
  R: ViewRange;
  scale: number;
  paper: Paper;
  detail: string;
  /** A reflected ceiling plan. */
  rcp: boolean;
  /** A structural plan. */
  struct: boolean;
  temp: Temp | null | undefined;
  /** A discipline's plan (MEP): the building halftone under its systems. */
  mepView: boolean;
  push: (it: Item) => Item;
  pt: PtFn;
  seg: SegFn;
  shown: (el: ElementRecord) => boolean;
  halftone: (el: ElementRecord) => boolean;
  inRange: (g: Geo | null | undefined) => boolean | null | undefined;
  /** The project's elements, in order. */
  all: ElementRec[];
  /** Whether a visible floor at or above covers the element of this geometry. */
  floorsCover: (g: Geo) => boolean;
  /** What this element's drawing keeps for the pass's `after`. */
  keep: (value: unknown) => void;
}

/**
 * A part of a pass drawn one element at a time: its elements (cats, or test), how one is drawn and what
 * else that reads (see below). geo is null where geometry is false, and may be where it is 'any'.
 */
export interface PartDef {
  cats?: string[];
  test?(el: ElementRec, ctx: PlanContext): boolean;
  draw(ctx: PlanContext, el: ElementRec, geo: Geo | null): void;
  reads?(ctx: PlanContext, el: ElementRec, geo: Geo | null): unknown;
  when?(ctx: PlanContext): unknown;
  shown?: boolean;
  geometry?: boolean | 'any';
}

/** A pass of a plan as this module runs it (planDisplay.register(key, pass), described below). */
export interface PassDef {
  order?: number;
  draw?(ctx: PlanContext): void;
  reads?(ctx: PlanContext): unknown;
  elements?: PartDef[];
  after?(ctx: PlanContext, kept: unknown[], memo: { [key: string]: unknown }): void;
}

// A part as a pass's list has it: its classes as a set, and the one class where it has one.
interface Part extends Omit<PartDef, 'cats'> { cats: Set<string> | null; only: string | null }
// A pass as planPasses lists it, in the order they run.
interface Pass extends Omit<PassDef, 'elements'> { key: string; order: number; i: number; parts?: Part[] }

// What was drawn: the items, and the points and lines to snap to (box: the items' extent).
interface Drawn { items: Item[]; pts: SnapPt[]; segs: SnapSeg[]; kept?: unknown; box?: BBox | null }
// What one element drew, as a plan view keeps it.
interface ElementDrawn extends Drawn { el: ElementRec; g: Geo | null; r: unknown; at?: object }
// What a plan view keeps of a pass: of one drawn one element at a time, what each element drew (by part)
// and the memo of its `after`; of one with `reads`, what it drew and what it read.
interface PassKept { parts?: Map<string, ElementDrawn>[]; memo?: { [key: string]: unknown }; part?: Drawn; r?: unknown }
// The stamp of the last drawing: when what everything is drawn from is not the same, all is drawn again.
interface Stamp { doc: Doc; regen: Regen; registered: number; active: string; view: ViewRecord; R: ViewRange; recs: unknown[] }
/** What a plan view keeps between drawings (planCache). */
export interface PlanCache { stamp: Stamp | null; passes: Map<string, PassKept> }

// In a discipline's plan (views.registerPlanKind(sub, { own })) classes outside its own are halftone, except those
// that say so (undimmed in categories.register: storeys, grids, dimensions, tags) and a crop region's frame.
const undimmed = (cat: string) => cat === 'crop' || !!categories.get(cat)?.undimmed;

export const PAT_COLOR = '#4a4a4a';
export const BLACK = '#000000';

export function viewRange(doc: PluginDoc, view: ViewRecord): ViewRange {
  const lv = doc.elev(view.levelId);
  const r = view.range || { top: 2300, cut: 1200, bottom: 0, depth: 0 };
  const above = doc.levelAbove(view.levelId);
  const top = r.top == null ? (above ? above.elevation : lv + 4000) : lv + r.top;
  const bottom = lv + (r.bottom ?? 0);
  return { lv, cut: lv + (r.cut ?? 1200), top, bottom, depth: Math.min(bottom, lv + (r.depth ?? r.bottom ?? 0)) };
}

export function isCatVisible(view: ViewRecord, cat: string): boolean { return view.vg?.[cat]?.visible !== false; }

// Element visibility in a view, including hide-in-view and temporary hide/isolate.
export function elementShown(view: ViewRecord, el: ElementRecord, temp?: Temp | null): boolean {
  if (!isCatVisible(view, el.cat)) return false;
  const cat = catOf(el) ?? el.cat; // custom objects hide and isolate with the class they were made in
  if (cat !== el.cat && !isCatVisible(view, cat)) return false;
  if (Array.isArray(view.hidden) && view.hidden.includes(el.id)) return false;
  if (filterHidden(view)?.has(el.id)) return false; // a view filter with Visibility off
  if (temp) {
    if (temp.hideIds?.has(el.id) || temp.hideCats?.has(el.cat) || temp.hideCats?.has(cat)) return false;
    if (temp.isoIds && !temp.isoIds.has(el.id)) return false;
    if (temp.isoCats && !temp.isoCats.has(el.cat) && !temp.isoCats.has(cat)) return false;
  }
  return true;
}

// A plan is assembled from passes, planDisplay.register(key, def) in src/kernel/api.js, run by
// `order`; those at OVERRIDES_AT or later run after the view's Graphic Overrides are applied, so
// overrides do not touch what they draw. def is one of:
// - { order, draw(ctx) }: a pass that draws what it likes, drawn again every time;
// - { order, draw(ctx), reads(ctx) }: the same, kept by a plan view until what `reads` returns changes;
// - { order, elements: [part, ...], after(ctx, kept, memo) }: a pass drawn one element at a time.
//   Each part is { cats or test(el, ctx), draw(ctx, el, geo), reads(ctx, el, geo), when(ctx),
//   shown: false, geometry: false or 'any' }: its elements in the order of the document (those of
//   `cats`, or those `test` takes), each drawn by draw(ctx, el, geo) where the view shows it (shown:
//   false: all of them) and it has geometry (geometry: 'any': with or without; false: geo is null,
//   for a class drawn from its record alone). A part with `when` is drawn only
//   where when(ctx) is true. `reads` says what else an element's drawing depends on besides the
//   element, its geometry, the view drawn and the project's records that are neither elements nor
//   views (another element, or another view, it draws from is named there). draw puts what it draws
//   through ctx.push, ctx.pt and ctx.seg, and leaves the element's geometry as it found it (but
//   for what it keeps on it for itself, LATER_KEYS below); it can ctx.keep(value); the
//   values kept, one per element drawn and in order, go to `after`, which draws what comes of the
//   elements together (the outline of cut walls). memo is an object `after` can keep things in from
//   one drawing to the next in a plan view.
// - a bare function (ctx, el, geo) called for each element of class `key`, drawn again every time.
// ctx: { doc, regen, view, opts, R, paper, detail, push, pt, seg, shown, halftone, keep, ... }.
export const OVERRIDES_AT = 1000;
let passList: Pass[] | null = null;
// a count of changes to what plans are drawn with: what a plan view kept is drawn again after one
let registered = 0;
planDisplay.onChange(() => { passList = null; registered++; });
for (const reg of [planSolids, planElements, annotations, annotationReads, viewKinds, planKinds, categories, fillSubjects, viewGraphicsRules]) reg.onChange(() => { registered++; });
function planPasses(): Pass[] {
  if (passList) return passList;
  passList = planDisplay.entries().map(([key, def], i): Pass => {
    if (typeof def === 'function') return { key, order: 500, i, draw: (ctx: PlanContext) => { for (const el of ctx.all) { if (el.cat !== key || !ctx.shown(el)) continue; const g = ctx.regen.get(el.id); if (g) def(ctx, el, g); } } };
    const parts = def.elements?.map((p) => ({ ...p, cats: p.cats ? new Set(p.cats) : null, only: p.cats?.length === 1 ? p.cats[0] : null }));
    return { key, order: def.order ?? 500, i, draw: def.draw, reads: def.reads, parts, after: def.after };
  });
  passList.sort((a, b) => a.order - b.order || a.i - b.i);
  return passList;
}

// ------------------------------------------------------------------ what a plan view keeps
// A plan view keeps what it drew (planCache(), given to buildPlan as opts.cache), so that after an
// edit only what the edit reaches is drawn again; what comes out is the same as drawing it all.
// - A pass drawn one element at a time keeps what each element drew while the element's record,
//   its geometry and what its part `reads` stay the same. Geometry is compared by value, as is what
//   a part reads: an edit has more geometry worked out again than it changes (one wall moved works
//   out every wall again), and most of it comes out the same.
// - A pass with `reads(ctx)` keeps what it drew while what it reads stays the same.
// - Other passes are drawn again each time, and so is an element whose part's `reads` gives AGAIN.
// Everything is drawn again when the view's settings or its range change, when any record that is
// neither an element nor a view changes (types, materials, settings, families...), when a storey
// changes, and when plugins or what they registered change. Other views are read only where a pass
// says so in what it reads: the markers read the views that draw one, a drawing reference the view
// it names. (What is hidden for the while, opts.temp, is asked of each element at each drawing, and
// where views are placed, opts.sheetNumbers, is read by the markers.)
// The items of a display list built with a cache are shared with the next ones: they are not changed.

/** What a plan view keeps between drawings: give it to buildPlan as opts.cache. */
export function planCache(): PlanCache { return { stamp: null, passes: new Map() }; }

/**
 * Plans kept by view, for what draws the plans of other views (sheets, the walk view's map, Tag All):
 * keptPlans() gives plan(doc, regen, view, opts), buildPlan with a cache of that view's (by its id).
 * The cache of a view goes when the view does.
 */
export function keptPlans() {
  const byDoc = new WeakMap<Doc, Map<string, { listed: boolean; cache: PlanCache }>>();
  return (doc: Doc, regen: Regen, view: ViewRecord, opts: PlanOpts = {}) => {
    let caches = byDoc.get(doc);
    if (!caches) { caches = new Map(); byDoc.set(doc, caches); }
    for (const [id, c] of caches) if (c.listed && !doc.c.views.has(id)) caches.delete(id);
    let c = caches.get(view.id);
    if (!c) { c = { listed: doc.c.views.has(view.id), cache: planCache() }; caches.set(view.id, c); } // (a view made for the while is not listed)
    return buildPlan(doc, regen, view, { ...opts, cache: c.cache });
  };
}

// What a part's `reads` gives for an element drawn again every time.
const AGAIN = Symbol('again');

// Geometry keys that are not worked out with the rest: when it was worked out, and what the
// drawing code keeps on it for itself (made from the rest, so they need not be the same).
const LATER_KEYS = new Set(['rev', 'cutCache', 'planEdges', '_plan', 'planCache', '_parts']);

// Two values the same: plain objects and arrays by their contents, typed arrays by their numbers,
// numbers with -0 apart from 0 and NaN the same as NaN, anything else only when it is the same
// object (a function, a Map, an instance of a class).
// A typed array (Float32Array, Uint16Array, ...).
type TypedArray = ArrayBufferView & ArrayLike<number>;
const sameNumber = (x: number, y: number) => (x === y ? x !== 0 || 1 / x === 1 / y : Number.isNaN(x) && Number.isNaN(y));
export function sameValue(a: unknown, b: unknown, depth = 0): boolean {
  if (a === b) return a !== 0 || 1 / a === 1 / (b as number); // (0 and -0 apart)
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return Number.isNaN(a) && Number.isNaN(b);
  if (depth > 32) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      const x = a[i], y = b[i];
      if (x === y) { if (x === 0 && 1 / x !== 1 / y) return false; continue; }
      // (a point [x, y], the most common thing there is, without a call of its own)
      if (Array.isArray(x) && Array.isArray(y) && x.length === 2 && y.length === 2 && typeof x[0] === 'number' && typeof x[1] === 'number' && typeof y[0] === 'number' && typeof y[1] === 'number') {
        if (!sameNumber(x[0], y[0]) || !sameNumber(x[1], y[1])) return false;
      } else if (!sameValue(x, y, depth + 1)) return false;
    }
    return true;
  }
  const pa = Object.getPrototypeOf(a);
  if (pa !== Object.getPrototypeOf(b)) return false;
  if (pa === Object.prototype || pa === null) {
    const ra = a as Record<string, unknown>, rb = b as Record<string, unknown>; // (plain objects)
    let n = 0;
    for (const k in ra) {
      n++;
      const x = ra[k], y = rb[k];
      if (x !== y) { if (!sameValue(x, y, depth + 1)) return false; }
      else if ((x === 0 && 1 / x !== 1 / (y as number)) || (y === undefined && !(k in rb))) return false;
    }
    for (const _k in rb) n--; // (b's keys, as a's were counted)
    return n === 0;
  }
  if (ArrayBuffer.isView(a) && !(a instanceof DataView)) {
    const ta = a as TypedArray, tb = b as TypedArray;
    if (a.constructor !== b.constructor || ta.length !== tb.length) return false;
    for (let i = 0; i < ta.length; i++) if (!Object.is(ta[i], tb[i])) return false;
    return true;
  }
  return false;
}

// An element's geometry the same as before, but for LATER_KEYS (its signature first: it differs
// whenever the 3D view would build the element again).
function sameGeometry(a: Geo | null, b: Geo | null) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || a.sig !== b.sig || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  let n = 0;
  for (const k in a) {
    if (LATER_KEYS.has(k)) continue;
    n++;
    const x = a[k], y = b[k];
    if (x === y) { if ((x === 0 && 1 / x !== 1 / y) || (y === undefined && !(k in b))) return false; } else if (!sameValue(x, y, 1)) return false;
  }
  for (const k in b) if (!LATER_KEYS.has(k)) n--;
  return n === 0;
}

// The collections a plan reads only through what its passes say they read: elements (each its own
// record, and what a part's `reads` names) and views (the one drawn, compared by value, and what
// `reads` names: the markers' views, a drawing reference's view).
const READ_BY_PASSES = new Set(['elements', 'views']);

// The records a plan is drawn from besides those, and the storeys: when any of them is not the
// same record as at the last drawing, a plan view draws everything again. (A collection added
// later is among them until it is named above.)
function otherRecords(doc: Doc) {
  const out: unknown[] = [];
  for (const [coll, recs] of Object.entries(doc.c)) {
    if (READ_BY_PASSES.has(coll)) continue;
    out.push(coll);
    for (const [id, rec] of recs) out.push(id, rec);
  }
  for (const lv of doc.byCatShared('level')) out.push(lv);
  return out;
}
const sameList = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

// What `cache` keeps for this drawing (a Map of pass key -> what the pass keeps), emptied when what
// everything is drawn from has changed.
function keptIn(cache: PlanCache, doc: Doc, regen: Regen, view: ViewRecord, R: ViewRange) {
  const s = cache.stamp;
  const recs = otherRecords(doc);
  const active = plugins.active().map((p) => p.id).join();
  if (s && s.doc === doc && s.regen === regen && s.registered === registered && s.active === active
    && (s.view === view || sameValue(s.view, view)) && sameValue(s.R, R) && sameList(s.recs, recs)) {
    s.view = view; s.recs = recs;
  } else {
    cache.stamp = { doc, regen, registered, active, view, R, recs };
    cache.passes = new Map();
  }
  return cache.passes;
}

// Items in order of z, in the order they were drawn among equal z: what items.sort((a, b) => a.z - b.z)
// gives (the sort is stable), done by depth where every z is a number.
function sortByZ(items: Item[]) {
  const byZ = new Map<number, Item[]>();
  for (const it of items) {
    const z = it.z;
    if (typeof z !== 'number' || !Number.isFinite(z)) return items.sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
    const list = byZ.get(z);
    if (list) list.push(it); else byZ.set(z, [it]);
  }
  if (byZ.size < 2) return items;
  let i = 0;
  for (const [, list] of [...byZ].sort(([a], [b]) => a - b)) for (const it of list) items[i++] = it;
  return items;
}

function boxOf(items: Item[], from = 0) {
  let b: BBox | null = null;
  for (let i = from; i < items.length; i++) { const ib = itemBBox(items[i]); if (ib) b = G.bboxUnion(b, ib); }
  return b;
}

export function buildPlan(doc: Doc, regen: Regen, view: ViewRecord, opts: PlanOpts = {}): PlanList {
  const items: Item[] = [];
  const snaps: Snaps = { pts: [], segs: [], vecs: [] };
  const R = viewRange(doc, view);
  const scale = view.scale && view.scale > 0 ? view.scale : 100; // (a scale of 0 or less, or none, is 1:100)
  const paper = (mm: number) => mm * scale;
  const detail = view.detail || 'medium';
  const rcp = view.sub === 'ceiling';
  const struct = view.sub === 'structural';
  const temp = opts.temp;
  const own = planKinds.get(view.sub)?.own;
  const mepView = !!own;
  // where push, pt and seg put what is drawn: the plan's lists, or the lists of one element (or
  // pass) a plan view keeps
  const plan: Drawn = { items, pts: snaps.pts, segs: snaps.segs, kept: undefined };
  let to: Drawn = plan;
  // a discipline's plan: the building drawn halftone under the systems (annotations stay black)
  const push = own
    ? (it: Item) => { if (it.cat && !own(it.cat) && !undimmed(it.cat)) it.ht = true; to.items.push(it); return it; }
    : (it: Item) => { to.items.push(it); return it; };
  const pt = (p: PointLike, kind: string, id?: string) => to.pts.push({ p, kind, id });
  const seg = (a: PointLike, b: PointLike, id?: string) => to.segs.push({ a, b, id });
  const keep = (value: unknown) => { to.kept = value; };
  const gfx = viewGraphics(doc, regen, view); // the view's filters and overrides, for elementShown and applyViewGraphics
  const shown = (el: ElementRecord) => elementShown(view, el, temp);
  const halftone = (el: ElementRecord) => !!view.vg?.[el.cat]?.halftone || (struct && el.cat === 'wall' && !el.structural) || (!!own && !own(el.cat) && !undimmed(el.cat) && !el.viewId); // (storeys and grids stay as they are)
  const inRange = (g: Geo | null | undefined) => g && g.z1 >= R.depth - 1 && g.z0 <= R.top + 1;
  const all = [...doc.elements()];

  // A visible floor at or above an element hides it: beams and footings below slabs draw dashed.
  let floors: ElementRec[] | null = null;
  const floorList = () => { floors ||= all.filter((f) => f.cat === 'floor'); return floors; };
  const floorsCover = (g: Geo) => floorList().some((f) => {
    const fg = regen.get(f.id);
    if (!fg?.bbox || fg.z1 < g.z1 - 1 || fg.z1 > R.cut + 1) return false;
    return !(fg.bbox.maxX < g.bbox.minX || fg.bbox.minX > g.bbox.maxX || fg.bbox.maxY < g.bbox.minY || fg.bbox.minY > g.bbox.maxY);
  });

  const ctx: PlanContext = { doc, regen, view, opts, items, snaps, R, scale, paper, detail, rcp, struct, temp, mepView, push, pt, seg, shown, halftone, inRange, all, floorsCover, keep };
  const kept = opts.cache ? keptIn(opts.cache, doc, regen, view, R) : null;
  // (with a cache, the bounds are gathered as the plan is put together: what is kept keeps its own)
  let bounds: BBox | null | undefined = null;
  const take = (part: Drawn) => {
    for (const it of part.items) items.push(it);
    for (const p of part.pts) snaps.pts.push(p);
    for (const s of part.segs) snaps.segs.push(s);
    if (part.box) bounds = G.bboxUnion(bounds, part.box);
  };

  // the elements of one part of a pass drawn one element at a time, in the order of the document
  let byCat: Map<string, ElementRec[]> | null = null;
  const elementsOf = (part: Part) => {
    let list = all;
    if (part.only) {
      if (!byCat) {
        byCat = new Map();
        for (const el of all) { const l = byCat.get(el.cat); if (l) l.push(el); else byCat.set(el.cat, [el]); }
      }
      list = byCat.get(part.only) || [];
    }
    else if (part.cats) { const cats = part.cats; list = all.filter((el) => cats.has(el.cat)); }
    const test = part.test;
    return test ? list.filter((el) => test(el, ctx)) : list;
  };
  const drawing = {}; // (what each element kept was last used in: entries not used in this drawing go)
  // One element drawn: what it drew, or, where its drawing failed, nothing, and the failure is the
  // element's (as its geometry's is: Model Checks lists it), so that an element a file made wrong is left
  // out of the plan and the rest is drawn.
  const drawOne = (part: Part, el: ElementRecord, g: Geo | null) => {
    const into = to, at = [into.items.length, into.pts.length, into.segs.length];
    try { part.draw(ctx, el, g); } catch (err) {
      into.items.length = at[0]; into.pts.length = at[1]; into.segs.length = at[2];
      regen.failed(el.id, `in plan: ${err instanceof Error ? err.message : String(err)}`, 'plan drawing failed');
      return;
    }
    // (and what it drew with no place to be drawn, from values a file made wrong, is left out with it)
    const before = into.items.length;
    for (let k = into.items.length - 1; k >= at[0]; k--) if (!placed(into.items[k])) into.items.splice(k, 1);
    const lost = before - into.items.length;
    if (lost) regen.failed(el.id, `in plan: ${lost} of the lines or texts it draws have no place`, 'plan drawing failed');
  };
  // what a plan view keeps of a pass, made the first time (without a cache, nothing)
  const passKept = (key: string, fresh: PassKept): PassKept | null => {
    if (!kept) return null;
    const st = kept.get(key) ?? fresh;
    kept.set(key, st);
    return st;
  };
  const drawElements = (p: Pass, passParts: Part[]) => {
    const st = passKept(p.key, { parts: [], memo: {} });
    const values: unknown[] | null = p.after ? [] : null;
    passParts.forEach((part, n) => {
      const parts = st?.parts;
      if (parts && !parts[n]) parts[n] = new Map();
      const map = parts ? parts[n] : null;
      let used = 0;
      if (!part.when || part.when(ctx)) {
        for (const el of elementsOf(part)) {
          if (part.shown !== false && !shown(el)) continue;
          const g = part.geometry === false ? null : regen.get(el.id);
          if (!g && part.geometry !== false && part.geometry !== 'any') continue;
          if (!map) {
            plan.kept = undefined;
            drawOne(part, el, g);
            values?.push(plan.kept);
            continue;
          }
          let r: unknown;
          try { r = part.reads ? part.reads(ctx, el, g) : undefined; } catch { r = AGAIN; } // (drawn again, and its drawing says what failed)
          let e = map.get(el.id);
          if (e && e.el === el && r !== AGAIN && sameGeometry(e.g, g) && sameValue(e.r, r)) e.g = g;
          else {
            to = { items: [], pts: [], segs: [], kept: undefined };
            drawOne(part, el, g);
            e = { el, g, r, items: to.items, pts: to.pts, segs: to.segs, kept: to.kept, box: boxOf(to.items) };
            to = plan;
            map.set(el.id, e);
          }
          e.at = drawing;
          used++;
          take(e);
          values?.push(e.kept);
        }
      }
      if (map && map.size > used) for (const [id, e] of map) if (e.at !== drawing) map.delete(id);
    });
    plan.kept = undefined;
    if (p.after) {
      const from = items.length;
      p.after(ctx, values ?? [], st?.memo ?? {});
      if (kept) bounds = G.bboxUnion(bounds, boxOf(items, from));
    }
  };
  const drawKept = (p: Pass) => {
    const st = passKept(p.key, {});
    if (!st || !p.reads) return;
    const r = p.reads(ctx);
    if (!st.part || !sameValue(st.r, r)) {
      to = { items: [], pts: [], segs: [] };
      p.draw?.(ctx);
      st.part = { items: to.items, pts: to.pts, segs: to.segs, box: boxOf(to.items) };
      st.r = r;
      to = plan;
    }
    take(st.part);
  };
  const run = (p: Pass) => {
    if (p.parts) return drawElements(p, p.parts);
    if (kept && p.reads) return drawKept(p);
    const from = items.length;
    p.draw?.(ctx);
    if (kept) bounds = G.bboxUnion(bounds, boxOf(items, from));
  };

  const passes = planPasses();
  for (const p of passes) if (p.order < OVERRIDES_AT) run(p);
  // Graphic Override: by class, filter and element (model/overrides.js). It changes the items it
  // applies to, so kept ones are copied first.
  if (kept && gfx.any) {
    for (let i = 0; i < items.length; i++) {
      const id = items[i].id ?? items[i].of;
      if (typeof id !== 'string') continue;
      const el = doc.el(id);
      if (el && gfx.ov(el)) items[i] = { ...items[i] };
    }
  }
  const before = items.length;
  applyViewGraphics(doc, regen, view, items as DisplayItem[]);
  if (kept) bounds = G.bboxUnion(bounds, boxOf(items, before));
  for (const p of passes) if (p.order >= OVERRIDES_AT) run(p);

  if (kept) bounds = bounds && { ...bounds };
  else bounds = boxOf(items);
  return { items: sortByZ(items), snaps, bounds, R };
}

// ------------------------------------------------------------------ the passes
// Passes for the kernel's own classes; src/builtin.js registers them in this order alongside
// plugin passes.

// ---------------------------------------------------------------- underlay
// The walls of the Background storey, drawn whether the view shows them or not.
const planUnderlay: PartDef = {
  cats: ['wall'], shown: false,
  when: ({ view }) => view.underlay && view.underlay !== view.levelId,
  draw({ doc, view, push }, w, g: Geo) {
    const ul = doc.elev(view.underlay);
    if (g.z0 > ul + 1200 || g.z1 < ul + 1200) return;
    // selectable only while Background storey is switched on (src/ui/selectable.js)
    push({ id: w.id, cat: 'underlay', under: true, t: 'poly', pts: g.poly, stroke: '#b8bec6', w: 'thin', z: 3, pick: 'edge' });
  },
};

// ---------------------------------------------------------------- elements drawn one at a time
// planDisplay.element(cat, draw(ctx, el)) in src/kernel/api.js: floors, ceilings, shafts and roofs,
// which lie under the rest. Drawn in document order, each by its class.
const planByElement: PartDef = {
  test: (el) => planElements.has(el.cat), geometry: 'any', // (each asks for its geometry itself)
  draw: (ctx, el) => planElements.get(el.cat)?.(ctx, el),
};

// ---------------------------------------------------------------- elements shown by their solids
// planDisplay.solid(cat, { pos(el, geo), below(ctx, el, geo) }) in src/kernel/api.js: imported geometry, 3D text.
// Cut where the plan cuts the solid; below the cut, what the class draws.
// (elements of plugins that are not loaded are drawn like imported geometry, from their saved shape)
const solidKind = (el: ElementRec) => planSolids.get(el.cat) || (categories.has(el.cat) || el.viewId ? null : GENERIC_PLAN);
const planSolid: PartDef = {
  test: (el) => !!solidKind(el),
  draw(ctx, el, g: Geo) {
    const { R, push, pt, seg } = ctx;
    const kind = solidKind(el);
    if (!kind || (kind === GENERIC_PLAN && !g.pos) || g.z1 < R.depth - 1 || g.z0 > R.top + 1) return;
    if (g.z0 <= R.cut && g.z1 >= R.cut) {
      if (!g.cutCache || g.cutCache.z !== R.cut) {
        const pos = kind.pos(el, g);
        g.cutCache = { z: R.cut, loops: slice(pos, [0, 0, R.cut], [0, 0, 1]).map((lp) => lp.map((p) => [p[0], p[1]])).filter((lp) => Math.abs(G.polyArea(lp)) > 10) };
      }
      const loops: PointLike[][] = g.cutCache.loops;
      if (loops.length) {
        push({ id: el.id, cat: el.cat, t: 'shapes', shapes: loops.map((lp) => ({ outer: lp, holes: [] })), fill: '#d6dbe1', stroke: BLACK, w: 'cut', z: 49, pick: 'area' });
        for (const lp of loops) lp.forEach((p, i) => { pt(p, 'end', el.id); seg(p, lp[(i + 1) % lp.length], el.id); });
        return;
      }
    }
    kind.below?.(ctx, el, g);
  },
};

// ---------------------------------------------------------------- view-specific annotations
// One at a time, in the order of the document. What an annotation reads besides itself is its class's
// to say (annotations.register(cat, draw, { reads }) in src/kernel/api.js: a tag what its element's
// class says of it, a dimension where what it measures is); one whose class says nothing is drawn
// again every time (a spot elevation reads every surface under it).
const annotationArgs = ({ regen, view, R, scale, pt, seg, shown }: PlanContext) => ({ regen, view, kind: 'plan', cut: R.cut, range: R, scale, pt, seg, shown });
const planAnnotation: PartDef = {
  test: (el, { view }) => el.viewId === view.id || (!!view.partOf && el.viewId === view.partOf), // a part shows its parent's
  geometry: false,
  reads(ctx, el) {
    const reads = annotationReads.get(el.cat);
    return reads ? reads(ctx.doc as PluginDoc, el, annotationArgs(ctx)) : AGAIN;
  },
  draw(ctx, el) { annotations.get(el.cat)?.(ctx.doc as PluginDoc, el, ctx.push, ctx.paper, annotationArgs(ctx)); }, // annotations.register (src/kernel/api.js)
};

// ---------------------------------------------------------------- the markers of other views: detail views, sections and elevations
const detailOf = (v: ViewRecord, view: ViewRecord) => { return !!v.callout && v.parentId === view.id; };
// The views that mark themselves in a plan, in the order of the project: its detail views, and views
// of a kind that has a marker. A marker is drawn from the view it marks alone (and what
// viewMarkersRead gives), so no other view is read.
function markingViews(doc: Doc, view: ViewRecord) {
  const out: ViewRec[] = [];
  for (const v of doc.c.views.values()) if (v.id !== view.id && (detailOf(v, view) || viewKinds.get(v.kind)?.marker)) out.push(v);
  return out;
}
function planViewMarkers(ctx: PlanContext) {
  const { doc, regen, view, opts, R, paper, push } = ctx;
  if (!opts.noMarkers && isCatVisible(view, 'viewMarker')) {
    for (const v of markingViews(doc, view)) {
      // a detail view of this plan: its boundary and bubble
      if (detailOf(v, view)) { drawDetailMarker(v, v.crop, push, paper, opts.sheetNumbers?.get(v.id)); continue; }
      // a view of a kind that marks itself in plans (views.registerKind(kind, { marker })): a section's line and heads, an elevation's arrow
      viewKinds.get(v.kind)?.marker?.(v, { doc, regen, view, range: R, push, paper, ref: opts.sheetNumbers?.get(v.id) });
    }
  }
}
// What the markers are drawn from besides this view: the views that draw one (compared by value),
// where each is placed, and the model's extent, which places elevations and gives a section its
// heights.
function viewMarkersRead({ doc, regen, view, opts }: PlanContext) {
  const views = markingViews(doc, view);
  return [!!opts.noMarkers, views, views.map((v) => opts.sheetNumbers?.get(v.id) ?? null), views.some((v) => viewKinds.get(v.kind)?.marker) ? modelBox(doc, regen) : null];
}
// The model's extent, kept while the records (doc._rev) and the geometry worked out (regen.counter)
// stay the same: it looks at every element.
const boxes = new WeakMap<Regen, { doc: Doc; rev: number; counter: number; box: Box3 }>();
function modelBox(doc: Doc, regen: Regen) {
  const k = boxes.get(regen);
  if (k && k.doc === doc && k.rev === doc._rev && k.counter === regen.counter) return k.box;
  const box = regen.modelBBox();
  boxes.set(regen, { doc, rev: doc._rev, counter: regen.counter, box });
  return box;
}

/** The passes above: [key, def] for planDisplay.register. */
export const PLAN_PASSES: [key: string, pass: PassDef][] = [
  ['underlay', { order: 30, elements: [planUnderlay] }],
  ['elements', { order: 40, elements: [planByElement] }],
  ['generic', { order: 170, elements: [planSolid] }],
  ['annotations', { order: 210, elements: [planAnnotation] }],
  ['viewMarkers', { order: OVERRIDES_AT, draw: planViewMarkers, reads: viewMarkersRead }],
];

// ------------------------------------------------------------------ helpers
/** Whether an item has a place to be drawn: each point it is drawn at is two finite numbers. */
const at2 = G.isPoint;
const placedShape = (s: NonNullable<Item['shapes']>[number] | null) =>
  !!s && Array.isArray(s.outer) && s.outer.every(at2) && (s.holes || []).every((h) => Array.isArray(h) && h.every(at2));
function placed(it: Item): boolean {
  if (!it || typeof it !== 'object') return false;
  switch (it.t) {
    case 'line': return at2(it.a) && at2(it.b);
    case 'pl': case 'poly': return Array.isArray(it.pts) && it.pts.every(at2);
    case 'multi': return Array.isArray(it.segs) && it.segs.every((s) => Array.isArray(s) && s.every(at2));
    case 'shapes': return Array.isArray(it.shapes) && it.shapes.every(placedShape);
    case 'circle': case 'arc': return at2(it.c) && Number.isFinite(it.r);
    case 'text': case 'spot': return at2(it.p);
    case 'img': return Array.isArray(it.corners) && it.corners.every(at2);
    default: return true;
  }
}

export function itemBBox(it: Item): BBox | null {
  switch (it.t) {
    case 'line': return hasEnds(it) ? G.bbox([it.a, it.b]) : null;
    case 'pl': case 'poly': return it.pts?.length ? G.bbox(it.pts) : null;
    case 'multi': return it.segs?.length ? G.bbox(it.segs.flat()) : null;
    case 'shapes': return it.shapes?.length ? G.bbox(it.shapes.flatMap((s) => s?.outer || [])) : null;
    case 'circle': case 'arc': {
      const { c, r } = it;
      return c && r !== undefined ? { minX: c[0] - r, minY: c[1] - r, maxX: c[0] + r, maxY: c[1] + r } : null;
    }
    case 'text': case 'spot': {
      const { p, size } = it;
      if (!p || size === undefined) return null;
      return { minX: p[0] - size, minY: p[1] - size, maxX: p[0] + size * Math.max(1, (it.text || '').length * 0.6), maxY: p[1] + size };
    }
    case 'img': return it.corners ? G.bbox(it.corners) : null;
    default: return null;
  }
}

/** Imported geometry in plans (planDisplay.solid): cut from its triangles; below the cut, its feature edges. */
export const GENERIC_PLAN = {
  pos: (_el: ElementRecord, g: Geo) => g.pos,
  below(ctx: PlanContext, el: ElementRecord, g: Geo) {
    if (g.z1 > ctx.R.cut + 1) return;
    const edges = genericEdges(g);
    if (edges) ctx.push({ id: el.id, cat: el.cat, t: 'multi', segs: edges, stroke: BLACK, w: 'proj', z: 31, pick: 'edge' });
    else ctx.push({ id: el.id, cat: el.cat, t: 'poly', pts: G.rectPoly([g.bbox.minX, g.bbox.minY], [g.bbox.maxX, g.bbox.maxY]), stroke: BLACK, w: 'proj', z: 31, pick: 'area' });
  },
};

// Feature edges of an imported mesh projected to plan (creases over 30° and open borders).
function genericEdges(g: Geo): PointLike[][] | null {
  if (g.planEdges !== undefined) return g.planEdges;
  const P: number[] = g.pos;
  const key = (i: number) => `${Math.round(P[i] * 2)},${Math.round(P[i + 1] * 2)},${Math.round(P[i + 2] * 2)}`;
  const edges = new Map<string, { a: PointLike; b: PointLike; n: number[][] }>();
  for (let i = 0; i < P.length; i += 9) {
    const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2];
    const vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const ia = i + a * 3, ib = i + b * 3;
      const ka = key(ia), kb = key(ib);
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const e = edges.get(k);
      if (e) e.n.push([nx, ny, nz]);
      else edges.set(k, { a: [P[ia], P[ia + 1]], b: [P[ib], P[ib + 1]], n: [[nx, ny, nz]] });
    }
  }
  const out: PointLike[][] = [];
  for (const e of edges.values()) {
    if (G.dist(e.a, e.b) < 1) continue;
    const crease = e.n.length !== 2 || e.n[0][0] * e.n[1][0] + e.n[0][1] * e.n[1][1] + e.n[0][2] * e.n[1][2] < 0.866;
    if (crease) out.push([e.a, e.b]);
  }
  g.planEdges = out.length > 6000 ? null : out;
  return g.planEdges;
}

export function pushFamilyPlan(el: ElementRecord, items: Item[] | null | undefined, map: (p: PointLike) => PointLike, push: Push, rotBase = 0) {
  for (const it of items || []) {
    const base = { id: el.id, cat: el.cat, stroke: it.stroke || BLACK, w: it.w || 'proj', dash: it.dash || null, z: 48, pick: 'none' };
    if (it.t === 'line') { if (hasEnds(it)) push({ ...base, t: 'line', a: map(it.a), b: map(it.b) }); }
    else if ((it.t === 'pl' || it.t === 'poly') && it.pts) push({ ...base, t: it.t, pts: it.pts.map(map), closed: it.closed, fill: it.fill || null });
    else if (it.t === 'circle' && it.c) push({ ...base, t: 'circle', c: map(it.c), r: it.r });
    else if (it.t === 'arc' && it.c && it.a0 !== undefined && it.a1 !== undefined) {
      push({ ...base, t: 'arc', c: map(it.c), r: it.r, a0: it.a0 + rotBase, a1: it.a1 + rotBase });
    }
    else if (it.t === 'text' && hasPoint(it)) push({ id: el.id, cat: el.cat, t: 'text', p: map(it.p), text: it.text, size: it.size, align: 'center', base: 'middle', color: base.stroke, rot: G.uprightAngle(rotBase), z: 48, pick: 'none' });
  }
}

/**
 * Where a section or elevation is in plan: its line a-b (d along it), what it looks along (look), how
 * deep it looks, its heights (mm) and its length (L).
 */
export interface SectionGeometry { a: Point2; b: Point2; d: Vec2; look: Vec2; depth: number; zMin: number; zMax: number; L: number }

// Placement of a section/elevation view in plan: line a->b (right axis), looking along `look`.
export function sectionGeometry(_doc: PluginDoc, regen: PluginRegen, v: ViewRecord): SectionGeometry | null {
  let a = v.a as Point2 | null | undefined, b = v.b as Point2 | null | undefined;
  if (v.elevation && v.auto !== false) {
    const bb = regen.modelBBox();
    const m = 3000;
    const minX = bb.minX - m, maxX = bb.maxX + m, minY = bb.minY - m, maxY = bb.maxY + m;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    switch (v.dirName) {
      case 'North': a = [maxX, maxY]; b = [minX, maxY]; break;
      case 'South': a = [minX, minY]; b = [maxX, minY]; break;
      case 'East': a = [maxX, minY]; b = [maxX, maxY]; break;
      case 'West': a = [minX, maxY]; b = [minX, minY]; break;
      default: break;
    }
    void cx; void cy;
  }
  if (!a || !b) return null;
  const d = G.norm(G.sub(b, a));
  const look = G.perp(d); // section looks to the left of a->b
  const bb = regen.modelBBox();
  let depth = v.depth;
  if (v.elevation && v.auto !== false) depth = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY) + 8000;
  const zMin = v.zMin ?? bb.minZ - 1500;
  const zMax = v.zMax ?? bb.maxZ + 2500;
  return { a, b, d, look, depth: depth || 10000, zMin, zMax, L: G.dist(a, b) };
}
