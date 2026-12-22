// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A schedule on paper: its table, in paper millimetres, drawn with its Table Style (on a sheet, a
// printed page, a PDF page, in DXF).
import { app } from '../../src/plugin.js';
import { scheduleRows } from './scheduleView.js';
import { scheduleTableLayout, scheduleTableItems } from './scheduleTable.js';
                                                                   
                                                         
                                                      

/** A schedule's table on paper: its rows and columns and its size in paper mm. */
export function scheduleLayout(v         , doc      = app.doc, regen        = app.regen) {
  return scheduleTableLayout(v, scheduleRows(doc, regen, v));
}

// How the kind goes on paper (views.registerKind(kind, { paper })): the size of its table, and its items.
export const SCHEDULE_PAPER = {
  info: (view         , { doc, regen }                            ) => { const layout = scheduleLayout(view, doc, regen); return { w: layout.w, h: layout.h, layout }; },
  items: (info                         , frame                                                    ) => scheduleTableItems(info.layout, frame),
};
