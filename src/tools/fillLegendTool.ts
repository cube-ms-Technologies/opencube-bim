// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Colour Fill Legend: click in a plan to place the legend of its Colour Fill.
import { app, shell } from '../ctx.js';
import { Tool } from './tool.js';
import type { OverlayGfx, ViewController } from './tool.js';
import type { PointerInput } from '../plugin-api/tools.js';

export class FillLegendTool extends Tool {
  constructor() { super(); this.name = 'fillLegend'; this.label = 'Colour Fill Legend'; this.cursor = 'crosshair'; }
  wantsSnap() { return false; }
  start() {
    const v = this.view;
    if (v?.kind !== 'plan') { shell().toast('Open a plan view to place its Colour Fill legend.', 'warn'); this.exit(); return; }
    const scheme = v.view?.colorScheme;
    if (!scheme || scheme === 'none') shell().toast('This view has no Colour Fill yet: pick one in Properties (Graphics > Colour Fill), and the legend fills in.', 'warn');
    this.setPrompt("Click where the legend's top left corner goes.");
  }
  onMove() { this.redraw(); }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    if (!v.cursor) return;
    const s = v.view?.scale || 100;
    g.pl([v.cursor, [v.cursor[0] + 45 * s, v.cursor[1]], [v.cursor[0] + 45 * s, v.cursor[1] - 30 * s], [v.cursor[0], v.cursor[1] - 30 * s]], true, { w: 1, dash: [5, 3] });
  }
  onDown(e: PointerInput, v: ViewController) {
    let el!: { id: string };
    app.doc.run('Colour Fill Legend', () => { el = app.doc.addEl({ cat: 'fillLegend', viewId: v.id, p: e.raw }); });
    shell().setSelection([el.id]);
    this.exit();
  }
}
