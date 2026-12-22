// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Rooms in plans: each room's area (filled by the view's Colour Fill, picked anywhere inside), a
// marker where a room is not enclosed, and the room boundary lines. One element at a time: the
// rooms of the plan's storey, then its boundary lines.
import { BLACK } from '../../src/plugin/views.js';
import { fillColour,           hasEnds } from '../../src/plugin/model.js';
                                                                                  
                                                                     
                                                        

/** What a plan pass is given (src/views/display.js), as far as this one reads it: paper(mm) is that many millimetres of paper in the model. */
                   
           
               
                   
                                  
               
                            
                                                                                     
                                                   
                                                    
 

const onStorey = (el               , { view, rcp }         ) => !rcp && el.levelId === view.levelId;

/** The pass (planDisplay.register('rooms', ...)). */
export const planRooms = {
  elements: [{
    cats: ['room'], test: onStorey,
    // the Colour Fill colour, from what the room's value is (which may come from its geometry or elsewhere)
    reads: ({ doc, regen, view }         , el               , g           ) => (g.shape ? fillColour(doc, regen, view, el) : null),
    draw({ doc, regen, view, paper, push }         , el               , g           ) {
      if (g.shape) {
        const fill = fillColour(doc, regen, view, el);
        push({ id: el.id, cat: 'room', t: 'shapes', shapes: [g.shape], fill, stroke: null, z: 4, pick: 'area', roomRef: true });
      } else {
        // Not enclosed: draw a small marker so the room can still be found and fixed.
        push({ id: el.id, cat: 'room', t: 'circle', c: el.p, r: paper(2), stroke: '#c0392b', w: 'proj', z: 4, pick: 'area' });
      }
    },
  }, {
    cats: ['roomSep'], test: onStorey, geometry: false,
    draw({ push, pt, seg }         , el               ) {
      if (!hasEnds(el)) return;
      push({ id: el.id, cat: 'roomSep', t: 'line', a: el.a, b: el.b, stroke: BLACK, w: 'thin', z: 41, pick: 'edge' });
      pt(el.a, 'end', el.id); pt(el.b, 'end', el.id); seg(el.a, el.b, el.id);
    },
  }],
};
