// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Views that follow something else, and views tried out for a while:
//
//  - View Standards: saved view settings (Graphic Settings, filters, scale, Level of Detail, visual
//    style, Plan Cut Range, Colour Fill, ...) a view can take once, or keep following. A standard is
//    a record in doc.c.views with kind 'standard':
//      { id, kind: 'standard', forKind ('plan' | '3d' | 'section'), name, carries: [setting keys],
//        ...the fields of its settings (vg, vgFilters, scale, detail, range, ...) }
//    It sits with the views so the Graphic Settings dialog edits it as it edits a view. A view that
//    follows one has view.standard = its id; the settings it carries show read-only in the view.
//  - Clip Zones: named boxes drawn in plan (an element { cat: 'clipZone', name, a, b (opposite
//    corners), z0, z1 (bottom and top elevations) }). A plan tied to one (view.clipZone) is clipped
//    to it; a 3D view tied to one has it as its Clipping Box. Moving or resizing the zone moves the
//    clipping of every view tied to it.
//  - Parts of a plan (Duplicate as Part): a plan with view.partOf = its parent plan. A part has its
//    own name and View Clipping (and Clip Zone); every other setting is its parent's, both ways, and
//    it shows the parent's annotations (what is drawn in a part goes to the parent).
//  - Temporary Settings: view.tempKeep holds a view's settings from when they were switched on
//    (view.tempStd: a standard applied as they started). Anything can change meanwhile; switching
//    them off puts every setting back. Sheets show the view as it was.
//
// settleViews runs at the end of every edit (Doc.settle, set in Shell.attachDoc), inside it, so one
// Undo takes back an edit and everything that followed it. This module imports only the kernel API,
// so the Properties definitions (model/params.js) and the drawing code can import it.

import { viewDeleted, standardSettings } from '../kernel/api.js';
import { classTrait } from './foreign.js';
import type { Vec2 } from '../core/geom.js';
import type { Doc, ElementRec, Rec, Tx, ViewRec, OpenFields } from './doc.js';
import type { Rect } from './views.js';
import type { Doc as PluginDoc } from '../plugin-api/declared.js';
import { hasEnds } from './fields.js';

const clone = <T>(v: T): T => (v === undefined ? undefined : structuredClone(v)) as T;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const byName = (a: Rec, b: Rec): number => String(a.name).localeCompare(String(b.name), undefined, { numeric: true });
const keysOf = (...objs: (object | null | undefined)[]): string[] => [...new Set(objs.flatMap((o) => Object.keys(o || {})))];

// ---------------------------------------------------------------- the records and rows, as types

/** The kinds of view a View Standard is for. */
export type StdKind = 'plan' | 'section' | '3d';

/** A View Standard: a record of doc.c.views with kind 'standard', and the fields of the settings it carries. */
export interface ViewStandard extends ViewRec {
  kind: 'standard';
  /** The kind of view it is for. */
  forKind: StdKind;
  /** The keys of the settings it carries (STD_SETTINGS). */
  carries?: string[];
}

/** A setting a View Standard can carry (STD_SETTINGS). */
export interface StdSetting {
  key: string;
  label: string;
  /** The view fields it sets. */
  fields: string[];
  /** The kinds of view that have it. */
  kinds: StdKind[];
  /** The Properties rows it decides (model/params.js viewParams keys). */
  props: string[];
  /** Not carried unless chosen. */
  off?: boolean;
}

/** A Clip Zone: an element { cat: 'clipZone', name, a, b (opposite corners), z0, z1 (bottom and top elevations) }. */
export interface ClipZone extends ElementRec {
  cat: 'clipZone';
  name: string;
  a: Vec2;
  b: Vec2;
  z0?: number;
  z1?: number;
}

/** What a Properties row is given beside its record: the document. */
export interface PropContext extends OpenFields {
  doc?: Doc | null;
}

/** A row of Properties (model/params.js): its key, label, group and kind, how it reads its value and what it writes. */
export interface PropRow extends OpenFields {
  key: string;
  label: string;
  group: string;
  kind: string;
}

// ---------------------------------------------------------------- View Standards
export const STD_KINDS: StdKind[] = ['plan', 'section', '3d'];
export const STD_KIND_LABEL: Record<StdKind, string> = { plan: 'Plans', section: 'Sections & Elevations', '3d': '3D Views' };

// What a standard can carry: key, label, the view fields it sets, the view kinds that have it and
// the Properties rows (model/params.js viewParams keys) it decides. off: not carried unless chosen.
// Plugins add settings of their own after these (views.standardSetting).
export const STD_SETTINGS: StdSetting[] = [
  { key: 'vg', label: 'Graphic Settings: Layers', fields: ['vg'], kinds: ['plan', 'section', '3d'], props: ['vg'] },
  { key: 'filters', label: 'Graphic Settings: Filters', fields: ['vgFilters'], kinds: ['plan', 'section', '3d'], props: [] },
  { key: 'scale', label: 'View Scale', fields: ['scale'], kinds: ['plan', 'section'], props: ['scale'] },
  { key: 'detail', label: 'Level of Detail', fields: ['detail'], kinds: ['plan', 'section', '3d'], props: ['detail'] },
  { key: 'style', label: 'Visual Style', fields: ['style'], kinds: ['section', '3d'], props: ['style'] },
  { key: 'edges', label: 'Show Edges', fields: ['edges'], kinds: ['3d'], props: ['edges'] },
  { key: 'range', label: 'Plan Cut Range', fields: ['range'], kinds: ['plan'], props: ['range'] },
  { key: 'colorScheme', label: 'Colour Fill', fields: ['colorScheme'], kinds: ['plan'], props: ['colorScheme'] },
  { key: 'coarseFill', label: 'Wall Fill at Low Detail', fields: ['coarseFill'], kinds: ['plan'], props: ['coarseFill'] },
  { key: 'discipline', label: 'Discipline', fields: ['discipline'], kinds: ['plan'], props: ['discipline'] },
  { key: 'phaseShow', label: 'Phase Display', fields: ['phaseShow'], kinds: ['plan', 'section', '3d'], props: ['phaseShow'] },
  { key: 'underlay', label: 'Background Storey', fields: ['underlay'], kinds: ['plan'], props: ['underlay'], off: true },
];
const allSettings = (): StdSetting[] => [...STD_SETTINGS, ...standardSettings.all().map((s) => ({ ...s, props: s.props ?? s.fields }))];
const fieldLabel = (f: string): string => allSettings().find((s) => s.fields.includes(f))?.label || f;

export const stdKindOf = (v: ViewRec | null | undefined): StdKind | null => (v && STD_KINDS.includes(v.kind as StdKind) ? v.kind as StdKind : null);
export const isStandard = (v: Rec | null | undefined): v is ViewStandard => v?.kind === 'standard';
export const settingsFor = (kind: StdKind): StdSetting[] => allSettings().filter((s) => s.kinds.includes(kind));
export const defaultCarries = (kind: StdKind): string[] => settingsFor(kind).filter((s) => !s.off).map((s) => s.key);
export const carriedSettings = (std: ViewRec): StdSetting[] => (std.forKind ? settingsFor(std.forKind) : []).filter((s) => (std.carries || []).includes(s.key));

/** The project's View Standards (of one view kind), by name. */
export function standards(doc: Doc, forKind: StdKind | null = null): ViewStandard[] {
  return [...doc.c.views.values()].filter((v): v is ViewStandard => v.kind === 'standard' && (!forKind || v.forKind === forKind)).sort(byName);
}

/** The view fields a standard sets: { field: value } (a missing value clears the view's). */
export function stdFields(std: ViewRec): OpenFields {
  const out: OpenFields = {};
  for (const s of carriedSettings(std)) for (const f of s.fields) out[f] = clone(std[f]);
  return out;
}

/** A new View Standard from a view's settings (inside doc.run). */
export function newStandard(doc: Doc, from: ViewRec, name: string, carries: Iterable<string> | null = null): ViewRec {
  const kind = stdKindOf(from);
  if (!kind) throw new Error('View Standards are made from plans, sections, elevations and 3D views.');
  const rec: ViewStandard = { id: doc.newId('v'), kind: 'standard', forKind: kind, name, carries: carries ? [...carries] : defaultCarries(kind) };
  for (const s of settingsFor(kind)) for (const f of s.fields) if (from[f] !== undefined) rec[f] = clone(from[f]);
  if (!rec.vg) rec.vg = {};
  return doc.add('views', rec);
}

export function duplicateStandard(doc: Doc, id: string, name: string): ViewRec | null {
  const s = doc.view(id);
  if (!isStandard(s)) return null;
  return doc.add('views', { ...clone(s), id: doc.newId('v'), name });
}

/** Removes a standard; the views that followed it keep the settings they have. */
export function deleteStandard(doc: Doc, id: string): void {
  for (const v of [...doc.c.views.values()]) {
    if (v.standard === id) doc.patch('views', v.id, { standard: undefined });
    else if (v.tempKeep?.standard === id) { const keep = { ...v.tempKeep }; delete keep.standard; doc.patch('views', v.id, { tempKeep: keep }); }
  }
  doc.remove('views', id);
}

/** Gives views a standard's settings once. A view that followed another standard stops following it. Returns how many. */
export function applyStandard(doc: Doc, stdId: string, viewIds: Iterable<string>): number {
  const std = doc.view(stdId);
  if (!isStandard(std)) return 0;
  let n = 0;
  for (const id of viewIds) {
    const v = doc.view(id);
    if (!v || stdKindOf(v) !== std.forKind) continue;
    const patch = stdFields(std);
    if (v.standard && v.standard !== std.id) patch.standard = undefined;
    doc.patch('views', id, patch);
    n++;
  }
  return n;
}

/** Makes views follow a standard (null: follow none, keeping the settings they have). Returns how many. */
export function assignStandard(doc: Doc, viewIds: Iterable<string>, stdId: string | null): number {
  const std = stdId ? doc.view(stdId) : null;
  if (stdId && !isStandard(std)) return 0;
  let n = 0;
  for (const id of viewIds) {
    const v = doc.view(id);
    if (!v || !stdKindOf(v) || (std && std.forKind !== v.kind)) continue;
    doc.patch('views', id, std ? { standard: std.id, ...stdFields(std) } : { standard: undefined });
    n++;
  }
  return n;
}

/** The views that follow a standard (or, while their Temporary Settings are on, will again). */
export const followers = (doc: Doc, stdId: string): ViewRec[] => [...doc.c.views.values()].filter((v) => v.standard === stdId || v.tempKeep?.standard === stdId).sort(byName);

/** The standard that decides a view's settings now (none while its Temporary Settings are on). */
export function standardOf(doc: Doc, v: ViewRec | null | undefined): ViewStandard | null {
  if (!v || v.tempKeep || !v.standard) return null;
  const s = doc.view(v.standard);
  return isStandard(s) && s.forKind === v.kind ? s : null;
}

/**
 * Graphic Settings for a view whose layers come from its standard edit the standard instead:
 * returns the id to edit, and says why through tell(message).
 */
export function graphicsTarget(doc: Doc | null | undefined, viewId: string, tell?: (message: string) => void): string {
  const v = doc?.view(viewId);
  if (!doc || !v) return viewId;
  const s = standardOf(doc, v);
  if (!s || !(s.carries || []).includes('vg')) return viewId;
  const n = followers(doc, s.id).length;
  tell?.(`"${v.name}" takes its Graphic Settings from the View Standard "${s.name}". You are editing the standard: ${n === 1 ? 'the view that follows it changes' : `all ${n} views that follow it change`}.`);
  return s.id;
}

// ---------------------------------------------------------------- Clip Zones
export const isClipZone = (e: Rec | null | undefined): e is ClipZone => e?.cat === 'clipZone';
/** A zone's extent in plan (one from a damaged file, without its corners, takes in nothing). */
export const zoneRect = (z: ElementRec): Rect => (hasEnds(z) ? { minX: Math.min(z.a[0], z.b[0]), maxX: Math.max(z.a[0], z.b[0]), minY: Math.min(z.a[1], z.b[1]), maxY: Math.max(z.a[1], z.b[1]) } : { minX: 0, maxX: 0, minY: 0, maxY: 0 });
export const zoneRange = (z: ElementRec): [lo: number, hi: number] => [Math.min(z.z0 ?? -1e6, z.z1 ?? 1e6), Math.max(z.z0 ?? -1e6, z.z1 ?? 1e6)];
/** Whether a zone's height range takes in an elevation (a plan's cut plane). */
export function zoneCovers(z: ElementRec, elev: number): boolean { const [lo, hi] = zoneRange(z); return elev >= lo - 1 && elev <= hi + 1; }
export const clipZones = (doc: Doc): ElementRec[] => doc.byCat('clipZone').sort(byName);

export function nextZoneName(doc: Doc): string {
  const used = new Set(doc.byCat('clipZone').map((z) => z.name));
  let n = 1;
  while (used.has(`Clip Zone ${n}`)) n++;
  return `Clip Zone ${n}`;
}

/** A new Clip Zone between two corners, from below the lowest storey to above the highest (inside doc.run). */
export function newClipZone(doc: Doc, a: number[], b: number[], opts: { z0?: number; z1?: number; name?: string } = {}): ElementRec {
  const lv = doc.levels();
  const z0 = opts.z0 ?? (lv.length ? lv[0].elevation - 1000 : -1000);
  const z1 = opts.z1 ?? (lv.length ? lv[lv.length - 1].elevation + 4000 : 4000);
  const r = { minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minY: Math.min(a[1], b[1]), maxY: Math.max(a[1], b[1]) };
  return doc.addEl({ cat: 'clipZone', name: opts.name || nextZoneName(doc), a: [r.minX, r.minY], b: [r.maxX, r.maxY], z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
}

/** What a zone sets on a view tied to it: a plan's View Clipping, a 3D view's Clipping Box. */
export function zonePatch(v: ViewRec, z: ElementRec): OpenFields | null {
  const r = zoneRect(z);
  if (v.kind === 'plan') return { crop: r, cropOn: true };
  if (v.kind === '3d') { const [lo, hi] = zoneRange(z); return { sectionBox: { min: [r.minX, r.minY, lo], max: [r.maxX, r.maxY, hi] } }; }
  return null;
}
export const canClip = (v: ViewRec | null | undefined): v is ViewRec => v?.kind === 'plan' || v?.kind === '3d';

/** Ties views to a zone (null: unties them; they keep the clipping they have). Returns how many. */
export function tieToZone(doc: Doc, viewIds: Iterable<string>, zoneId: string | null): number {
  const z = zoneId ? doc.el(zoneId) : null;
  if (zoneId && !isClipZone(z)) return 0;
  let n = 0;
  for (const id of viewIds) {
    const v = doc.view(id);
    if (!canClip(v)) continue;
    doc.patch('views', id, z ? { clipZone: z.id, ...zonePatch(v, z) } : { clipZone: undefined });
    n++;
  }
  return n;
}

export const viewsOfZone = (doc: Doc, zoneId: string): ViewRec[] => [...doc.c.views.values()].filter((v) => v.clipZone === zoneId || v.tempKeep?.clipZone === zoneId).sort(byName);

/** The zone that decides a view's clipping now (none while its Temporary Settings are on). */
export function zoneOf(doc: Doc, v: ViewRec | null | undefined): ClipZone | null {
  if (!v || v.tempKeep || !v.clipZone) return null;
  const z = doc.el(v.clipZone);
  return isClipZone(z) ? z : null;
}

// ---------------------------------------------------------------- parts (Duplicate as Part)
// A part's own fields; every other field is its parent's.
export const PART_OWN = new Set(['id', 'name', 'partOf', 'crop', 'cropOn', 'cropVisible', 'clipZone', 'tempKeep', 'tempStd', 'cam', 'callout', 'parentId', 'calloutBubble', 'hideMarker']);
export const isPart = (v: ViewRec | null | undefined): boolean => !!v?.partOf;
// The annotations a part shares with its parent (drawn by display.js for the parent's id too): the classes
// that say so (partShared in categories.register; where the plugin is not loaded, what the project saved of
// the class, so that one is still the parent's and is copied by Detach Part, a tag following the copy of its
// host there, as below).
export const partShared = (cat: string, doc: Doc | null | undefined): boolean => !!classTrait(doc, cat, 'partShared');
export const partsOf = (doc: Doc, parentId: string): ViewRec[] => [...doc.c.views.values()].filter((v) => v.partOf === parentId).sort(byName);

/** The fields a part takes from its parent (as the parent really is, not its Temporary Settings). */
export function partFields(parent: ViewRec): { kind: string } & OpenFields {
  const src = realView(parent);
  const out: OpenFields = {};
  for (const k of Object.keys(src)) if (!PART_OWN.has(k)) out[k] = clone(src[k]);
  return out as { kind: string }; // (kind is not a part's own: it is copied)
}

/** A part of a plan with its own View Clipping (rect; none: the parent's) (inside doc.run). */
export function makePart(doc: Doc, parent: ViewRec | null | undefined, rect: Rect | null | undefined, name: string): ViewRec {
  if (parent?.partOf) parent = doc.view(parent.partOf) || parent;
  if (parent?.kind !== 'plan') throw new Error('Parts are made of plans.');
  const crop = rect ? { minX: Math.min(rect.minX, rect.maxX), maxX: Math.max(rect.minX, rect.maxX), minY: Math.min(rect.minY, rect.maxY), maxY: Math.max(rect.minY, rect.maxY) } : clone(parent.crop) || null;
  const v = { ...partFields(parent), id: doc.newId('v'), name, partOf: parent.id, crop, cropOn: !!crop, cropVisible: false };
  return doc.add('views', v);
}

/**
 * Makes a part an ordinary plan with the settings it has. keepAnnotations: the parent's annotations
 * it showed are copied into it (as Duplicate with Annotations copies them). Returns the copies' count.
 */
export function detachPart(doc: Doc, id: string, keepAnnotations = true): number {
  const v = doc.view(id);
  if (!v?.partOf) return 0;
  const parent = doc.view(v.partOf);
  doc.patch('views', id, { partOf: undefined });
  if (!keepAnnotations || !parent) return 0;
  const map = new Map<string, string>();
  for (const e of [...doc.elements()]) if (e.viewId === parent.id && partShared(e.cat, doc)) map.set(e.id, doc.newId('e'));
  for (const e of [...doc.elements()]) {
    if (!map.has(e.id)) continue;
    const c = { ...clone(e), id: map.get(e.id), viewId: id };
    // one placed by its host at an offset of its own (hostOffset: a tag, or what the project saved of its class where its
    // plugin is not loaded) whose host is copied too follows its copy (a tag of a tag, rare)
    if (classTrait(doc, c.cat, 'hostOffset') && map.has(c.hostId as string)) c.hostId = map.get(c.hostId as string);
    doc.addEl(c);
  }
  // Graphic Override: Element and Hide in This View follow the copied annotations
  const cur = doc.view(id);
  if (!cur) return map.size;
  const ov = clone(cur.elOverrides || {});
  for (const [a, b] of map) if (ov[a]) ov[b] = clone(ov[a]);
  const hid = [...(cur.hidden || []), ...[...map].filter(([a]) => (cur.hidden || []).includes(a)).map(([, b]) => b)];
  doc.patch('views', id, { elOverrides: Object.keys(ov).length ? ov : undefined, hidden: hid });
  return map.size;
}

/** The view whose annotations a view shows (a part shows its parent's). */
export const annotationView = (v: ViewRec | null | undefined): string | undefined => v?.partOf || v?.id;

// ---------------------------------------------------------------- Temporary Settings
// Not settings: kept as they are when Temporary Settings switch off.
const TEMP_SKIP = new Set(['id', 'kind', 'name', 'cam', 'tempKeep', 'tempStd', 'partOf', 'levelId', 'sub', 'callout', 'parentId']);
export const canTemp = (v: ViewRec | null | undefined): v is ViewRec => !!stdKindOf(v);

/** Switches a view's Temporary Settings on (with a standard's settings, when given). Already on: applies the standard. */
export function tempOn(doc: Doc, viewId: string, stdId: string | null = null): boolean {
  const v = doc.view(viewId);
  if (!canTemp(v)) return false;
  const std = stdId ? doc.view(stdId) : null;
  const patch: OpenFields = {};
  if (!v.tempKeep) {
    const keep: OpenFields = {};
    for (const k of Object.keys(v)) if (!TEMP_SKIP.has(k)) keep[k] = clone(v[k]);
    patch.tempKeep = keep;
  }
  if (isStandard(std) && std.forKind === v.kind) { Object.assign(patch, stdFields(std)); patch.tempStd = std.id; }
  doc.patch('views', viewId, patch);
  return true;
}

/** Switches them off: every setting goes back to what it was when they were switched on. */
export function tempOff(doc: Doc, viewId: string): boolean {
  const v = doc.view(viewId);
  if (!v?.tempKeep) return false;
  const patch: OpenFields = {};
  for (const k of keysOf(v, v.tempKeep)) if (!TEMP_SKIP.has(k)) patch[k] = clone(v.tempKeep[k]);
  patch.tempKeep = undefined;
  patch.tempStd = undefined;
  doc.patch('views', viewId, patch);
  return true;
}

/** A view as it really is: with Temporary Settings on, the settings it will go back to. */
export function realView(v: ViewRec): ViewRec {
  if (!v?.tempKeep) return v;
  const out: OpenFields = {};
  for (const k of Object.keys(v)) if (TEMP_SKIP.has(k) && k !== 'tempKeep' && k !== 'tempStd') out[k] = v[k];
  return Object.assign(out, clone(v.tempKeep)) as ViewRec;
}

/** A view as a sheet shows it: as it really is, and without what is only for working (Clip Zones, part outlines). */
export function viewOnSheet(v: ViewRec | null | undefined): ViewRec | null | undefined {
  if (!v || (v.kind !== 'plan' && !v.tempKeep)) return v;
  return { ...realView(v), onSheet: true };
}

// ---------------------------------------------------------------- keeping views in step
let notice: ((message: string) => void) | null = null;
/** fn(message) is told when an edit was put back because a standard or a zone decides it. */
export function setSyncNotice(fn: ((message: string) => void) | null): void { notice = fn; }

// Removes a view inside the edit that settles (its annotations, what else goes with it and the Opening View).
function dropView(doc: Doc, id: string): void {
  for (const e of [...doc.elements()]) if (e.viewId === id) doc.remove('elements', e.id);
  const gone = doc.view(id);
  if (gone) for (const also of viewDeleted.all()) also(gone, { doc } as { doc: PluginDoc }); // what else goes with it (views.onDelete in src/kernel/api.js)
  if (doc.settings.openingView === id) doc.patch('meta', 'settings', { openingView: undefined });
  doc.remove('views', id);
}

function diff(cur: Rec, want: OpenFields, skip: Set<string> | null = null): OpenFields {
  const patch: OpenFields = {};
  for (const k of keysOf(cur, want)) {
    if (skip?.has(k)) continue;
    if (!same(cur[k], want[k])) patch[k] = clone(want[k]);
  }
  return patch;
}

/**
 * Keeps views in step at the end of an edit (tx: the open transaction): annotations drawn in a part
 * go to its parent; a part's changed settings go to its parent; views take their standard's
 * settings and their Clip Zone's extents; parts take their parent's settings. A view with its
 * Temporary Settings on is left as it is.
 */
export function settleViews(doc: Doc, tx: Tx): void {
  let relevant = false;
  const before = new Map<string, Rec | undefined>();
  const touched: { now: ElementRec; added: boolean }[] = [];
  for (const ch of tx.changes.values()) {
    if (ch.coll === 'views') { relevant = true; before.set(ch.id, ch.before); continue; }
    if (ch.coll !== 'elements') continue;
    const now = doc.c.elements.get(ch.id);
    if (isClipZone(ch.before) || isClipZone(now)) relevant = true;
    if (now) touched.push({ now, added: ch.before === undefined });
  }
  for (const { now, added } of touched) {
    // what is drawn in a part is its parent's, so the parent and all its parts show it
    if (now.viewId && partShared(now.cat, doc)) {
      const v = doc.view(now.viewId);
      if (v?.partOf && doc.view(v.partOf)) doc.patch('elements', now.id, { viewId: v.partOf });
    }
    // a copied Clip Zone gets a name of its own
    if (added && isClipZone(now) && doc.byCat('clipZone').some((z) => z.id !== now.id && z.name === now.name)) doc.patch('elements', now.id, { name: nextZoneName(doc) });
  }
  if (!relevant) return;
  const msgs = new Set<string>();

  // a deleted parent takes its parts with it; a part whose parent is missing becomes an ordinary view
  for (const v of [...doc.c.views.values()]) {
    if (!v.partOf || doc.view(v.partOf)) continue;
    if (before.get(v.partOf)) dropView(doc, v.id); else doc.patch('views', v.id, { partOf: undefined });
  }
  // a part's settings changed: they are its parent's (and so all its parts')
  for (const v of [...doc.c.views.values()]) {
    if (!v.partOf || v.tempKeep) continue;
    const b = before.get(v.id);
    if (!b || b.partOf !== v.partOf || !same(b.tempKeep, v.tempKeep)) continue;
    const up: OpenFields = {};
    for (const k of keysOf(b, v)) if (!PART_OWN.has(k) && !same(b[k], v[k])) up[k] = clone(v[k]);
    if (!Object.keys(up).length) continue;
    const parent = v.partOf ? doc.view(v.partOf) : undefined;
    if (!parent) continue;
    if (parent.tempKeep) {
      const keep = { ...parent.tempKeep, ...up };
      for (const k of Object.keys(up)) if (up[k] === undefined) delete keep[k];
      doc.patch('views', parent.id, { tempKeep: keep });
    } else doc.patch('views', parent.id, up);
  }
  // what a view's standard and its Clip Zone decide
  const decide = (v: ViewRec) => {
    const patch: OpenFields = {};
    const b = before.get(v.id);
    if (v.standard) {
      const std = doc.view(v.standard);
      if (!isStandard(std) || std.forKind !== v.kind) patch.standard = undefined;
      else {
        for (const [f, val] of Object.entries(stdFields(std))) {
          if (same(v[f], val)) continue;
          patch[f] = val;
          if (b && b.standard === v.standard && !same(b[f], v[f])) msgs.add(`${fieldLabel(f)} of "${v.name}" is set by the View Standard "${std.name}": edit the standard to change it.`);
        }
      }
    }
    if (v.clipZone) {
      const z = doc.el(v.clipZone);
      const want = isClipZone(z) && zonePatch(v, z);
      if (!want) patch.clipZone = undefined;
      else {
        for (const [f, val] of Object.entries(want)) {
          if (same(v[f], val)) continue;
          patch[f] = val;
          if (b && b.clipZone === v.clipZone && !same(b[f], v[f])) msgs.add(`The clipping of "${v.name}" follows the Clip Zone "${z.name}": move or resize the zone, or untie the view from it.`);
        }
      }
    }
    return patch;
  };
  for (const v of [...doc.c.views.values()]) {
    if (v.kind === 'standard' || v.tempKeep || v.partOf) continue;
    const patch = decide(v);
    if (Object.keys(patch).length) doc.patch('views', v.id, patch);
  }
  // parts take their parent's settings
  for (const v of [...doc.c.views.values()]) {
    if (!v.partOf || v.tempKeep) continue;
    const parent = doc.view(v.partOf);
    if (!parent) continue;
    const patch = diff(v, partFields(parent), PART_OWN);
    const own = decide({ ...v, ...patch, standard: undefined });
    Object.assign(patch, own);
    if (Object.keys(patch).length) doc.patch('views', v.id, patch);
  }
  if (msgs.size) notice?.([...msgs].join(' '));
}

// ---------------------------------------------------------------- Properties

/** A Clip Zone's Properties (model/params.js INSTANCE.clipZone). */
export const CLIP_ZONE_INSTANCE: PropRow[] = [
  { key: 'name', label: 'Name', group: 'Identification', kind: 'text', get: (e: ElementRec) => e.name || '', set: (v: unknown) => (String(v).trim() ? { name: String(v).trim() } : null) },
  { key: 'z1', label: 'Top Elevation', group: 'Extents', kind: 'len', get: (e: ElementRec) => zoneRange(e)[1], set: (v: number, e: ElementRec) => ({ z1: Math.max(v, zoneRange(e)[0] + 100) }) },
  { key: 'z0', label: 'Bottom Elevation', group: 'Extents', kind: 'len', get: (e: ElementRec) => zoneRange(e)[0], set: (v: number, e: ElementRec) => ({ z0: Math.min(v, zoneRange(e)[1] - 100) }) },
  { key: 'zoneW', label: 'Width (X)', group: 'Extents', kind: 'len', get: (e: ElementRec) => { const r = zoneRect(e); return r.maxX - r.minX; }, set: (v: number, e: ElementRec) => { const r = zoneRect(e); return v > 100 ? { a: [r.minX, r.minY], b: [r.minX + v, r.maxY] } : null; } },
  { key: 'zoneD', label: 'Depth (Y)', group: 'Extents', kind: 'len', get: (e: ElementRec) => { const r = zoneRect(e); return r.maxY - r.minY; }, set: (v: number, e: ElementRec) => { const r = zoneRect(e); return v > 100 ? { a: [r.minX, r.minY], b: [r.maxX, r.minY + v] } : null; } },
  { key: 'zoneX', label: 'Corner X', group: 'Extents', kind: 'len', get: (e: ElementRec) => zoneRect(e).minX, set: (v: number, e: ElementRec) => { const r = zoneRect(e); return { a: [v, r.minY], b: [v + r.maxX - r.minX, r.maxY] }; } },
  { key: 'zoneY', label: 'Corner Y', group: 'Extents', kind: 'len', get: (e: ElementRec) => zoneRect(e).minY, set: (v: number, e: ElementRec) => { const r = zoneRect(e); return { a: [r.minX, v], b: [r.maxX, v + r.maxY - r.minY] }; } },
  { key: 'zoneViews', label: 'Views Clipped', group: 'Views', kind: 'ro', readonly: true, get: (e: ElementRec, c?: PropContext) => { const vs = c?.doc ? viewsOfZone(c.doc, e.id) : []; return vs.length ? vs.map((v) => v.name).join(', ') : 'None'; } },
];

// A Properties row made read-only, showing a choice by its name (not its key).
function readOnly(p: PropRow): PropRow {
  if (p.kind === 'enum') {
    return { ...p, kind: 'ro', readonly: true, get: (x: Rec, c?: PropContext) => { const v = p.get(x, c); const o = p.options?.(c)?.find(([k]: [unknown, unknown]) => String(k) === String(v)); return o ? o[1] : v; } };
  }
  if (p.kind === 'level') return { ...p, kind: 'ro', readonly: true, get: (x: Rec, c?: PropContext) => c?.doc?.level(p.get(x, c))?.name || p.none || '' };
  return { ...p, readonly: true };
}

/**
 * A view's Properties with what this module adds: the standard it follows (and what that decides,
 * read-only), its Clip Zone, the part it is or the parts it has, and its Temporary Settings.
 * params: model/params.js viewParams(v); c: { doc }.
 */
export function viewLinkParams(v: ViewRec, params: PropRow[], c?: PropContext): PropRow[] {
  const doc = c?.doc;
  const kind = stdKindOf(v);
  if (!doc || !kind) return params;
  const std = standardOf(doc, v);
  const zone = zoneOf(doc, v);
  const ctl = new Set(std ? carriedSettings(std).flatMap((s) => s.props) : []);
  const zoneKeys = zone ? (v.kind === 'plan' ? ['cropOn'] : ['sb']) : [];
  const out = params.map((p) => {
    if (ctl.has(p.key)) {
      if (p.kind !== 'button') return readOnly(p);
      return p.key === 'vg' ? { ...p, button: 'Edit in Standard...' } : { ...p, kind: 'ro', readonly: true, get: () => `Set by "${std?.name ?? ''}"` };
    }
    return zoneKeys.includes(p.key) ? readOnly(p) : p;
  });
  const G = 'View Standard';
  const follows: PropRow = {
    key: 'standard', label: 'Follows', group: G, kind: 'enum',
    options: () => [['', 'None'], ...standards(doc, kind).map((s) => [s.id, s.name])],
    get: (x: ViewRec) => (x.tempKeep ? x.tempKeep.standard : x.standard) || '',
    apply: (val: string, x: ViewRec, cc: { doc: Doc }) => assignStandard(cc.doc, [x.id], val || null),
  };
  out.push(v.tempKeep ? readOnly(follows) : follows); // chosen again once Temporary Settings are off
  if (std) out.push({ key: 'stdSets', label: 'It Sets', group: G, kind: 'ro', readonly: true, get: () => carriedSettings(std).map((s) => s.label).join(', ') || 'Nothing' });
  if (v.tempKeep?.standard) out.push({ key: 'stdPaused', label: 'Status', group: G, kind: 'ro', readonly: true, get: () => 'Paused while Temporary Settings are on' });
  if (canClip(v)) {
    out.push({
      key: 'clipZone', label: 'Clip Zone', group: 'Extents', kind: 'enum',
      options: () => [['', 'None'], ...clipZones(doc).map((z) => [z.id, z.name])],
      get: (x: ViewRec) => x.clipZone || '',
      apply: (val: string, x: ViewRec, cc: { doc: Doc }) => tieToZone(cc.doc, [x.id], val || null),
    });
  }
  if (v.partOf) {
    const parent = doc.view(v.partOf);
    out.push({ key: 'partOf', label: 'Part of', group: 'Identification', kind: 'ro', readonly: true, get: () => parent?.name || '' });
    out.push({ key: 'detachPart', label: 'Detach Part', group: 'Identification', kind: 'button', button: 'Detach...', action: 'cmd:detachPart' });
  } else if (v.kind === 'plan') {
    const parts = partsOf(doc, v.id);
    if (parts.length) out.push({ key: 'parts', label: 'Parts', group: 'Identification', kind: 'ro', readonly: true, get: () => parts.map((p) => p.name).join(', ') });
  }
  const T = 'Temporary Settings';
  if (v.tempKeep) {
    const ts = v.tempStd ? doc.view(v.tempStd) : null;
    out.push({ key: 'tempState', label: 'Temporary Settings', group: T, kind: 'ro', readonly: true, get: () => (ts ? `On, started from "${ts.name}"` : 'On') });
    out.push({ key: 'tempOff', label: 'Put Back', group: T, kind: 'button', button: 'Switch Off', action: 'cmd:tempSettings' });
  } else out.push({ key: 'tempOn', label: 'Try Changes', group: T, kind: 'button', button: 'Switch On', action: 'cmd:tempSettings' });
  return out;
}
