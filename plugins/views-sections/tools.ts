// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Section tool (two clicks in a plan: the view looks to the left of the line) and the
// Elevation tool (a marker that looks toward the nearest wall).
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool } from '../../src/plugin/tools.js';
import { sectionView, uniqueName, hasEnds } from '../../src/plugin/model.js';
import { fmtLen } from '../../src/core/units.js';
import { shell } from '../../src/plugin/ui.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { Point2 } from '../../src/plugin-api/model.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { PointerInput } from '../../src/plugin-api/tools.js';
import type { OverlayGfx, ViewController } from '../../src/plugin/tools.js';
import type { Linear } from '../../src/plugin/model.js';

export class SectionTool extends Tool {
  /** The start of the line, once clicked. */
  declare start0: Point2 | null;
  constructor() { super(); this.name = 'section'; this.label = 'Section'; this.start0 = null; }
  snapRef() { return this.start0; }
  start() { if (!this.planLevel()) { this.exit(); return; } this.setPrompt('Click the start of the section line, then the end. The view looks to the left of the line.'); }
  escape() { if (this.start0) { this.start0 = null; this.redraw(); return true; } return false; }
  onMove() { this.redraw(); }
  onDown(e: PointerInput) {
    if (!this.start0) { this.start0 = e.p; return; }
    if (G.dist(this.start0, e.p) < 100) return;
    const used = new Set([...app.doc.c.views.values()].map((x) => x.name));
    let n = 1;
    while (used.has(`Section ${n}`)) n++;
    const a = this.start0, b = e.p;
    const id = app.doc.run('Section', () => app.doc.add('views', sectionView(app.doc, a as Vec2, b as Vec2, `Section ${n}`)).id);
    this.start0 = null;
    shell().setSelection([id]);
    shell().toast(`Section ${n} created. Double-click its head or open it from the Project Explorer.`);
  }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    if (!this.start0 || !v.cursor) return;
    g.line(this.start0, v.cursor, { w: 1.5, dash: [12, 3, 3, 3] });
    const d = G.norm(G.sub(v.cursor, this.start0));
    const look = G.perp(d);
    const m = G.mid(this.start0, v.cursor);
    g.line(m, G.add(m, G.mul(look, 40 / v.k)), { w: 2 });
    g.tempDim(this.start0, v.cursor, fmtLen(G.dist(this.start0, v.cursor)));
  }
}

export class ElevationTool extends Tool {
  constructor() { super(); this.name = 'elevation'; this.label = 'Elevation'; }
  wantsSnap() { return false; }
  start() { if (!this.planLevel()) { this.exit(); return; } this.setPrompt('Click to place an elevation marker. It looks toward the nearest wall.'); }
  facing(p: PointLike): { look: Vec2; width: number } {
    let best: { d: number; q: Vec2; w: Linear<ElementRecord> } | null = null;
    for (const w of app.doc.byCat('wall')) {
      if (!hasEnds(w)) continue;
      const pr = G.closestOnSeg(p, w.a, w.b);
      if (!best || pr.d < best.d) best = { d: pr.d, q: pr.p, w };
    }
    if (!best || best.d < 1) return { look: [0, 1], width: 10000 };
    const wd = G.norm(G.sub(best.w.b, best.w.a));
    let look = G.perp(wd);
    if (G.dot(look, G.sub(best.q, p)) < 0) look = G.mul(look, -1);
    return { look, width: Math.max(G.dist(best.w.a, best.w.b) + 4000, 8000) };
  }
  onMove() { this.redraw(); }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    if (!v.cursor) return;
    const f = this.facing(v.cursor);
    g.circle(v.cursor, 0, { px: 12, w: 1.4 });
    g.line(v.cursor, G.add(v.cursor, G.mul(f.look, 30 / v.k)), { w: 2.5 });
  }
  onDown(e: PointerInput) {
    const f = this.facing(e.raw);
    const d: Vec2 = [f.look[1], -f.look[0]]; // so that perp(d) == look
    const a = G.sub(e.raw, G.mul(d, f.width / 2)), b = G.add(e.raw, G.mul(d, f.width * 0.5));
    const used = new Set([...app.doc.c.views.values()].map((x) => x.name));
    const name = uniqueName('Elevation 1', used);
    const id = app.doc.run('Elevation', () => app.doc.add('views', { ...sectionView(app.doc, a, b, name, { depth: 30000 }), elevation: true, auto: false, dirName: name }).id);
    shell().setSelection([id]);
  }
}
