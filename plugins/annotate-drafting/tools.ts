// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The 2D Symbol tool (a break line, an insulation run, a north arrow and the rest: one click or
// two, by the symbol) and the Text tool. 2D lines are drawn with the core's line tool, and a hatch
// area with the sketch tool (./sketch.js).
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt, draftsIn, draftingHint } from '../../src/plugin/tools.js';
import { viewKinds } from '../../src/plugin/views.js';
import { fmtLen } from '../../src/core/units.js';
import { SYMBOL_KINDS, symbolLabel, twoPoint, drawSymbol } from './symbols.js';
import { LineTool } from '../../src/tools/draw.js';
import { shell } from '../../src/plugin/ui.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { ViewRecord } from '../../src/plugin-api/declared.js';
import type { PointerInput, ToolOption } from '../../src/plugin-api/tools.js';
import type { OverlayGfx, ViewController } from '../../src/plugin/tools.js';

/** What the 2D Symbol tool remembers (SymbolTool.remember): the symbol last drawn, and how. */
interface SymbolMemory { kind: string; mask: boolean; width: number; rot: number }

declare module '../../src/ctx.js' {
  interface ToolMemory {
    /** 2D Symbol. */
    symbol?: SymbolMemory;
  }
}

/** A 2D symbol to add: its kind, its ends (or its point and turn), and what its kind keeps. */
type SymbolDraft = { cat: string; kind: string; a?: Vec2; b?: Vec2; p?: Vec2; rot?: number; mask?: boolean; width?: number };

// ---------------------------------------------------------------- 2D symbols
const onPaper = (view: ViewRecord | null | undefined) => view?.kind === 'legend' || !!(view && viewKinds.get(view.kind)?.holds); // (a legend, a sheet)
const paperScale = (view: ViewRecord | null | undefined) => (onPaper(view) ? 1 : view?.kind === 'drafting' ? view.scale || 10 : view?.scale || 100);

export class SymbolTool extends LineTool {
  /** 'break', 'insulation', 'centre', 'arrow' or 'north' (SYMBOL_KINDS). */
  declare kind: string;
  /** Whether a break line hides what is behind it. */
  declare mask: boolean;
  /** A north arrow's turn (radians). */
  declare rot: number;
  /** An insulation run's thickness. */
  declare width: number;
  constructor(kind?: string) {
    super();
    const m: Partial<SymbolMemory> = app.toolMemory?.symbol || {};
    this.name = 'symbol';
    this.label = '2D Symbol';
    this.chain = false;
    this.noDrawPanel = true; // a symbol is drawn by its points: no Rectangle or Pick Lines
    this.kind = kind || m.kind || 'break';
    this.mask = m.mask ?? true;
    this.width = m.width || 100;
    this.rot = m.rot || 0;
  }
  remember() { if (app.toolMemory) app.toolMemory.symbol = { kind: this.kind, mask: this.mask, width: this.width, rot: this.rot }; }
  firstPrompt() {
    if (!twoPoint(this.kind)) return 'North Arrow: click where it goes (Angle turns it).';
    return this.kind === 'break' ? 'Break Line: click the start; the band on the left of the line hides what is behind.' : `${symbolLabel(this.kind)}: click the start point.`;
  }
  start() {
    if (!draftsIn(this.view?.kind)) { shell().toast(draftingHint(), 'warn'); this.exit(); return; }
    super.start();
  }
  options() {
    const out: ToolOption[] = [opt.select('Symbol:', this.kind, SYMBOL_KINDS, (k: string) => {
      this.kind = k; this.start0 = null; this.remember();
      this.setPrompt(this.firstPrompt()); shell().refreshOptions(); this.redraw();
    }, { name: 'Symbol' })];
    if (this.kind === 'break') out.push(opt.check('Hide behind', this.mask, (b: boolean) => { this.mask = b; this.remember(); this.redraw(); }));
    if (this.kind === 'insulation') out.push(opt.len('Thickness:', this.width, (x: number) => { if (x > 0) { this.width = x; this.remember(); this.redraw(); } }));
    if (this.kind === 'north') out.push(opt.num('Angle:', Math.round((this.rot * 180) / Math.PI), (d: number) => { this.rot = ((+d || 0) * Math.PI) / 180; this.remember(); this.redraw(); }));
    return out;
  }
  onDown(e: PointerInput, v: ViewController) {
    if (e.button !== 0) return;
    if (!twoPoint(this.kind)) { app.doc.run('North Arrow', () => this.create(e.p, null, v)); return; }
    super.onDown(e, v);
  }
  onLength(L: number) { if (twoPoint(this.kind)) super.onLength(L); }
  element(a: PointLike, b: PointLike | null) {
    const el: SymbolDraft = { cat: 'symbol', kind: this.kind };
    if (twoPoint(this.kind)) { el.a = a as Vec2; el.b = b as Vec2; } else { el.p = a as Vec2; if (this.rot) el.rot = this.rot; }
    if (this.kind === 'break' && !this.mask) el.mask = false;
    if (this.kind === 'insulation') el.width = this.width;
    return el;
  }
  create(a: PointLike, b: PointLike | null, v: ViewController) { return app.doc.addEl({ ...this.element(a, b), viewId: v.id }); }
  // the symbol the click would place, drawn in the overlay's blue; the break's band dashed
  preview(g: OverlayGfx, a: PointLike, b: PointLike | null, v: ViewController) {
    const s = paperScale(v.view);
    drawSymbol(this.element(a, b), (it) => {
      const o = { w: 1.3 };
      if (it.t === 'line') g.line(it.a, it.b, o);
      else if (it.t === 'pl') g.pl(it.pts, !!it.closed, o);
      else if (it.t === 'poly') g.pl(it.pts, true, it.fill === '#ffffff' ? { w: 0.8, dash: [4, 3], fill: 'rgba(42,125,225,.08)' } : { ...o, fill: it.fill ? 'rgba(42,125,225,.65)' : undefined });
      else if (it.t === 'multi') for (const [p, q] of it.segs) g.line(p, q, o);
      else if (it.t === 'circle') g.circle(it.c, it.r, o);
      else if (it.t === 'arc') g.arc(it.c, it.r, it.a0, it.a1, o);
      else if (it.t === 'text') g.text(it.p, it.text, { px: 12, bold: true });
    }, (mm) => mm * s);
  }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    const cur = v.cursor;
    if (!cur) return;
    if (!twoPoint(this.kind)) { this.preview(g, cur, null, v); return; }
    if (!this.start0) return;
    const L = G.dist(this.start0, cur);
    if (L * v.k > 2) this.preview(g, this.start0, cur, v);
    if (L > 1) g.tempDim(this.start0, cur, fmtLen(L), { offset: 18 });
  }
}

// ---------------------------------------------------------------- text
export class TextTool extends Tool {
  /** The text size, in paper mm. */
  declare size: number;
  constructor() { super(); this.name = 'text'; this.label = 'Text'; this.size = 2.5; }
  wantsSnap() { return false; }
  start() { this.setPrompt('Click where the text starts.'); }
  options() { return [opt.num('Size (paper mm):', this.size, (v: number) => { this.size = v; })]; }
  onDown(e: PointerInput, v: ViewController) {
    shell().inlineEdit(e.sx, e.sy, '', (txt: string) => {
      if (!txt) return;
      app.doc.run('Text', () => app.doc.addEl({ cat: 'text', viewId: v.id, p: e.raw, text: txt, size: this.size }));
    }, { multiline: true });
  }
}
