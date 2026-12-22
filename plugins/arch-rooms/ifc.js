// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Rooms in IFC: an IfcSpace per enclosed room, extruded from its outline, in its storey.
import { E, bool, ident } from '../../src/plugin/io.js';
                                                                             
                                                        
                                                              

/** An entity of the IFC file being written. */
                                   
/** A storey of the IFC file: its entity, its placement, its elevation and what it contains. */
                                                                                                                
/** The IFC export (plugins/io-ifc-export, the `ifc` of ifc.export.register's run), as far as this pass uses it. */
                     
               
                            
                                                          
                
                   
                     
                                  
                                                  
                                                                    
                                                   
                                    
                                                                         
                                                                                  
                                    
                                                                           
                                                                 
                                                                                                             
                           
                                                                           
                        
                        
                                              
                            
 

export function ifcRooms(ifc           ) {
  const { regen, S, pgid, oh, pt3, zAxis, axis3, ctxBody, storeyOf, placeIn, pset, qto, identity, shapeRep, pds, profileOf, m2, m3, productOf, count, elements } = ifc;
  for (const el of elements) {
    if (el.cat !== 'room') continue;
    const g                   = regen.get(el.id);
    if (!g?.shape || g.area <= 0) continue;
    const st = storeyOf(el.levelId);
    const pl = placeIn(st);
    const prof = profileOf(g.shape.outer, g.shape.holes);
    if (!prof) continue;
    const solid = S.add('IFCEXTRUDEDAREASOLID', prof, axis3(pt3(0, 0, g.z0 - st.elev)), zAxis, Math.max(g.height, 1));
    const sp = S.add('IFCSPACE', pgid(el), oh, el.number || el.name || 'Room', null, null, pl, pds([shapeRep(ctxBody, 'Body', 'SweptSolid', [solid])]), el.name || null, E('ELEMENT'), E('INTERNAL'), null);
    count('IfcSpace');
    st.spaces.push(sp);
    productOf.set(el.id, { ent: sp, pl, st });
    pset(sp, 'Pset_SpaceCommon', { Reference: ident(el.number || ''), IsExternal: bool(false) });
    identity(sp, el, 'Rooms');
    qto(sp, el.id, 'Qto_SpaceBaseQuantities', [['L', 'Height', g.height], ['A', 'NetFloorArea', m2(g.area)], ['L', 'NetPerimeter', g.perimeter], ['V', 'NetVolume', m3(g.volume ?? 0)]]);
  }
}
