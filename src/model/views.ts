// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// View factories. Views are records in doc.c.views (undoable and saved with the project). Each takes the
// document as the plugin API declares it (the project's document is one, and so is what an action is handed).

import * as G from '../core/geom.js';
import { schedules, planKinds } from '../kernel/api.js';
import { mirror } from '../kernel/registries.js';
import type { Doc, PlanKindDef } from '../plugin-api/declared.js';
import type { ViewRec, OpenFields } from './doc.js';
import type { CatOverride } from './fields.js';

/** A box in a view's own coordinates: plan x and y, or along a section and up it. */
export interface Rect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

// The kinds of plan the core has: their cut range, the classes they hide to begin with, the discipline
// they are listed under, and the scale and detail they start at. Others are registered (views.registerPlanKind in src/kernel/api.js).
const STRUCT_HIDDEN = ['door', 'window', 'opening', 'furniture', 'room', 'roomSep', 'ceiling', 'railing'];
const FLOOR_RANGE = { top: 2300, cut: 1200, bottom: 0, depth: 0 };
export const PLAN_KINDS: { [sub: string]: PlanKindDef } = {
  floor: { range: FLOOR_RANGE },
  ceiling: { range: { top: null, cut: 2300, bottom: 2300, depth: 2300 } },
  structural: { discipline: 'Structural', detail: 'coarse', range: { top: 2300, cut: 1200, bottom: -1000, depth: -2000 }, hidden: STRUCT_HIDDEN },
};
/** What a kind of plan is: registered, or one of the core's; a floor plan otherwise. */
export const planKind = (sub: string): PlanKindDef => planKinds.get(sub) || PLAN_KINDS[sub] || PLAN_KINDS.floor;

export function planView(doc: Doc, levelId: string, sub = 'floor', name?: string): ViewRec {
  const lv = doc.level(levelId);
  const kind = planKind(sub);
  const vg: { [cat: string]: CatOverride } = {};
  for (const c of kind.hidden || []) vg[c] = { visible: false };
  return {
    id: doc.newId('v'), kind: 'plan', sub, levelId,
    name: name || lv?.name || 'Storey',
    scale: kind.scale || 100, detail: kind.detail || 'medium',
    range: { ...(kind.range ?? FLOOR_RANGE) }, vg, hidden: [], crop: null, cropOn: false, cropVisible: false,
    underlay: null, discipline: kind.discipline || 'Architectural', colorScheme: 'none',
  };
}

export function view3d(doc: Doc, name = '3D View'): ViewRec {
  return { id: doc.newId('v'), kind: '3d', name, detail: 'medium', style: 'shaded', edges: true, persp: false, cam: null, sectionBox: null, vg: {}, hidden: [] };
}

export function sectionView(doc: Doc, a: number[], b: number[], name: string, opts: OpenFields = {}): ViewRec {
  return {
    id: doc.newId('v'), kind: 'section', name, a, b, depth: opts.depth || 8000, zMin: null, zMax: null,
    scale: 100, detail: 'medium', style: 'hidden', elevation: false, vg: {}, hidden: [], ...opts,
  };
}

export function elevationView(doc: Doc, dirName: string): ViewRec {
  return {
    id: doc.newId('v'), kind: 'section', elevation: true, auto: true, dirName, name: dirName,
    a: null, b: null, depth: 50000, zMin: null, zMax: null, scale: 100, detail: 'medium', style: 'hidden', vg: {}, hidden: [],
  };
}

// The columns a schedule of each class starts with, for the kernel's own classes (src/builtin.js
// registers them).
export const BUILTIN_SCHEDULE_FIELDS = {
  // classes that hold custom objects (and placed library objects)
  ...Object.fromEntries(['casework', 'furnitureSys', 'generic', 'specialtyEquip', 'planting', 'entourage', 'parking', 'siteEl']
    .map((c) => [c, ['family', 'type', 'level', 'mark', 'volume', 'comments', 'count']])),
};

// The columns on offer for a schedule of each class, for the kernel's own classes (src/builtin.js
// registers them).
export const BUILTIN_CAT_FIELDS: { [cat: string]: string[] } = {
};

/** The columns a schedule of each class starts with: what is registered (schedules.register(cat, { fields })). */
export const SCHEDULE_FIELDS: { [cat: string]: string[] } = mirror(schedules, {}, (d) => d.fields);

export function scheduleView(doc: Doc, cat: string, name: string): ViewRec {
  const fields = SCHEDULE_FIELDS[cat] || ['type', 'count'];
  return {
    id: doc.newId('v'), kind: 'schedule', name, cat, fields: [...fields],
    sort: [{ key: fields[0], desc: false }], groupBy: null, itemize: true, totals: !!schedules.get(cat)?.totals,
    filters: [],
  };
}

// ---------------------------------------------------------------- detail views
/** A detail view's boundary in its parent's coordinates. */
export function detailRect(child: ViewRec | null | undefined, parent: ViewRec | null | undefined, parentGeo?: { a: number[]; d: number[]; zMin: number; zMax: number } | null): Rect | null {
  if (!child || !parent) return null;
  if (parent.kind === 'plan') return child.crop || null;
  if (parent.kind === 'section' && parentGeo && child.a && child.b) {
    const u0 = G.dot(G.sub(child.a, parentGeo.a), parentGeo.d), u1 = G.dot(G.sub(child.b, parentGeo.a), parentGeo.d);
    return { minX: Math.min(u0, u1), maxX: Math.max(u0, u1), minY: child.zMin ?? parentGeo.zMin, maxY: child.zMax ?? parentGeo.zMax };
  }
  return null;
}

export const isDetailOf = (v: ViewRec | null | undefined, parentId: string): boolean | undefined => !!v && v.callout && v.parentId === parentId;
