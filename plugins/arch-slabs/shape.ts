// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Edit Shape: a slab's top given heights above (+) or below (-) its own at its corners and at points
// added inside or on an edge, for falls to a drain, a ramped landing or a camber; the top runs
// straight between the points, in triangles. With a Variable layer in the build-up that layer
// thickens or thins and the underside stays flat; without one the whole slab follows its top
// (slabShapeTIN in ./geom.js).
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { fmtLen } from '../../src/core/units.js';
import { shell } from '../../src/plugin/ui.js';
import type { Doc, ElementRecord } from '../../src/plugin-api/declared.js';
import type { PointerInput } from '../../src/plugin-api/tools.js';
import type { OverlayGfx, ViewController } from '../../src/plugin/tools.js';
import type { PointLike } from '../../src/core/geom.js';
import type { SlabGeo } from './geom.js';

declare module '../../src/ctx.js' {
  interface ToolMemory {
    /** Edit Shape: the height a new point is given (mm), as last set. */
    slabShapeH?: number;
  }
}

/** A plan view as this tool uses it (src/tools/tool.js), with a point of the screen in the plan (src/views/canvasView.js, toModel). */
interface PlanViewLike extends ViewController { toModel(sx: number, sy: number): number[] }
/** A point that carries a height: a corner of the slab, or a point of its shape. */
interface ShapePoint { p: number[]; dz: number; corner: boolean }

const near = (a: PointLike, b: PointLike) => Math.abs(a[0] - b[0]) < 1 && Math.abs(a[1] - b[1]) < 1;
export const fmtRise = (dz: number) => (Math.abs(dz) < 0.05 ? '0' : `${dz > 0 ? '+' : ''}${fmtLen(dz)}`);

/** Set the height of a slab's top at p (a corner, or a point of its shape); one undo step. */
export function setShapePoint(doc: Doc, id: string, p: PointLike, dz: number) {
  const el = doc.el(id);
  if (!el) return;
  const spts = (el.spts || []).filter((q: number[]) => !near(q, p));
  const corner = (el.boundary ?? []).some((b: number[]) => near(b, p));
  // a corner at the slab's own height needs no point; a point inside keeps its place even at 0
  if (!(corner && Math.abs(dz) < 0.05)) spts.push([p[0], p[1], Math.round(dz * 10) / 10]);
  doc.setEl(id, { spts: spts.length ? spts : undefined });
}

export function removeShapePoint(doc: Doc, id: string, p: PointLike) {
  const el = doc.el(id);
  if (!el) return;
  const spts = (el.spts || []).filter((q: number[]) => !near(q, p));
  doc.setEl(id, { spts: spts.length ? spts : undefined });
}

/** Reset Shape: the slabs' tops go flat again. */
export function resetShape(ids: string[]) {
  const slabs = ids.filter((id) => app.doc.el(id)?.cat === 'floor' && app.doc.el(id)?.spts);
  if (!slabs.length) { shell().toast('The slab\'s top is already flat.', 'info'); return; }
  app.doc.run('Reset Shape', () => { for (const id of slabs) app.doc.setEl(id, { spts: undefined }); });
}

export class SlabShapeTool extends Tool {
  declare cursor: string;
  /** The height a new point is given. */
  declare height: number;
  declare hover: (ShapePoint & { d: number }) | null;
  /** The slab's id. */
  declare id: string;
  declare label: string;
  /** What a click does: 'height', 'add' or 'remove'. */
  declare mode: string;
  declare name: string;
  constructor(id: string) {
    super();
    this.name = 'slabShape';
    this.label = 'Edit Shape';
    this.id = id;
    this.mode = 'height';
    this.height = app.toolMemory?.slabShapeH ?? -20;
    this.cursor = 'crosshair';
    this.hover = null;
  }

  wantsSnap() { return this.mode === 'add'; }

  get el(): ElementRecord | undefined { return app.doc.el(this.id); }

  start() {
    if (this.view?.kind !== 'plan') { shell().toast('Open a plan view to shape a slab.', 'warn'); this.exit(); return; }
    if (this.el?.cat !== 'floor') { shell().toast('Select a slab first.', 'warn'); this.exit(); return; }
    this.showPrompt();
  }

  showPrompt() {
    const t = {
      height: 'Edit Shape: click a point to type its height above (+) or below (-) the slab\'s top.',
      add: `Add Point: click inside the slab or on an edge to add a point at ${fmtRise(this.height)}.`,
      remove: 'Remove Point: click a point you added to take it away.',
    }[this.mode as 'height' | 'add' | 'remove'];
    this.setPrompt(`${t} Esc finishes.`);
  }

  options() {
    return [
      opt.select('Click:', this.mode, [['height', 'Set Height'], ['add', 'Add Point'], ['remove', 'Remove Point']], (m: string) => { this.mode = m; this.showPrompt(); shell().refreshOptions(); this.redraw(); }, { name: 'Click' }),
      opt.len('New point:', this.height, (x: number) => { if (Number.isFinite(x)) { this.height = x; if (app.toolMemory) app.toolMemory.slabShapeH = x; this.showPrompt(); } }),
      opt.button('Reset Shape', () => { resetShape([this.id]); this.redraw(); }),
      opt.button('Finish', () => this.exit()),
    ];
  }

  // every point that carries a height: the slab's corners, and the points of its shape
  points(): ShapePoint[] {
    const el = this.el;
    if (!el) return [];
    const spts = el.spts || [];
    const out: ShapePoint[] = (el.boundary ?? []).map((p: number[]) => ({ p, dz: spts.find((q: number[]) => near(q, p))?.[2] ?? 0, corner: true }));
    for (const s of spts) if (!out.some((o) => near(o.p, s))) out.push({ p: [s[0], s[1]], dz: s[2], corner: false });
    return out;
  }

  pointAt(e: PointerInput, v: PlanViewLike) {
    let best: (ShapePoint & { d: number }) | null = null;
    for (const pt of this.points()) {
      const P = v.toScreen(pt.p);
      const d = Math.hypot(P[0] - e.sx, P[1] - e.sy);
      if (d < 11 && (!best || d < best.d)) best = { ...pt, d };
    }
    return best;
  }

  inside(p: PointLike) {
    const B = this.el?.boundary;
    return !!B && (G.pointInPoly(p, B) || G.polyDistance(p, B) < 1);
  }

  onMove(e: PointerInput, v: PlanViewLike) {
    this.hover = this.pointAt(e, v);
    this.redraw();
  }

  onDown(e: PointerInput, v: PlanViewLike) {
    if (e.button !== 0 || !this.el) return;
    const hit = this.pointAt(e, v);
    if (this.mode === 'remove') {
      if (!hit) return;
      if (hit.corner) { shell().toast('A corner stays; set its height to 0 instead.', 'warn'); return; }
      app.doc.run('Remove Point', () => removeShapePoint(app.doc, this.id, hit.p));
      return;
    }
    if (this.mode === 'add' && !hit) {
      const p = e.p;
      if (!this.inside(p)) { shell().toast('Click inside the slab, or on its edge.', 'warn'); return; }
      app.doc.run('Add Point', () => setShapePoint(app.doc, this.id, p, this.height));
      return;
    }
    if (!hit) return;
    shell().inlineEdit(e.sx, e.sy, fmtLen(hit.dz), (val: number) => {
      if (!Number.isFinite(val)) return;
      app.doc.run('Edit Shape', () => setShapePoint(app.doc, this.id, hit.p, val));
      this.redraw();
    }, { length: true });
  }

  drawOverlay(g: OverlayGfx, v: PlanViewLike) {
    const el = this.el;
    if (!el) return;
    // the slab's outline, and the top's triangles (where its slope changes)
    if (el.boundary) g.pl(el.boundary, true, { w: 2 });
    const geo: SlabGeo | null = app.regen.get(this.id);
    const tin = geo?.shape?.tin;
    if (tin) {
      const seen = new Set<string>();
      for (const t of tin.tris) {
        for (let k = 0; k < 3; k++) {
          const i = t[k], j = t[(k + 1) % 3];
          const key = i < j ? `${i},${j}` : `${j},${i}`;
          if (seen.has(key)) continue;
          seen.add(key);
          g.line(tin.pts[i], tin.pts[j], { w: 0.8, dash: [5, 4] });
        }
      }
    }
    for (const pt of this.points()) {
      const hot = this.hover && near(this.hover.p, pt.p);
      g.grip(pt.p, { r: hot ? 6 : 4.5, fill: pt.corner ? '#2a7de1' : '#e07b00' });
      const P = v.toScreen(pt.p);
      g.text(v.toModel(P[0] + 10, P[1] - 12), fmtRise(pt.dz), { px: 11, align: 'left', bold: hot, bg: 'rgba(255,255,255,.85)' });
    }
    if (this.mode === 'add' && v.cursor && !this.hover) {
      const c = v.snapInfo?.p || v.cursor;
      g.grip(c, { r: 4, fill: '#e07b00' });
      const P = v.toScreen(c);
      g.text(v.toModel(P[0] + 10, P[1] - 12), fmtRise(this.height), { px: 11, align: 'left', bg: 'rgba(255,255,255,.85)' });
    }
  }
}

/** Edit Shape: with one slab selected, the tool that shapes its top. */
export function startSlabShape(ids: string[]) {
  const id = ids.find((x) => app.doc.el(x)?.cat === 'floor');
  if (!id) { shell().toast('Select a slab first.', 'warn'); return; }
  shell().setTool(new SlabShapeTool(id));
}
