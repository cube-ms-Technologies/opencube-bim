// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Line-based placement: LineTool, which the plugins' wall, beam, grid and symbol tools extend, and
// SimpleLineTool for reference lines, room boundary lines, 3D lines and 2D lines.
import { displayItems, categories, viewKinds } from '../kernel/api.js';
import * as G from '../core/geom.js';
import { app, shell } from '../ctx.js';
import { Tool, opt } from './tool.js';
import { fmtLen, fmtAngle } from '../core/units.js';
import { nextGridName } from '../model/ops.js';
import { lineStyleOptions, isLineStyle, DEFAULT_LINE_STYLE } from '../model/lines.js';
                                                                                    
                                                                   
                                                           
                                                

/** A straight segment picked in a view: its ends, and the element it is a line of. */
                                                                    

// The classes whose straight lines tools pick (pickLines in categories.register): every one of them, and
// the ones Mirror by Edge takes as its axis (not those that say 'trace').
export const pickLines = (cat        ) => !!categories.get(cat)?.pickLines;

/** Do the 2D drafting tools (lines, text, hatch, leaders) work in a view of this kind? Plans, sections, 2D views, legends, and a plugin's kind that says so (drafting: sheets). */
export function draftsIn(kind                    )          {
  return kind === 'plan' || kind === 'section' || kind === 'drafting' || kind === 'legend' || !!(kind && viewKinds.get(kind)?.drafting);
}
/** What a drafting tool says where it does not work: the views it does. */
export function draftingHint()         {
  const more = viewKinds.values().flatMap((d) => (d.drafting && d.explorer ? [`, or a ${d.explorer.one.toLowerCase()}`] : []));
  return `Open a plan, section, elevation or 2D view${more.join('')}.`;
}
export const axisLines = (cat        ) => categories.get(cat)?.pickLines === true;

/**
 * Nearest straight segment of a pickable line element under the cursor (take(cat), or a Set: the classes it looks at).
 */
export function pickSegment(v                , e              , take                                                   = pickLines)                       {
  if (typeof take !== 'function') { const cats = take; take = (c) => cats.has(c); } // (or a Set of classes)
  // an item a plugin draws itself may have lines to pick (display.registerItem: an imported PDF's page)
  const linesOf = (it                                       ) => displayItems.get(it?.t          )?.lineAt;
  const hits = v.hitTest(e.sx, e.sy, { tolPx: 7, filter: (it) => take(it.cat) && (it.t === 'line' || it.t === 'pl' || it.t === 'poly' || (!!linesOf(it) && !!it.vec)) });
  if (!hits.length) return null;
  // such an item: its line nearest the pointer
  const first = hits[0].it;
  if (linesOf(first)) {
    for (const h of hits) {
      const lineAt = linesOf(h.it);
      if (!lineAt) return pickSegment(v, e, (c) => take(c) && c !== first?.cat);
      const s = lineAt(h.it, e.hitRaw || e.raw, 7 / (v.k || 1));
      if (s) return s;
    }
    return null;
  }
  const it = hits[0].it;
  if (!it) return null;
  if (it.t === 'line') return { a: it.a          , b: it.b          , id: hits[0].id };
  const pts = it.pts            ;
  let best                                         = null;
  const closed = it.t === 'poly' || it.closed;
  for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const d = G.distToSeg(e.hitRaw || e.raw, a, b);
    if (!best || d < best.d) best = { a, b, d, id: hits[0].id };
  }
  return best;
}

// The four sides of the rectangle with opposite corners a and b, clockwise from top left.
function rectSegs(a           , b           )                     {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  const c           = [[x0, y1], [x1, y1], [x1, y0], [x0, y0]];
  return [[c[0], c[1]], [c[1], c[2]], [c[2], c[3]], [c[3], c[0]]];
}

export          class LineTool extends Tool {
  /** Makes the element for the segment from a to b (inside the transaction): each line tool says what it makes. */
                                                                    
  /** Whether the next segment starts where the last one ended. */
                         
  /** How it draws: 'line' (a segment at a time), 'rect' (a rectangle's four sides) or 'pick' (lines picked in the view); a tool may add its own. */
                       
  /** The first point of the segment or rectangle being drawn, or null. */
                                
  constructor() {
    super();
    this.start0 = null;
    this.chain = true;
    this.acceptsLength = true;
    this.mode = 'line';
  }
  snapRef() { return this.start0; }
  escape() {
    if (this.start0) { this.start0 = null; this.setPrompt(this.firstPrompt()); this.redraw(); return true; }
    return false;
  }
  firstPrompt()         { return 'Click to enter the start point.'; }
  start() { this.setPrompt(this.firstPrompt()); }
  onDown(e              , v                ) {
    if (e.button !== 0) return;
    if (this.mode === 'pick') {
      const s = pickSegment(v, e);
      if (s) this.commitSegment(s.a, s.b, v);
      return;
    }
    if (this.mode === 'rect') {
      if (!this.start0) { this.start0 = e.p; this.setPrompt('Click the opposite corner.'); return; }
      const a = this.start0, b = e.p;
      if (Math.abs(a[0] - b[0]) * v.k < 3 || Math.abs(a[1] - b[1]) * v.k < 3) return;
      this.commitMany(rectSegs(a, b), v);
      this.start0 = null;
      this.setPrompt(this.firstPrompt());
      return;
    }
    if (!this.start0) { this.start0 = e.p; this.setPrompt('Click to enter the end point, or type a length. Esc to finish.'); return; }
    if (G.dist(this.start0, e.p) * v.k < 2) return;
    this.commitSegment(this.start0, e.p, v);
    this.start0 = this.chain ? e.p : null;
    if (!this.chain) this.setPrompt(this.firstPrompt());
  }
  onMove() { this.redraw(); }
  onLength(L        ) {
    const v = this.view;
    if (!this.start0 || !v?.cursor) return;
    const dir = G.norm(G.sub(v.snapInfo?.p || v.cursor, this.start0));
    if (!dir[0] && !dir[1]) return;
    const end = G.add(this.start0, G.mul(dir, L))                    ;
    this.commitSegment(this.start0, end, v);
    this.start0 = this.chain ? end : null;
  }
  commitMany(segs                                        , v                ) { app.doc.run(this.label, () => { for (const [a, b] of segs) this.create(a, b, v); }); }
  commitSegment(a        , b        , v                ) { app.doc.run(this.label, () => this.create(a, b, v)); }
  // The segments the next click would make (line and rectangle modes), for 3D previews.
  pendingSegs(v                                   )                     {
    const cur = v?.cursor;
    if (!cur || !this.start0) return [];
    if (this.mode === 'rect') return Math.abs(cur[0] - this.start0[0]) < 10 || Math.abs(cur[1] - this.start0[1]) < 10 ? [] : rectSegs(this.start0, cur);
    return this.mode === 'line' && G.dist(this.start0, cur) > 10 ? [[this.start0, cur]] : [];
  }
  previewSeg(g            , a           , b           ) { g.line(a, b, { w: 1.5 }); }
  drawOverlay(g            , v                ) {
    const cur = v.cursor;
    if (!cur) return;
    if (this.mode === 'pick') return;
    if (!this.start0) return;
    if (this.mode === 'rect') {
      const a = this.start0, b = cur;
      const c = [[a[0], b[1]], [b[0], b[1]], [b[0], a[1]], [a[0], a[1]]];
      for (let i = 0; i < 4; i++) this.previewSeg(g, c[i], c[(i + 1) % 4]);
      g.tempDim([a[0], b[1]], [b[0], b[1]], fmtLen(Math.abs(b[0] - a[0])), { offset: 16 });
      g.tempDim([b[0], b[1]], [b[0], a[1]], fmtLen(Math.abs(b[1] - a[1])), { offset: 16 });
      return;
    }
    this.previewSeg(g, this.start0, cur);
    const L = G.dist(this.start0, cur);
    if (L > 1) {
      g.tempDim(this.start0, cur, fmtLen(L), { offset: 18 });
      const ang = Math.atan2(cur[1] - this.start0[1], cur[0] - this.start0[0]);
      const r = 26 / v.k;
      g.arc(this.start0, r, Math.min(0, ang), Math.max(0, ang), { w: 0.8 });
      g.line(this.start0, G.add(this.start0, [r * 1.3, 0]), { w: 0.6, dash: [3, 3] });
      g.text(G.add(this.start0, G.fromAngle(ang / 2, r * 1.6)), fmtAngle(Math.abs(ang), 2), { px: 11, bg: 'rgba(255,255,255,.8)' });
    }
  }
  drawModeOptions() {
    return opt.select('Draw', this.mode, [['line', 'Line'], ['rect', 'Rectangle'], ['pick', 'Pick Lines']], (v) => { this.mode = v; this.start0 = null; this.setPrompt(this.firstPrompt()); shell().refreshOptions(); });
  }
}

// ---------------------------------------------------------------- generic lines
export class SimpleLineTool extends LineTool {
  /** The class of the lines it draws. */
                      
  /** Whether a line belongs to the view it is drawn in (a 2D line), not to a storey. */
                                
  /** Whether it also draws in sections, 2D views, legends and sheets. */
                                
  constructor(cat        , label        , extra                                                                      = {}) {
    super();
    this.name = cat;
    this.cat = cat;
    this.label = label;
    this.chain = extra.chain ?? false;
    this.viewSpecific = !!extra.viewSpecific;
    this.allowSection = !!extra.allowSection;
  }
  start() {
    const v = this.view;
    if (!this.allowSection && v?.kind !== 'plan') { shell().toast('Open a plan view to use this tool.', 'warn'); this.exit(); return; }
    // 2D lines also go in 2D views, legends and on sheets
    if (this.allowSection && !draftsIn(v?.kind)) { shell().toast(draftingHint(), 'warn'); this.exit(); return; }
    super.start();
  }
  // 2D and 3D lines are drawn in a line style (Tool Options, remembered per tool).
  get lineStyle()         {
    const s = app.toolMemory?.[`${this.cat}Style`];
    return s && isLineStyle(app.doc, s) ? s : DEFAULT_LINE_STYLE;
  }
  options() {
    const out = [this.drawModeOptions(), opt.check('Chain', this.chain, (v) => { this.chain = v; })];
    if (this.cat === 'dline' || this.cat === 'modelLine') {
      out.push(opt.select('Line Style:', this.lineStyle, lineStyleOptions(app.doc)                                , (v) => { if (app.toolMemory) app.toolMemory[`${this.cat}Style`] = v; }));
    }
    return out;
  }
  create(a        , b        , v                ) {
    const base               = { cat: this.cat, a, b };
    if (this.cat === 'dline' || this.cat === 'modelLine') base.lineStyle = this.lineStyle;
    if (this.viewSpecific) base.viewId = v.id;
    else if (this.cat !== 'grid' && this.cat !== 'refplane') base.levelId = v.view?.levelId;
    if (this.cat === 'grid') { base.name = nextGridName(); base.bubbleA = true; base.bubbleB = false; app.lastGridName = base.name          ; }
    return app.doc.addEl(base);
  }
}
