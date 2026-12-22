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
                                                                                     

/** The sketch tool (src/tools/sketch.js) as these kinds use it: its storey, the element it edits, and what each kind keeps on it. */
                      
                  
                         
                      
                      
                        
                                                                                 
                               
                              
 
/** What the sketch drew: its closed loops. */
                                                   
/** A sketched area: an outline with the loops inside it as holes. */
                                                               

const typeId = (cat        ) => { const doc = app.doc; return (doc.type(shell().toolType(cat)) || doc.defaultType(cat))?.id; };
const each = (r          , make                           ) => outerLoops(r.loops).map((o                                          ) => make({ boundary: o.pts, holes: o.holes }));

export const SKETCH_KINDS                                = {
  // room: Pick Room takes the outline of the area enclosed by walls that is clicked
  // toCore: Pick Walls can take the face of the wall's core (Extend into wall)
  floor: {
    label: 'Slab', typeCat: 'floor', closed: true, pick: 'walls', in3d: true, room: true, ghost: true, toCore: true,
    edits: (el               ) => el.cat === 'floor', editInPlan: true,
    init(tool            ) { tool.floorOffset = 0; tool.structural = false; },
    load(tool            , el               ) { tool.floorOffset = el.offset || 0; tool.structural = !!el.structural; },
    planeZ: (tool            ) => app.doc.elev(tool.levelId) + tool.floorOffset,
    options: (tool            ) => [
      opt.len('Height Offset:', tool.floorOffset, (v        ) => { tool.floorOffset = v; }),
      opt.check('Structural', tool.structural, (v         ) => { tool.structural = v; }),
    ],
    elements(tool            , r          ) {
      const tId = typeId('floor');
      return each(r, (base) => ({ cat: 'floor', typeId: tId, levelId: tool.levelId, offset: tool.floorOffset, structural: tool.structural || !!app.doc.type(tId)?.structural, ...base }));
    },
  },
  ceiling: {
    label: 'Ceiling', typeCat: 'ceiling', closed: true, pick: 'walls', in3d: true, room: true, ghost: true,
    edits: (el               ) => el.cat === 'ceiling', editInPlan: true,
    init(tool            ) { tool.ceilingHeight = 2700; },
    load(tool            , el               ) { tool.ceilingHeight = el.offset ?? 2700; },
    planeZ: (tool            ) => app.doc.elev(tool.levelId) + tool.ceilingHeight,
    // a new ceiling starts by picking the room it covers
    ready(tool            ) { if (!tool.editId) tool.setMode('room'); },
    options: (tool            ) => [opt.len('Height Offset:', tool.ceilingHeight, (v        ) => { tool.ceilingHeight = v; })],
    elements(tool            , r          ) {
      const tId = typeId('ceiling');
      return each(r, (base) => ({ cat: 'ceiling', typeId: tId, levelId: tool.levelId, offset: tool.ceilingHeight, ...base }));
    },
  },
  shaft: {
    label: 'Shaft Opening', typeCat: null, closed: true, pick: 'walls', in3d: true,
    edits: (el               ) => el.cat === 'shaft', editInPlan: true,
    init(tool            ) { tool.topLevel = undefined; },
    // its top is the storey above the one sketched on (an edited shaft's own), unless one is chosen
    ready(tool            ) { if (tool.topLevel === undefined) tool.topLevel = app.doc.levelAbove(tool.levelId)?.id || ''; },
    options: (tool            ) => [opt.select('Top Storey:', tool.topLevel || '', levelOptions('Fixed height'), (v        ) => { tool.topLevel = v; })],
    elements: (tool            , r          ) => each(r, (base) => ({ cat: 'shaft', baseLevel: tool.levelId, baseOffset: 0, topLevel: tool.topLevel || null, topOffset: 0, height: 3000, ...base })),
  },
};
