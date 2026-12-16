// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the sketch tool (src/tools/sketch.js) draws for a hatch area: closed loops in the view it
// is drawn in (a plan, a section, a 2D view, a legend or a sheet), each outer loop a hatch area
// with the loops inside it as holes.
import { outerLoops } from '../../src/plugin/tools.js';
import type { SketchKindDef } from '../../src/plugin-api/declared.js';

export const HATCH_KIND: SketchKindDef = {
  label: 'Hatch Area', typeCat: null, closed: true, pick: 'lines', viewSpecific: true,
  elements: (tool, r) => outerLoops(r.loops ?? []).map((o) => ({ cat: 'region', viewId: tool.viewId, pattern: 'diag', boundary: o.pts, holes: o.holes })),
};
