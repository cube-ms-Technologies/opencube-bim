// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Beam and Brace tool: from point to point at a storey, or between heights for a brace.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { opt } from '../../src/plugin/tools.js';
import { LineTool } from '../../src/tools/draw.js';
import { shell } from '../../src/plugin/ui.js';
                                                        
                                                                     
                                                                
                                                                
import { hasEnds } from '../../src/plugin/model.js';

export class BeamTool extends LineTool {
  /** A brace: from its storey up to the storey above. */
                         
  /** Each beam starts where the last ended. */
                         
                             
                        
                        
                       
  /** The height of a beam's top over its storey (mm). */
                       
                          
  /** Its structural usage: 'girder', 'joist', 'purlin', 'brace' or 'other'. */
                        
  constructor(brace = false) {
    super();
    this.name = brace ? 'brace' : 'beam';
    this.label = brace ? 'Brace' : 'Beam';
    this.brace = brace;
    this.typeCat = 'beam';
    this.chain = !brace;
    this.usage = brace ? 'brace' : 'girder';
    this.offA = 0;
    this.in3d = true; this.drawsIn3d = true;
  }
  // In 3D a beam is drawn at its top (level + offset); a brace from its foot on the level.
  planeZ(v                        ) { return app.doc.elev(this.levelOf(v)) + (this.brace ? 0 : this.offA); }
  get type() {
    const t = app.doc.type(shell().toolType('beam')) || app.doc.defaultType('beam');
    if (!t) throw new Error('There is no beam type in the project');
    return t;
  }
  start() { if (!this.planLevel()) { this.exit(); return; } super.start(); }
  firstPrompt() { return this.brace ? 'Click the start of the brace (on this storey), then the end (on the storey above).' : 'Click the start of the beam. Use "On Grids" to place beams along selected grids.'; }
  options() {
    const out               = [this.drawModeOptions()];
    if (!this.brace) {
      out.push(opt.len('Offset:', this.offA, (v        ) => { this.offA = v; }));
      out.push(opt.select('Usage:', this.usage, [['girder', 'Girder'], ['joist', 'Joist'], ['purlin', 'Purlin'], ['other', 'Other']], (v        ) => { this.usage = v; }));
      out.push(opt.check('Chain', this.chain, (v         ) => { this.chain = v; }));
      out.push(opt.button('On Grids', () => this.onGrids()));
    }
    return out;
  }
  props(a           , b           , v                                   ) {
    const lv = this.levelOf(v);
    if (!lv) return null;
    const el                      = { cat: 'beam', typeId: this.type.id, a, b, levelId: lv, offA: this.offA, offB: this.offA, usage: this.usage };
    if (this.brace) {
      const above = app.doc.levelAbove(lv);
      el.levelId = lv; el.offA = 0; el.levelB = above?.id || lv; el.offB = above ? 0 : 3000; el.usage = 'brace';
      el.noTrim = true;
    }
    return el;
  }
  create(a           , b           , v                                   ) { const el = this.props(a, b, v); return el ? app.doc.addEl(el) : null; }
  ghosts(v                ) { return this.pendingSegs(v).flatMap(([a, b]) => { const el = this.props(a, b, v); return el ? [el] : []; }); }
  onGrids() {
    const v = this.view;
    const lv = this.planLevel(v);
    if (!lv) return;
    let grids = [...app.selection].map((id) => app.doc.el(id)).filter((e)                  => e?.cat === 'grid').filter(hasEnds);
    if (!grids.length) grids = app.doc.byCat('grid').filter(hasEnds);
    const all = app.doc.byCat('grid').filter(hasEnds);
    let n = 0;
    app.doc.run('Beams on Grids', () => {
      for (const gr of grids) {
        const ts           = [];
        for (const o of all) {
          if (o.id === gr.id) continue;
          const r = G.segSeg(gr.a, gr.b, o.a, o.b);
          if (r) ts.push(r.t);
        }
        ts.sort((x, y) => x - y);
        for (let i = 0; i + 1 < ts.length; i++) {
          if (ts[i + 1] - ts[i] < 1e-6) continue;
          this.create(G.lerp(gr.a, gr.b, ts[i]), G.lerp(gr.a, gr.b, ts[i + 1]), v);
          n++;
        }
      }
    });
    shell().toast(`${n} beams placed on ${grids.length} grids.`);
  }
}
