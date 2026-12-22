// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What Review Warnings says of a ramp (g: its geometry), and what drags on one in a plan.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
                                                              
                                                                      
                                                  

/** What a grip draws its drag with (src/views/canvasView.js, overlayGfx), as these grips use it. */
                                                                                   

export function rampWarnings(_e               , g                            ) {
  const out           = [];
  if (g && 1 / g.slope < g.x - 0.05) out.push(`Ramp: its slope of 1 : ${Math.round(10 / g.slope) / 10} is steeper than the type's maximum of 1 : ${g.x}. Lengthen its runs (Edit Sketch) or lower its top.`);
  if (g?.runs.some((r) => r.len > g.maxRun + 1)) out.push(`Ramp: a run is longer than the type's Maximum Incline Length (${Math.round(g.maxRun)} mm). Split it with a landing.`);
  return out;
}

// Each run's start and end drag (the ramp's slope follows the new length).
export function rampGrips(el               ) {
  const id = el.id, out                                                                                                                                    = [];
  (el.runs || []).forEach((r         , i        ) => {
    for (const k of ['a', 'b']         ) {
      out.push({
        id, p: r[k], drag: () => {}, hint: 'Drag the run end. The slope follows the run length.',
        overlay: (g, cur) => { if (cur) g.line(k === 'a' ? cur : r.a, k === 'b' ? cur : r.b, { w: 2 }); },
        drop: (cur) => { if (G.dist(cur, k === 'a' ? r.b : r.a) > 100) app.doc.run('Drag Run End', () => app.doc.setEl(id, { runs: (el.runs ?? []).map((q         , j        ) => (j === i ? { ...q, [k]: cur } : q)) })); },
      });
    }
  });
  return out;
}
