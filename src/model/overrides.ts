// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Graphic Override: by class, by filter and by element, with view filters.
//
// An override is { halftone, transparency (0-100), proj: { pattern, color, pen } (projection lines),
// surf: { visible, pattern, color } (surface pattern), cut: { pattern, color, pen } (cut lines),
// cutPat: { visible, pattern, color } (cut pattern) }; every field is optional ("no override").
// Line patterns are dash pattern ids (model/lines.js), fill patterns the painter's hatch patterns (FILL_PATTERNS).
// They are kept in the view record:
//   view.vg[cat]          { visible, ...override }                   Graphic Settings, Model Classes
//   view.vgFilters        [{ id (a filter), enabled, visible, ...override }]  Graphic Settings, Filters (top first)
//   view.elOverrides      { [elementId]: override }                    Graphic Override: Element
// Hiding by element stays view.hidden (Hide in This View). Precedence: element over filter over
// class; among filters the one higher in the list wins. Halftone from any of them applies.
//
// Each project filter is a meta record of its own, 'filter:<id>' (./records.js):
//   { id, name, cats: [...], any: false, rules: [{ param, op, value }] }
// A filter takes the elements of its categories that pass all its rules (any: one of them); rule
// parameters are the schedule fields (model/params.js FIELD_DEFS), lengths in mm.
import { FIELD_DEFS } from './params.js';
import { SCHEDULE_FIELDS } from './views.js';
import { CATS, catOf } from './categories.js';
import { patternMM, penWidth, dxfLinetype } from './lines.js';
import { app } from '../ctx.js';
import { viewGraphicsRules } from '../kernel/api.js';
import { items, setItems } from './records.js';
import type { CategoryDef, Doc as PluginDoc, ElementRecord, PluginApi, ViewRecord } from '../plugin-api/declared.js';
import type { Regen } from '../geometry/regen.js';
import type { Doc, OpenFields } from './doc.js';
import type { ParamCtx } from './params.js';
import { entryIn } from '../core/lists.js';

// What a plugin says of a view's graphics (views.graphics): what it hides, and what it draws differently.
type GraphicsRule = NonNullable<ReturnType<Parameters<PluginApi['views']['graphics']>[0]>>;

/** An override of lines (projection or cut): a dash pattern (model/lines.js), a colour, a pen (1 to 16). */
export interface LineOverride { pattern?: string; color?: string; pen?: number }
/** An override of a surface or cut pattern: shown or not, a fill pattern (FILL_PATTERNS), a colour. */
export interface PatternOverride { visible?: boolean; pattern?: string; color?: string }
/** A graphic override; a field left out is "no override". */
export interface Override {
  halftone?: boolean;
  /** 0 to 100. */
  transparency?: number;
  proj?: LineOverride;
  surf?: PatternOverride;
  cut?: LineOverride;
  cutPat?: PatternOverride;
}
/** A rule of a filter: a schedule field (param), how it is compared (op, from RULE_OPS) and what with. */
export interface FilterRule { param: string; op: string; value?: string | number | null }
/** A project filter: the classes it takes and the rules their elements pass (all of them, or with any, one). */
export interface ProjectFilter { id: string; name: string; cats?: string[]; any?: boolean; rules?: FilterRule[] }
/** A filter as a view has it (view.vgFilters): on or off, its elements shown or not, and its override. */
export interface ViewFilter extends Override { id: string; enabled?: boolean; visible?: boolean }
/** What a view overrides (viewGraphics), worked out once per view record and model change. */
export interface ViewGraphics {
  doc: Doc;
  epoch: number;
  view: ViewRecord;
  /** The ids of the elements filters and plugins' rules hide. */
  hidden: Set<string>;
  /** Whether the view overrides anything. */
  any: boolean;
  /** The view's filters that take an element, top first. */
  matches(el: ElementRecord): ViewFilter[];
  /** The override that applies to an element, or null. */
  ov(el: ElementRecord | null | undefined): Override | null;
}
/** An item of a display list (src/views/display.js): its kind (t), the element it draws (id, or of), and its kind's own fields. */
export interface DisplayItem extends OpenFields { t?: string; id?: string | null; of?: string }
/** A display item's fill: a fill pattern in a colour (oc: the colour is an override's, kept on the dark canvas too). */
export interface Fill { pat: string; color: string; oc?: boolean; [field: string]: unknown }
// An outline with its holes, as an element's geometry gives its surfaces.
interface Shape { outer: number[][]; holes?: number[][][] }

export const FILL_PATTERNS: [pattern: string, label: string][] = [['solid', 'Solid fill'], ['diag', 'Diagonal'], ['cross', 'Crosshatch'], ['concrete', 'Concrete'], ['sand', 'Sand'], ['earth', 'Earth'], ['insul', 'Insulation'], ['wood', 'Wood']];
const OV_KEYS: (keyof Override)[] = ['halftone', 'transparency', 'proj', 'surf', 'cut', 'cutPat'];
const PAT_COLOR = '#4a4a4a';

// ---------------------------------------------------------------- override records
const empty = (v: unknown) => v === undefined || v === null || v === '' || (typeof v === 'object' && !Object.keys(v).length);

// An override without its "no override" fields (or null when nothing is left).
export function cleanOverride(ov: Override | null | undefined): Override | null {
  if (!ov) return null;
  const out: Record<string, unknown> = {};
  for (const k of OV_KEYS) {
    let v: boolean | number | OpenFields | undefined = ov[k];
    if (v && typeof v === 'object') {
      v = Object.fromEntries(Object.entries(v).filter(([kk, x]) => !empty(x) && !(kk === 'visible' && x === true)));
      if (k === 'proj' || k === 'cut') { if (v.pen != null) v.pen = Math.min(16, Math.max(1, Math.round(v.pen))); }
    }
    if (k === 'halftone' && !v) continue;
    if (k === 'transparency') { v = Math.min(100, Math.max(0, Math.round(Number(v) || 0))); if (!v) continue; }
    if (!empty(v)) out[k] = v;
  }
  return Object.keys(out).length ? out as Override : null;
}
export const hasOverride = (rec: Override | null | undefined) => !!cleanOverride(rec);

// hi over lo, field by field; halftone from either.
function merge(lo: Override | null, hi: Override | null): Override | null {
  if (!lo) return hi;
  if (!hi) return lo;
  const out = { ...lo };
  for (const k of OV_KEYS) {
    const v = hi[k];
    if (empty(v)) continue;
    (out as Record<string, unknown>)[k] = v && typeof v === 'object' ? { ...(lo[k] as LineOverride | PatternOverride | undefined || {}), ...v } : v;
  }
  out.halftone = !!(lo.halftone || hi.halftone);
  return out;
}

// ---------------------------------------------------------------- filters
export const RULE_OPS: [op: string, label: string][] = [
  ['eq', 'equals'], ['ne', 'does not equal'], ['gt', 'is greater than'], ['ge', 'is greater than or equal to'],
  ['lt', 'is less than'], ['le', 'is less than or equal to'], ['contains', 'contains'], ['ncontains', 'does not contain'],
  ['begins', 'begins with'], ['nbegins', 'does not begin with'], ['ends', 'ends with'], ['nends', 'does not end with'],
  ['has', 'has a value'], ['hasnot', 'has no value'],
];
const COMMON_FIELDS = ['family', 'type', 'typeMark', 'mark', 'comments', 'level', 'name', 'number', 'length', 'area', 'volume', 'height', 'width', 'function', 'material', 'fireRating'];
const NUM_KINDS = new Set(['len', 'area', 'vol', 'count']);

export function projectFilters(doc: Doc | null | undefined): ProjectFilter[] { return doc ? items(doc, 'filter') as ProjectFilter[] : []; }
export const projectFilter = (doc: Doc | null | undefined, id: string): ProjectFilter | null => projectFilters(doc).find((f) => f.id === id) || null;

// Rule parameters for a filter's categories: [{ key, label, kind }] (kind 'len' | 'area' | 'vol' | 'num' | 'text').
export function ruleFields(cats: readonly string[] | null | undefined): { key: string; label: string; kind: string }[] {
  const keys = new Set(COMMON_FIELDS);
  for (const c of cats || []) for (const k of (SCHEDULE_FIELDS as Record<string, string[]>)[c] || []) keys.add(k);
  keys.delete('count');
  return [...keys].filter((k) => FIELD_DEFS[k]).map((k) => ({ key: k, label: FIELD_DEFS[k].label, kind: FIELD_DEFS[k].kind || (['barCount', 'risers'].includes(k) ? 'num' : 'text') }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
export const fieldKind = (key: string): string => FIELD_DEFS[key]?.kind || 'text';
export const isNumericField = (key: string): boolean => NUM_KINDS.has(fieldKind(key));

function fieldValue(c: ParamCtx, el: ElementRecord, key: string): unknown {
  const f = FIELD_DEFS[key];
  if (!f) return undefined;
  try { return f.get(el, c); } catch { return undefined; }
}

export function ruleMatches(c: ParamCtx, el: ElementRecord, rule: FilterRule): boolean {
  const v = fieldValue(c, el, rule.param);
  const has = !(v === undefined || v === null || v === '' || (typeof v === 'number' && !Number.isFinite(v)));
  if (rule.op === 'has') return has;
  if (rule.op === 'hasnot') return !has;
  const numeric = typeof rule.value === 'number' || (isNumericField(rule.param) && rule.value !== '' && Number.isFinite(Number(rule.value)));
  if (numeric && ['eq', 'ne', 'gt', 'ge', 'lt', 'le'].includes(rule.op)) {
    const a = Number(v), b = Number(rule.value);
    if (!has || !Number.isFinite(a)) return rule.op === 'ne';
    const tol = Math.max(0.5, Math.abs(b) * 1e-6);
    switch (rule.op) {
      case 'eq': return Math.abs(a - b) <= tol;
      case 'ne': return Math.abs(a - b) > tol;
      case 'gt': return a > b + tol;
      case 'ge': return a >= b - tol;
      case 'lt': return a < b - tol;
      case 'le': return a <= b + tol;
      default: return false;
    }
  }
  const a = has ? String(v).toLowerCase() : '', b = String(rule.value ?? '').toLowerCase();
  switch (rule.op) {
    case 'eq': return a === b;
    case 'ne': return a !== b;
    case 'gt': return a.localeCompare(b, undefined, { numeric: true }) > 0;
    case 'ge': return a.localeCompare(b, undefined, { numeric: true }) >= 0;
    case 'lt': return a.localeCompare(b, undefined, { numeric: true }) < 0;
    case 'le': return a.localeCompare(b, undefined, { numeric: true }) <= 0;
    case 'contains': return a.includes(b);
    case 'ncontains': return !a.includes(b);
    case 'begins': return a.startsWith(b);
    case 'nbegins': return !a.startsWith(b);
    case 'ends': return a.endsWith(b);
    case 'nends': return !a.endsWith(b);
    default: return false;
  }
}

// Does a project filter take this element? c = { doc, regen }.
export function filterMatches(c: ParamCtx, f: ProjectFilter | null | undefined, el: ElementRecord | null | undefined): boolean {
  if (!f || !el || !(f.cats || []).includes(catOf(el))) return false; // a custom object as its chosen class
  const rules = (f.rules || []).filter((r) => r.param && r.op);
  if (!rules.length) return true;
  return f.any ? rules.some((r) => ruleMatches(c, el, r)) : rules.every((r) => ruleMatches(c, el, r));
}

// ---------------------------------------------------------------- a view's graphics
const cache = new WeakMap<ViewRecord, ViewGraphics>();

// What a view overrides, worked out once per view record and model change: { any, hidden (ids hidden
// by filters), ov(el) (the override that applies, or null), matches(el) (its filters, top first) }.
export function viewGraphics(doc: Doc, regen: Regen | null | undefined, view: ViewRecord): ViewGraphics {
  const hit = cache.get(view);
  if (hit && hit.doc === doc && hit.epoch === doc.epoch) return hit;
  const c = { doc, regen: regen || app.regen };
  const defs = new Map(projectFilters(doc).map((f) => [f.id, f]));
  const vf: ViewFilter[] = (view.vgFilters || []).filter((f: ViewFilter) => f.enabled !== false && defs.has(f.id));
  const elOv = view.elOverrides || {};
  const catOv = new Map<string, Override>();
  for (const [cat, rec] of Object.entries<Override>(view.vg || {})) { const o = cleanOverride(rec); if (o) catOv.set(cat, o); }
  const memo = new Map<string, Override | null>(), mm = new Map<string, ViewFilter[]>();
  const matches = (el: ElementRecord) => {
    if (!vf.length) return [];
    let m = mm.get(el.id);
    if (!m) { m = vf.filter((f) => filterMatches(c, defs.get(f.id), el)); mm.set(el.id, m); }
    return m;
  };
  const hidden = new Set<string>();
  if (vf.some((f) => f.visible === false)) {
    for (const el of doc.elements()) { const m = matches(el); if (m.length && m[0].visible === false) hidden.add(el.id); }
  }
  // what plugins say of this view (views.graphics; its phase, say): what it hides, and what is drawn differently under the view's own overrides
  const more = viewGraphicsRules.all().map((rule) => rule(doc as PluginDoc, view)).filter(Boolean) as GraphicsRule[];
  for (const r of more) if (r.hidden) for (const el of doc.elements()) if (r.hidden(el)) hidden.add(el.id);
  const gfx: ViewGraphics = {
    doc, epoch: doc.epoch, view, hidden,
    any: vf.length > 0 || catOv.size > 0 || Object.keys(elOv).length > 0 || more.some((r) => r.styled),
    matches,
    ov(el) {
      if (!el) return null;
      if (memo.has(el.id)) return memo.get(el.id) as Override | null;
      let o: Override | null = null;
      for (const r of more) o = merge(o, r.ov?.(el) || null);
      o = merge(o, catOv.get(catOf(el)) || null);
      const m = matches(el);
      for (let i = m.length - 1; i >= 0; i--) o = merge(o, cleanOverride(m[i]));
      o = merge(o, cleanOverride(elOv[el.id]));
      memo.set(el.id, o || null);
      return o || null;
    },
  };
  cache.set(view, gfx);
  return gfx;
}

// Elements a view's filters hide (as last worked out by viewGraphics for this view record).
export function filterHidden(view: ViewRecord): Set<string> | undefined { return cache.get(view)?.hidden; }

// A key that differs for walls whose cut lines are drawn differently (they are outlined apart).
export function cutKey(doc: Doc, regen: Regen | null | undefined, view: ViewRecord, el: ElementRecord): string {
  const gfx = viewGraphics(doc, regen, view);
  if (!gfx.any) return '';
  const o = gfx.ov(el);
  return o && (o.cut || o.halftone) ? JSON.stringify([o.cut || null, !!o.halftone]) : '';
}

// ---------------------------------------------------------------- applying to drawings
const isCut = (it: DisplayItem) => !!it.cut || it.w === 'cut';
// A fill with a fill-pattern override (oc: its colour is the override's, kept on the dark canvas too).
const fillFrom = (fp: PatternOverride, cur: Fill | string | null | undefined) => {
  if (fp.pattern === 'solid') return { pat: 'solid', color: fp.color || (typeof cur === 'string' ? cur : cur?.color) || '#808080', oc: !!fp.color };
  if (fp.pattern) return { pat: fp.pattern, color: fp.color || (typeof cur === 'object' && cur?.color) || PAT_COLOR, oc: !!fp.color };
  if (fp.color && cur) return typeof cur === 'string' ? { pat: 'solid', color: fp.color, oc: true } : { ...cur, color: fp.color, oc: true };
  return cur;
};

function surfaceShapes(regen: Regen | null | undefined, el: ElementRecord): Shape[] | null {
  const g = regen?.get(el.id);
  if (!g) return null;
  if (g.shapes?.length) return g.shapes;
  if (g.faces?.length) return g.faces.flatMap((f: { shapes?: Shape[] }) => f.shapes || []);
  if (g.shape) return [g.shape];
  if (g.poly?.length > 2) return [{ outer: g.poly, holes: [] }];
  return null;
}

function strokeOverride(doc: Doc, it: DisplayItem, ln: LineOverride | undefined, scale: number, cut: boolean): void {
  if (!ln || it.t === 'text' || it.t === 'spot') return;
  const strokes = it.stroke || it.t === 'line' || it.t === 'multi' || it.t === 'arc';
  if (!strokes) return;
  if (ln.color) { it.stroke = ln.color; it.xc = true; }
  if (ln.pen && (!cut || it.w === 'cut')) it.w = penWidth(ln.pen);
  if (ln.pattern) {
    it.dash = null;
    it.dashMM = ln.pattern === 'solid' ? null : patternMM(doc, ln.pattern, scale);
    it.lt = ln.pattern === 'solid' ? null : dxfLinetype(doc, ln.pattern);
  }
}

// Apply a view's overrides to its display list (plans, sections, sheets, DXF): halftone, line
// patterns, colours and weights, surface and cut patterns, surface transparency.
export function applyViewGraphics(doc: Doc, regen: Regen | null | undefined, view: ViewRecord, items: DisplayItem[]): DisplayItem[] {
  const gfx = viewGraphics(doc, regen, view);
  if (!gfx.any) return items;
  const scale = view.scale || 100;
  const byId = new Map<string, DisplayItem[]>();
  for (const it of items) {
    const id = it.id ?? it.of;
    if (typeof id !== 'string') continue;
    entryIn(byId, id, () => []).push(it);
  }
  const extra: DisplayItem[] = [];
  for (const [id, list] of byId) {
    const el = doc.el(id);
    const ov = el && gfx.ov(el);
    if (!ov) continue;
    const cut = new Set(list.filter(isCut));
    for (const it of list) {
      if (ov.halftone) it.ht = true;
      strokeOverride(doc, it, cut.has(it) ? ov.cut : ov.proj, scale, cut.has(it));
    }
    if (cut.size && ov.cutPat) {
      const cp = ov.cutPat;
      const fills = [...cut].filter((it) => it.fill);
      if (cp.visible === false) for (const it of fills) it.fill = null;
      else if (cp.pattern) {
        const area = [...cut].filter((it) => it.pick === 'area' && (it.t === 'shapes' || it.t === 'poly'));
        const target = area.length ? area : fills;
        for (const it of fills) if (!target.includes(it)) it.fill = null;
        for (const it of target) it.fill = fillFrom(cp, it.fill);
      } else if (cp.color) for (const it of fills) it.fill = fillFrom(cp, it.fill);
    }
    const proj = list.filter((it) => !cut.has(it));
    if (!cut.size && ov.surf) {
      const sp = ov.surf;
      const area = proj.filter((it) => it.pick === 'area' && (it.t === 'shapes' || it.t === 'poly'));
      if (sp.visible === false) for (const it of area) it.fill = null;
      else if (sp.pattern) {
        if (area.length) for (const it of area) it.fill = fillFrom(sp, it.fill);
        else {
          const shapes = surfaceShapes(regen || app.regen, el);
          if (shapes?.length) {
            const z = Math.min(...list.map((it) => it.z ?? 0)) - 0.5;
            const it = { id: el.id, cat: el.cat, t: 'shapes', shapes, fill: fillFrom(sp, null), z, pick: 'none', ht: !!ov.halftone || list.some((x) => x.ht) };
            proj.push(it);
            extra.push(it);
          }
        }
      } else if (sp.color) for (const it of area) if (it.fill) it.fill = fillFrom(sp, it.fill);
    }
    const tr = ov.transparency ?? 0;
    if (tr > 0 && !cut.size) for (const it of proj) if (it.fill || it.t === 'img') it.fa = 1 - tr / 100;
  }
  items.push(...extra);
  return items;
}

// For 3D (and the projected part of sections and elevations): face colour, halftone, opacity, edge colour.
export function override3d(doc: Doc, view: ViewRecord, el: ElementRecord) {
  const gfx = viewGraphics(doc, null, view);
  if (!gfx.any) return null;
  const ov = gfx.ov(el);
  if (!ov) return null;
  const color = ov.surf && ov.surf.visible !== false && ov.surf.color ? ov.surf.color : null;
  const tr = ov.transparency ?? 0, opacity = tr > 0 ? 1 - tr / 100 : 1;
  const edge = ov.proj?.color || null;
  if (!color && !ov.halftone && opacity === 1 && !edge) return null;
  return { color, halftone: !!ov.halftone, opacity, edge };
}

// ---------------------------------------------------------------- edits (inside doc.run)
// Set (or with null clear) the by-element override of elements in a view; visible false hides them
// in the view (Hide in View), true shows them again.
export function setElementOverride(doc: Doc, viewId: string, ids: readonly string[], ov: Override | null | undefined, visible?: boolean): void {
  const v = doc.view(viewId);
  if (!v) return;
  const o = cleanOverride(ov);
  const next = { ...(v.elOverrides || {}) };
  for (const id of ids) { if (o) next[id] = structuredClone(o); else delete next[id]; }
  const patch: { elOverrides?: Record<string, Override>; hidden?: string[] } = { elOverrides: Object.keys(next).length ? next : undefined };
  if (visible !== undefined) {
    const hid = new Set<string>(v.hidden || []);
    for (const id of ids) { if (visible) hid.delete(id); else hid.add(id); }
    patch.hidden = [...hid];
  }
  doc.patch('views', viewId, patch);
}

export function saveFilters(doc: Doc, list: ProjectFilter[]): void {
  setItems(doc, 'filter', list);
  // views drop filters that are gone
  const ids = new Set(list.map((f) => f.id));
  for (const v of [...doc.c.views.values()]) {
    if (v.vgFilters?.some((f: ViewFilter) => !ids.has(f.id))) doc.patch('views', v.id, { vgFilters: v.vgFilters.filter((f: ViewFilter) => ids.has(f.id)) });
  }
}

// Duplicate with Annotations: a view's by-element overrides with those of its annotations also given
// to their copies (idMap: old id -> new id).
export function carryOverrides(elOverrides: Record<string, Override> | null | undefined, idMap: ReadonlyMap<string, string>): Record<string, Override> {
  const ov = structuredClone(elOverrides || {});
  for (const [from, to] of idMap) if (ov[from]) ov[to] = structuredClone(ov[from]);
  return ov;
}

export const filterCatOptions = (): [cat: string, label: string][] => Object.entries<CategoryDef>(CATS).filter(([, m]) => m.group !== 'imported').map(([k, m]) => [k, m.label]);
