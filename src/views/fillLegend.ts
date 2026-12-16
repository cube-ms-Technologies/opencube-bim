// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Colour Fill legends placed in plan views, and the plan pass that draws them (after the coloured
// classes). The fill engine is src/model/colourFill.js.
import * as G from '../core/geom.js';
import { viewFill, fillById, legendRows } from '../model/colourFill.js';
import { fmtArea } from '../core/units.js';
import type { PointLike } from '../core/geom.js';
import type { Doc } from '../model/doc.js';
import type { LegendRow } from '../model/colourFill.js';
import type { Regen } from '../geometry/regen.js';
import type { ElementRecord, ViewRecord } from '../plugin-api/declared.js';
import type { Item, Push } from './painter.js';
import type { Paper } from './annoDraw.js';
import { hasPoint } from '../model/fields.js';

/** What planFillLegends draws with, of buildPlan's pass context (src/views/display.js). */
export interface LegendPass {
  push: Push;
  pt: (p: PointLike, kind: string, id?: string) => unknown;
  shown: (el: ElementRecord) => boolean;
  paper: Paper;
}

const BLACK = '#000000';

/** The Colour Fill legends placed in a plan (or in the plan it is a part of). h: { push, pt, shown, paper } from buildPlan. */
export function planFillLegends(doc: Doc, regen: Regen, view: ViewRecord, h: LegendPass) {
  const { push, pt, shown, paper } = h;
  for (const el of doc.elements()) {
    if (el.cat !== 'fillLegend' || !(el.viewId === view.id || (view.partOf && el.viewId === view.partOf)) || !shown(el) || !hasPoint(el)) continue;
    drawFillLegend(doc, regen, view, el, push, paper);
    pt(el.p, 'end', el.id);
  }
}

/**
 * A Colour Fill legend: the view's colour fill (or the legend's own, el.fill) as a title and a row per
 * value or range, a swatch and its label (with how many, and their area, when asked).
 * el: { cat: 'fillLegend', viewId, p (top-left), fill?, showCount?, showArea?, allStoreys? }
 */
export function drawFillLegend(doc: Doc, regen: Regen, view: ViewRecord, el: ElementRecord, push: Push, paper: Paper) {
  if (!hasPoint(el)) return;
  const f = el.fill ? fillById(doc, el.fill) : viewFill(doc, view);
  const rows = f ? legendRows(doc, regen, f, { levelId: el.allStoreys ? null : view.levelId }) : [];
  const ts = paper(2.5), rh = paper(6), sw = paper(9), sh = paper(4.2), gap = paper(2.5);
  const x0 = el.p[0], y0 = el.p[1];
  const title = f ? f.title || f.name : 'Colour Fill';
  const items: Item[] = [];
  const it = (o: Item) => items.push({ id: el.id, cat: 'fillLegend', z: 94, pick: 'none', ...o });
  it({ t: 'text', p: [x0, y0], text: title, size: ts * 1.2, align: 'left', base: 'top', color: BLACK, bold: true });
  let y = y0 - ts * 1.2 - paper(2.5);
  let w = title.length * ts * 1.2 * 0.62;
  const label = (r: LegendRow) => [r.label, el.showCount ? `(${r.count})` : '', el.showArea && r.area ? fmtArea(r.area) : ''].filter(Boolean).join('  ');
  if (!f) it({ t: 'text', p: [x0, y], text: 'No Colour Fill in this view', size: ts, align: 'left', base: 'top', color: '#777777' });
  else if (!rows.length) it({ t: 'text', p: [x0, y], text: 'Nothing to colour yet', size: ts, align: 'left', base: 'top', color: '#777777' });
  for (const r of rows) {
    const box = [[x0, y], [x0 + sw, y], [x0 + sw, y - sh], [x0, y - sh]];
    it({ t: 'shapes', shapes: [{ outer: box, holes: [] }], fill: r.color || null, stroke: BLACK, w: 'thin' });
    const txt = label(r);
    it({ t: 'text', p: [x0 + sw + gap, y - sh / 2], text: txt, size: ts, align: 'left', base: 'middle', color: BLACK });
    w = Math.max(w, sw + gap + txt.length * ts * 0.62);
    y -= rh;
  }
  if (!rows.length) y -= rh;
  const pad = paper(2);
  const frame = [[x0 - pad, y0 + pad], [x0 + w + pad, y0 + pad], [x0 + w + pad, y + rh - sh - pad], [x0 - pad, y + rh - sh - pad]];
  // the frame picks the legend (it can be selected, moved and deleted like a text note)
  push({ id: el.id, cat: 'fillLegend', t: 'poly', pts: frame, stroke: BLACK, w: 'fine', z: 93, pick: 'area' });
  for (const x of items) push(x);
  return { w, h: y0 - y, frame: G.bbox(frame) };
}
