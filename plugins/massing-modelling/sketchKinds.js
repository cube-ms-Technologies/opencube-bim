// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The sketch kinds of massing and site planning: masses and line buildings, site limits, zones
// and surface parking, context buildings, roads and railways.
// The sketch tool (src/tools/sketch.js) draws the outline or path; these say what it becomes.
import { app } from '../../src/plugin.js';
import { opt, outerLoops } from '../../src/plugin/tools.js';
import { ensureMassing, massingSettings } from './catalog.js';
import { footprintOf } from './geom.js';
import { shell } from '../../src/plugin/ui.js';
                                                        
                                                                      
                                                                         
                                                                   

/** The sketch tool (src/tools/sketch.js) of a massing kind, with the settings init() gives it. */
                                          
                                                                                              
                                                                        
  
/** An outer loop as an element's outline: its points and the loops inside it. */
                                                                            

function init(t               ) {
  t.massFloors = 6; t.massFloorH = 3000; t.massFn = 'residential'; t.lineW = 12000; t.lineAlign = 'center';
  t.ctxHeight = 12000; t.roadW = 7000; t.roadFlow = 10000; t.roadSpeed = 50;
}
const start = () => ensureMassing(app.doc);

// Floors, floor height and function of a new mass or line building.
const stackOptions = (t               ) => (t.editId ? [] : [
  opt.num('Floors:', t.massFloors, (v        ) => { t.massFloors = Math.max(1, Math.round(v)); }),
  opt.len('Floor Height:', t.massFloorH, (v        ) => { if (v > 0) t.massFloorH = v; }),
  opt.select('Function:', t.massFn, massingSettings(app.doc).functions.map((f) => [f.id, f.name]), (v        ) => { t.massFn = v; }),
]);
const stack = (t               )               => [{ fn: t.massFn, n: t.massFloors, h: t.massFloorH }];

// One element per outer loop, with the loops inside it as holes.
export const perLoop =       (make                                           ) => (t   , r             ) => {
  const out      = [];
  for (const o of outerLoops(r.loops || [])) out.push(make(t, { boundary: o.pts, holes: o.holes }, out.length));
  return out;
};

// Kinds drawn as a path: finishing replaces the path of the one edited, or adds the new one.
export const pathPrompt = (t            ) => `Sketch the ${t.cfg.label.toLowerCase()}'s path, then click Finish (✓).`;
export function finishPath(t            , r             ) {
  const doc = app.doc;
  const el = t.elementsFrom(r)[0]                          ; // (a line building, with its generator, or an element with a path)
  if (!el) { shell().toast('Sketch a path of at least one line.', 'err'); return; }
  doc.run(t.editId ? `Edit ${t.cfg.label}` : t.cfg.label, () => {
    if (t.editId) {
      const gen = el.gen && { ...(doc.el(t.editId)?.gen ?? el.gen), path: el.gen.path, W: el.gen.W, align: el.gen.align };
      doc.setEl(t.editId, gen ? { gen } : { path: el.path });
    } else doc.addEl(el);
  });
  t.done();
}
export const common = { typeCat: null, pick: 'lines', in3d: true, init, start };

/** The kinds, by id: registered with api.sketch.registerKind. */
export const MASSING_SKETCH_KINDS = {
  mass: {
    ...common, label: 'Mass', closed: true, ghost: true,
    edits: (el               ) => el.cat === 'mass' && el.gen?.type !== 'line',
    // a parametric mass is edited as its footprint (and becomes a sketched mass)
    load: (_t               , e            ) => (e.gen ? footprintOf(e)[0]?.outer : null),
    options: stackOptions,
    elements: perLoop((t               , base) => ({ cat: 'mass', levelId: t.levelId, stack: stack(t), name: '', ...base })),
    keep(_t               , patch                     ) { patch.gen = undefined; delete patch.stack; delete patch.name; },
  },
  lineMass: {
    ...common, label: 'Line Building', closed: false, ghost: true,
    edits: (el               ) => el.cat === 'mass' && el.gen?.type === 'line',
    load(t               , e            ) { t.lineW = e.gen?.W ?? t.lineW; t.lineAlign = e.gen?.align || 'center'; return e.gen?.path; },
    prompt: pathPrompt,
    options: (t               ) => [
      ...stackOptions(t),
      opt.len('Depth:', t.lineW, (v        ) => { if (v > 0) t.lineW = v; }),
      opt.select('Path:', t.lineAlign, [['center', 'Centre'], ['left', 'Left edge'], ['right', 'Right edge']], (v           ) => { t.lineAlign = v; }),
    ],
    elements: (t               , r             ) => (r.path ? [{ cat: 'mass', levelId: t.levelId, gen: { type: 'line', path: r.path, W: t.lineW, align: t.lineAlign }, stack: stack(t), name: '' }] : []),
    finish: finishPath,
  },
};
