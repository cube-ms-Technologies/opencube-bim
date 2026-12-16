// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the sketch tool (src/tools/sketch.js) draws for this plugin: the outline of a slab, a
// ceiling or a shaft, in a plan or on a plane in 3D. Each kind keeps its settings on the tool, adds
// its Tool Options, and says what the loops become: one element for each outer loop, with the loops
// inside it as holes.
import { app } from '../../src/plugin.js';
import { outerLoops } from '../../src/plugin/tools.js';
import { opt, levelOptions } from '../../src/tools/tool.js';
import { shell } from '../../src/plugin/ui.js';
import type { ElementRecord, SketchKindDef } from '../../src/plugin-api/declared.js';

/** The sketch tool (src/tools/sketch.js) as these kinds use it: its storey, the element it edits, and what each kind keeps on it. */
interface SlabSketch {
  levelId: string;
  editId?: string | null;
  floorOffset: number;
  structural: boolean;
  ceilingHeight: number;
  /** A shaft's top storey ('' for a fixed height; undefined until it is set). */
  topLevel: string | undefined;
  setMode(mode: string): void;
}
/** What the sketch drew: its closed loops. */
interface Sketched { loops: { pts: number[][] }[] }
/** A sketched area: an outline with the loops inside it as holes. */
interface Outline { boundary: number[][]; holes: number[][][] }

const typeId = (cat: string) => { const doc = app.doc; return (doc.type(shell().toolType(cat)) || doc.defaultType(cat))?.id; };
const each = (r: Sketched, make: (base: Outline) => object) => outerLoops(r.loops).map((o: { pts: number[][]; holes: number[][][] }) => make({ boundary: o.pts, holes: o.holes }));

export const SKETCH_KINDS: Record<string, SketchKindDef> = {
  // room: Pick Room takes the outline of the area enclosed by walls that is clicked
  // toCore: Pick Walls can take the face of the wall's core (Extend into wall)
  floor: {
    label: 'Slab', typeCat: 'floor', closed: true, pick: 'walls', in3d: true, room: true, ghost: true, toCore: true,
    edits: (el: ElementRecord) => el.cat === 'floor', editInPlan: true,
    init(tool: SlabSketch) { tool.floorOffset = 0; tool.structural = false; },
    load(tool: SlabSketch, el: ElementRecord) { tool.floorOffset = el.offset || 0; tool.structural = !!el.structural; },
    planeZ: (tool: SlabSketch) => app.doc.elev(tool.levelId) + tool.floorOffset,
    options: (tool: SlabSketch) => [
      opt.len('Height Offset:', tool.floorOffset, (v: number) => { tool.floorOffset = v; }),
      opt.check('Structural', tool.structural, (v: boolean) => { tool.structural = v; }),
    ],
    elements(tool: SlabSketch, r: Sketched) {
      const tId = typeId('floor');
      return each(r, (base) => ({ cat: 'floor', typeId: tId, levelId: tool.levelId, offset: tool.floorOffset, structural: tool.structural || !!app.doc.type(tId)?.structural, ...base }));
    },
  },
  ceiling: {
    label: 'Ceiling', typeCat: 'ceiling', closed: true, pick: 'walls', in3d: true, room: true, ghost: true,
    edits: (el: ElementRecord) => el.cat === 'ceiling', editInPlan: true,
    init(tool: SlabSketch) { tool.ceilingHeight = 2700; },
    load(tool: SlabSketch, el: ElementRecord) { tool.ceilingHeight = el.offset ?? 2700; },
    planeZ: (tool: SlabSketch) => app.doc.elev(tool.levelId) + tool.ceilingHeight,
    // a new ceiling starts by picking the room it covers
    ready(tool: SlabSketch) { if (!tool.editId) tool.setMode('room'); },
    options: (tool: SlabSketch) => [opt.len('Height Offset:', tool.ceilingHeight, (v: number) => { tool.ceilingHeight = v; })],
    elements(tool: SlabSketch, r: Sketched) {
      const tId = typeId('ceiling');
      return each(r, (base) => ({ cat: 'ceiling', typeId: tId, levelId: tool.levelId, offset: tool.ceilingHeight, ...base }));
    },
  },
  shaft: {
    label: 'Shaft Opening', typeCat: null, closed: true, pick: 'walls', in3d: true,
    edits: (el: ElementRecord) => el.cat === 'shaft', editInPlan: true,
    init(tool: SlabSketch) { tool.topLevel = undefined; },
    // its top is the storey above the one sketched on (an edited shaft's own), unless one is chosen
    ready(tool: SlabSketch) { if (tool.topLevel === undefined) tool.topLevel = app.doc.levelAbove(tool.levelId)?.id || ''; },
    options: (tool: SlabSketch) => [opt.select('Top Storey:', tool.topLevel || '', levelOptions('Fixed height'), (v: string) => { tool.topLevel = v; })],
    elements: (tool: SlabSketch, r: Sketched) => each(r, (base) => ({ cat: 'shaft', baseLevel: tool.levelId, baseOffset: 0, topLevel: tool.topLevel || null, topOffset: 0, height: 3000, ...base })),
  },
};
