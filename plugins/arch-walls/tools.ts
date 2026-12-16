// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Wall tool (a line, a rectangle, a circle, arcs, picked lines; chained; with its location
// line, height and offset) and the Tapered Wall tool (walls whose faces lean).
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { opt, levelOptions } from '../../src/tools/tool.js';
import { fmtLen } from '../../src/core/units.js';
import { wallOffsets, arcFromBulge, arcPoints, bulgeThrough, bulgeFromCenter } from '../../src/geometry/regen.js';
import { LOCATION_LINES } from '../../src/model/catalog.js';
import { WALL_TYPES } from './types.js';
import { LineTool } from '../../src/tools/draw.js';
import { shell } from '../../src/plugin/ui.js';
import type { PointLike } from '../../src/core/geom.js';
import type { WallLocation } from '../../src/plugin/geometry.js';
import type { TypeRec } from '../../src/plugin/model.js';
import type { ElementDraft, Point2 } from '../../src/plugin-api/model.js';
import type { PointerInput } from '../../src/plugin-api/tools.js';
import type { OverlayGfx, ViewController } from '../../src/plugin/tools.js';

// A curved wall being drawn: its ends and bulge.
interface ArcDraft { a: Point2; b: Point2; bulge: number }
/** How the Tapered Wall tool was last set: its cross-section, its faces' angles (degrees) and where it has its type's width. */
interface TaperMemory { xsec: string; extDeg: number; intDeg: number; slantDeg: number; widthAt: string }
declare module '../../src/ctx.js' {
  interface ToolMemory {
    /** The Wall tool's wall axis. */
    wallLoc?: WallLocation;
    /** The Tapered Wall tool's settings. */
    taper?: TaperMemory;
  }
}

// [mode, label, icon] for Tool Options and the ribbon's Draw panel
const WALL_DRAW_MODES: [mode: string, label: string, icon: string][] = [['line', 'Line', 'line'], ['rect', 'Rectangle', 'rect'], ['circle', 'Circle', 'circle'], ['pick', 'Pick Lines', 'picklines'], ['arc3', 'Arc by Ends', 'arc3'], ['arcc', 'Arc by Centre', 'arcc']];
export class WallTool extends LineTool {
  /** The top follows the storey drawn on (the storey above it) until one is chosen. */
  declare autoTop: boolean;
  /** The centre clicked, for a circle or an arc by its centre. */
  declare center: Point2 | null;
  declare chain: boolean;
  declare drawsIn3d: boolean;
  /** The end clicked, for an arc by its ends. */
  declare end0: Point2 | null;
  /** The exterior is on the right of the line drawn. */
  declare flip: boolean;
  /** Its height where it has no top storey. */
  declare height: number;
  declare in3d: boolean;
  declare label: string;
  /** Its wall axis. */
  declare loc: WallLocation;
  /** How it is drawn: 'line', 'rect', 'circle', 'pick', 'arc3' or 'arcc'. */
  declare mode: string;
  declare name: string;
  /** How far the wall is set off the line drawn, to its left. */
  declare offset: number;
  declare start0: Point2 | null;
  declare structural: boolean;
  /** The storey its top is tied to ('' for none: a fixed height), until start() sets it. */
  declare topLevel: string | undefined;
  declare typeCat: string;
  constructor(structural = false) {
    super();
    this.name = structural ? 'wall-structural' : 'wall';
    this.label = structural ? 'Load-bearing Wall' : 'Wall';
    this.typeCat = 'wall';
    this.structural = structural;
    this.loc = app.toolMemory?.wallLoc || 'center';
    this.flip = false;
    this.offset = 0;
    this.topLevel = undefined;
    this.height = 3000;
    this.in3d = true; this.drawsIn3d = true;
  }
  get type(): TypeRec {
    const t = app.doc.type(shell().toolType('wall')) || app.doc.defaultType('wall');
    if (!t) throw new Error('There is no wall type in the project');
    return t;
  }
  start() {
    const lv = this.planLevel();
    if (!lv) { this.exit(); return; }
    if (this.topLevel === undefined) { this.topLevel = app.doc.levelAbove(lv)?.id || ''; this.autoTop = true; }
    super.start();
  }
  // Drawing on another storey (3D Tool Options, or a different view): the default top follows.
  levelChanged(v: ViewController) {
    const lv = this.levelOf(v);
    if (lv && this.autoTop) this.topLevel = app.doc.levelAbove(lv)?.id || '';
  }
  firstPrompt() {
    if (['arc3', 'arcc', 'circle'].includes(this.mode)) return this.firstPromptArc();
    return this.mode === 'pick' ? 'Pick a line (CAD line, 3D line, grid or reference line) to place a wall on it.' : 'Click to start the wall. Space flips the exterior side; type a length after the first click.';
  }
  options() {
    return [
      this.drawModeOptions(),
      opt.select('Height:', this.topLevel || '', levelOptions('Fixed height'), (v: string) => { this.topLevel = v; this.autoTop = false; shell().refreshOptions(); }),
      ...(this.topLevel ? [] : [opt.len('', this.height, (v: number) => { this.height = v; })]),
      opt.select('Wall Axis:', this.loc, LOCATION_LINES, (v: WallLocation) => { this.loc = v; app.toolMemory.wallLoc = v; }),
      opt.check('Chain', this.chain, (v: boolean) => { this.chain = v; }),
      opt.len('Offset:', this.offset, (v: number) => { this.offset = v; }),
      opt.check('Load-bearing', this.structural, (v: boolean) => { this.structural = v; }),
    ];
  }
  onKey(ev: KeyboardEvent) {
    if (ev.key === ' ') { ev.preventDefault(); this.flip = !this.flip; this.redraw(); return true; }
    return false;
  }
  offsetPts(a: PointLike, b: PointLike): [PointLike, PointLike] {
    if (!this.offset) return [a, b];
    const n = G.mul(G.perp(G.norm(G.sub(b, a))), this.offset);
    return [G.add(a, n), G.add(b, n)];
  }
  // The wall from a0 to b0 as an element object (not yet added).
  props(a0: PointLike, b0: PointLike, v: ViewController, bulge = 0) {
    const [a, b] = bulge ? [a0, b0] : this.offsetPts(a0, b0);
    const baseLevel = this.levelOf(v);
    if (G.dist(a, b) < 10 || !baseLevel) return null;
    return {
      cat: 'wall', typeId: this.type.id, a, b, bulge: bulge || undefined, baseLevel, baseOffset: 0,
      topLevel: this.topLevel || null, topOffset: 0, height: this.topLevel ? undefined : this.height,
      loc: this.loc, flip: this.flip, structural: this.structural || !!this.type.structural, roomBounding: true,
    };
  }
  create(a0: PointLike, b0: PointLike, v: ViewController, bulge = 0) {
    const el = this.props(a0, b0, v, bulge);
    return el && app.doc.addEl(el);
  }
  ghosts(v: ViewController) {
    const cur = v.cursor;
    if (!cur) return [];
    let out: ReturnType<WallTool['props']>[];
    if (this.mode === 'circle') {
      const r = this.center ? G.dist(this.center, cur) : 0;
      const c = this.center;
      out = c && r >= 100 ? [this.props(G.add(c, [r, 0]), G.sub(c, [r, 0]), v, -1), this.props(G.sub(c, [r, 0]), G.add(c, [r, 0]), v, -1)] : [];
    } else if (this.mode === 'arc3' || this.mode === 'arcc') {
      const arc = this.arcPreview(cur);
      out = arc?.bulge ? [this.props(arc.a, arc.b, v, arc.bulge)] : [];
    } else out = this.pendingSegs(v).map(([a, b]) => this.props(a, b, v));
    return out.filter(Boolean) as ElementDraft[];
  }
  // ---- curved walls: Start-End-Radius arc, Center-ends arc and Circle (the Draw gallery)
  drawModeOptions() {
    return opt.select('Draw', this.mode, WALL_DRAW_MODES.map(([m, l]) => [m, l]), (v: string) => this.setMode(v));
  }
  get drawModes() { return WALL_DRAW_MODES; }
  setMode(v: string) {
    this.mode = v; this.start0 = null; this.end0 = null; this.center = null;
    this.setPrompt(this.firstPrompt());
    shell().refreshOptions(); shell().refreshRibbon();
  }
  firstPromptArc() {
    return { arc3: 'Click the start of the arc wall.', arcc: 'Click the centre of the arc.', circle: 'Click the centre of the circular wall.' }[this.mode as 'arc3' | 'arcc' | 'circle'];
  }
  escape() {
    if (this.end0 || this.center) { this.end0 = null; this.center = null; this.start0 = null; this.setPrompt(this.firstPrompt()); this.redraw(); return true; }
    return super.escape();
  }
  arcPreview(cur: PointLike): ArcDraft | null {
    if (this.mode === 'arc3' && this.start0 && this.end0) return { a: this.start0, b: this.end0, bulge: bulgeThrough(this.start0, this.end0, cur) };
    if (this.mode === 'arcc' && this.center && this.start0) {
      const r = G.dist(this.center, this.start0);
      const b = G.add(this.center, G.mul(G.norm(G.sub(cur, this.center)), r));
      const ccw = G.cross(G.sub(this.start0, this.center), G.sub(cur, this.center)) >= 0;
      return { a: this.start0, b, bulge: bulgeFromCenter(this.center, this.start0, b, ccw) };
    }
    return null;
  }
  onDown(e: PointerInput, v: ViewController) {
    if (!['arc3', 'arcc', 'circle'].includes(this.mode)) { super.onDown(e, v); return; }
    if (e.button !== 0) return;
    if (this.mode === 'circle') {
      if (!this.center) { this.center = e.p; this.setPrompt('Click to set the radius (or type it).'); return; }
      this.makeCircle(G.dist(this.center, e.p), v);
      return;
    }
    if (this.mode === 'arc3') {
      if (!this.start0) { this.start0 = e.p; this.setPrompt('Click the end of the arc.'); return; }
      if (!this.end0) { if (G.dist(this.start0, e.p) < 10) return; this.end0 = e.p; this.setPrompt('Move to set the curvature and click (or type the radius).'); return; }
    } else {
      if (!this.center) { this.center = e.p; this.setPrompt('Click the start of the arc (sets the radius).'); return; }
      if (!this.start0) { if (G.dist(this.center, e.p) < 10) return; this.start0 = e.p; this.setPrompt('Click the end of the arc.'); return; }
    }
    const arc = this.arcPreview(e.p);
    if (!arc?.bulge) return;
    app.doc.run('Wall', () => this.create(arc.a, arc.b, v, arc.bulge));
    const end = arc.b;
    this.start0 = this.chain ? end : null;
    this.end0 = null;
    if (this.mode === 'arcc') this.center = null;
    if (this.mode === 'arcc' && this.chain) this.start0 = null;
    this.setPrompt(this.start0 ? 'Click the end of the next arc.' : this.firstPrompt());
  }
  onLength(L: number) {
    const view = this.view;
    if (this.mode === 'circle' && this.center) { if (view) this.makeCircle(L, view); return; }
    if (this.mode === 'arc3' && this.start0 && this.end0) {
      if (!view) return;
      // typed value = radius
      const ch = G.dist(this.start0, this.end0);
      if (L < ch / 2) { shell().toast(`The radius must be at least half the chord (${fmtLen(ch / 2)}).`, 'err'); return; }
      const side = G.sideDist(view.cursor || this.end0, this.start0, this.end0) < 0 ? 1 : -1;
      const bulge = side * Math.tan(Math.asin(ch / (2 * L)) / 2);
      const [a, b] = [this.start0, this.end0];
      app.doc.run('Wall', () => this.create(a, b, view, bulge));
      this.start0 = this.chain ? this.end0 : null; this.end0 = null;
      return;
    }
    super.onLength(L);
  }
  makeCircle(r: number, v: ViewController) {
    const c = this.center;
    if (r < 100 || !c) return;
    const e = G.add(c, [r, 0]), w = G.sub(c, [r, 0]);
    // clockwise halves so the exterior (left of travel) is outside
    app.doc.run('Wall: Circle', () => { this.create(e, w, v, -1); this.create(w, e, v, -1); });
    this.center = null;
    this.setPrompt(this.firstPrompt());
  }
  previewArc(g: OverlayGfx, arc: ArcDraft) {
    const A = arcFromBulge(arc.a, arc.b, arc.bulge);
    if (!A) { this.previewSeg(g, arc.a, arc.b); return; }
    const o = wallOffsets(this.type, this.loc, this.flip);
    const ring = (off: number) => arcPoints(A, A.R + A.sigma * off, arc.a, arc.b);
    const L = ring(o.left), R = ring(o.right);
    g.pl([...L, ...R.reverse()], true, { w: 1.4, fill: 'rgba(31,111,229,0.08)' });
    g.pl(ring(0), false, { w: 0.8, dash: [6, 3] });
    g.circle(A.c, 0, { px: 3 });
    g.text(G.add(A.c, [0, 0]), `R ${fmtLen(A.R)}`, { px: 11, align: 'left', base: 'bottom', bg: 'rgba(255,255,255,.85)' });
  }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    if (!['arc3', 'arcc', 'circle'].includes(this.mode)) { super.drawOverlay(g, v); return; }
    const cur = v.cursor;
    if (!cur) return;
    if (this.mode === 'circle' && this.center) {
      const r = G.dist(this.center, cur);
      if (r > 1) {
        const o = wallOffsets(this.type, this.loc, this.flip);
        g.circle(this.center, r + o.left, { w: 1.2 }); g.circle(this.center, r + o.right, { w: 1.2 });
        g.line(this.center, cur, { dash: [4, 3] });
        g.tempDim(this.center, cur, `R ${fmtLen(r)}`, { offset: 14 });
      }
      return;
    }
    if (this.mode === 'arc3' && this.start0 && !this.end0) { g.line(this.start0, cur, { dash: [5, 3] }); g.tempDim(this.start0, cur, fmtLen(G.dist(this.start0, cur)), { offset: 16 }); return; }
    if (this.mode === 'arcc' && this.center && !this.start0) { g.line(this.center, cur, { dash: [5, 3] }); g.tempDim(this.center, cur, `R ${fmtLen(G.dist(this.center, cur))}`, { offset: 14 }); return; }
    const arc = this.arcPreview(cur);
    if (arc) this.previewArc(g, arc);
  }
  snapRef() { return this.mode === 'arc3' && this.end0 ? null : this.mode === 'arcc' && this.center && !this.start0 ? this.center : this.start0 || this.center; }

  previewSeg(g: OverlayGfx, a0: PointLike, b0: PointLike) {
    const [a, b] = this.offsetPts(a0, b0);
    const o = wallOffsets(this.type, this.loc, this.flip);
    if (G.dist(a, b) < 1) return;
    const n = G.perp(G.norm(G.sub(b, a)));
    const pts = [G.add(a, G.mul(n, o.left)), G.add(b, G.mul(n, o.left)), G.add(b, G.mul(n, o.right)), G.add(a, G.mul(n, o.right))];
    g.pl(pts, true, { w: 1.4, fill: 'rgba(31,111,229,0.08)' });
    g.line(a, b, { w: 0.8, dash: [6, 3] });
    // exterior side marker
    const m = G.mid(a, b);
    const ext = G.mul(n, o.ext >= 0 ? 1 : -1);
    g.line(G.add(m, G.mul(ext, Math.abs(o.ext) + 2)), G.add(m, G.mul(ext, Math.abs(o.ext) + 24 / g.view.k)), { w: 1 });
  }
}

// ---------------------------------------------------------------- tapered and slanted walls
// Walls whose faces lean: retaining walls with a battered face (Tapered: each face leans in by
// its own angle, the type's width at the bottom or the top) and leaning walls (Slanted). Drawn
// like Wall; the cross-section is in Tool Options and stays editable in Properties.
const RETAINING = 'wt-rcc450';
const rad = (deg: number) => (deg * Math.PI) / 180;

export class TaperedWallTool extends WallTool {
  /** Each face's angle from vertical (degrees; positive leans it in), for a tapered wall. */
  declare extDeg: number;
  declare intDeg: number;
  declare label: string;
  declare name: string;
  /** The angle from vertical (degrees), for a slanted wall. */
  declare slantDeg: number;
  /** Where a tapered wall has its type's width: 'bottom' or 'top'. */
  declare widthAt: string;
  /** Its cross-section: 'tapered' or 'slanted'. */
  declare xsec: string;
  constructor() {
    super(true);
    this.name = 'wall-tapered';
    this.label = 'Tapered Wall';
    const m: Partial<TaperMemory> = app.toolMemory?.taper || {};
    this.xsec = m.xsec || 'tapered';
    this.extDeg = m.extDeg ?? 5;
    this.intDeg = m.intDeg ?? 0;
    this.slantDeg = m.slantDeg ?? 10;
    this.widthAt = m.widthAt || 'bottom';
  }
  start() {
    // a glazed facade or a non-structural partition makes no retaining wall: start from the
    // 450 mm retaining type (added to the project where it is missing)
    const cur = app.doc.type(shell().toolType('wall'));
    if (!cur || cur.curtain || !(cur.structural || cur.function === 'Retaining')) {
      if (!app.doc.type(RETAINING)) {
        const def = WALL_TYPES.find((t) => t.id === RETAINING);
        if (def) app.doc.run('Load Retaining Wall Type', () => app.doc.add('types', structuredClone(def)));
      }
      app.toolTypes.wall = RETAINING;
      app.props?.refresh?.();
    }
    super.start();
  }
  firstPrompt() {
    if (this.mode !== 'line' && this.mode !== 'rect') return super.firstPrompt();
    return this.xsec === 'slanted'
      ? 'Click to start the slanted wall. It leans toward the exterior side; Space flips it.'
      : 'Click to start the tapered wall. Space flips which face is the exterior (battered) one.';
  }
  remember() {
    if (app.toolMemory) app.toolMemory.taper = { xsec: this.xsec, extDeg: this.extDeg, intDeg: this.intDeg, slantDeg: this.slantDeg, widthAt: this.widthAt };
    this.redraw();
  }
  options() {
    const [mode, ...rest] = super.options();
    const set = (k: 'extDeg' | 'intDeg' | 'slantDeg') => (v: number) => { if (Number.isFinite(v)) { this[k] = Math.max(-60, Math.min(60, v)); this.remember(); } };
    const section = opt.select('Cross-Section:', this.xsec, [['tapered', 'Tapered'], ['slanted', 'Slanted']], (v: string) => { this.xsec = v; this.remember(); this.setPrompt(this.firstPrompt()); shell().refreshOptions(); });
    const angles = this.xsec === 'slanted'
      ? [opt.num('Angle (°):', this.slantDeg, set('slantDeg'), { title: 'Angle from vertical; positive leans the top toward the exterior' })]
      : [
        opt.num('Exterior (°):', this.extDeg, set('extDeg'), { title: 'Exterior face angle from vertical; positive leans it in' }),
        opt.num('Interior (°):', this.intDeg, set('intDeg'), { title: 'Interior face angle from vertical; positive leans it in' }),
        opt.select('Width at:', this.widthAt, [['bottom', 'Bottom'], ['top', 'Top']], (v: string) => { this.widthAt = v; this.remember(); }),
      ];
    return [mode, section, ...angles, ...rest];
  }
  props(a0: PointLike, b0: PointLike, v: ViewController, bulge = 0) {
    const el = super.props(a0, b0, v, bulge);
    if (!el) return el;
    return this.xsec === 'slanted'
      ? { ...el, xsec: 'slanted', slant: rad(this.slantDeg) }
      : { ...el, xsec: 'tapered', taperExt: rad(this.extDeg), taperInt: rad(this.intDeg), widthAt: this.widthAt };
  }
  // The other end of the wall (the top, or the bottom when the width is the top's), dashed.
  previewSeg(g: OverlayGfx, a0: PointLike, b0: PointLike) {
    super.previewSeg(g, a0, b0);
    const [a, b] = this.offsetPts(a0, b0);
    if (G.dist(a, b) < 1) return;
    const v = g.view;
    const lv = this.levelOf(v);
    const H = this.topLevel ? app.doc.elev(this.topLevel) - app.doc.elev(lv) : this.height;
    if (!(H > 0)) return;
    const o = wallOffsets(this.type, this.loc, this.flip);
    const inward = o.int > o.ext ? 1 : -1; // from the exterior face toward the interior one
    const kE = this.xsec === 'slanted' ? -Math.tan(rad(this.slantDeg)) : Math.tan(rad(this.extDeg));
    const kI = this.xsec === 'slanted' ? Math.tan(rad(this.slantDeg)) : Math.tan(rad(this.intDeg));
    const h = this.xsec === 'tapered' && this.widthAt === 'top' ? -H : H;
    const n = G.perp(G.norm(G.sub(b, a)));
    for (const off of [o.ext + inward * kE * h, o.int - inward * kI * h]) g.line(G.add(a, G.mul(n, off)), G.add(b, G.mul(n, off)), { w: 0.8, dash: [4, 3] });
  }
}
