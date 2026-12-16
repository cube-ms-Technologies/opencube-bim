// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the sketch tool (src/tools/sketch.js) draws for a roof: its outline, in a plan or on a
// plane in 3D, each line with the slope it defines or none (the tool's own, for a kind with
// `slopes`). The kind keeps the roof's base offset on the tool and says what the loops become.
import { app } from '../../src/plugin.js';
import { opt, outerLoops } from '../../src/plugin/tools.js';
import { shell } from '../../src/plugin/ui.js';
import type { PointLike } from '../../src/core/geom.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { SketchLoop, SketchTool } from '../../src/plugin/tools.js';

/** The sketch tool as the roof's kind uses it, with the base offset the kind keeps on it. */
type RoofSketch = SketchTool & { roofOffset: number };

const typeId = (cat: string) => { const doc = app.doc; return (doc.type(shell().toolType(cat)) || doc.defaultType(cat))?.id; };

export const ROOF_KIND = {
  label: 'Roof', typeCat: 'roof', closed: true, pick: 'walls', slopes: true, in3d: true, ghost: true,
  // (roofs by profile and on a face are edited by their own tools)
  edits: (el: ElementRecord) => el.cat === 'roof' && !el.form, editInPlan: true,
  init(tool: RoofSketch) { tool.roofOffset = 0; },
  load(tool: RoofSketch, el: ElementRecord) { tool.roofOffset = el.baseOffset || 0; },
  planeZ: (tool: RoofSketch) => app.doc.elev(tool.levelId) + tool.roofOffset,
  options: (tool: RoofSketch) => [opt.len('Base Offset:', tool.roofOffset, (v: number) => { tool.roofOffset = v; })],
  elements(tool: RoofSketch, r: { loops: SketchLoop[] }) {
    const tId = typeId('roof');
    return outerLoops(r.loops).map((o: SketchLoop & { holes: PointLike[][] }) => ({ cat: 'roof', typeId: tId, levelId: tool.levelId, baseOffset: tool.roofOffset, slopes: o.slopes, boundary: o.pts, holes: o.holes }));
  },
};
