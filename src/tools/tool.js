// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Base class for interactive tools. The active view forwards pointer events with snapped
// points in view coordinates (plan: model XY in mm; section: u along the section, z).
import { app, shell } from '../ctx.js';
                                           
                                                                   
                                                            
                                                                       
                                                                        
                                                        
                                                
                                                       
                                                 
                                                                                                                           

export class Tool {
  // What a tool may have besides the members every tool has: the views, the shell, the command line,
  // the ribbon and Properties ask the running tool for these where it has them.
  /** Whether it takes pointer events in 3D views (on the working plane, or through its 3D hooks). */
                         
  /** Whether it stays the running tool when a section or an elevation is made active. */
                               
  /** Whether it is a sketch: it stays on when other views are made active, and Esc does not end it (its tab's Finish or Cancel does). */
  get isSketch()          { return false; }
  /** Whether, in a 3D view, it picks its points on the ground (the site), not on the working plane. */
                             
  /** The first point of what it is drawing, or null: a length typed on the command line goes on from it. */
                                    
  /** How it draws ('line', 'rect', 'pick' or a mode of its own; null: none): the ribbon shows that button as on. */
                               
  /** Its draw modes, for the ribbon's Draw panel: each one's mode, label and icon. */
  get drawModes()                                                            { return undefined; }
  /** The Draw option of its options bar (Line, Rectangle, Pick Lines): a tool that has one gets the ribbon's Draw panel, unless it says noDrawPanel. */
                                 
  /** True for a line tool drawn by its points only (2D Symbol): the ribbon shows it no Draw panel. */
                                
  /** What it asks for first in its draw mode. */
                         
  /** Switches its draw mode. */
                                      
  /** A length typed on the command line: a segment that long, the way the pointer points. */
                               
  /** A right click in a view: true when it took it (no context menu then). */
                                                        
  /** The storey of the working plane it draws on in a 3D view, where that is not the view's. */
                                                            
  /** The view made active, or the view it works in, now stands on another storey (a plan made active, a 3D view's working plane moved). */
                                                            
  /** A press in a 3D view, in CSS pixels, before the view's own handling: true when it took it (the view then sends it the move and the release). */
                                                                                        
  /** The pointer moves over a 3D view (or drags, after a press it took). */
                                                                              
  /** The release of a press it took. */
                                                                            
  /** A double click in a 3D view: true when it took it. */
                                                                                     
  /** The elements clicked in a 3D view (or picked while walking), given to it in place of selecting them. */
                                                                                                                     
  /** Draws over a 3D view, on its overlay's canvas (device pixels). */
                                                                  
  /** In a 3D view: the elements it is moving and how far (dz: up), drawn there at their new place; null while nothing moves. */
                               
  /** How a 3D view draws the model while it runs (the model ghosted, an element hidden, a preview). */
                                                        
  /** How a section draws the model while it runs. */
                                                                       
  /** A plan's model drawn faint while it runs, but for the elements kept (keep); false: drawn as it is. */
                                                                       
  /** A Modify command while it runs: true when it took it (the command does not run then). */
                                      
  /** Its own rows in Properties while nothing is selected: in body, with the panel's helpers (src/ui/props.js, Props). */
                                                       

                                 
  /** The CSS cursor over a view while it runs, which the views read. */
                         
                        
                       
                         
  /** The class whose types the type picker offers while this tool runs (none when null or unset). */
                                  
  /** What the tool keeps as its reference: a point snaps measure from (the base snapRef gives it), or the tool's own (Align's line, which it does not snap from). */
                        
  /** Whether the tool places on the working plane of a 3D view. */
                              
  constructor() {
    this.name = 'tool';
    this.label = '';
    this.cursor = 'crosshair';
    this.prompt = '';
    this.acceptsLength = false;
    this.typeCat = null; // class whose types the type picker offers while this tool runs
  }

  get view()                        { return shell().activeView                         ; }
  get doc()      { return app.doc; }

  start() {}
  finish() {}
  // Return true when Esc only reset an operation in progress; false exits the tool.
  escape() { return false; }
                                        
  wantsSnap() { return true; }
                                            
  snapRef()                { return (this.ref                      ) || null; }
                                           
  snapOpts()              { return {}; }
                                                   
  onDown() {}
                                                   
  onMove() {}
                                                 
  onUp() {}
                                                  
  onDbl() {}
                                    
  onKey() { return false; }
                                                      
  drawOverlay() {}
  options()               { return []; }
  contextTab()                    { return null; }

  setPrompt(t        ) { this.prompt = t; shell().setPrompt(t); }
  redraw() { this.view?.schedule?.(); }
  exit() { shell().setTool(null); }

  // The storey a placement tool works on: the plan's storey, or, for tools that draw in 3D
  // (drawsIn3d), the storey of the 3D view's working plane.
  levelOf(v = this.view)                {
    if (v?.kind === 'plan') return v.view?.levelId ?? null;
    if (v?.kind === '3d' && this.drawsIn3d) return v.drawLevelId?.() ?? null;
    return null;
  }

  // The level for placement tools, or null (with a message) in views they can't draw in.
  planLevel(v = this.view) {
    const lv = this.levelOf(v);
    if (lv) return lv;
    shell().toast(this.drawsIn3d ? 'Open a plan or 3D view to use this tool.' : 'Open a plan view to use this tool.', 'warn');
    return null;
  }

  // Elevation (mm) of the horizontal plane a drawsIn3d tool picks points on in 3D: the level by
  // default; tools raise it to where the element goes (beam tops, duct centres, ceilings).
  planeZ(v                        )         { return app.doc.elev(this.levelOf(v)); }

  // Elements this tool would create now, for the 3D preview (plain element objects).
                                            
  ghosts() { return []; }
}

// Helpers for option bar controls.
export const opt = {
  select:                   (label        , value   , options                                                 , onChange                    , extra                   = {})             => ({ kind: 'select', label, value, options, onChange, ...extra }),
  len: (label        , value        , onChange                               , extra                   = {})             => ({ kind: 'len', label, value, onChange, ...extra }),
  num: (label        , value        , onChange                         , extra                   = {})             => ({ kind: 'num', label, value, onChange, ...extra }),
  check: (label        , value         , onChange                       , extra                   = {})             => ({ kind: 'check', label, value, onChange, ...extra }),
  button: (label        , onClick            , extra                   = {})             => ({ kind: 'button', label, onClick, ...extra }),
  text: (label        , value        , onChange                        , extra                   = {})             => ({ kind: 'text', label, value, onChange, ...extra }),
  info: (label        )             => ({ kind: 'info', label }),
  sep: ()             => ({ kind: 'sep' }),
};

export function levelOptions(withNone         ) {
  const out                               = withNone ? [['', withNone]] : [];
  for (const l of app.doc.levels()) out.push([l.id, l.name]);
  return out;
}

// ---------------------------------------------------------------- types
/** A point as the painter and the views take one: [x, y] (a 3D view's model point [x, y, z] too). */
                                          

/** What a tool asks of the snap (snapOpts): ids it ignores, points and lines of its own to snap to, no angle steps. */
                              
                                                     
                                  
                                                                                       
                                              
                                            
                                               
                                                            
                    
 

/** An item of a view's display list (src/views/display.js): what it draws (t), the element it draws, and its kind's own fields. */
                              
                                                                                                                    
            
                                                                               
              
                                           
              
                                                                              
               
                                                                          
                           
 

/** An element under the pointer (hitTest): its id and class, how far, and the item it was found by (null for one picked in 3D that the plan does not draw). */
                          
             
              
            
                  
                                                                  
                      
                                                     
                   
 

/** A section's or an elevation's line in plan (src/views/display.js, sectionGeometry): from a to b, looking to the left. */
                                

/** An area in plan: its outline and the holes in it (as regen gives a slab's or a room's). */
                                                                  

/** A box in plan. */
                                                                                

/**
 * A view's controller as the app's tools use it: a plan, a section or another 2D view
 * (src/views/canvasView.js and those that extend it), or a 3D view (src/views/view3d.js), where tools
 * work on the working plane: a controller as the shell drives it (src/ui/shell.js), with what tools
 * ask of it. The members a kind of view does not have are optional.
 */
                                                                  
                                                                        
                                        
                                                     
                           
                                                                        
                     
                                                                                
                     
                     
                                     
                       
                                                                                    
                                 
                                                              
                                       
                                                                                                         
                       
                           
                                                        
                                          
                                                              
                                              
                                                                  
                                           
                                                                        
                                     
                                                                        
                                                                                                               
                                                                                                              
                                                 
                                                                        
                                                                                  
                                                                           
                                                                     
                                              
                                                 
                                                            
                                      
                                                                            
                                       
                                                                
                      
                                      
                     
                                                   
                                                        
                                                                                                                   
                                                   
                                                    
                                
 

/** Elements a tool is moving in a 3D view (Tool.preview3d): which, and how far in plan (delta) and up (dz, mm). */
                                                                                         

/** A 3D view's controller, as tools that work in one use it: it projects model points and has a working plane. */
                                                                                                                                  

/** How the painter draws a line or a shape: its colour, its width (CSS pixels), its dashes and its fill (none where null or missing). */
                      
                 
             
                           
                       
 

/** What a tool draws its overlay with, in the view's coordinates (src/views/canvasView.js, overlayGfx). */
                             
                                         
                                
                       
                     
                                                  
                                                                
                                                             
                                                                        
                                                                      
                                                          
                                                                                                                                                                                     
                                      
                                                                                                      
                                                         
                                                                                               
                                
                                
                                                        
                                                   
                                                            
                                             
                                                              
                                                   
                                                  
                                                 
                                                                                                                                               
                                                                                                                                                                         
 
