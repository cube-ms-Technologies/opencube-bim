// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A section's line, heads and depth, and an elevation's arrow, in the plans that show them, with
// the bubble that says where the view is placed.
import * as G from '../../src/core/geom.js';
import { refBubble } from '../../src/views/annoDraw.js';
import { BLACK, sectionGeometry } from '../../src/plugin/views.js';
                                                          
                                                     
                                                        
                                                                   
                                                                                                   

/** What a view's marker is given (views.registerKind(kind, { marker }), src/views/display.js). */
                                
           
               
                                 
                   
                                                                         
                   
             
                                               
               
                                                         
                 
 

/** How a section or elevation marks itself in a plan (views.registerKind(kind, { marker })). */
export function sectionMarker(v            , { doc, regen, range, push, paper, ref }               ) {
  if (v.hideMarker) return;
  const geo = sectionGeometry(doc, regen, v);
  if (!geo) return;
  // a section shows in the plans of the storeys it passes through
  if (!v.elevation && (range.lv < geo.zMin - 1 || range.lv > geo.zMax + 1)) return;
  drawViewMarker(v, geo, push, paper, ref);
}

// ref: where the view is placed ({ view, sheet }), shown split in the bubble; otherwise a short label.
function drawViewMarker(v            , geo                 , push      , paper       , ref                      ) {
  const id = v.id;
  const r = paper(5);
  if (v.elevation) {
    const m = G.mid(geo.a, geo.b);
    const c = G.sub(m, G.mul(geo.look, r * 1.6));
    const tip = G.add(c, G.mul(geo.look, r * 1.6));
    const s1 = G.add(c, G.mul(geo.d, r * 0.95)), s2 = G.sub(c, G.mul(geo.d, r * 0.95));
    push({ id, cat: 'viewMarker', t: 'poly', pts: [s1, tip, s2], fill: '#1d1d1d', z: 97, pick: 'area', viewMarker: true });
    refBubble(push, id, c, r, ref, v.dirName?.[0] || '', paper);
    return;
  }
  push({ id, cat: 'viewMarker', t: 'line', a: geo.a, b: geo.b, stroke: BLACK, w: 'medium', dash: 'center', z: 97, pick: 'edge', viewMarker: true });
  const head = (p           , out           ) => {
    const c = G.add(p, G.mul(out, r));
    const tri = [G.add(c, G.mul(geo.look, r * 1.7)), G.add(c, G.mul(out, -r * 0.2)), G.add(c, G.mul(out, r))];
    push({ id, cat: 'viewMarker', t: 'poly', pts: tri, fill: '#1d1d1d', z: 97, pick: 'none' });
    refBubble(push, id, c, r, ref, String(v.name ?? '').replace(/^Section\s*/i, ''), paper);
  };
  head(geo.a, G.mul(geo.d, -1));
  push({ id, cat: 'viewMarker', t: 'line', a: geo.b, b: G.add(geo.b, G.mul(geo.d, r)), stroke: BLACK, w: 'medium', z: 97, pick: 'edge', viewMarker: true });
  // depth indicator
  push({ id, cat: 'viewMarker', t: 'pl', pts: [geo.a, G.add(geo.a, G.mul(geo.look, geo.depth)), G.add(geo.b, G.mul(geo.look, geo.depth)), geo.b], stroke: '#9aa6b2', w: 'fine', dash: 'dash', z: 96, pick: 'none', onlySelected: true });
}
