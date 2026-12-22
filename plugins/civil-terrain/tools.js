// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the civil tools share: a tool that places something with a click (CivilPointTool), in a plan
// or in a 3D view, where the point is picked on the ground under the cursor (or on the storey, with
// no terrain there); and opening the site plan, which shows deep and tall civil work from above.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool } from '../../src/plugin/tools.js';
import { ensureCivil } from './catalog.js';
import { shell } from '../../src/plugin/ui.js';
                                                        
                                                                  
                                                                  
                                                                            

/** Who offers site plans: ensure(levelId) gives the id of a storey's site plan, made when it is missing. */
                                                                                 

// Site plans come from whichever plugin offers them: sitePlanner.use({ ensure(levelId) -> view id }).
export const sitePlanner                                                           = { now: null, use(p) { this.now = p; return () => { if (this.now === p) this.now = null; }; } };
/** Opens the site plan of a storey, made when it is missing. False when nobody offers site plans. */
export function openSitePlan(levelId        ) {
  const id = sitePlanner.now?.ensure(levelId);
  if (id) shell().openView(id);
  return !!id;
}

// Put the user in a plan that shows deep or tall civil work: the site plan of this level.
export function toSitePlan(v                                   ) {
  const view = v?.kind === 'plan' ? v.view : undefined;
  if (!view?.levelId || view.sub === 'site') return;
  if (!openSitePlan(view.levelId)) return;
  shell().toast(`Opened Site Plan: ${app.doc.level(view.levelId)?.name}: it shows foundations, drainage and terrain from above.`, 'info');
}

export class CivilPointTool extends Tool {
  /** The class it places. */
                      
                             
                        
                        
                       
  /** It places on the ground under the cursor. */
                            
  /** Its turn (radians), a quarter at a time with Space. */
                      
  /** A tool of deep or tall work sets it: it opens the site plan. */
                             
                          
  constructor(cat        , label        ) {
    super();
    this.cat = cat;
    this.name = cat;
    this.label = label;
    this.typeCat = cat;
    this.rot = 0;
    this.in3d = true; this.drawsIn3d = true; this.onGround = true;
  }
  get type() { return app.doc.type(shell().toolType(this.typeCat)) || app.doc.defaultType(this.typeCat); }
  start() {
    if (!this.levelOf(this.view)) { shell().toast(`Place ${this.label.toLowerCase()}s in a plan or 3D view.`, 'warn'); this.exit(); return; }
    ensureCivil();
    if (this.sitePlan) toSitePlan(this.view);
    this.setPrompt(this.prompt0());
  }
  // The elements a click at p makes, as objects (for onDown and the 3D preview).
                                                       
  els() { return []; }
  ghosts(v                ) { return v.cursor && this.type ? this.els(v.cursor, v) : []; }
  onDown(e              , v                ) {
    if (e.button !== 0 || !this.type) return;
    app.doc.run(this.label, () => this.place(e.p, v));
  }
  place(p           , v                ) { for (const el of this.els(p, v)) app.doc.addEl(el); }
  prompt0() { return `Click to place the ${this.label.toLowerCase()}. Space rotates 90°.`; }
  onKey(ev               ) {
    if (ev.key === ' ') { ev.preventDefault(); this.rot = (this.rot + Math.PI / 2) % (Math.PI * 2); this.redraw(); return true; }
    return false;
  }
  onMove() { this.redraw(); }
  footprint() { return [[-300, -300], [300, -300], [300, 300], [-300, 300]]; }
  drawOverlay(g            , v                ) {
    const cur = v.cursor;
    if (!cur) return;
    g.pl(this.footprint().map((q) => G.add(G.rotate(q, this.rot), cur)), true, { w: 1.4, fill: 'rgba(31,111,229,0.1)' });
  }
}
