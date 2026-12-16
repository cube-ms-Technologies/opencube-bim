// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 2D views and legends: views with no model in them, only what is drawn there (2D lines, hatch
// areas, text, dimensions between points, revision clouds) and, for a legend, the table it
// generates from the project. A 2D view is drawn at its scale like a plan (text and symbols keep
// their paper size); a legend is in paper millimetres.
import { app } from '../../src/plugin.js';
import { CanvasView, paintItems, canvasBg, indexById, drawPlainAnnotations } from '../../src/plugin/views.js';
import type { Regen } from '../../src/plugin/geometry.js';
import type { DisplayItem, Doc, Param } from '../../src/plugin/model.js';
import { elementShown, itemBBox } from '../../src/views/display.js';
import { legendLayout } from './legend.js';
import { viewGraphics, applyViewGraphics } from '../../src/model/overrides.js';
import * as G from '../../src/core/geom.js';
import type { BBox } from '../../src/core/geom.js';
import type { DisplayList, PlanCamera, Snaps, Temp } from '../../src/plugin/views.js';
import type { Doc as ApiDoc, ElementRecord, Regen as ApiRegen, ViewRecord } from '../../src/plugin-api/declared.js';
import type { DraftItem } from './draw.js';
import type { LegendLayout } from './legend.js';
import { ctx2d } from '../../src/plugin/ui.js';

/** What a 2D view or a legend draws: its items (in drawing order), what snaps, its extent (none when it is empty), and whether it is empty. */
export interface DraftingList extends DisplayList {
  items: DraftItem[];
  bounds: BBox | null;
  empty: boolean;
}

/** drawPlainAnnotations (src/views/annoDraw.js), given the push of a 2D view, which keeps what it is given as DraftItems. */
type PlainAnnotations = (doc: Doc, regen: Regen, view: ViewRecord, push: (it: DraftItem) => unknown, paper: (mm: number) => number, snaps: DraftingList['snaps'] | null, shown?: (el: ElementRecord) => boolean) => void;

/** The rows every view has that a 2D view shows (src/model/params.js). */
interface DraftingRows { name: Param<ViewRecord>; opening: Param<ViewRecord>; scale: Param<ViewRecord>; vg: Param<ViewRecord> }

export const viewScale = (view: Partial<ViewRecord>) => (view.kind === 'legend' ? 1 : view.scale || 10);

export function buildDrafting(doc: Doc, regen: Regen, view: ViewRecord, opts: { temp?: Temp | null } = {}): DraftingList {
  const items: DraftItem[] = [];
  const snaps: Snaps = { pts: [], segs: [] };
  const scale = viewScale(view);
  const paper = (mm: number) => mm * scale;
  const push = (it: DraftItem) => { items.push(it); return it; };
  viewGraphics(doc, regen, view);
  let content: LegendLayout | null = null;
  if (view.kind === 'legend') {
    content = legendLayout(doc, view);
    for (const it of content.items) push(it);
  }
  (drawPlainAnnotations as PlainAnnotations)(doc, regen, { ...view, scale }, push, paper, snaps, (el: ElementRecord) => elementShown(view, el, opts.temp));
  applyViewGraphics(doc, regen, view, items as DisplayItem[]);
  let bounds: BBox | null = content ? { minX: 0, minY: -content.h, maxX: content.w, maxY: 0 } : null;
  for (const it of items) { const b = itemBBox(it); if (b) bounds = G.bboxUnion(bounds, b); }
  return { items: items.sort((a, b) => { return a.z - b.z; }), snaps, bounds, empty: !items.length };
}

export class DraftingView extends CanvasView {
  declare cx: number;
  declare cy: number;
  declare dl: DraftingList | null;
  declare dlKey: string;
  declare fitted: boolean;
  declare k: number;
  declare kind: string;
  declare tempVer: number;
  constructor(id: string) {
    super(id);
    this.kind = app.doc.view(id)?.kind === 'legend' ? 'legend' : 'drafting';
    const cam = app.cams?.get(id) as PlanCamera | undefined;
    if (cam) { this.cx = cam.cx; this.cy = cam.cy; this.k = cam.k; this.fitted = true; }
  }

  saveCamera() { app.cams?.set(this.id, { cx: this.cx, cy: this.cy, k: this.k }); }

  displayList(): DraftingList | null {
    const v = this.view;
    if (!v) return null;
    const key = `${app.doc.epoch}|${this.tempVer || 0}`;
    if (this.dl && this.dlKey === key) return this.dl;
    this.dl = indexById(buildDrafting(app.doc, app.regen, v, { temp: this.temp }));
    this.dlKey = key;
    return this.dl;
  }

  setTemp(temp: Temp | null) { this.temp = temp; this.tempVer = (this.tempVer || 0) + 1; this.invalidate(); }

  zoomToFit() {
    const dl = this.displayList();
    const s = viewScale(this.view || {});
    // an empty 2D view opens on an A3 sheet's worth of paper at its scale
    this.zoomToBounds(dl?.bounds && !dl.empty ? dl.bounds : { minX: 0, minY: 0, maxX: s * 400, maxY: 280 * s }, 0.08);
  }

  zoomToBounds(b: BBox | null | undefined, margin = 0.08) {
    if (!b || !Number.isFinite(b.minX)) return;
    const w = Math.max(b.maxX - b.minX, 10), h = Math.max(b.maxY - b.minY, 10);
    this.k = Math.min(this.W / (w * (1 + margin * 2)), this.H / (h * (1 + margin * 2)));
    this.cx = (b.minX + b.maxX) / 2; this.cy = (b.minY + b.maxY) / 2;
    this.schedule(true);
  }

  lengthIncrement() {
    const px = this.k;
    for (const inc of [0.5, 1, 5, 10, 25, 50, 100, 250, 500, 1000]) if (inc * px >= 7) return inc;
    return 5000;
  }

  renderBase() {
    const ctx = ctx2d(this.base);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = canvasBg();
    ctx.fillRect(0, 0, this.base.width, this.base.height);
    const dl = this.displayList();
    if (!dl) return;
    paintItems(ctx, dl.items, this.xf, { dpr: this.dpr, k: this.k * this.dpr, thin: app.thinLines, themed: true });
  }
}

/** A 2D view's own properties: its scale (1 : 10 where none is set) and Graphic Settings, with the rows every view has. */
export const draftingViewParams = (_view: ViewRecord, { name, opening, scale, vg }: DraftingRows): Param<ViewRecord>[] => [{ ...scale, get: (x) => x.scale || 10 }, vg, name, opening];

/**
 * How a 2D view or a legend goes on paper (views.registerKind: paper): what it draws, at its
 * scale (the one asked for, when it is fitted to a page), a legend at 1 : 1.
 */
export const DRAFTING_PAPER = {
  info(view: ViewRecord, { doc, regen, scale: asked }: { doc: ApiDoc; regen: ApiRegen; scale?: number | null }) {
    const dl = buildDrafting(doc as Doc, regen as Regen, view, {});
    const legend = view.kind === 'legend';
    const scale = legend ? 1 : asked || view.scale || 10;
    const b = dl.bounds || { minX: 0, minY: 0, maxX: scale * 100, maxY: 60 * scale };
    return {
      legend, scale, clip: null, items: dl.items.filter((it) => !it.onlySelected),
      mc: [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2],
      w: Math.max(10, (b.maxX - b.minX) / scale), h: Math.max(10, (b.maxY - b.minY) / scale),
    };
  },
};
