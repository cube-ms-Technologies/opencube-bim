// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The fields of the project's records that the core, or more than one plugin, reads: their types, so
// that tsc checks what is read and written (src/model/doc.js's Rec types any other field as unknown).
// A field a single plugin reads is declared by that plugin, as an addition to these interfaces:
//
//   declare module '../../src/model/fields.js' {
//     interface ElementFields { kioskCount?: number }
//   }
//
// Each field is optional: a record has the fields of its class, its kind or its plugin, not all of them.
// A field its class always has may still be missing from a damaged file: code that reads an element's ends
// or its point asks hasEnds(el) or hasPoint(el) first (below), and a function that needs them takes the
// element as Linear<...> or Placed<...>, so that its callers ask.
// A name has one type whatever the class: where classes keep different values under one name (a duct's
// d is its diameter, a roof by profile's d its direction), it is typed as all of them, and each class's
// code says which it reads (el.d as number). A plugin cannot give a name declared here another type.
// Lengths are in millimetres, angles in radians, points in plan [x, y] or in space [x, y, z].
                                            
                                                                
                                                    
                                            
                                                           
                                                   
                                              
                                            

/** What a view overrides for a class: an override, and false visible when the class is not shown. */
                                                                   
/** A reference of a dimension: an element's (id) face, edge or point (k), at p; where it was (p0), and an offset (o). */
                                                                                                                        
/** A leader of a note, a tag or a keynote: where its arrow ends and where it bends, from the element's point. */
                                                    

/** The fields of an element (src/model/doc.js, ElementRec) that are not its class's alone. */
                                
                     
                                                                                          
           
           
                                                            
           
                                                                             
                    
                   
                                                                           
                
               
                                                 
                    
                                                
                 
                                                               
               
                     
                 
                     
                       
                                                                                  
                     
                                                                     
                  
                
                
                                                             
                 
                                                         
                                                          
                                                                                                                                
                                     
                                     
                                                                                                               
                              
                       
                                 
                     
                           
                      
                  
                      
                     
                       
                     
                      
                                                                                              
             
             
             
                                                                                
                        
               
                  
                 
                 
                
                     
              
              
                 
                                    
                                                                              
                  
                    
                
                
                  
                 
                
                    
                      
                    
                
                 
                  
                    
                   
                                                      
                   
                   
                       
                         
                                                                          
               
                    
                         
                 
                
                     
                                                               
                  
                
                 
                
                 
                                                                                                                        
                         
                   
                    
                    
                   
                                        
                      
                     
                       
                           
                  
                  
                  
              
                                                   
                    
                                                                         
                 
                                      
                
                                                                  
                                    
                                                                                      
                    
                                                                                          
                  
                     
                                                  
                                      
                                                                                   
                                                                  
 

/** A view's own settings, kept while Temporary Settings are on, to put back (src/model/viewLinks.js). */
                                                                                                    

/** The fields of a view (src/model/doc.js, ViewRec) that are not its kind's alone. */
                             
                                                                                                
                   
               
                                                                                     
                  
                    
                    
                           
                    
                                                                                                    
                   
                             
                                                            
                    
                 
                  
                 
                      
                       
                                                                                         
                      
                      
                      
                 
                   
                 
                                                  
                                                                           
                   
                        
                            
                                                                             
                       
                       
                                                         
                                                       
                        
                  
                                                                                    
                                      
                                                  
                    
                           
                       
                  
                           
                     
                   
                                                  
                  
                   
                    
                                                                           
               
                    
                                          
                          
                                                           
                   
                    
                                                                                  
                    
                     
 

/** The fields of a type (src/model/doc.js, TypeRec) that are not its class's alone. */
                             
                    
                                                     
                   
               
                
               
                    
                    
                      
                
               
                 
                                                    
             
             
             
                 
               
                  
                
                
                                                      
                 
                
                       
                    
                   
                          
                                                                        
                   
                                                                                 
                 
 

/** The fields of a material (src/model/doc.js, MaterialRec). */
                                 
                                                                                                     
                 
               
               
                        
                                                     
                   
 

/** The fields of a meta record (src/model/doc.js) that the core reads: an item of a list, and the plugins a file was written with. */
                             
                                                                                              
                
                 
                                                                                                          
                                           
                                      
 

/** The fields of an imported file's record: none the core reads (a plugin that imports files declares its own). */
// biome-ignore lint/suspicious/noEmptyInterface: empty on purpose, for plugins that import files to add their fields to (declaration merging)
                              

/** The fields of an object definition (a family) that the core reads. */
                               
                
                                                                                                                          
               
                    
                    
                                                                               
                   
 

/** A record drawn as a line whose two ends are there (an element, a section view): what hasEnds(e) says of e. */
                                                                
/** An element placed at one point whose point is there: what hasPoint(e) says of e. */
                                                       

const isPoint = (v         )            => {
  if (!Array.isArray(v)) return false;
  const xy            = v;
  return typeof xy[0] === 'number' && typeof xy[1] === 'number';
};
/** Whether an element has its two ends, a and b (a wall, a beam, a grid, a dimension): one from a damaged file may not. */
export const hasEnds =                                         (e   )                 => isPoint(e.a) && isPoint(e.b);
/** Whether an element has its point, p (a column, a component, a tag): one from a damaged file may not. */
export const hasPoint =                            (e   )                 => isPoint(e.p);
