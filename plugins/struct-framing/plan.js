// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Columns, pillars and beams in plans, one element at a time.
import * as G from '../../src/core/geom.js';
import { PAT_COLOR, BLACK } from '../../src/views/display.js';
                                                        
                                                             
                                                                           
                                                    
import { hasEnds } from '../../src/plugin/model.js';

/** What a plan gives the classes it draws, as this module reads it (src/views/display.js, buildPlan). */
                          
           
                                                     
                     
                                      
                 
                           
                  
                                   
                                                                        
                                                      
                                      
                                                       
                                                               
                                                  
                                                  
                                   
 

// Columns and pillars: cut with their material's fill, or below the cut in outline.
export const planColumns = {
  elements: [{
    cats: ['column', 'acolumn'],
    draw({ doc, R, detail, push, pt, seg, inRange }         , el               , g           ) {
      if (!inRange(g)) return;
      const cut = g.z0 <= R.cut && g.z1 >= R.cut;
      const m = doc.mat(g.mat);
      if (!m) return;
      pt(g.p, 'center', el.id);
      g.outer.forEach((p, i) => { pt(p, 'end', el.id); seg(p, g.outer[(i + 1) % g.outer.length], el.id); });
      if (cut) {
        let fill                                         ;
        if (g.shape === 'I' || g.shape === 'hss' || m.cls === 'Metal') fill = '#2e2e2e';
        else if (detail === 'coarse') fill = '#6b6b6b';
        else fill = { pat: m.cut && m.cut !== 'none' ? m.cut : 'concrete', color: PAT_COLOR };
        push({ id: el.id, cat: el.cat, t: 'shapes', shapes: [{ outer: g.outer, holes: g.holes }], fill, stroke: BLACK, w: 'cut', z: 70, pick: 'area' });
      } else if (g.z1 < R.cut) {
        push({ id: el.id, cat: el.cat, t: 'shapes', shapes: [{ outer: g.outer, holes: g.holes }], stroke: BLACK, w: 'proj', z: 40, pick: 'area' });
      }
    },
  }],
};

// Framing (never cut in a plan). A beam under a slab is dashed: whether one covers it is what it reads of the slabs.
const covered = ({ R, inRange, floorsCover }         , _el               , g         ) => inRange(g) && g.z0 <= R.cut && floorsCover(g);
export const planFraming = {
  elements: [{
    cats: ['beam'],
    reads: covered,
    draw(ctx         , el               , g         ) {
      const { R, detail, struct, push, pt, seg, inRange } = ctx;
      if (!inRange(g)) return;
      const hidden = g.z0 > R.cut || covered(ctx, el, g);
      const dash = hidden ? 'hidden' : null;
      if (hasEnds(el)) { pt(el.a, 'end', el.id); pt(el.b, 'end', el.id); pt(G.mid(el.a, el.b), 'mid', el.id); seg(el.a, el.b, el.id); }
      if (detail === 'coarse') {
        push({ id: el.id, cat: 'beam', t: 'line', a: g.a, b: g.b, stroke: BLACK, w: 'heavy', dash, z: 45, pick: 'edge' });
      } else {
        push({ id: el.id, cat: 'beam', t: 'poly', pts: g.foot, stroke: BLACK, w: 'proj', dash, z: 45, pick: 'area' });
        if (struct) push({ id: el.id, cat: 'beam', t: 'line', a: g.a, b: g.b, stroke: '#666', w: 'fine', dash: 'center', z: 45, pick: 'none' });
      }
    },
  }],
};
