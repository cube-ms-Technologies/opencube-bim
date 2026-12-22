// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Placed objects in IFC.
import { partsFor } from '../../src/plugin/geometry.js';
                                                            
                                                             
                                              

// An entity the IFC writer has added: its number in the file.
                                
// A storey as the writer keeps it: its entity and placement, its height, and the products it contains.
                                                                                  
// What the IFC writer hands each element's writer (plugins/io-ifc-export, not type-checked yet): the entity writer and the helpers
// placed objects use; the writer's other helpers are not read here.
                     
                                                       
             
                               
                              
                                                                        
                           
                                                                      
                                                           
                            
 

// One placed object (ifc.export.element in src/kernel/api.js): an IfcFurniture, tessellated.
export function ifcFurniture(ifc           , el            , g              , { st, pl, name }                                             )         {
  const { S, pgid, oh, pds, tessBody, count, typeOf, identity } = ifc;
  const body = tessBody(partsFor(el, g, 'medium'), st);
  const ent = S.add('IFCFURNITURE', pgid(el), oh, name, null, name, pl, body ? pds([body]) : null, el.mark || null, null);
  count('IfcFurniture');
  typeOf(el.typeId, 'furniture', ent);
  identity(ent, el, 'Furniture');
  return ent;
}
