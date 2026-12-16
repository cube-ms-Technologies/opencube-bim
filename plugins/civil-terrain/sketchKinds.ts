// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The sketch kind of terrain, from an outline (other civil plugins register their own kinds). The sketch
// tool (src/tools/sketch.js) draws the outline; this says what it becomes.
import { app } from '../../src/plugin.js';
import { opt, outerLoops, type SketchTool } from '../../src/plugin/tools.js';
import { shell } from '../../src/plugin/ui.js';
import type { Vec2 } from '../../src/core/geom.js';

/** What a sketch makes (tool.loops()): its closed loops, or its path. */
export interface SketchResult { loops?: { pts: Vec2[] }[]; path?: Vec2[] }
/** The sketch tool of terrain, with its elevation (above the storey, mm). */
export type TopoSketch = SketchTool & { topoElev: number };

// The type new elements of a class get: the one chosen in the type picker, or the class's default.
export const typeId = (cat: string): string | undefined => { const doc = app.doc; return (doc.type(shell().toolType(cat)) || doc.defaultType(cat))?.id; };
export const onStorey = <K extends string>(key: K) => (t: SketchTool & { [P in K]: number }) => app.doc.elev(t.levelId) + t[key];

/** The kinds, by id: registered with api.sketch.registerKind. */
export const CIVIL_SKETCH_KINDS = {
  topo: {
    label: 'Terrain', typeCat: 'topo', closed: true, pick: 'lines', in3d: true, ghost: true,
    init(t: TopoSketch) { t.topoElev = 0; },
    planeZ: onStorey('topoElev'),
    options: (t: TopoSketch) => [opt.len('Elevation:', t.topoElev, (v: number) => { t.topoElev = v; })],
    // flat ground at the elevation, a point at each corner
    elements(t: TopoSketch, r: SketchResult) {
      const z = app.doc.elev(t.levelId) + t.topoElev, tId = typeId('topo');
      return outerLoops(r.loops || []).map((o: { pts: Vec2[] }) => ({ cat: 'topo', typeId: tId, levelId: t.levelId, boundary: o.pts, points: o.pts.map((p) => [p[0], p[1], z]) }));
    },
  },
};
