// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Section and elevation passes for the core classes, drawn after the cut: the view's own
// annotations and its detail views. src/builtin.js registers them in this order via
// sectionDisplay.register(key, { order, draw(ctx) }) (src/kernel/api.js); plugins/views-sections runs them.
import { annotations } from '../kernel/api.js';
import { elementShown } from './display.js';
import { drawDetailMarker } from './annoDraw.js';
import { detailRect } from '../model/views.js';
import type { AnnotationDraw, Doc, ElementRecord, Regen, ViewRecord } from '../plugin-api/declared.js';
import type { Detail } from '../geometry/solids.js';
import type { DisplayItem } from '../model/overrides.js';
import type { TempHide } from './scene3d.js';
import type { SheetRef } from './annoDraw.js';

/** A section's geometry (src/views/display.js sectionGeometry): its line from a to b, L long, along d, looking along look, depth deep, from zMin to zMax. */
interface SectionGeo { a: number[]; b: number[]; d: number[]; look: number[]; depth: number; zMin: number; zMax: number; L: number }

/** What a section pass draws with: the view, its geometry and its drawing so far (plugins/views-sections builds it, with the cut drawn). */
export interface SectionCtx {
  doc: Doc;
  regen: Regen;
  view: ViewRecord;
  geo: SectionGeo;
  /** How the view is drawn: the sheets its detail views are on (sheet numbers by view id), and more. */
  opts: { sheetNumbers?: Map<string, SheetRef> | null; [opt: string]: unknown };
  items: DisplayItem[];
  /** The points and segments a pointer snaps to in the view (in its coordinates: along it, and up). */
  snaps: { pts: { p: number[]; kind: string; id: string }[]; segs: { a: number[]; b: number[]; id: string }[] };
  scale: number;
  /** Adds an item to the drawing; paper(mm) is a size on paper in the view's units. */
  push: Parameters<AnnotationDraw>[2];
  paper: Parameters<AnnotationDraw>[3];
  temp: TempHide | null;
  a: number[];
  d: number[];
  look: number[];
  L: number;
  /** A model point in the view's coordinates: [along it, up]. */
  toUZ: (p: number[]) => number[];
  u0: number;
  u1: number;
  zMin: number;
  zMax: number;
  detail: Detail;
  /** Whether the view shows an element. */
  shown: (el: ElementRecord) => boolean;
}


// ---------------------------------------------------------------- annotations in this view
function sectionAnnotations(ctx: SectionCtx): void {
  const { doc, regen, view, geo, snaps, scale, paper, push, temp } = ctx;
  // snap points and segments the classes report
  const pt = (p: number[], kind: string, id: string) => snaps.pts.push({ p, kind, id });
  const seg = (a: number[], b: number[], id: string) => snaps.segs.push({ a, b, id });
  const shownHere = (x: ElementRecord) => elementShown(view, x, temp);
  for (const el of doc.elements()) {
    if (el.viewId !== view.id || !elementShown(view, el, temp)) continue;
    annotations.get(el.cat)?.(doc, el, push, paper, { regen, view, kind: 'section', geo, scale, pt, seg, shown: shownHere }); // annotations.register (src/kernel/api.js)
  }
}

// ---------------------------------------------------------------- detail views of this section
function sectionDetails(ctx: SectionCtx): void {
  const { doc, view, geo, opts, paper, push } = ctx;
  if (view.vg?.viewMarker?.visible !== false) {
    for (const v of doc.c.views.values()) {
      if (!v.callout || v.parentId !== view.id) continue;
      drawDetailMarker(v, detailRect(v, view, geo), push, paper, opts.sheetNumbers?.get(v.id));
    }
  }
}

/** The passes above: [key, draw(ctx), order]. */
export const SECTION_PASSES: [key: string, draw: (ctx: SectionCtx) => void, order: number][] = [
  ['annotations', sectionAnnotations, 30],
  ['details', sectionDetails, 40],
];
