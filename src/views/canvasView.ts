// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Base controller for 2D canvas views (plans, sections' overlay, sheets): pan/zoom,
// device-pixel transforms, overlay helpers, hot regions, snapping and hit testing.
import { overlays2d, nested, displayItems, viewWorkPlane, categories } from '../kernel/api.js';
import * as G from '../core/geom.js';
import { app } from '../ctx.js';
import { paintItem, drawSnapGlyph, HIGHLIGHT, isDarkCanvas, CANVAS_DARK } from './painter.js';
import { subRef, parseSubRef } from '../model/nested.js';
import type { BBox, PointLike, Vec2 } from '../core/geom.js';
import type { SnapSettings } from '../ctx.js';
import type { ViewRecord } from '../plugin-api/declared.js';
import type { Point2 } from '../plugin-api/model.js';
import type { Item } from './painter.js';
import { hasEnds, hasPoint } from '../model/fields.js';
import type { DisplayList, SnapPt, SnapSeg, Temp } from './display.js';
import { ctx2d } from '../ui/dom.js';
import { entryIn } from '../core/lists.js';
import { wheelMove } from '../ui/controls.js';
import { pixelRatio } from '../ui/device.js';

/** A pointer event in a 2D view as tools get it: where it is (CSS px in the view, and model mm), the point to use (p: snapped where the tool snaps), and the keys held. */
export interface ViewEvent {
  view: CanvasView;
  sx: number;
  sy: number;
  x: number;
  y: number;
  raw: Vec2;
  p: Point2;
  /** What p snapped to. */
  snap?: Snap;
  button: number;
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
  native: MouseEvent;
}

/**
 * What snap() found: the point to use (p), what it snapped to (kind: 'end', 'mid', 'center', 'int',
 * 'perp', 'near', 'angle', 'align', or null: nothing), the element and line it is on (id, seg; id null
 * or missing where it is on none), the tracking lines to draw (track), and the pointer's own point (raw).
 */
export type Snap = { p: Point2; kind: string | null; score?: number; id?: string | null; seg?: SnapSeg; track?: { a: PointLike; b: PointLike }[]; raw?: Vec2 };

/** What a tool asks of snap(): kinds left out, points and lines of its own, elements not snapped to (those being moved), no angle steps, the angle step (degrees). */
export interface SnapOpts { exclude?: string[]; extraPts?: SnapPt[]; extraSegs?: SnapSeg[]; ignoreIds?: ReadonlySet<string | null | undefined>; noAngle?: boolean; angleStep?: number }

/** An element under the pointer (hitTest): the item it was found by (null for one picked in 3D that the plan does not draw), how far (mm), the class it picks as. */
export interface Hit { id: string; cat: string; d: number; it: Item | null }
/** What a 3D view's hitTest filter is given: an item of the plan's display list, or, for an element picked in 3D that has none, its id and class. */
export type HitItem = Item | { id: string; cat: string };
/** What Tab steps through (candidates): an element, or one inside a linked model (sub). */
export interface Candidate extends Hit { sub: number | null }

/** A place in the overlay that takes a click (rect: [x0, y0, x1, y1] in CSS px). */
export interface Hot { rect: number[]; onClick: (ev: ViewEvent) => void; cursor?: string }

/** How an overlay helper draws: colour, line width and dashes (CSS px), fill, text size (px) and place, and the like. */
export interface GfxOpts {
  color?: string;
  w?: number;
  dash?: number[];
  fill?: string | null;
  px?: number;
  bold?: boolean | null;
  align?: CanvasTextAlign;
  base?: CanvasTextBaseline;
  rot?: number;
  bg?: string;
  r?: number;
  shape?: string;
  dir?: PointLike;
  offset?: number;
  editable?: boolean;
  onClick?: (ev: ViewEvent) => void;
}

/** The drawing helpers tools draw their overlay with (overlayGfx). */
export type OverlayGfx = ReturnType<CanvasView['overlayGfx']>;

const blue = () => (isDarkCanvas() ? '#5aa0ff' : '#1f6fe5');

// Which of the elements under the pointer a click takes first, by the class of the item it was found
// by: what the class says (pickPriority in categories.register), lowest first, 5 when not said.
export const pickPriority = (cat: string) => categories.get(cat)?.pickPriority ?? 5;

/** What snap reads and calls of its view: a 3D view, which is no CanvasView, snaps with it too, and has to have them all. */
type Snapping = Pick<CanvasView, 'k' | 'recentPts' | 'toModel' | 'objectSnap' | 'angleSnap' | 'rememberPt'>;

export class CanvasView {
  /** The canvas the view is drawn on, and the one over it (selection, tools, snaps). */
  declare base: HTMLCanvasElement;
  declare over: HTMLCanvasElement;
  /** The base canvas is to be drawn again at the next frame. */
  declare baseDirty: boolean;
  /** The pointer's point (snapped), while it is over the view. */
  declare cursor: Point2 | null;
  /** The model point at the middle of the view (mm). */
  declare cx: number;
  declare cy: number;
  /** The display list drawn (a subclass makes it: displayList). */
  declare dl: DisplayList | null | undefined;
  /** Device pixels per CSS pixel. */
  declare dpr: number;
  /** Stops watching for a change of the screen's pixel ratio. */
  declare dprWatch: (() => void) | undefined;
  /** The view's pane: the canvases and the layer of HTML over them. */
  declare el: HTMLDivElement;
  declare layer: HTMLDivElement;
  /** Zoomed to fit once (or placed where it was). */
  declare fitted: boolean | undefined;
  /** The frame asked for (0: none). */
  declare frame: number;
  /** Its size in CSS px. */
  declare W: number;
  declare H: number;
  /** The places in the overlay that take a click. */
  declare hot: Hot[];
  /** The element under the pointer, and (a linked model's) the one inside it. */
  declare hover: string | null;
  declare hoverSub?: number | null;
  /** The id of the view it shows. */
  declare id: string;
  /** Its kind of view ('plan', 'section', 'drafting', ...): each kind that extends it sets it. */
  declare kind: string;
  /** CSS px per mm. */
  declare k: number;
  /** The last press of the middle button (a double-click of the wheel zooms to fit). */
  declare lastMiddle: { t: number; x: number; y: number } | null | undefined;
  /** A pan under way: where it started. */
  declare panning: { x: number; y: number; cx: number; cy: number; orbit: boolean } | null;
  /** The last points snapped to, which the pointer lines up with (tracking). */
  declare recentPts: PointLike[];
  declare ro: ResizeObserver;
  /** The snap at the pointer. */
  declare snapInfo: Snap | null;
  /** What is hidden or isolated for the while. */
  declare temp: Temp | null | undefined;
  /** The selection box being dragged (CSS px). */
  declare box?: { a: PointLike; b: PointLike } | null;
  declare wheelT: ReturnType<typeof setTimeout> | undefined;
  /** What a subclass draws and picks from. */
  displayList?(): DisplayList | null | undefined;
  /** What a subclass draws over a selection (a section's grips). */
  drawSelectionExtras?(g: OverlayGfx): void;
  /** Keeps where the view looks, for the next time it is opened. */
  saveCamera?(): void;
  constructor(viewId: string) {
    this.id = viewId;
    this.el = document.createElement('div');
    this.el.className = 'view-pane';
    this.base = document.createElement('canvas');
    this.over = document.createElement('canvas');
    this.base.className = 'view-canvas';
    this.over.className = 'view-canvas overlay';
    this.layer = document.createElement('div');
    this.layer.className = 'view-layer';
    this.el.append(this.base, this.over, this.layer);
    this.k = 0.04; // CSS px per mm
    this.cx = 10000; this.cy = 7000;
    this.dpr = pixelRatio();
    this.W = 100; this.H = 100;
    this.hot = [];
    this.temp = null;
    this.hover = null;
    this.cursor = null;
    this.snapInfo = null;
    this.panning = null;
    this.frame = 0;
    this.baseDirty = true;
    this.recentPts = [];
    this.bindEvents();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.el);
    this.watchDpr();
  }

  get view(): ViewRecord | undefined { return app.doc.view(this.id); }

  destroy() { this.ro.disconnect(); this.dprWatch?.(); this.el.remove(); }

  // A change of the screen's pixel ratio (the window moved to another screen, or zoomed) redraws at the
  // new one: a size change alone does not tell
  watchDpr() {
    this.dprWatch?.();
    const w = this.win();
    if (!w.matchMedia) return;
    const mq = w.matchMedia(`(resolution: ${w.devicePixelRatio || 1}dppx)`);
    const on = () => { this.resize(); this.watchDpr(); };
    mq.addEventListener?.('change', on, { once: true });
    this.dprWatch = () => mq.removeEventListener?.('change', on);
  }

  // The browser window this view lives in (the main one, or a popped-out view window).
  win() { return this.el.ownerDocument.defaultView || window; }

  // After moving to another window: observe size and schedule frames with that window.
  rehost() {
    this.ro.disconnect();
    this.ro = new (this.win().ResizeObserver)(() => this.resize());
    this.ro.observe(this.el);
    this.frame = 0;
    this.resize();
    this.watchDpr();
  }

  resize() {
    const r = this.el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    this.dpr = pixelRatio(this.win());
    this.W = r.width; this.H = r.height;
    for (const c of [this.base, this.over]) {
      c.width = Math.round(r.width * this.dpr);
      c.height = Math.round(r.height * this.dpr);
    }
    if (!this.fitted) { this.fitted = true; this.zoomToFit(); }
    this.baseDirty = true;
    this.schedule();
  }

  // model -> CSS px
  toScreen(p: PointLike): Vec2 { return [this.W / 2 + (p[0] - this.cx) * this.k, this.H / 2 - (p[1] - this.cy) * this.k]; }
  toModel(sx: number, sy: number): Vec2 { return [this.cx + (sx - this.W / 2) / this.k, this.cy - (sy - this.H / 2) / this.k]; }
  xf = (p: PointLike): Vec2 => [(this.W / 2 + (p[0] - this.cx) * this.k) * this.dpr, (this.H / 2 - (p[1] - this.cy) * this.k) * this.dpr];

  schedule(base = false) {
    if (base) this.baseDirty = true;
    if (this.frame) return;
    this.frame = this.win().requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  invalidate() { this.dl = null; this.schedule(true); }

  // Resolution hint for pictures redrawn sharp at the current zoom (an imported PDF's page).
  pictureDetail() { return { key: this.id, w: this.base.width, h: this.base.height, redraw: () => this.schedule(true) }; }

  // (a tab not shown, behind another in its frame, draws nothing, and works nothing out for it: the layout
  // draws it when it is shown, src/ui/layout/manager.js fill)
  render() {
    if (!this.el.isConnected || this.W < 2 || (this.el.classList.contains('lay-item') && !this.el.classList.contains('lay-on'))) return;
    if (this.baseDirty) { this.baseDirty = false; this.renderBase(); }
    this.renderOverlay();
  }

  renderBase() {}

  // ---------------------------------------------------------------- overlay
  renderOverlay() {
    const ctx = ctx2d(this.over);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.over.width, this.over.height);
    this.hot = [];
    for (const n of this.layer.querySelectorAll('.hot-tag')) n.remove();
    const dl = this.displayList?.();
    const sel = app.selection;
    const o = { dpr: this.dpr, k: this.k * this.dpr };
    if (dl) {
      // a linked model under the pointer: the whole link, or (after Tab) one of its elements
      const ofLink = (id: string, sub: number | null) => (dl.byId?.get(id) || []).filter((it) => sub == null || it.sub === sub);
      if (this.hover && !sel.has(this.hover) && app.prefs?.hoverHighlight !== false) {
        const sub = this.hoverSub ?? null;
        if (sub == null || !sel.has(subRef(this.hover, sub))) {
          for (const it of ofLink(this.hover, sub)) paintItem(ctx, it, this.xf, { ...o, color: '#4f93ff', fillColor: 'rgba(79,147,255,0.10)', lwMul: 1.4 });
        }
      }
      if (sel.size) {
        for (const id of sel) {
          const ref = parseSubRef(id, app.doc);
          const items = ref ? ofLink(ref.id, ref.sub) : dl.byId?.get(id) || [];
          for (const it of items) paintItem(ctx, it, this.xf, { ...o, color: HIGHLIGHT, fillColor: 'rgba(31,111,229,0.13)', lwMul: 1.5 });
        }
      }
    }
    // peers' selections in this view, in their colour (src/kernel/presence.js)
    const peers = app.presence?.peers.size ? app.presence.inView(this.id) : [];
    if (dl) for (const peer of peers) for (const id of peer.selection || []) for (const it of dl.byId?.get(id) || []) paintItem(ctx, it, this.xf, { ...o, color: peer.colour, fillColor: `${peer.colour}22`, lwMul: 1.5 });
    const og = this.overlayGfx(ctx);
    this.drawSelectionExtras?.(og);
    for (const draw of overlays2d.all()) draw(og, this); // what plugins draw over plans and sections (markers)
    viewWorkPlane()?.draw2d?.(og, this); // the view's working plane: where it crosses, and its name (views.workPlane)
    app.tool?.drawOverlay?.(og, this);
    // peers' pointers, with their names
    for (const peer of peers) {
      const c = peer.cursor;
      if (!c || c.view !== this.id) continue;
      const [sx, sy] = this.toScreen([c.x, c.y]).map((n) => n * this.dpr), u = this.dpr;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = peer.colour; ctx.strokeStyle = '#fff'; ctx.lineWidth = u;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy + 14 * u); ctx.lineTo(sx + 4 * u, sy + 10.5 * u); ctx.lineTo(sx + 10 * u, sy + 10 * u); ctx.closePath(); ctx.fill(); ctx.stroke();
      const name = String(peer.user || 'Someone').slice(0, 24);
      ctx.font = `${11 * u}px system-ui, sans-serif`;
      const w = ctx.measureText(name).width + 10 * u;
      ctx.fillRect(sx + 10 * u, sy + 12 * u, w, 16 * u);
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(name, sx + 15 * u, sy + 20 * u);
      ctx.restore();
    }
    if (this.snapInfo?.kind && this.cursor) {
      const s = this.snapInfo;
      if (s.track) for (const t of s.track) og.line(t.a, t.b, { color: '#1f6fe5', w: 0.8, dash: [4, 4] });
      if (s.kind && ['end', 'mid', 'int', 'center', 'perp', 'near'].includes(s.kind)) drawSnapGlyph(ctx, s.kind, this.xf(s.p), this.dpr);
    }
    if (this.box) {
      const a = this.box.a, b = this.box.b;
      const crossing = b[0] < a[0];
      ctx.save();
      ctx.strokeStyle = '#1f6fe5'; ctx.lineWidth = this.dpr;
      ctx.setLineDash(crossing ? [5 * this.dpr, 4 * this.dpr] : []);
      ctx.fillStyle = crossing ? 'rgba(60,180,90,0.06)' : 'rgba(31,111,229,0.06)';
      const x = Math.min(a[0], b[0]) * this.dpr, y = Math.min(a[1], b[1]) * this.dpr;
      ctx.fillRect(x, y, Math.abs(b[0] - a[0]) * this.dpr, Math.abs(b[1] - a[1]) * this.dpr);
      ctx.strokeRect(x, y, Math.abs(b[0] - a[0]) * this.dpr, Math.abs(b[1] - a[1]) * this.dpr);
      ctx.restore();
    }
  }

  // Drawing helpers for tools, in model coordinates (or view coordinates for sections).
  overlayGfx(ctx: CanvasRenderingContext2D) {
    const v = this;
    const dpr = this.dpr;
    const S = (p: PointLike) => v.xf(p);
    const g = {
      ctx, view: v, dpr, k: v.k,
      line(a: PointLike, b: PointLike, o: GfxOpts = {}) {
        const A = S(a), B = S(b);
        ctx.save(); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]);
        ctx.strokeStyle = o.color || blue(); ctx.lineWidth = (o.w || 1) * dpr;
        ctx.setLineDash((o.dash || []).map((x) => x * dpr)); ctx.stroke(); ctx.restore();
      },
      pl(pts: PointLike[], closed?: boolean, o: GfxOpts = {}) {
        if (pts.length < 2) return;
        ctx.save(); ctx.beginPath();
        pts.forEach((p, i) => { const P = S(p); if (i) ctx.lineTo(P[0], P[1]); else ctx.moveTo(P[0], P[1]); });
        if (closed) ctx.closePath();
        if (o.fill) { ctx.fillStyle = o.fill; ctx.fill('evenodd'); }
        ctx.strokeStyle = o.color || blue(); ctx.lineWidth = (o.w || 1) * dpr;
        ctx.setLineDash((o.dash || []).map((x) => x * dpr)); ctx.stroke(); ctx.restore();
      },
      circle(c: PointLike, rModel: number, o: GfxOpts = {}) {
        const C = S(c);
        ctx.save(); ctx.beginPath(); ctx.arc(C[0], C[1], o.px ? o.px * dpr : rModel * v.k * dpr, 0, Math.PI * 2);
        if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
        ctx.strokeStyle = o.color || blue(); ctx.lineWidth = (o.w || 1) * dpr; ctx.stroke(); ctx.restore();
      },
      arc(c: PointLike, r: number, a0: number, a1: number, o: GfxOpts = {}) {
        const C = S(c), span = G.arcSpan(a0, a1);
        if (!span) return;
        ctx.save(); ctx.beginPath(); ctx.arc(C[0], C[1], r * v.k * dpr, -span[0], -span[1], true);
        ctx.strokeStyle = o.color || blue(); ctx.lineWidth = (o.w || 1) * dpr; ctx.setLineDash((o.dash || []).map((x) => x * dpr)); ctx.stroke(); ctx.restore();
      },
      text(p: PointLike, str: string, o: GfxOpts = {}) {
        const P = S(p);
        ctx.save();
        ctx.font = `${o.bold ? '600 ' : ''}${(o.px || 12) * dpr}px "Segoe UI", Arial, sans-serif`;
        ctx.textAlign = o.align || 'center'; ctx.textBaseline = o.base || 'middle';
        if (o.rot) { ctx.translate(P[0], P[1]); ctx.rotate(-o.rot); P[0] = 0; P[1] = 0; }
        const w = ctx.measureText(str).width;
        if (o.bg) {
          const h = (o.px || 12) * dpr * 1.35;
          const x0 = o.align === 'left' ? P[0] : o.align === 'right' ? P[0] - w : P[0] - w / 2;
          ctx.fillStyle = isDarkCanvas() ? CANVAS_DARK.overlayBg : o.bg; ctx.fillRect(x0 - 3 * dpr, P[1] - h / 2, w + 6 * dpr, h);
        }
        ctx.fillStyle = o.color || blue();
        ctx.fillText(str, P[0], P[1]);
        ctx.restore();
        return w / dpr;
      },
      // Screen-space glyph helpers (sx, sy in CSS px).
      screenRect(x: number, y: number, w: number, h: number, o: GfxOpts = {}) {
        ctx.save();
        if (o.fill) { ctx.fillStyle = o.fill; ctx.fillRect(x * dpr, y * dpr, w * dpr, h * dpr); }
        if (o.color) { ctx.strokeStyle = o.color; ctx.lineWidth = dpr; ctx.strokeRect(x * dpr, y * dpr, w * dpr, h * dpr); }
        ctx.restore();
      },
      grip(p: PointLike, o: GfxOpts = {}) {
        const P = S(p);
        const r = (o.r || 4.5) * dpr;
        ctx.save(); ctx.beginPath();
        if (o.shape === 'tri') {
          const d = o.dir || [1, 0];
          const a = Math.atan2(-d[1], d[0]);
          ctx.translate(P[0], P[1]); ctx.rotate(a);
          ctx.moveTo(r * 1.4, 0); ctx.lineTo(-r * 0.7, r); ctx.lineTo(-r * 0.7, -r); ctx.closePath();
        } else ctx.arc(P[0], P[1], r, 0, Math.PI * 2);
        ctx.fillStyle = o.fill || '#2a7de1'; ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = dpr; ctx.stroke();
        ctx.restore();
      },
      // a pinned element's pin: a pushpin in a white disc; clicking it unpins
      pinToggle(p: PointLike) {
        const P = S(p);
        const r = 8 * dpr;
        ctx.save();
        ctx.beginPath(); ctx.arc(P[0], P[1], r, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff'; ctx.fill();
        ctx.strokeStyle = '#2a7de1'; ctx.lineWidth = 1.4 * dpr; ctx.stroke();
        ctx.translate(P[0], P[1]); ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#2a7de1';
        ctx.fillRect(-r * 0.32, -r * 0.62, r * 0.64, r / 2); // head
        ctx.fillRect(-r * 0.5, -r * 0.16, r, r * 0.16); // collar
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, r * 0.62);
        ctx.strokeStyle = '#2a7de1'; ctx.lineWidth = dpr * 1.4; ctx.lineCap = 'round'; ctx.stroke(); // needle
        ctx.restore();
      },
      // a dimension segment's lock: a padlock in a disc, closed and filled when locked
      lockToggle(p: PointLike, locked: boolean) {
        const P = S(p);
        const r = 8 * dpr;
        ctx.save();
        ctx.beginPath(); ctx.arc(P[0], P[1], r, 0, Math.PI * 2);
        ctx.fillStyle = locked ? '#2a7de1' : '#ffffff'; ctx.fill();
        ctx.strokeStyle = '#2a7de1'; ctx.lineWidth = 1.4 * dpr; ctx.stroke();
        const ink = locked ? '#ffffff' : '#2a7de1';
        const bw = r * 0.9, bh = r * 0.62, by = P[1] - r * 0.05;
        ctx.fillStyle = ink; ctx.fillRect(P[0] - bw / 2, by, bw, bh); // body
        ctx.beginPath(); // shackle: closed over the body when locked, swung open when not
        const sr = r * 0.3;
        if (locked) ctx.arc(P[0], by, sr, Math.PI, 0);
        else { ctx.moveTo(P[0] - sr, by); ctx.arc(P[0], by - r * 0.12, sr, Math.PI, Math.PI * 1.85); }
        ctx.strokeStyle = ink; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
        ctx.restore();
      },
      // a dimension's equal-spacing switch: EQ in a rounded box, filled when on
      eqToggle(p: PointLike, on: boolean) {
        const P = S(p);
        const w = 22 * dpr, h = 14 * dpr, r = 4 * dpr;
        ctx.save();
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(P[0] - w / 2, P[1] - h / 2, w, h, r); else ctx.rect(P[0] - w / 2, P[1] - h / 2, w, h);
        ctx.fillStyle = on ? '#2a7de1' : '#ffffff'; ctx.fill();
        ctx.strokeStyle = '#2a7de1'; ctx.lineWidth = 1.2 * dpr; ctx.stroke();
        ctx.font = `600 ${9 * dpr}px "Segoe UI", Arial, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = on ? '#ffffff' : '#2a7de1';
        ctx.fillText('EQ', P[0], P[1] + 0.5 * dpr);
        ctx.restore();
      },
      // a wall end's join control: filled with a corner when the end joins, open and struck through when not
      joinToggle(p: PointLike, joined: boolean) {
        const P = S(p);
        const r = 6.5 * dpr;
        ctx.save();
        ctx.beginPath(); ctx.arc(P[0], P[1], r, 0, Math.PI * 2);
        ctx.fillStyle = joined ? '#2a7de1' : '#ffffff'; ctx.fill();
        ctx.strokeStyle = '#2a7de1'; ctx.lineWidth = 1.4 * dpr; ctx.stroke();
        ctx.beginPath();
        if (joined) { ctx.moveTo(P[0] - r * 0.5, P[1] + r * 0.2); ctx.lineTo(P[0] + r * 0.05, P[1] + r * 0.2); ctx.lineTo(P[0] + r * 0.05, P[1] - r * 0.5); }
        else { ctx.moveTo(P[0] - r * 0.45, P[1] + r * 0.45); ctx.lineTo(P[0] + r * 0.45, P[1] - r * 0.45); }
        ctx.strokeStyle = joined ? '#ffffff' : '#2a7de1'; ctx.lineWidth = 1.5 * dpr; ctx.lineCap = 'round'; ctx.stroke();
        ctx.restore();
      },
      flipArrows(p: PointLike, dir: PointLike) {
        // Double arrow (flip control)
        const P = S(p);
        const d = G.norm(dir);
        const a = Math.atan2(-d[1], d[0]);
        ctx.save(); ctx.translate(P[0], P[1]); ctx.rotate(a);
        const s = 5 * dpr;
        ctx.fillStyle = '#2a7de1';
        ctx.beginPath(); ctx.moveTo(2.2 * s, 0); ctx.lineTo(s * 0.9, -s); ctx.lineTo(s * 0.9, s); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-s * 2.2, 0); ctx.lineTo(-s * 0.9, -s); ctx.lineTo(-s * 0.9, s); ctx.closePath(); ctx.fill();
        ctx.fillRect(-s * 0.9, -s * 0.28, s * 1.8, s * 0.56);
        ctx.restore();
      },
      // Temporary dimension between a and b, offset in screen px; returns the label rect.
      tempDim(a: PointLike, b: PointLike, label: string, o: GfxOpts = {}) {
        const A = v.toScreen(a), B = v.toScreen(b);
        const d = G.norm(G.sub(B, A));
        if (!Number.isFinite(d[0]) || G.dist(A, B) < 2) return null;
        const n = G.perp(d);
        const off = o.offset ?? 14;
        const A2 = G.add(A, G.mul(n, off)), B2 = G.add(B, G.mul(n, off));
        ctx.save();
        ctx.strokeStyle = o.color || blue(); ctx.lineWidth = dpr; ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(A[0] * dpr, A[1] * dpr); ctx.lineTo((A2[0] + n[0] * 4) * dpr, (A2[1] + n[1] * 4) * dpr);
        ctx.moveTo(B[0] * dpr, B[1] * dpr); ctx.lineTo((B2[0] + n[0] * 4) * dpr, (B2[1] + n[1] * 4) * dpr);
        ctx.moveTo(A2[0] * dpr, A2[1] * dpr); ctx.lineTo(B2[0] * dpr, B2[1] * dpr);
        ctx.stroke();
        for (const P of [A2, B2]) {
          ctx.beginPath(); ctx.moveTo((P[0] - 3) * dpr, (P[1] + 3) * dpr); ctx.lineTo((P[0] + 3) * dpr, (P[1] - 3) * dpr); ctx.stroke();
        }
        let ang = Math.atan2(d[1], d[0]);
        if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI * 0.5) ang += Math.PI;
        const M = G.mid(A2, B2);
        ctx.translate(M[0] * dpr, M[1] * dpr); ctx.rotate(ang);
        ctx.font = `${12 * dpr}px "Segoe UI", Arial, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        const w = ctx.measureText(label).width / dpr;
        ctx.fillStyle = isDarkCanvas() ? CANVAS_DARK.overlayBg : o.editable ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.8)';
        ctx.fillRect((-w / 2 - 3) * dpr, -17 * dpr, (w + 6) * dpr, dpr * 16);
        ctx.fillStyle = o.color || blue();
        ctx.fillText(label, 0, -3 * dpr);
        ctx.restore();
        const center = G.add(M, G.mul([-Math.sin(ang), Math.cos(ang)], -10));
        const rect = [center[0] - w / 2 - 4, center[1] - 9, center[0] + w / 2 + 4, center[1] + 9];
        if (o.onClick) v.hot.push({ rect, onClick: o.onClick, cursor: 'text' });
        return rect;
      },
    };
    return g;
  }

  // ---------------------------------------------------------------- pan / zoom
  zoomAt(sx: number, sy: number, f: number) {
    const p = this.toModel(sx, sy);
    this.k = Math.min(Math.max(this.k * f, 1e-4), 50);
    const q = this.toModel(sx, sy);
    this.cx += p[0] - q[0]; this.cy += p[1] - q[1];
    this.schedule(true);
    this.saveCamera?.();
  }

  zoomToBounds(b: BBox | null | undefined, margin = 0.08) {
    if (!b || !Number.isFinite(b.minX)) return;
    const w = Math.max(b.maxX - b.minX, 1000), h = Math.max(b.maxY - b.minY, 1000);
    this.k = Math.min(this.W / (w * (1 + margin * 2)), this.H / (h * (1 + margin * 2)));
    this.cx = (b.minX + b.maxX) / 2; this.cy = (b.minY + b.maxY) / 2;
    this.schedule(true);
  }

  zoomToFit() {
    const dl = this.displayList?.();
    this.zoomToBounds(dl?.bounds || { minX: 0, minY: 0, maxX: 20000, maxY: 15000 });
  }

  // ---------------------------------------------------------------- events
  bindEvents() {
    const el = this.over;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const m = wheelMove(e);
      if (m.to === 'zoom') this.zoomAt(e.clientX - r.left, e.clientY - r.top, m.by);
      else { this.cx -= m.x / this.k; this.cy += m.y / this.k; this.schedule(true); this.saveCamera?.(); } // (nothing to orbit in a drawing)
      // what is under the pointer is looked at once the wheel stops, not on every step of a zoom
      clearTimeout(this.wheelT);
      this.wheelT = setTimeout(() => this.pointerMove(e), 90);
    }, { passive: false });
    el.addEventListener('pointerdown', (e) => this.pointerDown(e));
    el.addEventListener('pointermove', (e) => this.pointerMove(e));
    el.addEventListener('pointerup', (e) => this.pointerUp(e));
    el.addEventListener('dblclick', (e) => app.tool?.onDbl?.(this.ev(e), this));
    el.addEventListener('pointerleave', () => { this.cursor = null; if (app.presence?.peers.size) app.presence.set({ cursor: null }); this.hover = null; this.snapInfo = null; this.schedule(); app.ui?.setCoords?.(null); });
  }

  ev(e: MouseEvent): ViewEvent {
    const r = this.over.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const raw = this.toModel(sx, sy);
    return { view: this, sx, sy, x: raw[0], y: raw[1], raw, p: raw, button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, native: e };
  }

  withSnap(ev: ViewEvent) {
    const tool = app.tool;
    if (tool?.wantsSnap?.(this) && !ev.alt) {
      const s = this.snap(ev.sx, ev.sy, tool.snapRef?.(this) || null, tool.snapOpts?.(this) || {});
      this.snapInfo = s;
      ev.p = s.p; ev.snap = s;
    } else this.snapInfo = null;
    return ev;
  }

  // Two middle-button presses close together in time and place: the scroll wheel was double-clicked.
  middleDouble(e: MouseEvent) {
    const now = performance.now(), last = this.lastMiddle;
    this.lastMiddle = { t: now, x: e.clientX, y: e.clientY };
    if (!last || now - last.t > 400 || Math.hypot(e.clientX - last.x, e.clientY - last.y) > 8) return false;
    this.lastMiddle = null;
    return true;
  }

  pointerDown(e: PointerEvent) {
    app.ui?.focusCanvas?.();
    // double-clicking the scroll wheel zooms to fit, as in other CAD and BIM tools
    if (e.button === 1 && this.middleDouble(e)) { e.preventDefault(); this.zoomToFit(); return; }
    if (e.button === 1 || (e.button === 0 && app.navMode === 'pan')) {
      e.preventDefault();
      this.panning = { x: e.clientX, y: e.clientY, cx: this.cx, cy: this.cy, orbit: e.shiftKey };
      try { this.over.setPointerCapture(e.pointerId); } catch { /* synthetic or lost pointer */ }
      return;
    }
    if (app.ui?.activeView !== this) app.ui?.activateView?.(this.id);
    const ev = this.withSnap(this.ev(e));
    if (e.button === 0) {
      const hot = this.hot.find((h) => ev.sx >= h.rect[0] && ev.sx <= h.rect[2] && ev.sy >= h.rect[1] && ev.sy <= h.rect[3]);
      if (hot) { hot.onClick(ev); return; }
      try { this.over.setPointerCapture(e.pointerId); } catch { /* synthetic or lost pointer */ }
      app.tool?.onDown?.(ev, this);
      app.bus?.emit?.('pick', { p: ev.p, view: this }); // the last point, for @dx,dy on the command line
      if (ev.snap) app.snapOverride = null; // one-shot snap overrides (SE, SM, ...)
    } else if (e.button === 2) {
      if (!app.tool?.onRight?.(ev, this)) app.ui?.contextMenu?.(e, this);
    }
    this.schedule();
  }

  pointerMove(e: MouseEvent) {
    if (this.panning) {
      const p = this.panning;
      this.cx = p.cx - (e.clientX - p.x) / this.k;
      this.cy = p.cy + (e.clientY - p.y) / this.k;
      this.schedule(true);
      return;
    }
    // tiled views that are not active only react once clicked
    if (app.ui?.activeView && app.ui.activeView !== this) { this.over.style.cursor = 'default'; return; }
    const ev = this.withSnap(this.ev(e));
    this.cursor = ev.p;
    if (app.presence?.peers.size) app.presence.set({ cursor: { view: this.id, x: Math.round(ev.p[0]), y: Math.round(ev.p[1]) } });
    app.ui?.setCoords?.(ev.p, this);
    const hot = this.hot.find((h) => ev.sx >= h.rect[0] && ev.sx <= h.rect[2] && ev.sy >= h.rect[1] && ev.sy <= h.rect[3]);
    app.tool?.onMove?.(ev, this); // first, so the tool's cursor is for this spot (the move cursor over a movable selection)
    this.over.style.cursor = hot ? (hot.cursor || 'pointer') : (app.tool?.cursor || 'default');
    this.schedule();
  }

  pointerUp(e: PointerEvent) {
    if (this.panning) { this.panning = null; this.saveCamera?.(); return; }
    const ev = this.withSnap(this.ev(e));
    if (e.button === 0) app.tool?.onUp?.(ev, this);
    this.schedule();
  }

  // ---------------------------------------------------------------- hit testing
  hitTest(sx: number, sy: number, opts: { tolPx?: number; filter?: (it: Item) => boolean } = {}): Hit[] {
    const dl = this.displayList?.();
    if (!dl) return [];
    const p = this.toModel(sx, sy);
    const tol = (opts.tolPx || 5) / this.k;
    const best = new Map<string, Hit>();
    for (const it of dl.items) {
      if (!it.id || it.pick === 'none' || !it.pick) continue;
      if (opts.filter && !opts.filter(it)) continue;
      const d = itemDistance(it, p, this.k, tol);
      if (d <= tol) {
        const cur = best.get(it.id);
        // a wall on this storey that also reaches the background storey: its own lines come first
        const better = !cur || d < cur.d || (cur.it?.under && !it.under && d <= cur.d + 1e-6);
        if (better) best.set(it.id, { id: it.id, cat: it.under ? 'wall' : it.cat ?? '', d, it });
      }
    }
    return [...best.values()].sort((a, b) => pickPriority(a.cat) - pickPriority(b.cat) || a.d - b.d);
  }

  // What Tab steps through at a point: hitTest's elements, each linked model followed by the
  // elements of it under the cursor (nearest first), as { id, cat, sub, it, d }.
  candidates(sx: number, sy: number, opts: { tolPx?: number; filter?: (it: Item) => boolean } = {}): Candidate[] {
    const out: Candidate[] = [];
    const dl = this.displayList?.();
    const p = this.toModel(sx, sy);
    const tol = (opts.tolPx || 5) / this.k;
    for (const c of this.hitTest(sx, sy, opts)) {
      out.push({ ...c, sub: null });
      if (!nested.has(c.cat) || !dl) continue; // an element that holds others: each of those under the pointer too
      const subs = new Map<number, Candidate>();
      for (const it of dl.byId?.get(c.id) || []) {
        if (it.sub == null) continue;
        const d = itemDistance(it, p, this.k, tol);
        if (d <= tol && d < (subs.get(it.sub)?.d ?? Infinity)) subs.set(it.sub, { id: c.id, cat: c.cat, sub: it.sub, it, d });
      }
      out.push(...[...subs.values()].sort((a, b) => a.d - b.d));
    }
    return out;
  }

  // Ids of items fully inside (window) or touching (crossing) a screen rectangle.
  boxSelect(a: PointLike, b: PointLike, crossing: boolean): string[] {
    const dl = this.displayList?.();
    if (!dl) return [];
    const p0 = this.toModel(Math.min(a[0], b[0]), Math.max(a[1], b[1]));
    const p1 = this.toModel(Math.max(a[0], b[0]), Math.min(a[1], b[1]));
    const inside = (q: PointLike) => q[0] >= p0[0] && q[0] <= p1[0] && q[1] >= p0[1] && q[1] <= p1[1];
    const status = new Map<string, { all: boolean; any: boolean }>();
    for (const it of dl.items) {
      if (!it.id || it.pick === 'none' || !it.pick) continue;
      if (it.cat === 'room' && !crossing) {
        // rooms count as inside when their reference point is inside
        const ref = app.doc.el(it.id)?.p as PointLike | undefined;
        if (ref) { status.set(it.id, { all: inside(ref), any: inside(ref) }); continue; }
      }
      const pts = itemPoints(it);
      if (!pts.length) continue;
      const allIn = pts.every(inside);
      const anyIn = pts.some(inside) || (crossing && itemCrossesRect(it, p0, p1));
      const s = status.get(it.id) || { all: true, any: false };
      s.all = s.all && allIn;
      s.any = s.any || anyIn;
      status.set(it.id, s);
    }
    return [...status.entries()].filter(([, s]) => (crossing ? s.any : s.all)).map(([id]) => id);
  }

  // ---------------------------------------------------------------- snapping
  snap(this: Snapping, sx: number, sy: number, ref?: PointLike | null, opts: SnapOpts = {}): Snap {
    const raw = this.toModel(sx, sy);
    const snapsOn = app.snaps.enabled !== false && app.snapOverride !== 'off';
    const best = this.objectSnap(raw, ref, opts, snapsOn);
    if (best && best.kind !== 'near') { this.rememberPt(best.p); return best; }
    // Snaps off (or the SO override) also turns off angle/length increments and tracking.
    if (!snapsOn) return { p: raw, kind: null, raw };
    // Angle + length increments relative to the reference point.
    const angled = ref && !opts.noAngle ? this.angleSnap(raw, ref, best, opts) : null;
    if (angled) return angled;
    if (best) return best;
    // Tracking alignment without reference
    for (const q of this.recentPts) {
      if (Math.abs(raw[0] - q[0]) * this.k < 6) return { p: [q[0], raw[1]], kind: 'align', track: [{ a: q, b: [q[0], raw[1]] }] };
      if (Math.abs(raw[1] - q[1]) * this.k < 6) return { p: [raw[0], q[1]], kind: 'align', track: [{ a: q, b: [raw[0], q[1]] }] };
    }
    return { p: raw, kind: null, raw };
  }

  // The point of what is drawn nearest the pointer, within 10 pixels: an end, a centre, a middle, where two
  // lines cross, square to the reference point, or else on a line (none with snaps off).
  objectSnap(raw: Vec2, ref: PointLike | null | undefined, opts: SnapOpts, snapsOn: boolean): (Snap & { score: number }) | null {
    const dl = this.displayList?.();
    const S = app.snaps;
    const tol = 10 / this.k;
    const ov = app.snapOverride;
    const allow = (k: string) => (ov ? ov === k : S[k as keyof SnapSettings] !== false) && !(opts.exclude || []).includes(k);
    let best: (Snap & { score: number }) | null = null;
    const consider = (p: Point2, kind: string, rank: number, extra: { id?: string | null } = {}) => {
      const d = G.dist(p, raw);
      if (d > tol) return;
      const score = d / tol + rank;
      if (!best || score < best.score) best = { p, kind, score, ...extra };
    };
    const pts = [...(dl?.snaps.pts || []), ...(opts.extraPts || [])];
    const segs = [...(dl?.snaps.segs || []), ...(opts.extraSegs || [])];
    // plugin-drawn items (an imported PDF) add their own snap lines near the pointer, except ones being moved
    const vecs = dl?.snaps.vecs?.filter((it) => !opts.ignoreIds?.has(it.id));
    if (vecs?.length) for (const [t, kind] of displayItems.entries()) {
      const own = kind.snaps ? vecs.filter((it) => it.t === t) : [];
      if (own.length) kind.snaps?.(own, raw, tol, pts, segs);
    }
    if (snapsOn) {
      for (const s of pts) {
        if (opts.ignoreIds?.has(s.id)) continue;
        if (s.kind === 'end' && allow('end')) consider(s.p as Point2, 'end', 0, { id: s.id });
        else if (s.kind === 'center' && allow('center')) consider(s.p as Point2, 'center', 0, { id: s.id });
        else if (s.kind === 'mid' && allow('mid')) consider(s.p as Point2, 'mid', 0.3, { id: s.id });
      }
      const near: SnapSeg[] = [];
      for (const s of segs) {
        if (opts.ignoreIds?.has(s.id)) continue;
        if (G.distToSeg(raw, s.a, s.b) < tol) near.push(s);
        if (near.length > 60) break;
      }
      if (allow('int')) {
        for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
          const r = G.segSeg(near[i].a, near[i].b, near[j].a, near[j].b, 1e-6);
          if (r) consider(r.p, 'int', 0.1);
        }
      }
      if (ref && allow('perp')) {
        for (const s of near) {
          const pr = G.closestOnSeg(ref, s.a, s.b);
          if (pr.t > 0.001 && pr.t < 0.999) consider(pr.p, 'perp', 0.4, { id: s.id });
        }
      }
      if (!best && allow('near')) {
        let nb: { p: Vec2; d: number; id?: string | null; seg: SnapSeg } | null = null;
        for (const s of near) {
          const c = G.closestOnSeg(raw, s.a, s.b);
          if (!nb || c.d < nb.d) nb = { ...c, id: s.id, seg: s };
        }
        if (nb) best = { p: nb.p, kind: 'near', score: 1, id: nb.id, seg: nb.seg };
      }
    }
    return best;
  }

  // From the reference point, the angle in steps and the length in increments, or in line with a point
  // the pointer rested on; none that near the reference point.
  angleSnap(raw: Vec2, ref: PointLike, best: Snap | null, opts: SnapOpts): Snap | null {
    const S = app.snaps;
    const v = G.sub(best?.p || raw, ref);
    const L = G.len(v);
    if (L > 1) {
      const ang = Math.atan2(v[1], v[0]);
      const snapped = S.angle !== false ? G.snapAngle(ang, opts.angleStep || 15, 2.5) : null;
      let p = best?.p || raw;
      let kind = best?.kind || null;
      const track: { a: PointLike; b: PointLike }[] = [];
      if (snapped != null && kind !== 'near') {
        const inc = this.lengthIncrement();
        const Ls = S.length !== false ? Math.max(inc, Math.round(L / inc) * inc) : L;
        p = G.add(ref, G.fromAngle(snapped, Ls));
        kind = 'angle';
        track.push({ a: ref, b: G.add(ref, G.fromAngle(snapped, Ls + 60 / this.k)) });
      }
      // alignment with remembered points (horizontal / vertical tracking)
      if (kind !== 'near' && kind !== 'angle') {
        for (const q of this.recentPts) {
          if (Math.abs(raw[0] - q[0]) * this.k < 6) { p = [q[0], p[1]]; kind = 'align'; track.push({ a: q, b: p }); break; }
          if (Math.abs(raw[1] - q[1]) * this.k < 6) { p = [p[0], q[1]]; kind = 'align'; track.push({ a: q, b: p }); break; }
        }
      }
      return { p, kind, track, raw };
    }
    return null;
  }

  rememberPt(p: PointLike) {
    if (this.recentPts.some((q) => G.eq(q, p, 0.5))) return;
    this.recentPts.unshift(p);
    if (this.recentPts.length > 4) this.recentPts.pop();
  }

  lengthIncrement(): number {
    const px = this.k; // px per mm
    for (const inc of [1, 5, 10, 25, 50, 100, 250, 500, 1000, 5000]) if (inc * px >= 7) return inc;
    return 10000;
  }
}

// ------------------------------------------------------------------ geometry of items
// How far p is from an item. With `tol`, anything further than tol may come back as Infinity:
// an item of many lines (a linked model's edges seen from above, up to 200 000 of them) is then
// looked up in a grid of its lines instead of measured line by line.
export function itemDistance(it: Item, p: PointLike, _k: number, tol?: number): number {
  switch (it.t) {
    case 'line': return hasEnds(it) ? G.distToSeg(p, it.a, it.b) : Infinity;
    case 'pl': return it.pts ? G.polyDistance(p, it.pts, !!it.closed) : Infinity;
    case 'multi': {
      const segs = it.segs ?? [];
      if (tol != null && segs.length > 256) return gridDistance(segGrid(it, segs), p, tol);
      let d = Infinity; for (const [a, b] of segs) d = Math.min(d, G.distToSeg(p, a, b)); return d;
    }
    case 'poly':
      if (!it.pts) return Infinity;
      if (it.pick === 'area' && G.pointInPoly(p, it.pts)) return 0;
      return G.polyDistance(p, it.pts, true);
    case 'shapes': {
      const shapes = it.shapes ?? [];
      if (it.pick === 'area' && shapes.some((s) => G.pointInShape(p, s))) return 0;
      let d = Infinity;
      for (const s of shapes) for (const r of [s.outer, ...(s.holes || [])]) d = Math.min(d, G.polyDistance(p, r, true));
      return d;
    }
    case 'circle': {
      if (!it.c || it.r == null) return Infinity;
      const d = G.dist(p, it.c);
      if (it.pick === 'area' && d <= it.r) return 0;
      return Math.abs(d - it.r);
    }
    case 'arc': return it.c && it.r != null ? Math.abs(G.dist(p, it.c) - it.r) : Infinity;
    case 'img': return !it.corners ? Infinity : G.pointInPoly(p, it.corners) ? 0 : G.polyDistance(p, it.corners, true);
    case 'text': case 'spot': {
      if (!hasPoint(it) || !it.size) return Infinity;
      const at = it.p;
      const h = it.size, w = Math.max(h, h * 0.6 * String(it.text || '').length);
      const q = it.rot ? G.rotate(p, -it.rot, at) : p;
      let x0 = at[0], x1 = at[0] + w;
      if (it.align === 'center') { x0 -= w / 2; x1 -= w * 0.5; } else if (it.align === 'right') { x0 -= w; x1 -= w; }
      let y0: number, y1: number;
      if (it.base === 'middle') { y0 = at[1] - h / 2; y1 = at[1] + h / 2; }
      else if (it.base === 'top') { y0 = at[1] - h * 1.2 * String(it.text || '').split('\n').length; y1 = at[1]; }
      else { y0 = at[1]; y1 = at[1] + h; }
      if (it.t === 'spot') { x0 = at[0] - (it.r ?? 0); x1 = at[0] + w; y0 = at[1]; y1 = at[1] + h * 2; }
      const dx = Math.max(x0 - q[0], 0, q[0] - x1), dy = Math.max(y0 - q[1], 0, q[1] - y1);
      return Math.hypot(dx, dy);
    }
    default: return Infinity;
  }
}

// The lines of a 'multi' item in a grid of square cells (each line in every cell its box touches).
// A grid: its cells' size and origin, and the lines (by index) in each cell (key cx * 100000 + cy), and in 'long' those over too many cells.
interface Grid { n: number; x0: number; y0: number; cell: number; cells: Map<number | 'long', number[]>; segs: PointLike[][] }
const grids = new WeakMap<Item, Grid>();
function segGrid(it: Item, segs: PointLike[][]) {
  let g = grids.get(it);
  if (g && g.n === segs.length) return g;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [a, b] of segs) {
    x0 = Math.min(x0, a[0], b[0]); y0 = Math.min(y0, a[1], b[1]);
    x1 = Math.max(x1, a[0], b[0]); y1 = Math.max(y1, a[1], b[1]);
  }
  const side = Math.max(x1 - x0, y1 - y0, 1);
  const n = Math.max(1, Math.min(512, Math.round(Math.sqrt(segs.length / 4))));
  const cell = side / n;
  const cells = new Map<number | 'long', number[]>();
  segs.forEach(([a, b], i) => {
    const cx0 = Math.floor((Math.min(a[0], b[0]) - x0) / cell), cx1 = Math.floor((Math.max(a[0], b[0]) - x0) / cell);
    const cy0 = Math.floor((Math.min(a[1], b[1]) - y0) / cell), cy1 = Math.floor((Math.max(a[1], b[1]) - y0) / cell);
    if (!G.walkable(cx0, cx1, cy0, cy1) || (cx1 - cx0 + 1) * (cy1 - cy0 + 1) > 64) {
      entryIn(cells, 'long', () => []).push(i);
      return;
    }
    for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) {
      const key = cx * 100000 + cy;
      entryIn(cells, key, () => []).push(i);
    }
  });
  g = { n: segs.length, x0, y0, cell, cells, segs };
  grids.set(it, g);
  return g;
}
function gridDistance(g: Grid, p: PointLike, tol: number) {
  let d = Infinity;
  const seen = new Set<number>();
  const test = (i: number) => { if (seen.has(i)) return; seen.add(i); const [a, b] = g.segs[i]; d = Math.min(d, G.distToSeg(p, a, b)); };
  for (const i of g.cells.get('long') || []) test(i);
  const cx0 = Math.floor((p[0] - tol - g.x0) / g.cell), cx1 = Math.floor((p[0] + tol - g.x0) / g.cell);
  const cy0 = Math.floor((p[1] - tol - g.y0) / g.cell), cy1 = Math.floor((p[1] + tol - g.y0) / g.cell);
  if (!G.walkable(cx0, cx1, cy0, cy1) || (cx1 - cx0 + 1) * (cy1 - cy0 + 1) > 4096) { // zoomed far out (or far off)
    for (let i = 0; i < g.segs.length; i++) test(i);
    return d;
  }
  for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) for (const i of g.cells.get(cx * 100000 + cy) || []) test(i);
  return d;
}

function itemPoints(it: Item): PointLike[] {
  switch (it.t) {
    case 'line': return hasEnds(it) ? [it.a, it.b] : [];
    case 'pl': case 'poly': return it.pts ?? [];
    case 'multi': return (it.segs ?? []).flat();
    case 'shapes': return (it.shapes ?? []).flatMap((s) => s.outer);
    case 'circle': case 'arc': return it.c && it.r != null ? [[it.c[0] - it.r, it.c[1] - it.r], [it.c[0] + it.r, it.c[1] + it.r]] : [];
    case 'text': case 'spot': return hasPoint(it) ? [it.p] : [];
    case 'img': return it.corners ?? [];
    default: return [];
  }
}

function itemCrossesRect(it: Item, p0: PointLike, p1: PointLike) {
  const rect = [[p0[0], p0[1]], [p1[0], p0[1]], [p1[0], p1[1]], [p0[0], p1[1]]];
  const pts = itemPoints(it);
  const closed = it.t === 'poly' || it.t === 'shapes' || it.t === 'img' || it.closed;
  for (let i = 0; i + 1 < pts.length + (closed ? 1 : 0); i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    for (let j = 0; j < 4; j++) if (G.segSeg(a, b, rect[j], rect[(j + 1) % 4])) return true;
  }
  if ((it.t === 'poly' || it.t === 'shapes' || it.t === 'img') && G.pointInPoly(G.mid(p0, p1), pts)) return true;
  return false;
}
