// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a tag reads of its element (the class says it), and where a new tag of a door or window sits.
import { categories } from '../kernel/api.js';
                                                 
                                                    
                                                       
                                                               

/** What the class of an element says a tag of it reads and where it sits (`tag` in categories.register, src/kernel/api.js). */
                          
                                                                       
                                       
                  
                                 
               
                 
                                                          
                                 
                                                   
                                         
 

/** A tag's content: what its element's class says, its blank lines after the first left out. */
                                             
                    
                                
              
              
 

// The class's `tag`, as it is called here (type: null for an element without one).
                                                                                                                                     

/** How far a new tag of a door or window sits from the wall's face, in mm at 1:100. */
export const TAG_OFF = 600;

/**
 * A tag's anchor, label lines and shape, as the class of its element says them (`tag` in its
 * definition), or null when the element is gone or its class says nothing.
 */
export function tagContent(doc     , regen       , tag               )                    {
  const el = doc.el(tag.hostId          );
  const says = el && categories.get(el.cat)?.tag                     ;
  if (!says) return null;
  const g = regen.get(el.id);
  const c = says(el, g, { doc, type: el.typeId ? doc.type(el.typeId) : null });
  if (!c?.anchor) return null;
  return { ...c, lines: c.lines.filter((l, i) => l !== '' || i === 0), shape: c.shape || 'box', cat: el.cat, rot: c.rot || 0 }              ;
}
