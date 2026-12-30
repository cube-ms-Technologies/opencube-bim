// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Object Editor's views: three drawing views (Plan, Front, Right) that show every form as its
// projected edges and take the sketch tools, and a 3D view that orbits, picks forms and jumps to
// standard views. They read the editor's state through api.ed() and report back through the api:
//   pick(sel)                      a form (or nothing) was clicked
//   drag(sel, [dx, dy, dz], done)  the picked form is being dragged (done on release)
//   point(kind, p)                 a sketch tool's click at p (view coordinates, snapped)
//   finish(kind)                   double-click: finish the sketch
//   cursor(kind, p)                the pointer moved (status bar coordinates)
import * as THREE from 'three';
import { app } from '../../../src/plugin.js';
import { fmtLen } from '../../../src/core/units.js';
import { arcSpan } from '../../../src/core/geom.js';
import { cssVar, project } from './util.js';
import type { PaneKind } from './util.js';
import type { Editor, FormSel, Values } from '../editor.js';
import type { Box3 } from '../../../src/plugin/geometry.js';
import { ctx2d, dragMode, wheelMove } from '../../../src/plugin/ui.js';

/**
 * Something drawn in a view, in the view's own coordinates (mm): a line a-b, a polyline (pl, closed
 * or not) or a polygon (poly) through pts, a circle about c, or an arc about c from a0 to a1 (radians,
 * anticlockwise). A plan symbol's also carry its line weight w and whether it is dashed.
 */
export type DrawItem =
  | { t: 'line'; a: number[]; b: number[]; w?: string; dash?: boolean | string }
  | { t: 'pl' | 'poly'; pts: number[][]; closed?: boolean; w?: string; dash?: boolean | string }
  | { t: 'circle'; c: number[]; r: number; w?: string; dash?: boolean | string }
  | { t: 'arc'; c: number[]; r: number; a0: number; a1: number; w?: string; dash?: boolean | string };

/** How the views read the editor and report back to it (this module's header says what each call means). */
export interface PaneApi {
  ed(): Editor | null;
  pick(sel: FormSel | null): void;
  drag(sel: FormSel, kind: PaneKind, d: number[], done: boolean): void;
  point(kind: PaneKind, p: number[], e?: PointerEvent): void;
  finish(kind: PaneKind): void;
  cursor(kind: PaneKind, p: number[]): void;
}

/** A form's or a symbol's outline in a drawing view, as picking and fitting see it. */
interface Outline { kind: FormSel['kind']; i: number; item: DrawItem; void?: boolean }
/** A drag in a drawing view: panning it, or moving the picked form (active once the pointer has moved far enough). */
type PaneDrag =
  | { pan: true; move?: undefined; sx: number; sy: number; cx: number; cy: number }
  | { move: true; pan?: undefined; sx: number; sy: number; start: number[]; sel: FormSel; active?: boolean; last?: number[] };
/** How a drawing view draws a line, and a label at a point (Pane2D.draw). */
type LineFn = (a: number[], b: number[], color: string, w?: number, dash?: number[]) => void;
type LabelFn = (p: number[], t: string, color: string, align?: CanvasTextAlign, dy?: number) => void;

const VOID_INK = '#d9822b';
const FONT = '11px "Source Sans 3", "Segoe UI", Arial, sans-serif';

/** Feature edges of a closed triangle mesh (creases over 20°), as segment endpoints [x,y,z, x,y,z, ...]. */
export function featureEdges(pos: number[] | undefined) {
  if (!pos?.length) return new Float32Array(0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const e = new THREE.EdgesGeometry(g, 20);
  const out = Float32Array.from(e.getAttribute('position').array);
  g.dispose(); e.dispose();
  return out;
}

// ---------------------------------------------------------------- 2D drawing helpers
export function drawItem(ctx: CanvasRenderingContext2D, it: DrawItem, S: (p: number[]) => number[], k: number, color: string, w: number, dash: number[] = [], fill: string | null = null) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash);
  ctx.beginPath();
  if (it.t === 'line') { const A = S(it.a), B = S(it.b); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); }
  else if (it.t === 'pl' || it.t === 'poly') { it.pts.forEach((p, i) => { const P = S(p); if (i) ctx.lineTo(P[0], P[1]); else ctx.moveTo(P[0], P[1]); }); if (it.t === 'poly' || it.closed) ctx.closePath(); }
  else if (it.t === 'circle') { const C = S(it.c); ctx.arc(C[0], C[1], it.r * k, 0, Math.PI * 2); }
  else if (it.t === 'arc') { const C = S(it.c), span = arcSpan(it.a0, it.a1); if (span) ctx.arc(C[0], C[1], it.r * k, -span[0], -span[1], true); }
  if (fill && it.t !== 'line' && it.t !== 'arc') { ctx.fillStyle = fill; ctx.fill(); }
  ctx.stroke();
  ctx.restore();
}

export function itemPts(it: DrawItem | undefined, snapping = false): number[][] {
  if (!it) return [];
  if (it.t === 'line') return [it.a, it.b];
  if (it.t === 'pl' || it.t === 'poly') return it.pts;
  if (it.t === 'circle') return snapping ? [it.c] : [[it.c[0] - it.r, it.c[1] - it.r], [it.c[0] + it.r, it.c[1] + it.r]];
  if (it.t === 'arc') return [it.c, [it.c[0] + Math.cos(it.a0) * it.r, it.c[1] + Math.sin(it.a0) * it.r], [it.c[0] + Math.cos(it.a1) * it.r, it.c[1] + Math.sin(it.a1) * it.r]];
  return [];
}

function segDist(p: number[], a: number[], b: number[]) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function inPoly(p: number[], pts: number[][]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function itemDist(it: DrawItem | undefined, p: number[], area: boolean) {
  if (!it) return Infinity;
  if (it.t === 'line') return segDist(p, it.a, it.b);
  if (it.t === 'pl' || it.t === 'poly') {
    if (area && it.t === 'poly' && inPoly(p, it.pts)) return 0;
    let d = Infinity;
    const n = it.pts.length;
    for (let i = 0; i < n - (it.t === 'poly' || it.closed ? 0 : 1); i++) d = Math.min(d, segDist(p, it.pts[i], it.pts[(i + 1) % n]));
    return d;
  }
  if (it.t === 'circle') { const d = Math.hypot(p[0] - it.c[0], p[1] - it.c[1]); return area && d <= it.r ? 0 : Math.abs(d - it.r); }
  if (it.t === 'arc') return Math.abs(Math.hypot(p[0] - it.c[0], p[1] - it.c[1]) - it.r);
  return Infinity;
}

function itemArea(it: DrawItem | undefined) {
  if (!it) return Infinity;
  if (it.t === 'circle') return Math.PI * it.r * it.r;
  if (it.t !== 'poly') return 0;
  let a = 0;
  for (let i = 0; i < it.pts.length; i++) { const p = it.pts[i], q = it.pts[(i + 1) % it.pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a / 2);
}

// The host wall of a door or window object, in the editor's frame.
export function hostContext(ed: Editor) {
  const v: Values = ed.ev?.values || {};
  const W = Number(v.Width) || 900, H = Number(v.Height) || 2100, sill = ed.fam.cat === 'window' ? Number(v['Default Sill Height']) || 0 : 0;
  return { W, H, sill, T: 200 };
}

// ---------------------------------------------------------------- drawing views
export class Pane2D {
  declare api: PaneApi;
  /** The snapped point under the pointer, while it is over the view. */
  declare cursor: number[] | null;
  declare cv: HTMLCanvasElement;
  /** The model point at the view's centre, and its scale (pixels per mm). */
  declare cx: number;
  declare cy: number;
  declare k: number;
  declare dpr: number;
  declare drag: PaneDrag | null;
  declare fitted: boolean;
  declare W: number;
  declare H: number;
  declare kind: PaneKind;
  declare ro: ResizeObserver;
  /** Whether the cursor snapped to a point (it is drawn in the selection's colour). */
  declare snapped: boolean;
  constructor(kind: PaneKind, canvas: HTMLCanvasElement, api: PaneApi) {
    this.kind = kind;
    this.cv = canvas;
    this.api = api;
    this.k = 0.25;
    this.cx = 0;
    this.cy = kind === 'plan' ? 0 : 500;
    this.W = 10; this.H = 10;
    this.drag = null;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    const c = canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const m = wheelMove(e);
      if (m.to !== 'zoom') { this.cx -= m.x / this.k; this.cy += m.y / this.k; this.draw(); return; }
      const [sx, sy] = this.local(e);
      const p = this.toM(sx, sy);
      this.k = Math.min(Math.max(this.k * m.by, 0.005), 20);
      const q = this.toM(sx, sy);
      this.cx += p[0] - q[0]; this.cy += p[1] - q[1];
      this.draw();
    }, { passive: false });
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointerleave', () => { this.cursor = null; this.draw(); });
    c.addEventListener('dblclick', () => { if (api.ed()?.tool !== 'select') api.finish(this.kind); });
  }

  get ed() { return this.api.ed(); }
  destroy() { this.ro.disconnect(); }

  resize() {
    const r = this.cv.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    this.dpr = window.devicePixelRatio || 1;
    const was = this.W > 10;
    this.W = r.width; this.H = r.height;
    this.cv.width = Math.round(r.width * this.dpr);
    this.cv.height = Math.round(r.height * this.dpr);
    if (!was || !this.fitted) { this.fitted = true; this.fit(); } else this.draw();
  }

  local(e: MouseEvent) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  toS(p: number[]) { return [this.W / 2 + (p[0] - this.cx) * this.k, this.H / 2 - (p[1] - this.cy) * this.k]; }
  toM(sx: number, sy: number) { return [this.cx + (sx - this.W / 2) / this.k, this.cy - (sy - this.H / 2) / this.k]; }

  /** Each form's outline in this view (for picking and fitting), and symbolic items in plan. */
  outlines() {
    const ed = this.ed;
    const out: Outline[] = [];
    if (!ed) return out;
    for (const s of ed.ev?.solids || []) {
      const item = s[this.kind];
      if (item) out.push({ kind: 'solid', i: s.index, item, void: !!s.void });
    }
    if (this.kind === 'plan') for (const s of ed.ev?.symbolic || []) if (s.item) out.push({ kind: 'sym', i: s.index, item: s.item });
    return out;
  }

  /** A form's edges in this view's coordinates: [[a, b], ...]. */
  segments(index: number) {
    const segs = this.ed?.edges?.get(index);
    const out: number[][][] = [];
    if (!segs) return out;
    for (let i = 0; i + 5 < segs.length; i += 6) {
      const a = project(this.kind, segs[i], segs[i + 1], segs[i + 2]), b = project(this.kind, segs[i + 3], segs[i + 4], segs[i + 5]);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6) out.push([a, b]);
    }
    return out;
  }

  fit() {
    const ed = this.ed;
    if (!ed) return;
    const pts: number[][] = [];
    for (const o of this.outlines()) pts.push(...itemPts(o.item));
    if (ed.fam.cat !== 'furniture') {
      const c = hostContext(ed);
      if (this.kind === 'plan') pts.push([-c.W / 2 - 400, -400], [c.W / 2 + 400, 400]);
      else if (this.kind === 'front') pts.push([-c.W / 2 - 300, -c.sill - 100], [c.W / 2 + 300, c.H + 300]);
      else pts.push([-600, -c.sill - 100], [600, c.H + 300]);
    }
    if (!pts.length) pts.push([-600, this.kind === 'plan' ? -600 : 0], [600, this.kind === 'plan' ? 600 : 1000]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const w = Math.max(x1 - x0, 200), hh = Math.max(y1 - y0, 200);
    this.k = Math.min(this.W / (w * 1.3), this.H / (hh * 1.3));
    this.cx = (x0 + x1) / 2; this.cy = (y0 + y1) / 2;
    this.draw();
  }

  step() { for (const s of [1, 5, 10, 25, 50, 100, 250, 500, 1000]) if (s * this.k >= 7) return s; return 2000; }

  /** Snap to form corners, the sketch so far, the centre lines and the grid; Shift keeps the line square. */
  snap(p: number[], e?: MouseEvent) {
    const ed = this.ed;
    if (!ed) return p; // (nothing to snap to)
    const tol = 8 / this.k;
    const ts = ed.ts?.pane === this.kind ? ed.ts : null;
    const last = ts?.pts?.[ts.pts.length - 1];
    if (e?.shiftKey && last) {
      const dx = p[0] - last[0], dy = p[1] - last[1];
      p = Math.abs(dx) >= Math.abs(dy) ? [p[0], last[1]] : [last[0], p[1]];
    }
    let best = null as { d: number; q: number[] } | null;
    const cand = (q: number[]) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < tol && (!best || d < best.d)) best = { d, q }; };
    for (const o of this.outlines()) for (const q of itemPts(o.item, true)) cand(q);
    for (const s of ed.ev?.solids || []) for (const [a, b] of this.segments(s.index)) { cand(a); cand(b); }
    for (const q of ts?.pts || []) cand(q);
    for (const q of [...(ts?.axis || []), ...(ts?.base || [])]) cand(q);
    if (best) { this.snapped = true; return best.q.slice(); }
    this.snapped = false;
    const s = this.step();
    const out = e?.shiftKey && last ? p.slice() : [Math.round(p[0] / s) * s, Math.round(p[1] / s) * s];
    if (Math.abs(p[0]) < tol) out[0] = 0;
    if (Math.abs(p[1]) < tol) out[1] = 0;
    return out;
  }

  hit(sx: number, sy: number) {
    const p = this.toM(sx, sy);
    const tol = 6 / this.k;
    let best = null;
    for (const o of this.outlines()) {
      let d = itemDist(o.item, p, o.kind === 'solid');
      if (o.kind === 'solid' && d > 0) for (const [a, b] of this.segments(o.i)) d = Math.min(d, segDist(p, a, b));
      if (d > tol) continue;
      // symbolic lines over the forms they draw on; then the smaller of two forms under the pointer
      const score = [d > 0 ? d : 0, o.kind === 'sym' ? 0 : 1, itemArea(o.item)];
      if (!best || score[0] < best.score[0] - 1e-9 || (Math.abs(score[0] - best.score[0]) < 1e-9 && (score[1] < best.score[1] || (score[1] === best.score[1] && score[2] < best.score[2])))) best = { ...o, score };
    }
    return best;
  }

  down(e: PointerEvent) {
    const ed = this.ed;
    if (!ed) return;
    try { this.cv.setPointerCapture(e.pointerId); } catch { /* scripted */ }
    const [sx, sy] = this.local(e);
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.shiftKey && ed.tool === 'select')) { this.drag = { pan: true, sx, sy, cx: this.cx, cy: this.cy }; return; }
    if (e.button !== 0) return;
    const p = this.snap(this.toM(sx, sy), e);
    if (ed.tool === 'select') {
      const hit = this.hit(sx, sy);
      this.api.pick(hit ? { kind: hit.kind, i: hit.i } : null);
      if (hit) this.drag = { move: true, start: p, sx, sy, sel: { kind: hit.kind, i: hit.i } };
      return;
    }
    this.api.point(this.kind, p, e);
  }

  move(e: PointerEvent) {
    const ed = this.ed;
    if (!ed) return;
    const [sx, sy] = this.local(e);
    const d = this.drag;
    if (d?.pan) { this.cx = d.cx - (sx - d.sx) / this.k; this.cy = d.cy + (sy - d.sy) / this.k; this.draw(); return; }
    if (d?.move) {
      if (!d.active && Math.hypot(sx - d.sx, sy - d.sy) < 4) return;
      d.active = true;
      const p = this.snap(this.toM(sx, sy), e);
      d.last = [p[0] - d.start[0], p[1] - d.start[1]];
      this.api.drag(d.sel, this.kind, d.last, false);
      return;
    }
    this.cursor = this.snap(this.toM(sx, sy), e);
    this.api.cursor(this.kind, this.cursor);
    if (ed.tool !== 'select') this.draw();
  }

  up(e?: PointerEvent): void;
  up() {
    const d = this.drag;
    this.drag = null;
    if (d?.move && d.active) this.api.drag(d.sel, this.kind, d.last || [0, 0], true);
  }

  draw() {
    const ed = this.ed;
    if (!ed || this.W < 2 || !this.cv.isConnected) return;
    const ctx = ctx2d(this.cv);
    const dpr = this.dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = cssVar('--canvas', '#ffffff'), ink = cssVar('--ink', '#1d2733'), muted = cssVar('--muted', '#5f6b7a'), sel = cssVar('--accent', '#4794ba'), grid = cssVar('--border-2', '#e3e8ee');
    const green = '#2f9e44';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.W, this.H);
    const S = (p: number[]) => this.toS(p);
    const line = (a: number[], b: number[], color: string, w = 1, dash: number[] = []) => { const A = S(a), B = S(b); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]); };
    const label = (p: number[], t: string, color: string, align: CanvasTextAlign = 'left', dy = -4) => { const P = S(p); ctx.fillStyle = color; ctx.font = FONT; ctx.textAlign = align; ctx.fillText(t, P[0] + (align === 'right' ? -4 : 4), P[1] + dy); };
    // grid (every 5th step heavier)
    const st = this.step() * 5;
    const [mx0, my1] = this.toM(0, 0), [mx1, my0] = this.toM(this.W, this.H);
    ctx.lineWidth = 1;
    ctx.strokeStyle = grid;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    for (let x = Math.ceil(mx0 / st) * st; x <= mx1; x += st) { const X = Math.round(S([x, 0])[0]) + 0.5; ctx.moveTo(X, 0); ctx.lineTo(X, this.H); }
    for (let y = Math.ceil(my0 / st) * st; y <= my1; y += st) { const Y = Math.round(S([0, y])[1]) + 0.5; ctx.moveTo(0, Y); ctx.lineTo(this.W, Y); }
    ctx.stroke();
    ctx.globalAlpha = 1;
    // centre lines
    const big = 1e6;
    line([-big, 0], [big, 0], green, 1, [8, 4]);
    line([0, -big], [0, big], green, 1, [8, 4]);
    const tl = this.toM(8, 30);
    const hName = this.kind === 'plan' ? 'Front-back centre' : ed.fam.cat === 'window' ? 'Sill' : 'Base';
    label([tl[0], 0], hName, green);
    label([0, tl[1]], this.kind === 'side' ? 'Front-back centre' : 'Left-right centre', green);
    // host wall of a door or window
    if (ed.fam.cat !== 'furniture') this.drawHost(line, label, muted, green);
    // forms: their edges in this view
    const selIdx = ed.sel?.kind === 'solid' ? ed.sel.i : -1;
    for (const o of this.outlines()) {
      if (o.kind !== 'solid') continue;
      const src = ed.fam.solids[o.i];
      const isSel = o.i === selIdx;
      const color = isSel ? sel : o.void ? VOID_INK : ink;
      const dash = o.void || (this.kind === 'plan' && src?.showInPlan === false) ? [5, 3] : [];
      if (isSel) drawItem(ctx, o.item, S, this.k, 'transparent', 0, [], 'rgba(71,148,186,0.12)');
      ctx.save();
      ctx.strokeStyle = color; ctx.lineWidth = isSel ? 2 : 1.15; ctx.setLineDash(dash);
      ctx.beginPath();
      for (const [a, b] of this.segments(o.i)) { const A = S(a), B = S(b); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); }
      ctx.stroke();
      ctx.restore();
    }
    // plan symbols
    if (this.kind === 'plan') {
      for (const o of this.outlines()) {
        if (o.kind !== 'sym') continue;
        const isSel = ed.sel?.kind === 'sym' && ed.sel.i === o.i;
        const w = o.item.w === 'heavy' ? 2 : o.item.w === 'fine' ? 0.8 : 1.2;
        drawItem(ctx, o.item, S, this.k, isSel ? sel : ink, isSel ? w + 1 : w, o.item.dash ? [6, 3] : []);
      }
    }
    this.drawSketch(ctx, S, sel, muted);
  }

  drawHost(line: LineFn, label: LabelFn, muted: string, green: string) {
    if (!this.ed) return;
    const c = hostContext(this.ed);
    const ext = 900;
    if (this.kind === 'plan') {
      for (const s of [-1, 1]) {
        line([s * c.W / 2, -c.T * 0.5], [s * (c.W / 2 + ext), -c.T / 2], muted, 1.5);
        line([s * c.W / 2, c.T / 2], [s * (c.W / 2 + ext), c.T / 2], muted, 1.5);
        line([s * c.W / 2, -c.T / 2], [s * c.W * 0.5, c.T / 2], muted, 1.5);
      }
      label([c.W * 0.5 + 120, c.T / 2 + 30], 'Exterior (+Y)', muted);
      label([c.W / 2 + 120, -c.T / 2 - 160], 'Interior', muted);
    } else if (this.kind === 'front') {
      const r = [[-c.W / 2, 0], [c.W / 2, 0], [c.W / 2, c.H], [-c.W / 2, c.H]];
      for (let i = 0; i < 4; i++) line(r[i], r[(i + 1) % 4], muted, 1, [5, 3]);
      if (c.sill) { line([-c.W / 2 - ext, -c.sill], [c.W / 2 + ext, -c.sill], green, 1, [8, 4]); label([c.W / 2 + 120, -c.sill], 'Floor', green); }
      label([c.W / 2, c.H], `Opening ${fmtLen(c.W)} x ${fmtLen(c.H)}`, muted);
    } else {
      // the wall cut through the opening: above the head, and below the sill
      const T = c.T / 2;
      for (const [z0, z1] of [[c.H, c.H + 500], ...(c.sill ? [[-c.sill, 0]] : [])]) {
        line([-T, z0], [T, z0], muted, 1.5); line([-T, z1], [T, z1], muted, 1, [4, 3]);
        line([-T, z0], [-T, z1], muted, 1.5); line([T, z0], [T, z1], muted, 1.5);
      }
      label([T + 40, c.H], 'Head', muted);
      label([T + 40, 0], c.sill ? 'Sill' : 'Floor', muted);
      label([-T - 40, c.H + 500], 'Interior', muted, 'right');
      label([T + 40, c.H + 500], 'Exterior', muted);
    }
  }

  drawSketch(ctx: CanvasRenderingContext2D, S: (p: number[]) => number[], sel: string, muted: string) {
    const ed = this.ed;
    if (!ed) return;
    const ts = ed.ts?.pane === this.kind ? ed.ts : null;
    const cur = this.cursor;
    const tool = ed.tool;
    const pre = (it: DrawItem, dash = [5, 3], w = 1.4) => drawItem(ctx, it, S, this.k, sel, w, dash);
    if (ts) {
      const pts = ts.pts;
      const p0 = pts[0];
      if (ts.axis) pre({ t: 'line', a: ts.axis[0], b: ts.axis[1] }, [10, 3, 2, 3], 1.4);
      if (ts.base) pre({ t: 'poly', pts: ts.base }, [], 1.2);
      if (cur) {
        if (tool === 'box' && p0) pre({ t: 'poly', pts: [p0, [cur[0], p0[1]], cur, [p0[0], cur[1]]] });
        if (tool === 'cylinder' && p0) pre({ t: 'circle', c: p0, r: Math.hypot(cur[0] - p0[0], cur[1] - p0[1]) });
        if (tool === 'circle' && p0) pre({ t: 'circle', c: p0, r: Math.hypot(cur[0] - p0[0], cur[1] - p0[1]) });
        if (tool === 'line' && p0) pre({ t: 'line', a: p0, b: cur });
        if (tool === 'revolve' && ts.phase === 'axis' && p0) pre({ t: 'line', a: p0, b: cur }, [10, 3, 2, 3]);
        if (tool === 'arc' && p0) {
          const s = pts[1] || cur;
          const r = Math.hypot(s[0] - p0[0], s[1] - p0[1]);
          if (pts[1]) pre({ t: 'arc', c: p0, r, a0: Math.atan2(s[1] - p0[1], s[0] - p0[0]), a1: Math.atan2(cur[1] - p0[1], cur[0] - p0[0]) });
          else pre({ t: 'line', a: p0, b: cur }, [3, 3], 1);
        }
      }
      if (['extrusion', 'blend', 'sweep'].includes(tool) || (tool === 'revolve' && ts.phase === 'profile')) {
        if (pts.length) pre({ t: 'pl', pts: cur ? [...pts, cur] : pts }, [], 1.6);
        for (const q of pts) { const P = S(q); ctx.fillStyle = sel; ctx.fillRect(P[0] - 2.5, P[1] - 2.5, 5, 5); }
        if (cur && pts.length) {
          const a = pts[pts.length - 1];
          const L = Math.hypot(cur[0] - a[0], cur[1] - a[1]);
          if (L > 0.5) { const P = S([(a[0] + cur[0]) / 2, (a[1] + cur[1]) / 2]); ctx.fillStyle = sel; ctx.font = FONT; ctx.textAlign = 'center'; ctx.fillText(fmtLen(L), P[0], P[1] - 6); }
          // closing back on the first point
          if (pts.length > 2 && Math.hypot(cur[0] - p0[0], cur[1] - p0[1]) < 1e-6) { const P = S(p0); ctx.strokeStyle = sel; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(P[0], P[1], 7, 0, Math.PI * 2); ctx.stroke(); }
        }
      }
    }
    if (cur && tool !== 'select') {
      const P = S(cur);
      ctx.strokeStyle = this.snapped ? sel : muted; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.rect(P[0] - 4, P[1] - 4, 8, 8); ctx.stroke();
      ctx.fillStyle = muted; ctx.font = FONT; ctx.textAlign = 'left';
      ctx.fillText(`${fmtLen(cur[0])}, ${fmtLen(cur[1])}`, P[0] + 9, P[1] + 17);
    }
  }
}

// ---------------------------------------------------------------- 3D view
/** An object of the preview as clear() lets it go: a mesh's or lines' geometry, and its material (its own, unless marked shared). */
type PreviewObject = THREE.Object3D & { geometry?: THREE.BufferGeometry; material?: THREE.Material & { shared?: boolean } };
const VIEWS: Record<string, number[]> = { iso: [-Math.PI / 4, 0.55], top: [-Math.PI / 2, 1.5], front: [-Math.PI / 2, 0.02], right: [0, 0.02], back: [Math.PI / 2, 0.02], left: [Math.PI, 0.02] };

export class Preview3D {
  declare api: PaneApi;
  /** The solids' extents (mm), or null when there are none. */
  declare bbox: Box3 | null;
  /** The orbit: about target, at dist (m), turned theta about Z and raised phi. */
  declare target: THREE.Vector3;
  declare dist: number;
  declare theta: number;
  declare phi: number;
  declare drag: { x: number; y: number; x0: number; y0: number; pan: boolean; button: number } | null;
  declare fitted: boolean;
  declare W: number;
  declare H: number;
  declare host: HTMLElement;
  declare ro: ResizeObserver;
  declare camera: THREE.PerspectiveCamera;
  /** The solids' meshes: what a click picks. */
  declare meshes: THREE.Mesh[];
  declare ray: THREE.Raycaster;
  declare renderer: THREE.WebGLRenderer;
  declare root: THREE.Group;
  declare scene: THREE.Scene;
  constructor(host: HTMLElement, api: PaneApi) {
    this.host = host;
    this.api = api;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    host.append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.root = new THREE.Group();
    this.root.scale.setScalar(0.001);
    this.scene.add(this.root);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.3));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-0.5, -0.8, 1.0);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5);
    fill.position.set(0.6, 0.5, 0.3);
    this.scene.add(fill);
    [this.theta, this.phi] = VIEWS.iso;
    this.dist = 4;
    this.target = new THREE.Vector3(0, 0, 0.4);
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.01, 1000);
    this.camera.up.set(0, 0, 1);
    this.ray = new THREE.Raycaster();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    const el: HTMLCanvasElement = this.renderer.domElement;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      try { el.setPointerCapture(e.pointerId); } catch { /* scripted */ }
      this.drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, pan: e.button === 1 ? dragMode(e) === 'pan' : e.button === 2 || e.shiftKey, button: e.button };
    });
    el.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      d.x = e.clientX; d.y = e.clientY;
      this.turn(d.pan, dx, dy);
    });
    el.addEventListener('pointerup', (e) => {
      const d = this.drag;
      this.drag = null;
      if (d && d.button === 0 && !d.pan && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) this.pick(e);
    });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const m = wheelMove(e, 1.0015);
      if (m.to !== 'zoom') { this.turn(m.to === 'pan', m.x, m.y); return; }
      this.dist = Math.min(Math.max(this.dist / m.by, 0.05), 200); this.render();
    }, { passive: false });
    el.addEventListener('dblclick', () => this.fit());
  }

  /** Pans, or orbits, as far as a drag of dx and dy pixels does. */
  turn(pan: boolean, dx: number, dy: number) {
    if (pan) {
      const s = this.dist / Math.max(this.H, 1);
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
      this.target.addScaledVector(right, -dx * s).addScaledVector(up, dy * s);
    } else {
      this.theta -= dx * 0.01;
      this.phi = Math.min(Math.max(this.phi + dy * 0.01, -1.5), 1.5);
    }
    this.render();
  }

  get ed() { return this.api.ed(); }

  resize() {
    const r = this.host.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    this.W = r.width; this.H = r.height;
    this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  clear() {
    for (const c of [...this.root.children]) {
      this.root.remove(c);
      c.traverse((o: PreviewObject) => { o.geometry?.dispose?.(); if (o.material && !o.material.shared) o.material.dispose?.(); });
    }
    this.meshes = [];
  }

  rebuild() {
    this.clear();
    const ed = this.ed;
    if (!ed) return;
    const dark = document.documentElement.dataset.theme === 'dark';
    const edgeColor = dark ? 0xd5dae0 : 0x202020;
    const accent = new THREE.Color(cssVar('--accent', '#4794ba'));
    const selI = ed.sel?.kind === 'solid' ? ed.sel.i : -1;
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const s of ed.ev?.solids || []) {
      const part = s.part || s.voidPart;
      if (!part?.pos?.length || s.hidden) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(part.pos, 3));
      geo.computeVertexNormals();
      geo.computeBoundingBox();
      const isSel = s.index === selI;
      let mat: THREE.MeshLambertMaterial;
      if (s.void) {
        mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(VOID_INK), transparent: true, opacity: isSel ? 0.35 : 0.14, depthWrite: false, side: THREE.DoubleSide });
      } else {
        const m = app.doc?.mat?.(part.mat);
        const tr = m?.transparency || 0;
        const color = new THREE.Color(m?.color || '#c8c8c8');
        if (isSel) color.lerp(accent, 0.55);
        mat = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, transparent: tr > 0, opacity: tr > 0 ? 1 - tr : 1, depthWrite: !(tr > 0), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        const b = geo.boundingBox ?? new THREE.Box3(); // (computed above; an empty box adds nothing)
        minX = Math.min(minX, b.min.x); minY = Math.min(minY, b.min.y); minZ = Math.min(minZ, b.min.z);
        maxX = Math.max(maxX, b.max.x); maxY = Math.max(maxY, b.max.y); maxZ = Math.max(maxZ, b.max.z);
      }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.sel = { kind: 'solid', i: s.index };
      this.root.add(mesh);
      this.meshes.push(mesh);
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: isSel ? accent : s.void ? new THREE.Color(VOID_INK) : edgeColor }));
      this.root.add(lines);
    }
    // host context: a translucent wall around the opening
    if (ed.fam.cat !== 'furniture') {
      const c = hostContext(ed);
      const ext = 700;
      const ghost = new THREE.MeshLambertMaterial({ color: 0x9aa6b2, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
      const box = (x0: number, x1: number, z0: number, z1: number) => {
        if (x1 - x0 < 1 || z1 - z0 < 1) return;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, c.T, z1 - z0), ghost);
        mesh.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
        this.root.add(mesh);
      };
      box(-c.W / 2 - ext, -c.W / 2, -c.sill, c.H + 500);
      box(c.W / 2, c.W / 2 + ext, -c.sill, c.H + 500);
      box(-c.W / 2, c.W / 2, c.H, c.H + 500);
      if (c.sill > 0) box(-c.W / 2, c.W / 2, -c.sill, 0);
    }
    const grid = new THREE.GridHelper(4000, 20, dark ? 0x4a5a6b : 0x8a96a3, dark ? 0x2c3a49 : 0xc7cdd6);
    grid.rotation.x = Math.PI / 2;
    grid.material.transparent = true;
    grid.material.opacity = 0.5;
    if (ed.fam.cat === 'window') grid.position.z = -hostContext(ed).sill;
    this.root.add(grid);
    this.bbox = Number.isFinite(minX) ? { minX, minY, minZ, maxX, maxY, maxZ } : null;
    if (!this.fitted && this.W) { this.fitted = true; this.fit(false); }
    this.render();
  }

  pick(e: MouseEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hits = this.ray.intersectObjects(this.meshes || [], false);
    // solids before voids (a void is see-through)
    const hit = hits.find((x: THREE.Intersection) => !this.ed?.fam.solids[x.object.userData.sel.i]?.void) || hits[0];
    this.api.pick(hit ? hit.object.userData.sel : null);
  }

  view(name: string) {
    [this.theta, this.phi] = VIEWS[name] || VIEWS.iso;
    this.fit();
  }

  fit(render = true) {
    const b = this.bbox || { minX: -500, minY: -500, minZ: 0, maxX: 500, maxY: 500, maxZ: 1000 };
    this.target.set((b.minX + b.maxX) / 2000, (b.minY + b.maxY) / 2000, (b.minZ + b.maxZ) / 2000);
    const size = Math.max(Math.hypot(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ), 300) / 1000;
    const fov = (this.camera.fov * Math.PI) / 180;
    const aspect = Math.max(0.3, Math.min(this.camera.aspect || 1, 1));
    this.dist = (size / 2 / Math.tan(fov / 2) / aspect) * 1.15;
    if (render) this.render();
  }

  render() {
    if (!this.W) return;
    const c = Math.cos(this.phi);
    this.camera.position.set(this.target.x + this.dist * c * Math.cos(this.theta), this.target.y + this.dist * c * Math.sin(this.theta), this.target.z + this.dist * Math.sin(this.phi));
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
    this.renderer.setClearColor(new THREE.Color(cssVar('--canvas', '#ffffff')), 1);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.ro.disconnect();
    this.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.renderer.domElement.remove();
  }
}
