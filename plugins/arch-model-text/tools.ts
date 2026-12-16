// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The 3D Text tool. In a plan the text lies flat on the storey, or, with the Vertical working plane,
// stands on the face of the wall under the cursor (anywhere else it stands facing the right of its
// reading direction). In a 3D view or a section it goes on the face clicked: upright on walls, flat
// on floors and roofs.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt, viewWorkPlane } from '../../src/plugin/tools.js';
import { wallFrame, wallProject, wallSection } from '../../src/plugin/geometry.js';
import type { WallGeo } from '../../src/plugin/geometry.js';
import { viewLook, pointOnPlane } from '../../src/views/pick3d.js';
import { MODEL_TEXT_TYPES } from './catalog.js';
import { shell } from '../../src/plugin/ui.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { Doc } from '../../src/plugin-api/declared.js';
import type { LevelRecord } from '../../src/plugin-api/model.js';
import type { PointerInput } from '../../src/plugin-api/tools.js';
import type { OverlayGfx, ViewController } from '../../src/plugin/tools.js';
import type { PickView } from '../../src/plugin/views.js';
import type { Hit } from '../../src/views/scene3d.js';

/** What the 3D Text tool remembers (app.toolMemory.modelText): its working plane, depth, alignment, rotation (degrees) and offsets (mm), as last set. */
interface ModelTextMemory { orient: string; depth: number; align: string; rotDeg: number; offsetFlat: number; offsetUp: number }
declare module '../../src/ctx.js' {
  interface ToolMemory { modelText?: ModelTextMemory }
}

/** A view's controller as the 3D Text tool uses it: a plan, a section or a 3D view, as tools take it (src/tools/tool.js) and as picking reads it (src/views/pick3d.js). */
export type TextView = ViewController & PickView & {
  /** A point of a section as a point of the model [x, y, z]. */
  world(x: number, y: number): number[];
};
/** Where 3D Text goes: where it starts (p), its storey and height over it, its turn and working plane, and for the preview the wall face it stands on. */
export interface TextPlace { p: PointLike; levelId: string; offset: number; rot: number; orient: 'flat' | 'upright'; face?: { a: Vec2; b: Vec2; N: Vec2 } }
/** Where 3D Text goes on a face or a plane picked: also the point picked [x, y, z] and the normal there. */
export interface PickedPlace extends TextPlace { P: number[]; n: number[] }

// ---------------------------------------------------------------- on a view's working plane
// (the plane a view places on: views.workPlane in src/kernel/api.js)
/** The highest storey at or below elevation z (the lowest when z is below them all). */
const storeyAt = (z: number) => { const lv = app.doc.levels(); return lv.filter((l: LevelRecord) => l.elevation <= z + 1).pop() || lv[0] || null; };

/**
 * 3D Text on a view's own working plane (null when the view has none, or it is neither level nor
 * upright): flat on a level plane, standing on an upright one and facing the viewer.
 * `alongFlat`: the reading direction of flat text; `side`: a plan point on the side text faces.
 */
export function textOnWorkPlane(v: TextView, P: number[] | null | undefined, opts: { alongFlat?: number; side?: PointLike | null; offsetUp?: number } = {}): PickedPlace | null {
  const doc = app.doc;
  const F = viewWorkPlane()?.frame(v);
  if (!F?.set || !P) return null;
  const lid = v.kind === 'plan' ? v.view?.levelId : storeyAt(P[2])?.id;
  if (!lid) return null;
  const offset = Math.round((P[2] - doc.elev(lid)) * 10) / 10;
  if (F.horizontal) return { p: [P[0], P[1]], levelId: lid, offset, rot: opts.alongFlat || 0, orient: 'flat', P, n: [0, 0, 1] };
  if (!F.vertical) { app.ui?.toast?.('3D Text goes on a horizontal or upright working plane.', 'warn'); return null; }
  let N: Vec2 = [F.n[0], F.n[1]];
  const look = viewLook(v);
  if (v.kind === 'plan') { if (opts.side && G.dot(G.sub(opts.side, [P[0], P[1]]), N) < 0) N = G.mul(N, -1); }
  else if (look && N[0] * look[0] + N[1] * look[1] > 0) N = G.mul(N, -1);
  return { p: [P[0], P[1]], levelId: lid, offset: v.kind === 'plan' ? opts.offsetUp ?? offset : offset, rot: Math.atan2(N[0], -N[1]), orient: 'upright', P, n: [N[0], N[1], 0] };
}

/**
 * Where 3D Text goes when the view has a working plane of its own (null otherwise, and in a plan
 * whose plane is just its own storey, where the tool's Offset applies): on the plane
 * under the pointer, flat on a level plane, upright on an upright one, facing the viewer.
 */
export function textPlaneQ(tool: { orient: string; rotDeg?: number; offsetUp?: number }, e: PointerInput | null, v: TextView, sx = e?.sx, sy = e?.sy): PickedPlace | null {
  if (!v?.view || !['plan', 'section', '3d'].includes(v.kind)) return null;
  const doc = app.doc;
  const F = viewWorkPlane()?.frame(v);
  if (!F?.set) return null;
  // in a plan, a level plane takes flat text; Vertical text keeps going on the wall faces clicked
  if (v.kind === 'plan' && F.horizontal && (tool.orient === 'upright' || Math.abs(F.o[2] - doc.elev(v.view.levelId)) < 0.5)) return null;
  const P = pointOnPlane(F, v, e, sx, sy);
  if (!P) return null;
  let along = ((tool.rotDeg || 0) * Math.PI) / 180;
  if (v.kind === '3d' && v.cam) { const m = v.cam.matrixWorld.elements; along = Math.atan2(m[1], m[0]); }
  if (v.kind === 'section') { const g = v.geometry?.(); if (g) along = Math.atan2(g.d[1], g.d[0]); }
  const q = textOnWorkPlane(v, P, { alongFlat: along, side: e?.raw, offsetUp: tool.offsetUp });
  if (q && v.kind === 'plan' && q.orient === 'upright') {
    const d = [-q.n[1], q.n[0]];
    q.face = { a: G.sub(q.p, G.mul(d, 600)), b: G.add(q.p, G.mul(d, 600)), N: [q.n[0], q.n[1]] };
  }
  return q;
}

function ensureModelText(doc: Doc) {
  const missing = MODEL_TEXT_TYPES.filter((t) => !doc.type(t.id));
  if (!missing.length && doc.settings.defaults?.modeltext) return;
  doc.run('Load 3D Text Types', () => {
    for (const t of missing) doc.add('types', structuredClone(t));
    if (!doc.settings.defaults?.modeltext) doc.patch('meta', 'settings', { defaults: { ...(doc.settings.defaults || {}), modeltext: MODEL_TEXT_TYPES[0].id } });
  });
}

export class ModelTextTool extends Tool {
  /** How its lines align: 'left', 'center' or 'right'. */
  declare align: string;
  declare depth: number;
  /** Where the text would go in a plan, for the preview. */
  declare hov: TextPlace | null;
  /** Where the text would go in a 3D view, for the preview. */
  declare hov3: PickedPlace | null;
  declare label: string;
  declare name: string;
  /** The height of flat text above the storey, and of upright text's baseline (mm). */
  declare offsetFlat: number;
  declare offsetUp: number;
  /** The working plane: 'flat' or 'upright'. */
  declare orient: string;
  /** The reading direction of flat text in a plan (degrees). */
  declare rotDeg: number;
  declare typeCat: string;
  constructor() {
    super();
    this.name = 'modeltext';
    this.label = '3D Text';
    this.typeCat = 'modeltext';
    const m: Partial<ModelTextMemory> = app.toolMemory?.modelText || {};
    this.orient = m.orient || 'flat';
    this.depth = m.depth ?? 50;
    this.align = m.align || 'left';
    this.rotDeg = m.rotDeg ?? 0;
    this.offsetFlat = m.offsetFlat ?? 0;
    this.offsetUp = m.offsetUp ?? 2400;
    this.hov = null;
  }
  get type() { return app.doc.type(shell().toolType('modeltext')) || app.doc.defaultType('modeltext'); }
  start() {
    ensureModelText(app.doc);
    app.props?.refresh?.();
    this.setPrompt(this.firstPrompt());
  }
  firstPrompt() {
    const v = this.view;
    if (v?.kind === '3d' || v?.kind === 'section') return 'Click a face: a wall for upright text, a slab or roof for flat text. Then type the text.';
    return this.orient === 'upright'
      ? 'Click on a wall face to put the text on it (or anywhere to stand it there). Then type the text.'
      : 'Click where the text starts (Space turns it 90°). Then type the text.';
  }
  remember() {
    if (app.toolMemory) app.toolMemory.modelText = { orient: this.orient, depth: this.depth, align: this.align, rotDeg: this.rotDeg, offsetFlat: this.offsetFlat, offsetUp: this.offsetUp };
  }
  options() {
    const up = this.orient === 'upright';
    return [
      opt.select('Working Plane:', this.orient, [['flat', 'Horizontal'], ['upright', 'Vertical']], (v: string) => { this.orient = v; this.remember(); this.setPrompt(this.firstPrompt()); shell().refreshOptions(); this.redraw(); }),
      opt.len('Offset:', up ? this.offsetUp : this.offsetFlat, (v: number) => { if (up) this.offsetUp = v; else this.offsetFlat = v; this.remember(); }, { title: up ? 'Height of the baseline above the storey' : 'Height above the storey' }),
      opt.len('Depth:', this.depth, (v: number) => { if (v > 0) { this.depth = v; this.remember(); } }),
      opt.select('Align:', this.align, [['left', 'Left'], ['center', 'Center'], ['right', 'Right']], (v: string) => { this.align = v; this.remember(); }),
      ...(up ? [] : [opt.num('Rotation (°):', this.rotDeg, (v: number) => { if (Number.isFinite(v)) { this.rotDeg = v; this.remember(); this.redraw(); } })]),
    ];
  }
  onKey(ev: KeyboardEvent) {
    if (ev.key === ' ' && this.orient === 'flat') { ev.preventDefault(); this.rotDeg = (this.rotDeg + 90) % 360; this.remember(); shell().refreshOptions(); this.redraw(); return true; }
    return false;
  }

  // ---- where the text goes: { p, levelId, offset, rot, orient } (and `face` for the preview)
  levelAt(z: number) {
    const lv = app.doc.levels().filter((l: LevelRecord) => l.elevation <= z + 1);
    return lv.length ? lv[lv.length - 1] : app.doc.levels()[0];
  }
  // a plan click: flat on the level, or upright on the wall face nearest the cursor
  planPlace(e: PointerInput, v: TextView): TextPlace | null {
    const wq = textPlaneQ(this, e, v); // the plan's own working plane, when it has one
    if (wq) return wq;
    const levelId = v.view?.levelId;
    if (!levelId) return null;
    if (this.orient === 'flat') return { p: e.p, levelId, offset: this.offsetFlat, rot: (this.rotDeg * Math.PI) / 180, orient: 'flat' };
    const hit = v.hitTest(e.sx, e.sy, { tolPx: 8, filter: (it) => it.cat === 'wall' })[0];
    // (a tapered wall's face where the text's baseline is)
    const wg = hit && app.regen.get<WallGeo>(hit.id), g = wg && wallSection(wg, app.doc.elev(levelId) + this.offsetUp);
    if (g && !g.curtain) {
      const wp = wallProject(g, e.p as Vec2);
      const side = wp.off >= g.cOff ? 1 : -1;
      const fr = wallFrame(g, G.clamp(wp.u, 0, g.L));
      const N = G.mul(fr.n, side);
      const p = G.add(fr.p, G.mul(fr.n, (side > 0 ? g.leftOff : g.rightOff) - g.cOff));
      return { p, levelId, offset: this.offsetUp, rot: Math.atan2(N[0], -N[1]), orient: 'upright', face: { a: G.sub(p, G.mul(fr.d, 600)), b: G.add(p, G.mul(fr.d, 600)), N } };
    }
    return { p: e.p, levelId, offset: this.offsetUp, rot: (this.rotDeg * Math.PI) / 180, orient: 'upright' };
  }
  // a face picked in 3D or a section (a three.js intersection; the model is in metres), seen
  // looking along `look`: the face's normal is taken on the side it is seen from (the model's
  // triangles do not all wind the same way). Flat text goes on faces seen from above.
  facePlace(hit: Hit | null | undefined, alongFlat: number, look: readonly number[]): PickedPlace | null {
    if (!hit?.face) return null;
    const P = [hit.point.x * 1000, hit.point.y * 1000, hit.point.z * 1000];
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    if (n.x * look[0] + n.y * look[1] + n.z * look[2] > 0) n.negate();
    if (n.z < -0.7) return null;
    const host = app.doc.el(hit.object.userData.id);
    const lv = app.doc.level(host?.levelId || host?.baseLevel) || this.levelAt(P[2]);
    const offset = P[2] - lv.elevation;
    if (n.z > 0.7) return { p: [P[0], P[1]], levelId: lv.id, offset, rot: alongFlat, orient: 'flat', P, n: [n.x, n.y, n.z] };
    const N = G.norm([n.x, n.y]);
    return { p: [P[0], P[1]], levelId: lv.id, offset, rot: Math.atan2(N[0], -N[1]), orient: 'upright', P, n: [N[0], N[1], 0] };
  }
  // ask for the words at screen point (sx, sy), then place them
  ask(sx: number, sy: number, q: TextPlace) {
    const t = this.type;
    if (!t) { shell().toast('No 3D Text type in this project.', 'err'); return; }
    shell().inlineEdit(sx, sy, '', (txt: string | null) => {
      if (!txt?.trim()) return;
      app.doc.run('3D Text', () => app.doc.addEl({
        cat: 'modeltext', typeId: t.id, text: txt, levelId: q.levelId, p: q.p, offset: q.offset, rot: q.rot, orient: q.orient, depth: this.depth, align: this.align,
      }));
    }, { multiline: true });
  }

  // ---- plans and sections
  onMove(e: PointerInput, v: TextView) {
    if (v.kind === 'plan') this.hov = this.planPlace(e, v);
    this.redraw();
  }
  onDown(e: PointerInput, v: TextView) {
    if (e.button !== 0) return;
    if (v.kind === 'plan') {
      const q = this.planPlace(e, v);
      if (q) this.ask(e.sx, e.sy, q);
      return;
    }
    if (v.kind === 'section') {
      const wq = textPlaneQ(this, e, v); // the view's own working plane, when it has one
      if (wq) { this.ask(e.sx, e.sy, wq); return; }
      const geo = v.geometry?.();
      if (!geo) return;
      const q = this.facePlace(v.pick3d?.(e.sx, e.sy), Math.atan2(geo.d[1], geo.d[0]), [geo.look[0], geo.look[1], 0]);
      if (q) { this.ask(e.sx, e.sy, q); return; }
      // nothing under the cursor: stand it on the section plane, facing the viewer
      const P = v.world(e.p[0], e.p[1]);
      const lv = this.levelAt(P[2]);
      this.ask(e.sx, e.sy, { p: [P[0], P[1]], levelId: lv.id, offset: P[2] - lv.elevation, rot: Math.atan2(-geo.look[0], geo.look[1]), orient: 'upright' });
      return;
    }
    shell().toast('Place 3D Text in a plan, section or 3D view.', 'warn');
  }
  drawOverlay(g: OverlayGfx, v: TextView) {
    const q = this.hov;
    if (v.kind !== 'plan' || !q || !v.cursor) return;
    const d = [Math.cos(q.rot), Math.sin(q.rot)];
    const L = 40 / v.k;
    // reading direction, and for upright text the face it stands on and the side it faces
    g.line(q.p, G.add(q.p, G.mul(d, L)), { w: 1.4 });
    g.line(G.add(q.p, G.mul(d, L)), G.add(q.p, G.add(G.mul(d, 0.7 * L), G.mul(G.perp(d), L * 0.18))), { w: 1.4 });
    g.circle(q.p, 0, { px: 3 });
    if (q.face) {
      g.line(q.face.a, q.face.b, { w: 2.2 });
      g.line(q.p, G.add(q.p, G.mul(q.face.N, 18 / v.k)), { w: 1, dash: [3, 2] });
    }
  }

  // ---- 3D views
  // the face under the cursor; flat text there reads along the screen's left-to-right
  faceIn3d(sx: number, sy: number, v: TextView) {
    if (!v.cam) return null;
    const m = v.cam.matrixWorld.elements; // columns: right, up, back
    return textPlaneQ(this, null, v, sx, sy) || this.facePlace(v.pick?.(sx, sy), Math.atan2(m[1], m[0]), [-m[8], -m[9], -m[10]]);
  }
  on3dMove(sx: number, sy: number, _e: MouseEvent, v: TextView) { this.hov3 = this.faceIn3d(sx, sy, v); }
  on3dDown(sx: number, sy: number, e: MouseEvent, v: TextView) {
    if (e.button !== 0) return false;
    const q = this.faceIn3d(sx, sy, v);
    if (!q) { this.setPrompt('Click a face of the model: a wall for upright text, a slab or roof for flat text.'); return true; }
    this.ask(sx, sy, q);
    return true;
  }
  draw3d(ctx: CanvasRenderingContext2D, v: TextView) {
    const q = this.hov3;
    if (!q || !v.project) return;
    const A = v.project(q.P), B = v.project([q.P[0] + q.n[0] * 400, q.P[1] + q.n[1] * 400, q.P[2] + q.n[2] * 400]);
    if (Math.abs(A[2]) > 1) return;
    ctx.save();
    ctx.strokeStyle = '#1f6fe5'; ctx.lineWidth = 1.5;
    ctx.strokeRect(A[0] - 4.5, A[1] - 4.5, 9, 9);
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
    ctx.fillStyle = '#1f6fe5';
    ctx.font = '600 11px "Source Sans 3", "Segoe UI", sans-serif';
    ctx.fillText(q.orient === 'flat' ? 'Flat' : 'Upright', A[0] + 8, A[1] - 8);
    ctx.restore();
  }
}
