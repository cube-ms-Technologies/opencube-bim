// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Room tool: click inside an area enclosed by walls or room boundary lines; Auto-Place fills
// every enclosed area of the storey that has no room yet.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { categories } from '../../src/kernel/api.js';
import { shell } from '../../src/plugin/ui.js';
                                                                      
                                                                  
                                                                            
                                                        
                                                          
import { hasPoint } from '../../src/plugin/model.js';

export class RoomTool extends Tool {
                         
  /** The enclosed area under the pointer. */
                                    
                        
                       
  /** Tag a room when it is placed. */
                       
  constructor() { super(); this.name = 'room'; this.label = 'Room'; this.tag = true; this.cursor = 'crosshair'; }
  wantsSnap() { return false; }
  start() { if (!this.planLevel()) { this.exit(); return; } this.setPrompt('Click inside an area enclosed by walls or room boundary lines to place a room.'); }
  options() { return [...(categories.has('tag') ? [opt.check('Tag When Placed', this.tag, (v         ) => { this.tag = v; })] : []), opt.button('Auto-Place Rooms', () => this.auto())]; } // (tags are another plugin's)
  region(p           , v                )               {
    const levelId = v.view?.levelId;
    if (!levelId) return null;
    const { regions } = app.regen.levelRegions(levelId);
    return regions.find((r       ) => G.pointInShape(p, r)) || null;
  }
  onMove(e              , v                ) { this.hoverRegion = this.region(e.raw, v); this.redraw(); }
  drawOverlay(g            , _v                ) {
    const r = this.hoverRegion;
    if (r) {
      g.pl(r.outer, true, { w: 1.5, fill: 'rgba(31,111,229,0.12)' });
      for (const h of r.holes) g.pl(h, true, { w: 1 });
    }
  }
  existingIn(region       , levelId        ) {
    return app.doc.byCat('room').find((rm               ) => rm.levelId === levelId && hasPoint(rm) && G.pointInShape(rm.p, region));
  }
  place(p           , v                ) {
    const lv = v.view?.levelId;
    if (!lv) return null;
    const nums           = app.doc.byCat('room').map((r               ) => parseInt(r.number ?? '', 10)).filter(Number.isFinite);
    const base = (app.doc.levels().findIndex((l               ) => l.id === lv) + 1) * 100;
    let n = Math.max(base, ...nums.filter((x) => Math.floor(x / 100) * 100 === base)) + 1;
    if (!nums.length || !nums.some((x) => Math.floor(x / 100) * 100 === base)) n = base + 1;
    const rm = app.doc.addEl({ cat: 'room', levelId: lv, p, name: 'Room', number: String(n) });
    if (this.tag && categories.has('tag')) app.doc.addEl({ cat: 'tag', viewId: v.id, hostId: rm.id, off: [0, 0] });
    return rm;
  }
  onDown(e              , v                ) {
    const r = this.region(e.raw, v);
    if (r && v.view?.levelId && this.existingIn(r, v.view.levelId)) { shell().toast('This area already has a room.', 'warn'); return; }
    if (!r) shell().toast('The room is not enclosed. It was placed, but has no area until it is enclosed.', 'warn');
    app.doc.run('Room', () => this.place(e.raw, v));
  }
  auto() {
    const v = this.view, levelId = v?.view?.levelId;
    if (!v || !levelId) return;
    const { regions } = app.regen.levelRegions(levelId);
    let n = 0;
    app.doc.run('Auto-Place Rooms', () => {
      for (const r of regions) {
        if (this.existingIn(r, levelId)) continue;
        if (Math.abs(G.polyArea(r.outer)) < 1e6) continue; // skip slivers under 1 m²
        this.place(interiorPoint(r), v);
        n++;
      }
    });
    shell().toast(n ? `${n} rooms placed.` : 'No unoccupied enclosed areas found.');
  }
}

// A point well inside a region (centroid when it is inside, else a scan-line midpoint).
export function interiorPoint(shape       ) {
  const c = G.polyCentroid(shape.outer);
  if (G.pointInShape(c, shape)) return c;
  const bb = G.bbox(shape.outer);
  for (let f = 0.5; f > 0.05; f -= 0.07) {
    for (const yy of [bb.minY + (bb.maxY - bb.minY) * f, bb.minY + (bb.maxY - bb.minY) * (1 - f)]) {
      const xs           = [];
      for (const ring of [shape.outer, ...shape.holes]) {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          if ((a[1] > yy) !== (b[1] > yy)) xs.push(a[0] + ((yy - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
        }
      }
      xs.sort((x, y) => x - y);
      let best                  = null;
      for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1] - xs[i] > best[1] - best[0]) best = [xs[i], xs[i + 1]];
      if (best) return [(best[0] + best[1]) / 2, yy];
    }
  }
  return c;
}
