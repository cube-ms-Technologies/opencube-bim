// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Object Editor's shapes: the object it edits (a family: its properties, types, forms and plan symbols, and
// what evaluating it gives) and the editor's own state (./session.js holds the open one).
                                                    
                                                           
                                                    
                                                                

// ---------------------------------------------------------------- the object, as types
/** A value of a property: a length, number or angle, Yes/No, or a material's id or a text. */
                                                   
/** Property values, by the property's name. */
                                                
/** Every property's value for a type (resolveValues), and the message of each formula that failed. */
                                                                            

/**
 * A property of an object: its kind (len, num, angle, bool, material, text: KINDS), the group it is
 * listed under, whether it is an occurrence property (set on each placed element), and its formula
 * ('' for none).
 */
                                                                                                                 
/** A type of an object: its name and its property values. */
                                                             
/** A sweep's profile: a rectangle w by h, or a circle of diameter d, sitting on its path or centred on it (just). */
                                                                                         

/**
 * A form (fam.solids) or a plan symbol (fam.symbolic) of an object, as it is saved: a form says its
 * kind, a symbol its t, and each has the fields of its kind. Fields are numbers or formulas (Expr);
 * a point is two of them, in its view's or working plane's coordinates.
 */
                             
                                                                          
                
                                                                    
             
                
                                           
                 
                                                
               
                                                        
                   
                       
                                                   
                 
                                                         
                 
                                                             
                                                             
                                                                                      
                           
                                                                                        
                                    
                                             
                                  
                       
                                                               
                                                                     
                           
 

/** An object (a family record): a library object the editor opens, or a custom object's definition. */
                         
              
               
                                                                 
              
                                                  
                    
                        
                      
                       
                         
                                                                           
                                             
 

/** A form as the current type makes it (evaluateFamily): its mesh (voidPart for a void), its outline in each drawing view, or what is wrong with it. */
                                
                
                  
                      
                 
                  
                   
                  
                 
                    
                   
 
/** A plan symbol as the current type makes it. */
                                                                                                     
/** The object evaluated for the current type. */
                                                                                                                                    

// ---------------------------------------------------------------- the editor, as types
/** A tool of the editor's ribbon. */
                                                                                                                             
/** What the ribbon shows of a tool, and its prompt (hints: one for each phase of its sketch). */
                                                                                                       
/** What is selected: a form (solid) or a plan symbol (sym), by its index. */
                                                             
/** A sketch in progress, in one view: its points so far, the phase it is in, and what earlier phases gave (a revolve's axis, a blend's base). */
                                                                                                                                                                            
/** The floating window, in pixels. */
                                                                         
/** How the editor shows: filling the screen, floating, or minimised to a bar. */
                                           
/** A view's pane, with its button that shows it alone. */
                                                                    
/** What the editor remembers between sessions (localStorage). */
                                                                                                             

/** The open editor: the object, the selection and the sketch, its history, and its window. */
                         
              
                  
                      
                                                                                                           
                    
                   
                   
               
                         
                        
                                                                
                                   
                    
                                                                                
                 
             
             
                 
                                                                        
                  
                            
                          
                          
                                                                                                           
                                                                  
                                           
                                                    
               
                                  
                        
                                    
                                    
                       
                       
                              
                        
                            
                              
                              
                             
                             
                           
                           
                          
                         
                           
                                              
                     
                                  
                       
                          
                            
                          
                         
                           
 
/** What Edit Object and New Object open: a loaded object, a built-in type as an editable copy (with the elements that switch to it), or a new object of a class. */
                                                                                                    
