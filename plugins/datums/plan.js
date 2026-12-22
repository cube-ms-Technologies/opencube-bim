// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 3D lines, reference lines and grids in plans: one pass (planDisplay.register('datums',
// { order: 200 })) over the elements in document order, drawn one at a time from their records.
import * as G from '../../src/core/geom.js';
import { lineGraphics } from '../../src/model/lines.js';
import { BLACK } from '../../src/plugin/views.js';
                                                     
                                                        
                                                                                  
import { hasEnds } from '../../src/plugin/model.js';
                                                        

/** An item of a plan's display list (src/views/display.js): what it draws (t), its element, and its kind's own fields. */
                                                                                   

/** Paper millimetres in plan millimetres. */
                                    

/** What a plan's pass draws an element with (planDisplay.register, src/views/display.js). */
                       
           
                   
                
               
                               
                                                                               
                                                   
                                                       
                                                    
 

/** The pass: 3D lines on the plan's storey, reference lines with their names, grids with their bubbles. */
export const planDatums = {
  elements: [{ cats: ['modelLine', 'refplane', 'grid'], geometry: false, draw: drawDatum }],
};

function drawDatum(ctx             , el               ) {
  const { doc, view, scale, paper, push, pt, seg } = ctx;
  if (!hasEnds(el)) return; // (one from a damaged file, without its ends, is not drawn)
  if (el.cat === 'modelLine' && el.levelId === view.levelId) {
    push({ id: el.id, cat: 'modelLine', t: 'line', a: el.a, b: el.b, ...lineGraphics(doc, el, scale), z: 47, pick: 'edge' });
    pt(el.a, 'end', el.id); pt(el.b, 'end', el.id); pt(G.mid(el.a, el.b), 'mid', el.id); seg(el.a, el.b, el.id);
  } else if (el.cat === 'refplane') {
    push({ id: el.id, cat: 'refplane', t: 'line', a: el.a, b: el.b, stroke: '#2f8f4e', w: 'fine', dash: 'dash', z: 80, pick: 'edge' });
    if (el.name) push({ id: el.id, cat: 'refplane', t: 'text', p: el.b, text: el.name, size: paper(2.2), align: 'left', base: 'bottom', color: '#2f8f4e', z: 80, pick: 'none' });
    seg(el.a, el.b, el.id); pt(el.a, 'end', el.id); pt(el.b, 'end', el.id);
  } else if (el.cat === 'grid') {
    drawGrid(el, push, paper);
    seg(el.a, el.b, el.id); pt(el.a, 'end', el.id); pt(el.b, 'end', el.id);
  }
}

function drawGrid(el                       , push                     , paper       ) {
  const id = el.id;
  const r = paper(4);
  const d = G.norm(G.sub(el.b, el.a));
  push({ id, cat: 'grid', t: 'line', a: el.a, b: el.b, stroke: '#1d1d1d', w: 'thin', dash: 'center', z: 82, pick: 'edge' });
  const bubble = (p           , dir           ) => {
    const c = G.add(p, G.mul(dir, r));
    push({ id, cat: 'grid', t: 'circle', c, r, stroke: '#1d1d1d', fill: '#ffffff', w: 'proj', z: 83, pick: 'area' });
    push({ id, cat: 'grid', t: 'text', p: c, text: el.name || '', size: paper(3.5), align: 'center', base: 'middle', color: BLACK, z: 84, pick: 'none' });
  };
  if (el.bubbleA !== false) bubble(el.a, G.mul(d, -1));
  if (el.bubbleB) bubble(el.b, d);
}
