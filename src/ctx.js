// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Shared application context. app.js fills it; every other module reads from it,
// so modules never import each other in a cycle just to reach the app. AppContext below says what
// each of its members is; src/plugin-api/app.ts (PluginApp) says what a plugin may rely on.
import { Emitter } from './core/events.js';
                                                     
                                                       
                                                     
                                                            
                                                 
                                          
                                                   
                                         
                                                           
                                                   
                                            
                                               
                                                   
                                               
                                                 
                                           
                                             
                                           
                                               
                                                    
                                                  
                                                  

/**
 * The user's preferences, kept in this browser (localStorage, src/app.js): each key is missing until
 * it is first set, and the app takes its default then. A plugin declares a key of its own by
 * augmenting this interface, as for AppContext.
 */
                        
                                                                                                   
                    
                                                                                                
                
                                                                       
                                      
                                                                         
                              
                                                                                               
                      
                                          
                                                                                                                                   
                    
                           
                                                                                                            
                      
                           
                                                                 
                          
                              
                                                          
                                
                                                                                                                                                              
                      
                     
                          
                    
                                                                                                                                            
                        
                      
                         
                                                                      
                           
 

/** Which snaps are on (Settings > Snaps): each kind of point, the angle and length steps, and all of them (enabled). */
                               
                   
               
               
               
                  
                
                
                 
                  
 

/** A snap override for the next pick (SE, SM, ...): the one kind of point snapped to, or 'off' for none. */
                                                                                      

/** What a left-drag does in a view, when it neither selects nor runs the tool (the view bar's Orbit and Pan). */
                                      

/** Where a plan, section or drafting view looks: its centre (mm) and its scale (px per mm). */
                                                                 

/**
 * Each tool's settings, remembered while the app runs, so a tool starts as it was last left: a key is
 * missing until its tool first sets it. The kernel's tools' keys are here; a plugin declares its tools'
 * keys by augmenting this interface, as for AppContext.
 */
                             
                                   
                      
                                                                     
                        
                                                                                                     
                                                    
 

/** What src/ui/commands.js adds to the command registry: the interface's own helpers. */
                                 
                                                                                                                      
                                                   
                                                        
                     
                                                 
                            
 

/**
 * The app's shared context (`app`): the open project, the selection, the interface and what goes
 * with them.
 *
 * The members without a `?` are set as the app starts (src/app.js) and its first project opens, and are
 * there from then on: doc, regen and selection are null until the app has started and a project is open
 * (and tool is not set), and every module reads them only after that, so none of them is typed as
 * possibly missing. ui is the exception: plugins are activated before the interface is made, and a
 * plugin's activate() is the code most likely to reach for it too soon, so it is typed as possibly
 * missing, and code that runs only once the app has started reaches it through shell(), which says so when
 * it is not there yet. The other members with
 * a `?` are set by some code or a plugin when it needs them, and may be missing.
 *
 * A plugin that keeps something of its own on `app` declares it, where it sets it, by augmenting this
 * interface, which is stripped with the other types:
 * `declare module '../../src/ctx.js' { interface AppContext { kioskCount?: number } }`
 * (the path is the one to src/ctx.js from the plugin's module). A member not declared is an error.
 */
                             
                          
           
                                                                                                  
               
                                                                                                             
                         
                                                                                                                                   
               
                                                                                                
               
                                                                                              
                                               
                            
                      
                                                      
                                    
                                                                                                           
                                                   
                                         
                         
                                                                                                                                       
                                           
                                                                            
                          
                                                     
                     
                                                                                   
                          
                                                   
                     
                                        
                   
                                                            
                                             
                                         
                          
                                                     
                     
                                                                                        
                            
                                                                                                                 
                                                                                                                             
             
                              
               
                             
                   
                                               
                   
                    
                 
                                          
                       
                                                      
             

                                                                                                 
                        
                                                                         
                               
                                   
                   
                                                                        
                         
                                                                               
                        
     
                                                                                                                      
                                                                                          
     
                                                    
 

export const app = {
  doc: null,        // model/doc.js Doc
  regen: null,      // geometry/regen.js Regen
  selection: null,  // Set of element ids
  bus: new Emitter(), // core/events.js Emitter: 'command', 'selection', 'docattach', 'docchange', 'viewactivate', 'ready', 'actionRefused', ...
}                         ;

/** The interface, for code that runs only once the app has started (a tool, a command, a panel, a dialog): app.ui,
 *  or an error that says it is not there yet (as in a plugin's activate(), which runs before it is made). */
export function shell()        {
  const ui = app.ui;
  if (!ui) throw new Error("The interface is not there yet: this runs only once the app has started (not in a plugin's activate()).");
  return ui;
}
