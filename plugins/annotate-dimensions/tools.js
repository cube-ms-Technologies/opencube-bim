// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Dimension tool: aligned dimensions, by picking references one after another and then clicking
// in empty space to place the line. And the Spot Height tool: a click on a slab, a roof or a point.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { fmtLen } from '../../src/core/units.js';
import { refPoint, sectionAnchor, sectionEdge } from './layout.js';
import { shell } from '../../src/plugin/ui.js';
                                                              
                                                                      
                                                            
                                                                              
                                                                            
                                                                            
                                          

                                   
                        
                                                                   
                       
   
 

/** A reference under the pointer: the reference, and the line (or point) it measures to, with the line's direction. */
                                                                                           

const REF_CATS = new Set(['wall', 'grid', 'refplane', 'door', 'window', 'opening', 'column', 'acolumn', 'beam', 'modelLine', 'dline', 'roomSep', 'level']);

// In a section: the edge of element el's cut nearest point p (within tol), as a reference that
// moves with that edge of the element (a wall's face, a slab's underside: layout.js sectionEdge), or null.
// A dimension's direction the way it reads: to the right, or up where it is upright. So its references are
// listed in that order, whichever way the edge it was taken from runs (a cut face's edges run round it).
const reading = (d      )       => (d[0] < -1e-9 || (Math.abs(d[0]) <= 1e-9 && d[1] < 0) ? [-d[0], -d[1]] : d);

function sectionEdgeRef(v                , el               , p           , tol        )                   {
  let best                                                       = null;
  for (const s of (v.displayList?.()                                  )?.snaps?.segs || []) {
    if (s.id !== el.id) continue;
    const c = G.closestOnSeg(p, s.a, s.b);
    if (c.d <= tol && (!best || c.d < best.d)) best = { ...c, s };
  }
  if (!best || !v.view) return null;
  const k = sectionEdge(app.doc, app.regen, el, v.view, best.s, best.p);
  const o = sectionAnchor(app.doc, app.regen, el, v.view, null, k, best.p);
  if (!o) return null;
  return { ref: { id: el.id, ...(k ? { k } : {}), p: best.p, o }, line: [best.s.a, best.s.b], dir: G.norm(G.sub(best.s.b, best.s.a)) };
}

export class DimTool extends Tool {
  /** The reference under the pointer. */
                                 
  /** The point under the pointer, once it has moved; null until then. */
                                 
  /** Along the dimension line, once the first reference gives it. */
                         
  /** Wall lines picked: 'center' or 'faces'. */
                         
                         
  constructor() {
    super();
    this.name = 'dim';
    this.label = 'Dimension';
    this.refs = [];
    this.prefer = app.toolMemory?.dimPrefer || 'center';
    this.cand = null;
    this.pointer = null;
  }
  start() { this.setPrompt('Click references (wall faces/centrelines, grids, edges, points). Click in empty space to place the dimension. Esc clears.'); }
  options() {
    return [opt.select('Prefer:', this.prefer, [['center', 'Wall centres'], ['faces', 'Wall faces']], (v        ) => { this.prefer = v; app.toolMemory.dimPrefer = v; })];
  }
  escape() { if (this.refs.length) { this.refs = []; this.D = null; this.redraw(); return true; } return false; }
  snapRef() { return null; }

  refAt(e              , v                )                   {
    const hits = v.hitTest(e.sx, e.sy, { tolPx: 7, filter: (it) => REF_CATS.has(it.cat) });
    const tol = 7 / v.k;
    for (const h of hits) {
      const el = app.doc.el(h.id);
      if (!el) continue;
      if (el.cat === 'level') {
        const z = el.elevation ?? 0;
        return { ref: { id: el.id, p: e.raw }, line: [[e.raw[0] - 1e5, z], [e.raw[0] + 1e5, z]], dir: [1, 0] };
      }
      if (v.kind === 'section') {
        // a grid crossing the section: its line; an element cut by it: the edge of the cut nearest the
        // pointer (a wall's face, a slab's top). Either moves with its element (layout.js sectionAnchor).
        const o = el.cat === 'grid' && sectionAnchor(app.doc, app.regen, el, v.view);
        if (o) return { ref: { id: el.id, p: [o[0], e.raw[1]], o }, line: [[o[0], e.raw[1] - 1e5], [o[0], e.raw[1] + 1e5]], dir: [0, 1] };
        const cut = sectionEdgeRef(v, el, e.raw, tol * 1.5);
        if (cut) return cut;
        continue;
      }
      if (v.kind !== 'plan' && v.kind !== 'drafting') continue; // 2D views: their lines
      const g = app.regen.get(el.id);
      if (el.cat === 'wall' && g?.arc) continue; // curved walls: dimension to their snap points
      if (el.cat === 'wall' && g) {
        const lines = Object.entries({ L: g.leftOff, R: g.rightOff, C: g.cOff }).map(([k, off])                                        => {
          const base = G.add(g.a, G.mul(g.n, off));
          return { k, off, d: Math.abs(G.sideDist(e.raw, base, G.add(base, g.d))) };
        });
        let best = lines.reduce((a, b) => (b.d < a.d ? b : a)); // (the first of the nearest)
        const onCentre = Math.abs(G.sideDist(e.raw, g.a, g.b) - g.cOff) <= g.T / 2;
        if (this.prefer === 'center' && onCentre && best.k !== 'C' && best.d > tol * 0.6) best = { k: 'C', off: g.cOff, d: 0 };
        const base = G.add(g.a, G.mul(g.n, best.off));
        const pr = G.projectOnLine(e.raw, base, G.add(base, g.d)).p;
        return { ref: { id: el.id, k: best.k, p: pr }, line: [G.add(base, G.mul(g.d, g.uL[0] - 200)), G.add(base, G.mul(g.d, g.L + 200))], dir: g.d };
      }
      if ((el.cat === 'door' || el.cat === 'window' || el.cat === 'opening') && g) {
        const ends = { e0: G.sub(g.c, G.mul(g.d, g.w / 2)), e1: G.add(g.c, G.mul(g.d, g.w / 2)), c: g.c };
        const best = Object.entries(ends).map(([k, p])                                    => ({ k, p, d: Math.abs(G.dot(G.sub(e.raw, p), g.d)) })).reduce((a, b) => (b.d < a.d ? b : a));
        const nn = G.mul(g.n, g.T);
        return { ref: { id: el.id, k: best.k, p: best.p }, line: [G.sub(best.p, nn), G.add(best.p, nn)], dir: g.n };
      }
      if ((el.cat === 'column' || el.cat === 'acolumn') && g) return { ref: { id: el.id, k: 'c', p: g.p }, point: g.p };
      if (el.a && el.b) {
        const pr = G.projectOnLine(e.raw, el.a, el.b).p;
        return { ref: { id: el.id, p: pr }, line: [el.a, el.b], dir: G.norm(G.sub(el.b, el.a)) };
      }
    }
    const s = v.snap(e.sx, e.sy, null, {})                     ;
    if (s.kind && s.kind !== 'near' && G.dist(s.p, e.raw) < tol * 1.5) {
      // in a section, a point on an element (a corner of a cut wall, a slab, a 2D line) moves with it
      const el = v.kind === 'section' && s.id && app.doc.el(s.id);
      const o = el && el.cat !== 'level' && sectionAnchor(app.doc, app.regen, el, v.view);
      return { ref: o ? { id: el.id, p: s.p, o } : { p: s.p }, point: s.p };
    }
    return null;
  }

  onMove(e              , v                ) { this.cand = this.refAt(e, v); this.pointer = e.raw; this.redraw(); }
  wantsSnap() { return false; }

  onDown(e              , v                ) {
    const c = this.refAt(e, v);
    if (c && !(this.refs.length >= 2 && this.isPlacementClick(e, v, c))) {
      if (!this.D) {
        if (c.dir) this.D = reading(G.perp(c.dir));
      } else if (c.dir && Math.abs(G.cross(G.perp(c.dir), this.D)) > 0.02) {
        shell().toast('Pick references parallel to the first one.', 'warn');
        return;
      }
      if (!this.D && this.refs.length === 1 && !c.dir) {
        const p0 = refPoint(app.doc, app.regen, this.refs[0], v.view);
        const d = G.sub(c.ref.p, p0);
        // points: horizontal or vertical when close, else aligned between them
        this.D = Math.abs(d[0]) > Math.abs(d[1]) * 8 ? [1, 0] : Math.abs(d[1]) > Math.abs(d[0]) * 8 ? [0, 1] : reading(G.norm(d));
      }
      if (this.refs.some((r) => r.id && r.id === c.ref.id && r.k === c.ref.k)) return;
      this.refs.push(c.ref);
      this.redraw();
      return;
    }
    if (this.refs.length >= 2 && this.D) this.place(e.raw, v);
  }

  isPlacementClick(_e              , _v                , c                  ) {
    // a click far from the candidate reference is a placement click
    if (!c?.ref.id) return true;
    return false;
  }

  place(p           , v                ) {
    if (!this.D) return; // (Enter before the refs give a direction)
    const D = G.norm(this.D);
    const sorted = [...this.refs].sort((a, b) => G.dot(refPoint(app.doc, app.regen, a, v.view), D) - G.dot(refPoint(app.doc, app.regen, b, v.view), D));
    app.doc.run('Dimension', () => app.doc.addEl({ cat: 'dim', viewId: v.id, refs: sorted, D, off: p }));
    this.refs = [];
    this.D = null;
  }

  onKey(ev               ) {
    if (ev.key === 'Enter' && this.refs.length >= 2 && this.pointer && this.view) { this.place(this.pointer, this.view); return true; }
    return false;
  }

  drawOverlay(g            , v                ) {
    const c = this.cand;
    if (c?.line) g.line(c.line[0], c.line[1], { color: '#3d8bff', w: 2 });
    if (c?.point) g.circle(c.point, 0, { px: 5, w: 2 });
    const at = this.pointer;
    if (!this.refs.length || !at) return;
    let D = this.D;
    const pts = this.refs.map((r) => refPoint(app.doc, app.regen, r, v.view));
    if (!D) {
      if (pts.length === 1) {
        const d = G.sub(at, pts[0]);
        D = Math.abs(d[0]) >= Math.abs(d[1]) ? [0, 1] : [1, 0];
      }
    }
    if (!D) return;
    D = G.norm(D);
    const N = G.perp(D);
    const off = G.dot(at, N);
    const on = pts.map((p) => G.add(G.mul(D, G.dot(p, D)), G.mul(N, off)));
    for (let i = 0; i < pts.length; i++) g.line(pts[i], on[i], { w: 0.8 });
    if (on.length >= 2) {
      const sorted = on.map((q, i) => ({ q, s: G.dot(pts[i], D) })).sort((a, b) => a.s - b.s);
      for (let i = 0; i + 1 < sorted.length; i++) g.tempDim(sorted[i].q, sorted[i + 1].q, fmtLen(sorted[i + 1].s - sorted[i].s), { offset: 0 });
    }
  }
}

// ---------------------------------------------------------------- spot heights
export class SpotTool extends Tool {
  constructor() { super(); this.name = 'spot'; this.label = 'Spot Height'; }
  start() { this.setPrompt('Click a slab, roof or point to place a spot height.'); }
  onDown(e              , v                ) { app.doc.run('Spot Height', () => app.doc.addEl({ cat: 'spot', viewId: v.id, p: e.p })); }
}
