// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Slope Indicator (an arrow along the fall of a floor, roof, ramp or the ground, with its slope) and
// Coordinate Label (the northing and easting of a point), placed in plans.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { viewRange } from '../../src/plugin/views.js';
import { slopeAt, slopeText, coordValues } from './draw.js';
import { shell } from '../../src/plugin/ui.js';
                                                   
                                                            
                                                                  
                                                                            

                                   
                        
                                                                                      
                       
                                                                
                        
   
 

// ---------------------------------------------------------------- Slope Indicator
export class SlopeTool extends Tool {
  /** The fall under the pointer, where there is a surface. */
                                                                                
  /** How the slope is written: 'ratio', 'percent' or 'degrees'. */
                       
  constructor() {
    super();
    this.name = 'spotSlope';
    this.label = 'Slope Indicator';
    this.mode = app.toolMemory?.slopeMode || 'ratio';
    this.hov = null;
  }
  start() {
    if (this.view?.kind !== 'plan') { shell().toast('Open a plan to place slope indicators.', 'warn'); this.exit(); return; }
    this.setPrompt('Click a roof, ramp, slab or the ground: the arrow points down the slope.');
  }
  options() {
    return [opt.select('Show as:', this.mode, [['ratio', 'Ratio (1 : x)'], ['percent', 'Percentage'], ['degrees', 'Angle']], (x        ) => { this.mode = x; if (app.toolMemory) app.toolMemory.slopeMode = x; })];
  }
  wantsSnap() { return false; }
  onMove(e              , v                ) {
    if (!v.view) return;
    const s = slopeAt(app.doc, app.regen, e.raw, viewRange(app.doc, v.view).cut);
    this.hov = s ? { p: e.raw, s } : null;
    this.redraw();
  }
  onDown(e              , v                ) {
    if (!v.view) return;
    const s = slopeAt(app.doc, app.regen, e.raw, viewRange(app.doc, v.view).cut);
    if (!s) { shell().toast('There is no roof, ramp, slab or ground under that point.', 'warn'); return; }
    app.doc.run('Slope Indicator', () => app.doc.addEl({ cat: 'slope', viewId: v.id, p: e.raw, mode: this.mode }));
  }
  drawOverlay(g            , v                ) {
    const h = this.hov;
    if (!h) return;
    const d       = h.s.dir || [1, 0];
    const L = 30 / v.k;
    g.line(G.sub(h.p, G.mul(d, L)), G.add(h.p, G.mul(d, L)), { w: 1.6 });
    g.text(G.add(h.p, [0, 14 / v.k]), slopeText(h.s.slope, this.mode), { bg: 'rgba(255,255,255,0.85)' });
  }
}

// ---------------------------------------------------------------- Coordinate Label
export class CoordTool extends Tool {
  /** Whether labels show the height too. */
                        
  /** The point labelled, once clicked. */
                            
  constructor() {
    super();
    this.name = 'spotCoord';
    this.label = 'Coordinate Label';
    this.elev = !!app.toolMemory?.coordElev;
    this.p0 = null;
  }
  start() {
    if (this.view?.kind !== 'plan') { shell().toast('Open a plan to place coordinate labels.', 'warn'); this.exit(); return; }
    this.setPrompt('Click the point to label, then where the label goes.');
  }
  options() { return [opt.check('Show height', this.elev, (x         ) => { this.elev = x; if (app.toolMemory) app.toolMemory.coordElev = x; })]; }
  snapRef() { return this.p0; }
  escape() { if (this.p0) { this.p0 = null; this.redraw(); return true; } return false; }
  onMove() { this.redraw(); }
  onDown(e              , v                ) {
    if (!this.p0) { this.p0 = e.p; return; }
    const p = this.p0;
    this.p0 = null;
    app.doc.run('Coordinate Label', () => app.doc.addEl({ cat: 'coord', viewId: v.id, p, off: G.sub(e.raw, p), elev: this.elev || undefined }));
  }
  drawOverlay(g            , v                ) {
    const c = v.cursor;
    if (!c) return;
    const p = this.p0 || c;
    const cv = coordValues(app.doc, p);
    if (this.p0) g.line(this.p0, c, { w: 1.2 });
    g.text(G.add(this.p0 ? c : p, [12 / v.k, 0]), `N ${cv.n}   E ${cv.e}`, { align: 'left', bg: 'rgba(255,255,255,0.85)' });
  }
}
