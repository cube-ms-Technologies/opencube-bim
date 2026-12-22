// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The shapes the IFC import reads a file into and is driven by (./ifcImport.js gives the public ones out).
                                                                    
                                                    
                                                            
                                                                   
                                                     
                                               

/** The colour of a mesh's geometry: red, green, blue and opacity, from 0 to 1. */
                                     
/** A mesh as web-ifc gives it: the product it is of, and its geometries, each with its placement (a 4 x 4 matrix, by column) and colour. */
                                       
/** An entity of the file as web-ifc reads it: its type code, its id, and its attributes by their IFC names (a value, a reference or a list of them). */
// biome-ignore lint/suspicious/noExplicitAny: web-ifc does not type an entity's attributes; each reader knows the IFC class it reads
                                                                                       
/** An attribute's value as web-ifc reads it: a value, a reference, or a list of them (web-ifc's are not typed). */
// biome-ignore lint/suspicious/noExplicitAny: web-ifc does not type attribute values (see IfcEntity)
                          
/** An entity's id (express id); null or undefined where a reference is missing. */
                                           
/**
 * A profile in its own plane (mm): its outline and holes, the frame it is placed in, its kind and the sizes
 * of its kind: a rectangle (x by y; hss: hollow, of wall t), a circle (diameter d), an I (overall width bf
 * and depth d, web tw, flanges tf), or any other outline.
 */
                                                                        
                                                             
                                
                                                                                      
                    
  
/** An extruded solid: its frame, its direction in the world and depth, its profile and the world point of a profile point, the solids cut from it, and the frame it was found in. */
                                                                                                                                      
/** A property set of an entity: its name and its values by property name. */
                                                                                 
/** How a material looks, as a file says it: its class, colour (#rrggbb) and transparency (0 to 1). */
                                                                                     
/** A layer of a wall's or a slab's type as the import reads it: its material, thickness and function, and whether it is the core. */
                                                                                                    
/** What a wall read in keeps for the doors and windows in it (plugins/arch-walls/ifcRead.js). */
                                                                                                                               
/** Progress: what the import is doing (a phase, or the key of a reader), and how far it has got. */
                                                                        
/** How an import runs (importIFC). */
                                
                                                                                                      
                                
                                 
                                                                                              
                  
                                                                      
                        
                                                                                           
                         
                                     
                  
             
 
/** What an import made: of each kind, the warnings, the storeys it made, how long it took and the file's schema. */
                                                                                                                                                            
/** A reader of IFC classes (ifc.import.register): what reads each product of its classes, or what reads what it finds itself. */
                                                                       
                                                                                         
                                                                             
  
/** A worker's globals, where FileReaderSync is. */
                                                                                                                              
