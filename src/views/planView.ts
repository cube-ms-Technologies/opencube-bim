// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

import { app } from '../ctx.js';
import { CanvasView } from './canvasView.js';
import { buildPlan, planCache } from './display.js';
import { paintItems, canvasBg, isDarkCanvas } from './painter.js';
import { indexGroups } from '../model/groups.js';
import { drawnKey } from '../kernel/api.js';
import type { IndexedList } from '../model/groups.js';
import type { DisplayList, PlanCache, PlanList, Temp } from './display.js';
import type { Item } from './painter.js';
import type { PlanCamera } from '../ctx.js';
import { entryIn } from '../core/lists.js';
import { ctx2d } from '../ui/dom.js';

export function indexById<L extends DisplayList>(dl: L): L & { byId: Map<string, Item[]> } {
  dl.byId = new Map();
  for (const it of dl.items) {
    if (!it.id) continue;
    entryIn(dl.byId, it.id, () => []).push(it);
  }
  // a model group's id draws as its members (hover, highlight); while one is edited the rest is halftone
  indexGroups(dl as L & IndexedList);
  return dl as L & { byId: Map<string, Item[]> };
}

export class PlanView extends CanvasView {
  /** The plan drawn, indexed by element. */
  declare dl: (PlanList & { byId: Map<string, Item[]> }) | null | undefined;
  /** What the plan drawn was drawn from (the project's and the app's epochs, what is hidden for the while). */
  declare dlKey: string | undefined;
  declare kind: string;
  /** What the plan kept between drawings. */
  declare planCache: PlanCache | undefined;
  /** A count of changes of what is hidden for the while. */
  declare tempVer: number;
  constructor(id: string) {
    super(id);
    this.kind = 'plan';
    this.tempVer = 0;
    const cam = app.cams?.get(id) as PlanCamera | undefined;
    if (cam) { this.cx = cam.cx; this.cy = cam.cy; this.k = cam.k; this.fitted = true; }
  }

  displayList() {
    const v = this.view;
    if (!v) return null;
    const key = `${app.doc.epoch}|${this.tempVer}|${drawnKey()}`;
    if (this.dl && this.dlKey === key) return this.dl;
    // what was drawn is kept between drawings, so an edit draws again only what it reaches
    this.planCache ||= planCache();
    this.dl = indexById(buildPlan(app.doc, app.regen, v, { temp: this.temp, sheetNumbers: app.sheetNumbers?.(), cache: this.planCache }));
    this.dlKey = key;
    return this.dl;
  }

  setTemp(temp: Temp | null | undefined) { this.temp = temp; this.tempVer++; this.invalidate(); }

  // a clipped plan (a detail view) fits its clipping
  zoomToFit() {
    const v = this.view;
    if (v?.cropOn && v.crop) { this.zoomToBounds(v.crop, 0.12); return; }
    super.zoomToFit();
  }

  saveCamera() { app.cams?.set(this.id, { cx: this.cx, cy: this.cy, k: this.k }); }

  renderBase() {
    const ctx = ctx2d(this.base);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = canvasBg();
    ctx.fillRect(0, 0, this.base.width, this.base.height);
    const dl = this.displayList(), v = this.view;
    if (!dl || !v) return;
    ctx.save();
    if (v.cropOn && v.crop) {
      const a = this.xf([v.crop.minX, v.crop.minY]), b = this.xf([v.crop.maxX, v.crop.maxY]);
      ctx.beginPath(); ctx.rect(a[0], b[1], b[0] - a[0], a[1] - b[1]); ctx.clip();
    }
    paintItems(ctx, dl.items, this.xf, { dpr: this.dpr, k: this.k * this.dpr, thin: app.thinLines, themed: true, detail: this.pictureDetail() });
    // editing a Custom Object: the rest of the plan goes faint, the edited element stays
    const dim = app.tool?.dimsBase?.(this) as { keep?: readonly string[] } | undefined;
    if (dim) {
      ctx.globalAlpha = 0.6; ctx.fillStyle = canvasBg(); ctx.fillRect(0, 0, this.base.width, this.base.height); ctx.globalAlpha = 1;
      if (dim.keep) paintItems(ctx, dim.keep.flatMap((id: string) => dl.byId?.get(id) || []), this.xf, { dpr: this.dpr, k: this.k * this.dpr, thin: app.thinLines, themed: true });
    }
    ctx.restore();
    if (v.crop && (v.cropVisible || app.selection.has(`crop:${v.id}`))) {
      const a = this.xf([v.crop.minX, v.crop.minY]), b = this.xf([v.crop.maxX, v.crop.maxY]);
      ctx.strokeStyle = isDarkCanvas() ? '#c9d0d8' : '#000'; ctx.lineWidth = this.dpr; ctx.setLineDash([]);
      ctx.strokeRect(a[0], b[1], b[0] - a[0], a[1] - b[1]);
    }
  }
}
