// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A roof in plans, drawn one element at a time among floors, ceilings and shafts, in the order of
// the document (planDisplay.element in src/kernel/api.js).
import { BLACK } from '../../src/plugin/views.js';
                                                        
                                                             
                                                                             
                                         

/** What a plan gives the classes it draws, as this module reads it (src/views/display.js, buildPlan). */
                   
               
                                                                              
                                                 
                                   
                                                      
                                                       
 

/** A roof in plans: its faces where the plan sees it, its outline dashed where it is above. */
export function planRoof(ctx         , el               ) {
  const { regen, R, push, pt, seg } = ctx;
  const g                 = regen.get(el.id);
  if (!g) return;
  if (g.z0 <= R.cut + 1 && g.z1 >= R.depth - 1) {
    for (const f of g.faces) for (const s of f.shapes) for (const ring of [s.outer, ...s.holes]) {
      push({ id: el.id, cat: 'roof', t: 'pl', pts: ring, closed: true, stroke: BLACK, w: 'proj', z: 14, pick: 'edge' });
      ring.forEach((p, i) => { pt(p, 'end', el.id); seg(p, ring[(i + 1) % ring.length], el.id); });
    }
  } else if (g.z0 <= R.top + 600 && g.z0 > R.cut) {
    push({ id: el.id, cat: 'roof', t: 'pl', pts: g.outline, closed: true, stroke: BLACK, w: 'thin', dash: 'hidden', z: 14, pick: 'edge' });
  }
}
