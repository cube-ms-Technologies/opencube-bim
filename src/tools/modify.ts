// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Edit tools operating on the selection: Move, Copy, Rotate, Mirror, Array, Align,
// Join Corner / Trim or Extend, Split, Offset, Match Type and Paste.
import * as G from '../core/geom.js';
import { app, shell } from '../ctx.js';
import { keyTip } from '../ui/controls.js';
import { categories, clips } from '../kernel/api.js';
import { Tool, opt } from './tool.js';
import { fmtLen, fmtAngle, parseAngle } from '../core/units.js';
import { paintItem, HIGHLIGHT } from '../views/painter.js';
import { moveInView, copyInView, copyElements, rotateElements, mirrorElements, trimCorner, trimToBoundary, splitWall, offsetCopy, remapGroupIds, viewOnStorey } from '../model/ops.js';
import { lockedMembers, isPinned } from '../model/groups.js';
import { pickSegment, axisLines } from './draw.js';
import { hostsOf, placedByHost, isInsert, withHostOnly } from '../model/hosts.js';
import { mepRun } from '../model/categories.js';
import { isForeign, pendingPatch } from '../model/foreign.js';
import type { Bbox, OverlayGfx, PlanShape, PointLike, ViewController } from './tool.js';
import type { PickedSegment } from './draw.js';
import type { Point2 } from '../plugin-api/model.js';
import type { PointerInput } from '../plugin-api/tools.js';
import type { ElementRecord } from '../plugin-api/declared.js';
import type { ItemShape } from '../views/painter.js';
import { hasEnds } from '../model/fields.js';
import type { Linear } from '../model/fields.js';

/** What Copy and Cut put on the clipboard (src/ui/commands.js): the elements as they were, the point the cursor holds when they are pasted, and their storey. */
export interface Clipboard { els: ElementRecord[]; ref: Point2; levelId: string | undefined }

// what Trim, Split and Offset take: these classes and the MEP runs (mepRun: their classes say how they run)
const LINEAR = new Set(['wall', 'beam', 'grid', 'refplane', 'roomSep', 'modelLine', 'dline']);
const linear = (cat: string) => LINEAR.has(cat) || mepRun(cat);

// Draw the selection's plan items through a point transform.
function ghost(g: OverlayGfx, v: ViewController, ids: readonly string[], fn: (p: PointLike) => PointLike) {
  const dl = v.displayList?.();
  if (!dl) return;
  const xf = (p: PointLike) => v.xf(fn(p));
  for (const id of ids) for (const it of dl.byId?.get(id) || []) paintItem(g.ctx, it, xf, { dpr: v.dpr, k: v.k * v.dpr, color: HIGHLIGHT, lwMul: 1.1 });
}

function selectionCenter(v: ViewController, ids: readonly string[]): Point2 {
  const dl = v.displayList?.();
  let bb: Bbox | null = null;
  for (const id of ids) for (const it of dl?.byId?.get(id) || []) {
    const pts = it.pts || (hasEnds(it) ? [it.a, it.b] : it.shapes ? it.shapes.flatMap((s: ItemShape) => s.outer) : it.c ? [it.c] : it.p ? [it.p] : []);
    if (pts.length) bb = G.bboxUnion(bb, G.bbox(pts));
  }
  if (!bb) for (const id of ids) { const g = app.regen.get(id); const b = g?.bbox || (g?.p && G.bbox([g.p])); if (b) bb = G.bboxUnion(bb, b); }
  return bb ? [(bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2] : [0, 0];
}

// Tools that act on a selection. With nothing selected, the user picks first and presses Enter.
class SelectionTool extends Tool {
  /** The elements it acts on, once there are some. */
  declare ids: string[] | null;
  declare in3d: boolean;
  /** Whether the user is still picking the elements (Enter ends it). */
  declare picking: boolean;
  /** Whether it also works in sections and elevations. */
  declare inSections?: boolean;
  constructor() { super(); this.ids = null; this.picking = false; this.in3d = true; }
  /** The elements it acts on: none until some are picked. */
  get picked(): string[] { return this.ids ?? []; }
  start() {
    const v = this.view;
    if (v?.kind !== 'plan' && v?.kind !== '3d' && !(this.inSections && v?.kind === 'section')) { shell().toast(`${this.label} works in plan views${this.inSections ? ', sections and elevations' : ''}.`, 'warn'); this.exit(); return; }
    // a member of a model group selected on its own (Tab) is read-only: Edit Group changes it
    const locked = new Set(lockedMembers([...app.selection]));
    if (locked.size && locked.size === [...app.selection].filter((id) => app.doc.el(id)).length) { shell().toast(`That belongs to a group: Edit Group${keyTip('EG')} changes it, or select the whole group.`, 'warn'); this.exit(); return; }
    const ids = [...app.selection].filter((id) => app.doc.el(id) && !isPinned(id) && !locked.has(id)); // (and what a pinned group holds)
    // everything selected is pinned (a link is, when placed): say so, rather than ask for a selection
    if (!ids.length && [...app.selection].some((id) => app.doc.el(id))) { shell().toast(`${app.selection.size === 1 ? 'It is' : 'They are'} pinned, so ${this.label} leaves ${app.selection.size === 1 ? 'it' : 'them'}. Unpin first: UP, or the pin on the selection.`, 'warn'); this.exit(); return; }
    if (!ids.length) { this.picking = true; this.setPrompt(`${this.label}: select elements, then press Enter.`); return; }
    if (ids.length < app.selection.size) shell().toast('Pinned elements were left out.', 'warn');
    this.ids = ids;
    this.begin();
  }
  wantsSnap() { return !this.picking; }
  onKey(ev: KeyboardEvent) {
    if (this.picking && ev.key === 'Enter') {
      const ids = [...app.selection].filter((id) => app.doc.el(id));
      if (!ids.length) return true;
      this.picking = false; this.ids = ids; this.begin(); return true;
    }
    return false;
  }
  pickDown(e: PointerInput, v: ViewController) {
    const h = v.hitTest(e.sx, e.sy)[0];
    if (!h) return;
    if (e.shift) shell().removeFromSelection([h.id]); else shell().addToSelection([h.id]);
  }
  begin() {}
}

// ---------------------------------------------------------------- move / copy
export class MoveTool extends SelectionTool {
  /** The point it moves from, once clicked. */
  declare base: Point2 | null;
  /** Whether the move is kept horizontal or vertical. */
  declare constrain: boolean;
  /** Whether it copies (Copy), and whether a copy goes on making more (Multiple). */
  declare copy: boolean;
  declare multiple: boolean;
  declare inSections: boolean;
  constructor(copy = false) {
    super();
    this.copy = copy;
    this.name = copy ? 'copy' : 'move';
    this.label = copy ? 'Copy' : 'Move';
    this.multiple = false;
    this.constrain = false;
    this.acceptsLength = true;
    this.inSections = true;
  }
  options() {
    return [
      opt.check('Constrain', this.constrain, (v) => { this.constrain = v; }),
      ...(this.copy ? [opt.check('Multiple', this.multiple, (v) => { this.multiple = v; })] : [opt.check('Copy', this.copy, (v) => { this.copy = v; })]),
    ];
  }
  begin() { this.base = null; this.setPrompt('Click the start point (move from), then the end point. You can type a distance.'); }
  snapRef() { return this.base; }
  snapOpts() { return { ignoreIds: new Set(this.ids || []) }; }
  escape() { if (this.base) { this.base = null; this.begin(); this.redraw(); return true; } return false; }
  target(p: Point2): Point2 {
    if (!this.constrain || !this.base) return p;
    const d = G.sub(p, this.base);
    return Math.abs(d[0]) > Math.abs(d[1]) ? [p[0], this.base[1]] : [this.base[0], p[1]];
  }
  onDown(e: PointerInput, v: ViewController) {
    if (this.picking) { this.pickDown(e, v); return; }
    if (!this.base) { this.base = e.p; this.setPrompt('Click the end point, or type a distance.'); return; }
    this.apply(G.sub(this.target(e.p), this.base));
  }
  onLength(L: number) {
    const v = this.view;
    if (!this.base || !v?.cursor) return;
    const d = G.norm(G.sub(this.target(v.snapInfo?.p || v.cursor), this.base));
    this.apply(G.mul(d, L));
  }
  apply(delta: PointLike) {
    if (G.len(delta) < 0.01) return;
    if (this.copy) {
      let map!: Map<string, string>;
      const v = this.view;
      app.doc.run('Copy', () => { map = copyInView(this.picked, delta, v?.view, v?.geometry?.()); });
      if (!this.multiple) { shell().setSelection([...map.values()]); this.exit(); }
    } else {
      const v = this.view;
      app.doc.run('Move', () => moveInView(this.picked, delta, v?.view, v?.geometry?.()));
      this.exit();
    }
  }
  onMove() { this.redraw(); }
  preview3d() { const v = this.view; return !this.copy && this.base && v?.cursor ? { ids: this.ids, delta: G.sub(this.target(v.cursor), this.base) } : null; }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    if (!this.base || !v.cursor) return;
    const p = this.target(v.cursor);
    const delta = G.sub(p, this.base);
    ghost(g, v, this.picked, (q) => G.add(q, delta));
    g.line(this.base, p, { dash: [5, 3] });
    g.tempDim(this.base, p, fmtLen(G.len(delta)), { offset: 16 });
  }
}

// ---------------------------------------------------------------- rotate
export class RotateTool extends SelectionTool {
  /** The angle typed in Tool Options. */
  declare angleText: string;
  /** The centre of rotation (the selection's, until another is placed). */
  declare center: Point2;
  /** Whether it rotates copies. */
  declare copy: boolean;
  /** Whether the next click places the centre. */
  declare placing?: boolean;
  /** The start ray's point, once clicked. */
  declare r0: Point2 | null;
  constructor() { super(); this.name = 'rotate'; this.label = 'Rotate'; this.copy = false; this.angleText = ''; }
  options() {
    return [
      opt.check('Copy', this.copy, (v) => { this.copy = v; }),
      opt.text('Angle:', this.angleText, (v) => { this.angleText = v; const a = parseAngle(v); if (Number.isFinite(a) && this.center) this.apply(a); }),
      opt.button('Place center', () => { this.placing = true; this.setPrompt('Click the new center of rotation.'); }),
    ];
  }
  begin() {
    if (!this.view || !this.ids) return;
    this.center = selectionCenter(this.view, this.ids); this.r0 = null; this.setPrompt('Click to set the start ray (or type an angle in Tool Options). Use "Place center" to move the center.'); }
  snapRef() { return this.center; }
  snapOpts() { return { ignoreIds: new Set(this.ids || []) }; }
  escape() { if (this.r0) { this.r0 = null; this.redraw(); return true; } return false; }
  onDown(e: PointerInput, v: ViewController) {
    if (this.picking) { this.pickDown(e, v); return; }
    if (this.placing) { this.center = e.p; this.placing = false; this.begin(); this.center = e.p; return; }
    if (!this.r0) { this.r0 = e.p; this.setPrompt('Click to set the end ray.'); return; }
    const a0 = G.angle(G.sub(this.r0, this.center)), a1 = G.angle(G.sub(e.p, this.center));
    this.apply(a1 - a0);
  }
  apply(ang: number) {
    if (Math.abs(ang) < 1e-6) return;
    app.doc.run('Rotate', () => {
      if (this.copy) { const map = copyElements(this.picked, [0, 0]); rotateElements([...map.values()], this.center, ang); }
      else rotateElements(this.picked, this.center, ang);
    });
    this.exit();
  }
  onMove() { this.redraw(); }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    if (!this.center) return;
    g.circle(this.center, 0, { px: 6, w: 1.5 });
    g.line(G.sub(this.center, [10 / v.k, 0]), G.add(this.center, [10 / v.k, 0]), { w: 1 });
    g.line(G.sub(this.center, [0, 10 / v.k]), G.add(this.center, [0, 10 / v.k]), { w: 1 });
    if (!this.r0 || !v.cursor) { if (v.cursor) g.line(this.center, v.cursor, { dash: [4, 3] }); return; }
    g.line(this.center, this.r0, { w: 1 });
    g.line(this.center, v.cursor, { w: 1 });
    const a0 = G.angle(G.sub(this.r0, this.center)), a1 = G.angle(G.sub(v.cursor, this.center));
    let ang = a1 - a0;
    while (ang > Math.PI) ang -= Math.PI * 2;
    while (ang < -Math.PI) ang += Math.PI * 2;
    ghost(g, v, this.picked, (q) => G.rotate(q, ang, this.center as [number, number]));
    const r = G.dist(this.center, this.r0);
    g.arc(this.center, r, Math.min(a0, a0 + ang), Math.max(a0, a0 + ang), { w: 1 });
    g.text(G.add(this.center, G.fromAngle(a0 + ang / 2, r * 1.15)), fmtAngle(Math.abs(ang)), { px: 12, bg: 'rgba(255,255,255,.85)' });
  }
}

// ---------------------------------------------------------------- mirror
export class MirrorTool extends SelectionTool {
  /** Mirror by Line: the axis's first point, once clicked. */
  declare a0: Point2 | null;
  /** Mirror by Edge: the axis under the pointer. */
  declare axis?: [Point2, Point2] | null;
  /** Whether it mirrors copies. */
  declare copy: boolean;
  /** Whether the axis is drawn (Mirror by Line) rather than picked (Mirror by Edge). */
  declare draw: boolean;
  constructor(draw = false) { super(); this.draw = draw; this.name = draw ? 'mirror-draw' : 'mirror-pick'; this.label = draw ? 'Mirror by Line' : 'Mirror by Edge'; this.copy = true; }
  options() { return [opt.check('Copy', this.copy, (v) => { this.copy = v; })]; }
  wantsSnap() { return this.draw && !this.picking; }
  snapRef() { return this.a0; }
  begin() { this.a0 = null; this.setPrompt(this.draw ? 'Click the start of the mirror axis, then its end.' : 'Pick a line, wall, grid or reference line to mirror about.'); }
  axisAt(e: PointerInput, v: ViewController): [Point2, Point2] | null {
    const s = pickSegment(v, e, axisLines);
    if (s) return [s.a, s.b];
    const h = v.hitTest(e.sx, e.sy, { filter: (it) => it.cat === 'wall' })[0];
    if (h) { const g = app.regen.get(h.id); return g ? g.center : null; }
    return null;
  }
  onMove(e: PointerInput, v: ViewController) { if (!this.draw && !this.picking) this.axis = this.axisAt(e, v); this.redraw(); }
  onDown(e: PointerInput, v: ViewController) {
    if (this.picking) { this.pickDown(e, v); return; }
    if (this.draw) {
      if (!this.a0) { this.a0 = e.p; return; }
      this.apply(this.a0, e.p);
      return;
    }
    const ax = this.axisAt(e, v);
    if (ax) this.apply(ax[0], ax[1]);
  }
  apply(a: Point2, b: Point2) {
    if (G.dist(a, b) < 1) return;
    let map = null as Map<string, string> | null;
    app.doc.run('Mirror', () => { map = mirrorElements(this.picked, a, b, this.copy); });
    if (map) shell().setSelection([...map.values()]);
    this.exit();
  }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    let ax: [Point2, Point2] | null = null;
    if (this.draw && this.a0 && v.cursor) ax = [this.a0, v.cursor];
    if (!this.draw && this.axis) ax = this.axis;
    if (!ax) return;
    g.line(ax[0], ax[1], { w: 2, dash: [10, 3, 2, 3] });
    ghost(g, v, this.picked, (q) => G.mirror(q, ax[0], ax[1]));
  }
}

// ---------------------------------------------------------------- array
export class ArrayTool extends SelectionTool {
  /** The start point, once clicked. */
  declare base: Point2 | null;
  /** How many members, the first included. */
  declare count: number;
  /** Whether the second click places the last member (else the second). */
  declare toLast: boolean;
  constructor() { super(); this.name = 'array'; this.label = 'Array'; this.count = 3; this.toLast = false; this.acceptsLength = true; }
  options() {
    return [
      opt.num('Number:', this.count, (v) => { this.count = Math.max(2, Math.round(v)); }),
      opt.select('Second click:', this.toLast ? 'last' : '2nd', [['2nd', 'Next member'], ['last', 'Last member']], (v) => { this.toLast = v === 'last'; }),
    ];
  }
  begin() { this.base = null; this.setPrompt('Click the start point, then the position of the second (or last) member.'); }
  snapRef() { return this.base; }
  snapOpts() { return { ignoreIds: new Set(this.ids || []) }; }
  onDown(e: PointerInput, v: ViewController) {
    if (this.picking) { this.pickDown(e, v); return; }
    if (!this.base) { this.base = e.p; return; }
    this.apply(G.sub(e.p, this.base));
  }
  onLength(L: number) {
    const v = this.view;
    if (!this.base || !v?.cursor) return;
    this.apply(G.mul(G.norm(G.sub(v.cursor, this.base)), L));
  }
  step(delta: PointLike) { return this.toLast ? G.mul(delta, 1 / (this.count - 1)) : delta; }
  apply(delta: PointLike) {
    const st = this.step(delta);
    const made: string[] = [];
    app.doc.run('Array', () => { for (let i = 1; i < this.count; i++) made.push(...copyElements(this.picked, G.mul(st, i)).values()); });
    shell().setSelection(made);
    this.exit();
  }
  onMove() { this.redraw(); }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    if (!this.base || !v.cursor) return;
    const st = this.step(G.sub(v.cursor, this.base));
    for (let i = 1; i < this.count; i++) ghost(g, v, this.picked, (q) => G.add(q, G.mul(st, i)));
    g.tempDim(this.base, v.cursor, fmtLen(G.dist(this.base, v.cursor)), { offset: 16 });
  }
}

// ---------------------------------------------------------------- align
function lineRefAt(e: PointerInput, v: ViewController): PickedSegment | null {
  const drawn = (cat: string) => !!categories.get(cat)?.alignToDrawing;
  const h = v.hitTest(e.sx, e.sy, { filter: (it) => linear(it.cat) || it.cat === 'column' || it.cat === 'door' || it.cat === 'window' || drawn(it.cat) })[0];
  // a class that says so (alignToDrawing: a linked model): the edge of its plan drawing (cut outlines, edges below
  // the cut) at the cursor (none where it was found by its 3D picture alone, with nothing of it drawn there)
  if (h && drawn(h.cat) && h.it) {
    const q = e.hitRaw || e.raw;
    const segs = h.it.t === 'multi' ? h.it.segs as Point2[][] : ((h.it.shapes || []) as PlanShape[]).flatMap((s: PlanShape) => [s.outer, ...(s.holes || [])].flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]])));
    let best: { d: number, a: Point2, b: Point2 } | null = null;
    for (const [a, b] of segs) { const d = G.distToSeg(q, a, b); if (G.dist(a, b) > 1 && (!best || d < best.d)) best = { d, a, b }; }
    if (best) return { id: h.id, a: best.a, b: best.b };
  }
  if (h) {
    const el = app.doc.el(h.id);
    const g = app.regen.get(h.id);
    if (el?.cat === 'wall' && g) {
      const offs = [g.leftOff, g.rightOff, g.cOff];
      let best: { d: number, a: Point2, b: Point2 } | null = null;
      for (const off of offs) {
        const base = G.add(g.a, G.mul(g.n, off));
        const d = Math.abs(G.sideDist(e.hitRaw || e.raw, base, G.add(base, g.d)));
        if (!best || d < best.d) best = { d, a: base as [number, number], b: G.add(base, g.d) as [number, number] };
      }
      return best ? { id: el.id, a: best.a, b: best.b } : null;
    }
    if ((el?.cat === 'column') && g) {
      // nearest face of the column outline
      let best: { d: number, a: Point2, b: Point2 } | null = null;
      for (let i = 0; i < g.outer.length; i += 1) { const a = g.outer[i], b = g.outer[(i + 1) % g.outer.length]; const d = G.distToSeg(e.hitRaw || e.raw, a, b); if (!best || d < best.d) best = { d, a, b }; }
      return best ? { id: el.id, a: best.a, b: best.b } : null;
    }
    if (el && hasEnds(el)) return { id: el.id, a: el.a, b: el.b };
  }
  const s = pickSegment(v, e);
  return s ? { id: s.id, a: s.a, b: s.b } : null;
}

export class AlignTool extends Tool {
  /** The line under the pointer. */
  declare cand?: PickedSegment | null;
  declare in3d: boolean;
  /** The reference line, once clicked (Align does not snap, so it is never a snap's reference point). */
  declare ref: PickedSegment | null;
  constructor() { super(); this.name = 'align'; this.label = 'Align'; this.ref = null; this.cursor = 'pointer'; this.in3d = true; }
  wantsSnap() { return false; }
  start() { this.setPrompt('Click the reference line (where things should line up).'); }
  escape() { if (this.ref) { this.ref = null; this.start(); this.redraw(); return true; } return false; }
  onMove(e: PointerInput, v: ViewController) { this.cand = lineRefAt(e, v); this.redraw(); }
  onDown(e: PointerInput, v: ViewController) {
    const c = lineRefAt(e, v);
    if (!c) return;
    if (!this.ref) { this.ref = c; this.setPrompt('Click the line of the element to align with the reference.'); return; }
    const d1 = G.norm(G.sub(this.ref.b, this.ref.a)), d2 = G.norm(G.sub(c.b, c.a));
    if (Math.abs(G.cross(d1, d2)) > 0.01) { shell().toast('The two lines must be parallel to align.', 'warn'); return; }
    const n = G.perp(d1);
    const off = G.dot(G.sub(this.ref.a, c.a), n);
    const cid = c.id;
    if (Math.abs(off) < 0.01 || !cid || cid === this.ref.id) return;
    if (app.doc.el(c.id)?.pinned) { shell().toast('That element is pinned, so Align leaves it. Unpin it first (UP, or the pin on the selection).', 'warn'); return; }
    // in a section the offset is (along the view, up): moveInView turns it into a move and a raise
    app.doc.run('Align', () => moveInView([cid], G.mul(n, off), v.view, v.geometry?.()));
    this.setPrompt('Aligned. Click another line to align with the same reference, or Esc.');
  }
  drawOverlay(g: OverlayGfx) {
    if (this.ref) g.line(this.ref.a, this.ref.b, { color: '#2f9e44', w: 2.2 });
    if (this.cand) g.line(this.cand.a, this.cand.b, { color: '#3d8bff', w: 2 });
  }
}

// ---------------------------------------------------------------- trim / extend / split / offset
function linearAt(e: PointerInput, v: ViewController): { id: string, p: Point2 } | null {
  const h = v.hitTest(e.sx, e.sy, { filter: (it) => linear(it.cat) })[0];
  return h ? { id: h.id, p: e.hitRaw || e.raw } : null;
}

export class TrimTool extends Tool {
  /** The first element clicked, and where. */
  declare first: { id: string, p: Point2 } | null;
  declare in3d: boolean;
  /** Trim or Extend to one boundary (else Join Corner). */
  declare single: boolean;
  constructor(single = false) { super(); this.in3d = true; this.single = single; this.name = single ? 'trim-single' : 'trim'; this.label = single ? 'Trim or Extend' : 'Join Corner'; this.first = null; this.cursor = 'pointer'; }
  wantsSnap() { return false; }
  start() { this.setPrompt(this.single ? 'Click the boundary, then each element to trim or extend to it.' : 'Click the first wall or line (on the part to keep).'); }
  escape() { if (this.first) { this.first = null; this.start(); this.redraw(); return true; } return false; }
  onMove(e: PointerInput, v: ViewController) { const c = linearAt(e, v); v.hover = c?.id || null; }
  onDown(e: PointerInput, v: ViewController) {
    const c = linearAt(e, v);
    if (!c) return;
    if (!this.first) { this.first = c; this.setPrompt(this.single ? 'Click elements to trim or extend to the boundary.' : 'Click the second wall or line (on the part to keep).'); return; }
    const first = this.first;
    if (c.id === first.id) return;
    let ok!: boolean;
    app.doc.run(this.label, () => { ok = this.single ? trimToBoundary(first.id, c.id, c.p) : trimCorner(first.id, first.p, c.id, c.p); });
    if (!ok) shell().toast('Those elements are parallel and cannot meet.', 'warn');
    if (!this.single) { this.first = null; this.start(); }
  }
  drawOverlay(g: OverlayGfx) {
    if (!this.first) return;
    const el = app.doc.el(this.first.id);
    if (el && hasEnds(el)) g.line(el.a, el.b, { color: '#2f9e44', w: 2.4 });
  }
}

export class SplitTool extends Tool {
  declare in3d: boolean;
  constructor() { super(); this.name = 'split'; this.label = 'Split'; this.in3d = true; }
  start() { this.setPrompt('Click a wall or line where it should be split.'); }
  snapOpts() { return {}; }
  onDown(e: PointerInput, v: ViewController) {
    const c = linearAt(e, v) || (() => { const h = v.hitTest(e.sx, e.sy, { tolPx: 8, filter: (it) => linear(it.cat) })[0]; return h ? { id: h.id } : null; })();
    if (!c) return;
    let nid!: string | null;
    app.doc.run('Split', () => { nid = splitWall(c.id, e.hitRaw && v.kind === '3d' ? e.hitRaw : e.p); });
    if (!nid) shell().toast('Click away from the ends of the element.', 'warn');
  }
  drawOverlay(g: OverlayGfx, v: ViewController) { if (v.cursor) { g.line(G.add(v.cursor, [-8 / v.k, -8 / v.k]), G.add(v.cursor, [8 / v.k, 8 / v.k]), { w: 1.5 }); } }
}

export class OffsetTool extends Tool {
  /** The element under the pointer, and the pointer's point (the side the offset goes; set with cand). */
  declare cand?: { id: string, p: Point2 } | null;
  declare cp: Point2;
  /** Whether it offsets a copy. */
  declare copy: boolean;
  /** How far it offsets (mm). */
  declare dist: number;
  declare in3d: boolean;
  constructor() { super(); this.in3d = true; this.name = 'offset'; this.label = 'Offset'; this.dist = app.toolMemory?.offsetDist || 1000; this.copy = true; this.cursor = 'pointer'; }
  wantsSnap() { return false; }
  start() { this.setPrompt('Hover a wall or line: the dashed preview shows the side. Click to offset.'); }
  options() { return [opt.len('Offset:', this.dist, (v) => { this.dist = v; app.toolMemory.offsetDist = v; }), opt.check('Copy', this.copy, (v) => { this.copy = v; })]; }
  side(el: Linear<ElementRecord>, p: PointLike) { return G.sideDist(p, el.a, el.b) >= 0 ? 1 : -1; }
  onMove(e: PointerInput, v: ViewController) { this.cand = linearAt(e, v); this.cp = e.raw; this.redraw(); }
  onDown(e: PointerInput, v: ViewController) {
    const c = linearAt(e, v);
    const el = c && app.doc.el(c.id);
    if (!c || !el || !hasEnds(el)) return;
    let nid!: string | null | undefined;
    app.doc.run('Offset', () => { nid = offsetCopy(c.id, this.dist, this.side(el, e.raw), this.copy); });
    if (nid && this.copy) shell().setSelection([nid]);
  }
  drawOverlay(g: OverlayGfx) {
    if (!this.cand) return;
    const el = app.doc.el(this.cand.id);
    if (!el || !hasEnds(el)) return;
    const n = G.mul(G.perp(G.norm(G.sub(el.b, el.a))), this.dist * this.side(el, this.cp));
    g.line(G.add(el.a, n), G.add(el.b, n), { dash: [6, 3], w: 1.5 });
  }
}

export class MatchTypeTool extends Tool {
  declare in3d: boolean;
  /** The element whose type is copied, once clicked. */
  declare src: ElementRecord | null;
  constructor() { super(); this.name = 'match'; this.label = 'Match Type'; this.src = null; this.cursor = 'pointer'; this.in3d = true; }
  wantsSnap() { return false; }
  start() { this.setPrompt('Click the element whose type should be copied.'); }
  escape() { if (this.src) { this.src = null; this.start(); return true; } return false; }
  onMove(e: PointerInput, v: ViewController) { const h = v.hitTest(e.sx, e.sy)[0]; v.hover = h?.id || null; }
  onDown(e: PointerInput, v: ViewController) {
    const h = v.hitTest(e.sx, e.sy)[0];
    if (!h) return;
    const el = app.doc.el(h.id);
    if (!el?.typeId) return;
    if (!this.src) { this.src = el; this.setPrompt(`Click elements to change them to "${app.doc.type(el.typeId)?.name}". Esc to finish.`); return; }
    if (el.cat !== this.src.cat) { shell().toast('Pick an element of the same layer.', 'warn'); return; }
    const typeId = this.src.typeId;
    app.doc.run('Match Type', () => app.doc.setEl(el.id, { typeId }));
  }
}

// ---------------------------------------------------------------- paste
export class PasteTool extends Tool {
  /** What it pastes. */
  declare clip: Clipboard;
  constructor(clip: Clipboard) { super(); this.name = 'paste'; this.label = 'Paste'; this.clip = clip; }
  start() {
    if (this.view?.kind !== 'plan') { shell().toast('Paste into a plan view.', 'warn'); this.exit(); return; }
    this.setPrompt('Click to place the pasted elements (the cursor holds the copied group\'s corner).');
  }
  onMove() { this.redraw(); }
  onDown(e: PointerInput, v: ViewController) {
    const delta = G.sub(e.p, this.clip.ref);
    const lv = v.view?.levelId;
    if (!lv) return;
    let ids!: string[];
    app.doc.run('Paste', () => { ids = pasteSnapshots(this.clip, delta, lv); });
    shell().setSelection(ids);
    this.exit();
  }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    if (!v.cursor) return;
    const delta = G.sub(v.cursor, this.clip.ref);
    for (const s of this.clip.els) {
      const pts = hasEnds(s) ? [s.a, s.b] : s.p ? [s.p] : s.boundary || [];
      if (pts.length === 1) g.circle(G.add(pts[0], delta), 0, { px: 4 });
      else g.pl(pts.map((p: PointLike) => { return G.add(p, delta); }), !!s.boundary, { w: 1.2, dash: [5, 3] });
    }
  }
}

// Recreate clipboard snapshots (with hosts and tags remapped) offset by delta, on a level.
export function pasteSnapshots(clip: Clipboard, delta: PointLike, levelId: string): string[] {
  const doc = app.doc;
  const map = new Map<string, string>();
  const fn = (p: PointLike) => G.add(p, delta);
  const sameLevel = levelId === clip.levelId;
  // a host before what it hosts, and annotations (a tag, a dimension) after what they are of
  const rank = (e: ElementRecord) => (e.viewId ? 2 : 0) + (e.hostId ? 1 : 0);
  const order = [...clip.els].sort((a, b) => rank(a) - rank(b));
  for (const s of order) {
    const c = structuredClone(s);
    c.id = doc.newId('e');
    const hosts = hostsOf(s);
    if (hosts.length) {
      // hosted: by the copies of its hosts where they are pasted too; an insert and a tag not without them
      if (hosts.every((h: string) => map.has(h))) c.hostId = Array.isArray(s.hostId) ? hosts.map((h: string) => map.get(h) ?? h) : map.get(hosts[0]);
      else if (isInsert(s) || withHostOnly(s)) continue;
      else if (!hosts.every((h: string) => doc.el(h))) continue;
    }
    // an element of a plugin that is not loaded keeps its storey: the move, and any rise to the other
    // storey, goes on its record as a pending transform, and it is drawn from the same shape
    const foreign = isForeign(s) && !s.viewId;
    if (foreign) Object.assign(c, pendingPatch(s, fn, sameLevel ? 0 : doc.elev(levelId) - doc.elev(clip.levelId)));
    // (an element placed by its host follows from it; any other is moved, hosted or not)
    else if (!placedByHost(s)) {
      if (hasEnds(c)) { c.a = fn(c.a); c.b = fn(c.b); }
      if (c.p) c.p = fn(c.p);
      if (c.boundary) c.boundary = c.boundary.map(fn);
      if (c.holes) c.holes = c.holes.map((h: PointLike[]) => h.map(fn));
      if (c.runs) c.runs = c.runs.map((r: { a: PointLike, b: PointLike }) => ({ a: fn(r.a), b: fn(r.b) }));
      if (c.path) c.path = c.path.map(fn);
      if (c.off && c.cat === 'dim') { c.off = fn(c.off); if (c.refs) c.refs = c.refs.map((r: { id?: string, p: PointLike }) => ({ ...r, id: r.id && map.has(r.id) ? map.get(r.id) : r.id, p: fn(r.p) })); }
    }
    if (!sameLevel && !foreign) {
      for (const k of ['levelId', 'baseLevel']) if (c[k]) c[k] = levelId;
      if (c.topLevel) c.topLevel = doc.levelAbove(levelId)?.id || null;
    }
    if (c.viewId && !sameLevel && shell().activeView?.view?.levelId !== levelId) {
      // pasted on another storey than the view it is pasted in (Paste to Storeys): into the same kind of view of that storey, or not at all
      const to = viewOnStorey(doc.view(s.viewId) || shell().activeView?.view, levelId);
      if (!to) continue;
      c.viewId = to.id;
    } else if (c.viewId) { const av = shell().activeView; if (av) c.viewId = av.id; }
    if (c.cat === 'grid') continue;
    const clipped = clips.get(c.cat);
    if (clipped) { clipped.paste?.(c, s.carried, { doc }); delete c.carried; } // what its class does with what it carried (ops.clip)
    doc.addEl(c);
    const shape = foreign ? doc.shapes.get(s.id) : undefined;
    if (shape) doc.shapes.set(c.id, shape);
    map.set(s.id, c.id);
  }
  remapGroupIds(map); // a pasted model group is a new instance of the same group type
  return [...map.values()];
}
