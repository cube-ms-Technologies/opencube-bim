// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Column and Pillar tool: at a point, or at grid intersections, from its base storey up.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { PointTool } from '../../src/plugin/tools.js';
import { opt, levelOptions } from '../../src/tools/tool.js';
import { profileOf } from './geom.js';
import { shell } from '../../src/plugin/ui.js';
                                                   
                                                         
                                                                      
                                                                
import { hasEnds, hasPoint } from '../../src/plugin/model.js';

export class ColumnTool extends PointTool {
  /** Whether Depth or Height still follows the storey (not chosen in Tool Options). */
                            
  /** Whether the other storey still follows the storey (not chosen in Tool Options). */
                             
  /** 'depth' for a column, 'height' for a pillar: the way it goes when it can. */
                          
  /** Its length (mm) when it has no other storey. */
                      
  /** 'depth' (down to the storey below) or 'height' (up to the storey above). */
                       
  /** The other storey's id, '' for a fixed length, undefined until the tool starts. */
                                    
  constructor(structural = true) {
    super(structural ? 'column' : 'acolumn', structural ? 'Column' : 'Pillar');
    this.mode = structural ? 'depth' : 'height';
    this.defMode = this.mode;
    this.other = undefined;
    this.len = 3000;
  }
  start() {
    super.start();
    if (this.other === undefined) { this.autoOther = true; this.autoMode = true; this.levelChanged(this.view); }
  }
  // Structural columns hang down to the level below (Depth), architectural ones stand up to
  // the storey above (Height); with no such storey the other way is used. Choices made in
  // Tool Options stick when the storey changes.
  levelChanged(v                                   ) {
    const lv = this.levelOf(v);
    if (!lv || !this.autoOther) return;
    const toward = (m        ) => (m === 'depth' ? app.doc.levelBelow(lv) : app.doc.levelAbove(lv));
    if (this.autoMode) this.mode = toward(this.defMode) ? this.defMode : this.defMode === 'depth' ? 'height' : 'depth';
    this.other = toward(this.mode)?.id || '';
  }
  options() {
    return [
      opt.select('', this.mode, [['depth', 'Depth'], ['height', 'Height']], (v        ) => {
        this.mode = v;
        this.autoMode = false;
        const lv = this.levelOf();
        const o = !lv ? null : v === 'depth' ? app.doc.levelBelow(lv) : app.doc.levelAbove(lv);
        this.other = o?.id || '';
        shell().refreshOptions();
      }),
      opt.select('', this.other || '', levelOptions('Fixed height'), (v        ) => { this.other = v; this.autoOther = false; shell().refreshOptions(); }, { name: this.mode === 'depth' ? 'Base Storey' : 'Top Storey' }),
      ...(this.other ? [] : [opt.len('', this.len, (v        ) => { this.len = v; })]),
      opt.button('At Grids', () => this.atGrids()),
    ];
  }
  footprint(p      ) {
    const prof = profileOf(app.regen, this.type);
    return prof.outer.map((q) => G.add(G.rotate(q, this.rot), p));
  }
  props(p      , v                                   ) {
    const lv = this.levelOf(v), t = this.type;
    if (!lv || !t) return null;
    const el                      = { cat: this.cat, typeId: t.id, p, rot: this.rot, roomBounding: this.cat === 'acolumn' };
    if (this.mode === 'depth') {
      if (this.other) { el.baseLevel = this.other; el.baseOffset = 0; el.topLevel = lv; el.topOffset = 0; }
      else { el.baseLevel = lv; el.baseOffset = -this.len; el.topLevel = lv; el.topOffset = 0; }
    } else {
      el.baseLevel = lv; el.baseOffset = 0;
      if (this.other) { el.topLevel = this.other; el.topOffset = 0; } else { el.topLevel = null; el.height = this.len; }
    }
    return el;
  }
  atGrids() {
    const v = this.view;
    if (!v) return;
    let grids = [...app.selection].map((id) => app.doc.el(id)).filter((e)                     => e?.cat === 'grid').filter(hasEnds);
    if (grids.length < 2) grids = app.doc.byCat('grid').filter(hasEnds);
    const pts         = [];
    for (let i = 0; i < grids.length; i++) for (let j = i + 1; j < grids.length; j++) {
      const r = G.segSeg(grids[i].a, grids[i].b, grids[j].a, grids[j].b);
      if (r && !pts.some((q) => G.eq(q, r.p, 1))) pts.push(r.p);
    }
    const lv = this.levelOf(v);
    const existing = app.doc.byCat(this.cat).filter((c               ) => c.baseLevel === lv || c.topLevel === lv);
    const fresh = pts.filter((p) => !existing.some((c               ) => hasPoint(c) && G.eq(c.p, p, 5)));
    if (!fresh.length) { shell().toast('No free grid intersections found.', 'warn'); return; }
    app.doc.run('Columns at Grids', () => { for (const p of fresh) this.create(p, v); });
    shell().toast(`${fresh.length} columns placed at grid intersections.`);
  }
}
