// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Section and elevation passes for the core classes, drawn after the cut: the view's own
// annotations and its detail views. src/builtin.js registers them in this order via
// sectionDisplay.register(key, { order, draw(ctx) }) (src/kernel/api.js); plugins/views-sections runs them.
import { annotations } from '../kernel/api.js';
import { elementShown } from './display.js';
import { drawDetailMarker } from './annoDraw.js';
import { detailRect } from '../model/views.js';
                                                                                                       
                                                    
                                                         
                                             
                                              

/** A section's geometry (src/views/display.js sectionGeometry): its line from a to b, L long, along d, looking along look, depth deep, from zMin to zMax. */
                                                                                                                                    

/** What a section pass draws with: the view, its geometry and its drawing so far (plugins/views-sections builds it, with the cut drawn). */
                             
           
               
                   
                  
                                                                                                        
                                                                                
                       
                                                                                                       
                                                                                                                
                
                                                                                       
                                      
                                       
                        
              
              
                 
            
                                                                 
                                  
             
             
               
               
                 
                                           
                                        
 


// ---------------------------------------------------------------- annotations in this view
function sectionAnnotations(ctx            )       {
  const { doc, regen, view, geo, snaps, scale, paper, push, temp } = ctx;
  // snap points and segments the classes report
  const pt = (p          , kind        , id        ) => snaps.pts.push({ p, kind, id });
  const seg = (a          , b          , id        ) => snaps.segs.push({ a, b, id });
  const shownHere = (x               ) => elementShown(view, x, temp);
  for (const el of doc.elements()) {
    if (el.viewId !== view.id || !elementShown(view, el, temp)) continue;
    annotations.get(el.cat)?.(doc, el, push, paper, { regen, view, kind: 'section', geo, scale, pt, seg, shown: shownHere }); // annotations.register (src/kernel/api.js)
  }
}

// ---------------------------------------------------------------- detail views of this section
function sectionDetails(ctx            )       {
  const { doc, view, geo, opts, paper, push } = ctx;
  if (view.vg?.viewMarker?.visible !== false) {
    for (const v of doc.c.views.values()) {
      if (!v.callout || v.parentId !== view.id) continue;
      drawDetailMarker(v, detailRect(v, view, geo), push, paper, opts.sheetNumbers?.get(v.id));
    }
  }
}

/** The passes above: [key, draw(ctx), order]. */
export const SECTION_PASSES                                                                  = [
  ['annotations', sectionAnnotations, 30],
  ['details', sectionDetails, 40],
];
