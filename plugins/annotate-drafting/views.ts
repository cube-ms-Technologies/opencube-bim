// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The records of a 2D view and of a legend, as New 2D View and New Legend make them.
import type { Doc } from '../../src/plugin-api/declared.js';

/** A 2D view: a blank view for standard details and diagrams drawn in 2D. */
export function draftingView(doc: Doc, name: string, scale = 10) {
  return { id: doc.newId('v'), kind: 'drafting', name, scale, vg: {}, hidden: [] };
}

/** A legend: a table generated from the project (symbols, materials, line styles and the other kinds of legend: ./legend.js). */
export function legendView(doc: Doc, name: string, content = 'symbols') {
  return { id: doc.newId('v'), kind: 'legend', name, content, scale: 1, vg: {}, hidden: [] };
}
