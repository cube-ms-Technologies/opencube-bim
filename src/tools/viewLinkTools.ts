// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Tools for src/model/viewLinks.js, drawn in a plan: Clip Zone (a named box views can be clipped
// to), Duplicate as Part (the part's area) and Draw View Clipping (a plan's own clipping), and the
// grips of a selected Clip Zone (its corners and sides).
import { app, shell } from '../ctx.js';
import { Tool, opt } from './tool.js';
import { uniqueName } from '../model/ops.js';
import { newClipZone, tieToZone, zoneRect, makePart, zoneOf } from '../model/viewLinks.js';
import { ZONE_INK, PART_INK } from '../views/viewLinksDraw.js';
import type { Bbox, OverlayGfx, PointLike, ViewController } from './tool.js';
import type { Grip } from './select.js';
import type { Point2 } from '../plugin-api/model.js';
import type { PointerInput } from '../plugin-api/tools.js';
import type { ElementRecord, ViewRecord } from '../plugin-api/declared.js';
import type { ElementRec } from '../model/doc.js';

const MIN = 100; // the smallest zone, part or clipping side (mm)
const rectOf = (a: PointLike, b: PointLike): Bbox => ({ minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minY: Math.min(a[1], b[1]), maxY: Math.max(a[1], b[1]) });
const corners = (a: PointLike, b: PointLike) => [a, [b[0], a[1]], b, [a[0], b[1]]];
const tooSmall = (a: PointLike, b: PointLike) => Math.abs(a[0] - b[0]) < MIN || Math.abs(a[1] - b[1]) < MIN;

// Two clicks, opposite corners of a rectangle in a plan; done(rect, view controller) acts on it.
abstract class RectTool extends Tool {
  /** Whether the tool can work in this view (one that cannot says why). */
  check?(cv: ViewController): boolean;
  /** Acts on the rectangle drawn in this view (null: the whole view). */
  abstract done(r: Bbox | null, v: ViewController | null): void;
  /** The colour it draws its rectangle in. */
  declare ink: string;
  /** The first corner, once clicked. */
  declare start0: Point2 | null;
  constructor(name: string, label: string, ink: string) {
    super();
    this.name = name;
    this.label = label;
    this.ink = ink;
    this.start0 = null;
  }
  firstPrompt(): string { return 'Click one corner, then the opposite corner.'; }
  start() {
    if (this.view?.kind !== 'plan') { shell().toast(`Open a plan to use ${this.label}.`, 'warn'); this.exit(); return; }
    if (this.check && !this.check(this.view)) { this.exit(); return; }
    this.setPrompt(this.firstPrompt());
  }
  snapRef() { return null; }
  escape() { if (this.start0) { this.start0 = null; this.setPrompt(this.firstPrompt()); this.redraw(); return true; } return false; }
  onMove() { this.redraw(); }
  onDown(e: PointerInput, v: ViewController) {
    if (v?.kind !== 'plan') return;
    if (!this.start0) { this.start0 = e.p; this.setPrompt('Click the opposite corner.'); return; }
    const a = this.start0, b = e.p;
    if (tooSmall(a, b)) { shell().toast('Draw a larger rectangle.', 'warn'); return; }
    this.start0 = null;
    this.done(rectOf(a, b), v);
  }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    if (!this.start0 || !v.cursor) return;
    g.pl(corners(this.start0, v.cursor), true, { w: 1.5, dash: [10, 3, 2, 3], color: this.ink });
  }
}


// ---------------------------------------------------------------- Clip Zone
export class ClipZoneTool extends RectTool {
  /** Whether the view it is drawn in is clipped to the new zone. */
  declare tieView: boolean;
  constructor() {
    super('clipZone', 'Clip Zone', ZONE_INK);
    this.tieView = !!app.toolMemory?.clipZoneTie;
  }
  firstPrompt() { return 'Clip Zone: click one corner of the zone, then the opposite corner.'; }
  options() {
    return [opt.check('Clip this view to it', this.tieView, (x) => { this.tieView = !!x; if (app.toolMemory) app.toolMemory.clipZoneTie = this.tieView; })];
  }
  done(r: Bbox, v: ViewController) {
    let z!: ElementRec;
    app.doc.run('Clip Zone', () => {
      z = newClipZone(app.doc, [r.minX, r.minY], [r.maxX, r.maxY]);
      if (this.tieView && v.view) tieToZone(app.doc, [v.view.id], z.id);
    });
    shell().setSelection([z.id]);
    shell().toast(`${z.name} drawn${this.tieView ? ' and this view clipped to it' : ''}. A view's Properties (Extents > Clip Zone), or Clip Views to Zone, ties views to it.`);
    this.setPrompt(this.firstPrompt());
  }
}

// ---------------------------------------------------------------- Duplicate as Part
export class PartTool extends RectTool {
  constructor() { super('duplicatePart', 'Duplicate as Part', PART_INK); }
  firstPrompt() { return 'Duplicate as Part: click one corner of the part\'s area, then the opposite corner. Enter: the whole view.'; }
  options() { return [opt.button('Whole View', () => this.done(null, this.view))]; }
  onKey(e: KeyboardEvent) {
    if (e.key === 'Enter') { this.done(null, this.view); return true; }
    return false;
  }
  done(r: Bbox | null, v: ViewController | null) {
    let parent = v?.view;
    if (parent?.kind !== 'plan') return;
    if (parent.partOf) parent = (app.doc.view(parent.partOf) as ViewRecord | undefined) || parent;
    const used = new Set([...app.doc.c.views.values()].map((x) => x.name));
    const name = uniqueName(`${parent.name} - Part 1`, used);
    let part!: { id: string };
    try { app.doc.run('Duplicate as Part', () => { part = makePart(app.doc, parent, r, name); }); } catch (err) { shell().toast((err as Error).message, 'err'); return; }
    this.exit();
    shell().openView(part.id);
    shell().toast(`"${name}" is a part of "${parent.name}": its own View Clipping, the rest of its settings and its annotations shared with "${parent.name}".`);
  }
}

// ---------------------------------------------------------------- Draw View Clipping
export class ViewClipTool extends RectTool {
  constructor() { super('drawViewClipping', 'Draw View Clipping', '#1f6fe5'); }
  firstPrompt() { return 'Draw View Clipping: click one corner of what the view shows, then the opposite corner.'; }
  check(cv: ViewController) {
    const z = zoneOf(app.doc, cv.view);
    if (z) shell().toast(`This view is clipped by the Clip Zone "${z.name}". Move or resize the zone, or untie the view in its Properties (Extents > Clip Zone).`, 'warn');
    return !z;
  }
  done(r: Bbox, v: ViewController) {
    const id = v.view?.id;
    if (id) app.doc.run('View Clipping', () => app.doc.patch('views', id, { crop: r, cropOn: true }));
    this.exit();
    v.zoomToFit?.();
  }
}

// ---------------------------------------------------------------- a selected Clip Zone's grips
/** Grips of a Clip Zone selected in a plan (src/tools/select.js): corners and the middles of its sides. */
export function clipZoneGrips(id: string, el: ElementRecord, v: ViewController): Grip[] {
  if (v.kind !== 'plan') return [];
  const r = zoneRect(el);
  const out: Grip[] = [];
  const resize = (fix: (cur: Point2) => Bbox) => (cur: Point2) => {
    const n = fix(cur);
    if (n.maxX - n.minX < MIN || n.maxY - n.minY < MIN) { shell().toast('A Clip Zone cannot be that small.', 'warn'); return; }
    app.doc.run('Resize Clip Zone', () => app.doc.setEl(id, { a: [n.minX, n.minY], b: [n.maxX, n.maxY] }));
  };
  const preview = (fix: (cur: Point2) => Bbox) => (g: OverlayGfx, cur: Point2 | null | undefined) => { if (!cur) return; const n = fix(cur); g.pl(corners([n.minX, n.minY], [n.maxX, n.maxY]), true, { w: 1.5, dash: [10, 3, 2, 3], color: ZONE_INK }); };
  const grip = (p: Point2, fix: (cur: Point2) => Bbox, extra: Partial<Grip> = {}) => out.push({ id, p, drag: () => {}, overlay: preview(fix), drop: resize(fix), hint: 'Drag to resize the Clip Zone: every view clipped by it follows.', ...extra });
  const norm = (n: Bbox) => rectOf([n.minX, n.minY], [n.maxX, n.maxY]);
  grip([r.minX, r.minY], (c) => norm({ ...r, minX: c[0], minY: c[1] }));
  grip([r.maxX, r.minY], (c) => norm({ ...r, maxX: c[0], minY: c[1] }));
  grip([r.maxX, r.maxY], (c) => norm({ ...r, maxX: c[0], maxY: c[1] }));
  grip([r.minX, r.maxY], (c) => norm({ ...r, minX: c[0], maxY: c[1] }));
  const mx = (r.minX + r.maxX) / 2, my = (r.minY + r.maxY) / 2;
  grip([r.minX, my], (c) => norm({ ...r, minX: c[0] }), { shape: 'tri', dir: [-1, 0] });
  grip([r.maxX, my], (c) => norm({ ...r, maxX: c[0] }), { shape: 'tri', dir: [1, 0] });
  grip([mx, r.minY], (c) => norm({ ...r, minY: c[1] }), { shape: 'tri', dir: [0, -1] });
  grip([mx, r.maxY], (c) => norm({ ...r, maxY: c[1] }), { shape: 'tri', dir: [0, 1] });
  return out;
}
