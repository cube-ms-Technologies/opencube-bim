// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A schedule on paper: its table, in paper millimetres, drawn with its Table Style (on a sheet, a
// printed page, a PDF page, in DXF).
import { app } from '../../src/plugin.js';
import { scheduleRows } from './scheduleView.js';
import { scheduleTableLayout, scheduleTableItems } from './scheduleTable.js';
import type { Doc, Regen } from '../../src/plugin-api/declared.js';
import type { ViewRec } from '../../src/plugin/model.js';
import type { TableLayout } from './scheduleTable.js';

/** A schedule's table on paper: its rows and columns and its size in paper mm. */
export function scheduleLayout(v: ViewRec, doc: Doc = app.doc, regen: Regen = app.regen) {
  return scheduleTableLayout(v, scheduleRows(doc, regen, v));
}

// How the kind goes on paper (views.registerKind(kind, { paper })): the size of its table, and its items.
export const SCHEDULE_PAPER = {
  info: (view: ViewRec, { doc, regen }: { doc: Doc; regen: Regen }) => { const layout = scheduleLayout(view, doc, regen); return { w: layout.w, h: layout.h, layout }; },
  items: (info: { layout: TableLayout }, frame: { x0: number; x1: number; y0: number; y1: number }) => scheduleTableItems(info.layout, frame),
};
