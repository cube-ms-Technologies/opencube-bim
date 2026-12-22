// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Footings in plans, one at a time: cut with a concrete fill, or below the cut in outline (dashed
// under a slab: whether one covers it is what a footing reads of the slabs).
import { BLACK, PAT_COLOR } from '../../src/views/display.js';
                                                        
                                                             
                                                                      
                                            

/** A plan's view range: the height of its cut plane and of its bottom. */
                                                  
/** What a plan gives the classes it draws, as this module reads it (src/views/display.js, buildPlan). */
                   
               
                                   
                                                                 
                                                      
                                      
                                                       
                                                  
                                      
 

const inView = (R           , g            ) => !(g.z1 < R.depth - 1 || g.z0 > R.cut);
const covered = ({ R, floorsCover }         , _el               , g            ) => inView(R, g) && !(g.z0 <= R.cut && g.z1 >= R.cut) && floorsCover(g);

export const planFootings = {
  elements: [{
    cats: ['footing'],
    reads: covered,
    draw(ctx         , el               , g            ) {
      const { R, push, pt, seg } = ctx;
      if (!inView(R, g)) return;
      const cut = g.z0 <= R.cut && g.z1 >= R.cut;
      const dash = covered(ctx, el, g) ? 'hidden' : null;
      for (const s of g.shapes) {
        if (cut) push({ id: el.id, cat: 'footing', t: 'shapes', shapes: [s], fill: { pat: 'concrete', color: PAT_COLOR }, stroke: BLACK, w: 'cut', z: 25, pick: 'area' });
        else push({ id: el.id, cat: 'footing', t: 'shapes', shapes: [s], stroke: BLACK, w: 'proj', dash, z: 16, pick: 'area' });
        s.outer.forEach((p, i) => { pt(p, 'end', el.id); seg(p, s.outer[(i + 1) % s.outer.length], el.id); });
      }
      if (g.p) pt(g.p, 'center', el.id);
    },
  }],
};
