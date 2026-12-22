// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Grid tool: a grid line between two points, named after the last one drawn. (Reference lines
// and 3D lines in plans are drawn with the core's line tool; 3D lines on a working plane with the
// tool in ./workPlaneTools.js.) And the Storey tool: a storey line drawn in a section or elevation,
// at the height clicked, with plan views of the new storey if wanted.
import { nextGridName, addLevel } from '../../src/model/ops.js';
import { SimpleLineTool } from '../../src/tools/draw.js';
import { app } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { fmtLen } from '../../src/core/units.js';
import { shell } from '../../src/plugin/ui.js';
                                                                      
                                                            
                                                                  
                                                                            

export class GridTool extends SimpleLineTool {
                         
  constructor() { super('grid', 'Grid'); this.chain = false; }
  firstPrompt() { return `Click the start of grid ${nextGridName()}.`; }
}

// ---------------------------------------------------------------- storeys (in sections and elevations)
export class LevelTool extends Tool {
  /** Whether the new storey gets its plan views. */
                             
  /** The start of the storey line, once clicked. */
                                
  constructor() { super(); this.name = 'level'; this.label = 'Storey'; this.start0 = null; this.makeViews = true; }
  start() {
    if (this.view?.kind !== 'section') { shell().toast('Storeys are drawn in a section or elevation view. Open one (for example Elevations > South).', 'warn'); this.exit(); return; }
    this.setPrompt('Click to start the storey line (its height is the elevation), then click its end.');
  }
  snapRef() { return this.start0; }
  options() { return [opt.check('Make Plan Views', this.makeViews, (v         ) => { this.makeViews = v; })]; }
  escape() { if (this.start0) { this.start0 = null; this.redraw(); return true; } return false; }
  onDown(e              ) {
    if (!this.start0) { this.start0 = e.p; return; }
    const z = Math.round(this.start0[1] / 10) * 10;
    app.doc.run('Storey', () => addLevel(z, null, this.makeViews)); // (addLevel names it when it is given no name)
    this.start0 = null;
  }
  onMove() { this.redraw(); }
  drawOverlay(g            , v                ) {
    const c = v.cursor;
    if (!c) return;
    const z = this.start0 ? this.start0[1] : c[1];
    const x0 = this.start0 ? this.start0[0] : c[0] - 2000 / v.k * v.k;
    g.line([x0, z], [c[0], z], { w: 1.4, dash: [10, 3, 2, 3] });
    const lv = app.doc.levels();
    const below = lv.filter((l               ) => (l.elevation ?? 0) <= z).pop();
    if (below) g.tempDim([c[0], below.elevation], [c[0], z], fmtLen(z - below.elevation), { offset: 20 });
    g.text([c[0], z], `Elevation ${fmtLen(Math.round(z / 10) * 10)}`, { px: 11, align: 'left', bg: 'rgba(255,255,255,.85)' });
  }
}
