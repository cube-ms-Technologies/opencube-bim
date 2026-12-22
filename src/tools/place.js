// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// PointTool: the base for tools that place an element at a click (the plugins' column, footing,
// furniture and similar tools), in plans and on a 3D view's working plane.
import * as G from '../core/geom.js';
import { app, shell } from '../ctx.js';
import { Tool } from './tool.js';
                                                            
                                                                   
                                                           
                                                            

export          class PointTool extends Tool {
  /** The element to place at p in this view (null for none): each point tool says what it places. */
                                                                    
  /** The class of the elements it places. */
                      
                             
                        
  /** How the next element is turned, in radians (Space turns it a quarter). */
                      
  /** The class whose types the type picker offers: its own (none where a tool places without a type). */
                                 
  constructor(cat        , label        ) {
    super();
    this.cat = cat;
    this.name = cat;
    this.label = label;
    this.typeCat = cat;
    this.rot = 0;
    this.in3d = true; this.drawsIn3d = true;
  }
  get type()                                { return app.doc.type(shell().toolType(this.cat)) || app.doc.defaultType(this.cat); }
  start() { if (!this.planLevel()) { this.exit(); return; } this.setPrompt(`Click to place the ${this.label.toLowerCase()}. Space rotates 90°.`); }
  create(p        , v                ) { const el = this.props(p, v); return el && app.doc.addEl(el); }
  ghosts(v                ) { const el = v.cursor && this.props(v.cursor, v); return el ? [el] : []; }
  onKey(ev               ) {
    if (ev.key === ' ') { ev.preventDefault(); this.rot = (this.rot + Math.PI / 2) % (Math.PI * 2); this.redraw(); return true; }
    return false;
  }
  onMove() { this.redraw(); }
  footprint(p        ) { return [[-250, -250], [250, -250], [250, 250], [-250, 250]].map((q) => G.add(G.rotate(q, this.rot), p)); }
  drawOverlay(g            , v                ) {
    if (!v.cursor) return;
    g.pl(this.footprint(v.cursor), true, { w: 1.4, fill: 'rgba(31,111,229,0.1)' });
  }
  onDown(e              , v                ) { app.doc.run(this.label, () => this.create(e.p, v)); }
}
