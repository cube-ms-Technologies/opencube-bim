// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the 3D view draws over the model for the work in hand (src/views/view3d.js calls these): the storey
// grids and the working plane, the selection's outlines and temporary dimensions, and the grips that drag a
// wall's ends, a wall's or a column's top and base. F8 hides them (toggleOverlays).
import { categories } from '../kernel/api.js';
import { app, shell } from '../ctx.js';
import { isDarkCanvas, CANVAS_DARK } from './painter.js';
import { wallFrame } from '../geometry/regen.js';
import { tempDims3d } from '../tools/select.js';
import { topPatch, basePatch } from '../model/ops.js';
import { elementShown } from './display.js';
import { drawSnapGlyph } from './painter.js';
import * as G from '../core/geom.js';
import { fmtLen } from '../core/units.js';
import { lockedMembers } from '../model/groups.js';
import type { WallBase } from '../geometry/regen.js';
import type { Walk } from './walk.js';
import type { Drag, EndGrip, SectionBox, ShapeDrag, ShapeGrip, View3D } from './view3d.js';
import { hasEnds } from '../model/fields.js';
import { viewing } from '../ui/device.js';

// F8 (3D View Overlays) hides the views' own controls for a clear look at the model: navigation
// cube and Home, a walk's bar, map, keys and cross, grips, temporary dimensions, the clipping box
// outline and plugins' markers. Tool feedback stays. Session only, not saved.
// The viewer on phones and tablets shows none of them (src/ui/mobile/viewer.js): it has its own.
let overlays = true;
export const overlaysShown = (): boolean => overlays && !viewing();
/** Take the open 3D views' own controls off them, or put them back where F8 has not hidden them (as the viewer starts and ends). */
export function bareViews(on: boolean): void {
  for (const c of app.ui?.controllers?.values?.() || []) {
    if (c.kind !== '3d') continue;
    c.el.classList.toggle('bare', on || !overlays);
    if (c.walk) { (c.walk as Walk).sig = ''; (c.walk as Walk).aimKey = null; }
    c.schedule();
  }
}
export function toggleOverlays(on = !overlays): boolean {
  overlays = !!on;
  bareViews(viewing());
  app.ui?.toast?.(overlays ? '3D view overlays shown.' : '3D view overlays hidden. F8 shows them again.');
  return overlays;
}

// The clipping box: its edges, and, while it is selected, an arrow on each face that drags it.
export function drawSectionBox(vw: View3D, ctx: CanvasRenderingContext2D, sb: SectionBox): void {
  const corners: number[][] = [];
  for (const x of [sb.min[0], sb.max[0]]) for (const y of [sb.min[1], sb.max[1]]) for (const z of [sb.min[2], sb.max[2]]) corners.push(vw.project([x, y, z]));
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const picked = app.selection.has(`sbox:${vw.id}`);
  ctx.strokeStyle = picked ? '#1f6fe5' : '#5a6b7d';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const [i, j] of edges) { ctx.moveTo(corners[i][0], corners[i][1]); ctx.lineTo(corners[j][0], corners[j][1]); }
  ctx.stroke();
  if (!picked) return;
  for (const gp of vw.sectionBoxGrips()) {
    const L = Math.hypot(gp.dir[0], gp.dir[1]) || 1;
    ctx.save(); ctx.translate(gp.s[0], gp.s[1]); ctx.rotate(Math.atan2(gp.dir[1] / L, gp.dir[0] / L));
    ctx.fillStyle = '#2a7de1'; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(0, -6); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

// Grids: at the storey the view's "Show Grids" names, and on the working plane while drawing
// (lighter), each with its bubbles. The planes they lie on, for drawing and tests.
export function gridPlanes(vw: View3D): { z: number; strong: boolean }[] {
  const doc = app.doc, v = vw.view;
  const out: { z: number; strong: boolean }[] = [];
  if (v?.gridsAt && doc.level(v.gridsAt)) out.push({ z: doc.elev(v.gridsAt), strong: true });
  if (app.tool?.drawsIn3d && !app.tool.onGround && app.ui?.activeView === vw && vw.wpLevel && vw.workZ != null && !out.some((p) => Math.abs(p.z - vw.workZ) < 1)) out.push({ z: vw.workZ, strong: false });
  return out;
}

export function drawGrids(vw: View3D, ctx: CanvasRenderingContext2D): void {
  const planes = gridPlanes(vw), view = vw.view;
  if (!planes.length || !vw.cam || !view) return;
  const grids = app.doc.byCat('grid').filter(hasEnds).filter((gr) => elementShown(view, gr, vw.temp));
  if (!grids.length) return;
  const dark = isDarkCanvas();
  const R = 11;
  ctx.save();
  ctx.font = '11px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const pl of planes) {
    const ink = pl.strong ? (dark ? '#c8d2de' : '#3b4652') : (dark ? 'rgba(170,190,215,0.6)' : 'rgba(70,90,120,0.55)');
    for (const gr of grids) {
      const A = vw.project([gr.a[0], gr.a[1], pl.z]), B = vw.project([gr.b[0], gr.b[1], pl.z]);
      if (Math.abs(A[2]) > 1 || Math.abs(B[2]) > 1) continue; // an end behind the camera
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 4) continue;
      const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      ctx.strokeStyle = ink; ctx.lineWidth = pl.strong ? 1 : 0.8;
      ctx.setLineDash([12, 3, 2, 3]);
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.setLineDash([]);
      for (const [P, s] of [[A, -1], [B, 1]] as [number[], number][]) {
        const c = [P[0] + u[0] * R * s, P[1] + u[1] * R * s];
        ctx.fillStyle = dark ? 'rgba(30,36,44,0.9)' : 'rgba(255,255,255,0.9)';
        ctx.beginPath(); ctx.arc(c[0], c[1], R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = ink;
        ctx.fillText(gr.name || '', c[0], c[1] + 0.5);
      }
    }
  }
  ctx.restore();
}

// A light grid on the working plane around the cursor, and which plane it is.
export function drawWorkPlane(vw: View3D, ctx: CanvasRenderingContext2D): void {
  const c = vw.cursor;
  const lv = vw.wpLevel;
  if (!c || !lv || !vw.cam) return;
  let step = 100;
  for (const s of [100, 500, 1000, 5000, 10000, 50000]) { step = s; if (s * vw.k >= 16) break; }
  const n = 8;
  const c0 = [Math.round(c[0] / step) * step, Math.round(c[1] / step) * step];
  const dark = isDarkCanvas();
  ctx.save();
  ctx.lineWidth = 1;
  for (let ax = 0; ax < 2; ax++) {
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j < n; j++) {
        const f = Math.max(0, 1 - Math.hypot(i, j + 0.5) / (n + 0.5));
        if (f <= 0) continue;
        const a = ax ? [c0[0] + j * step, c0[1] + i * step] : [c0[0] + i * step, c0[1] + j * step];
        const b = ax ? [a[0] + step, a[1]] : [a[0], a[1] + step];
        const A = vw.toScreen(a), B = vw.toScreen(b);
        ctx.strokeStyle = dark ? `rgba(130,170,220,${0.45 * f})` : `rgba(60,100,160,${0.35 * f})`;
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      }
    }
  }
  const dz = vw.workZ - lv.elevation;
  const label = `Working plane: ${lv.name}${Math.abs(dz) > 0.5 ? ` ${dz > 0 ? '+' : '−'} ${fmtLen(Math.abs(dz))}` : ''}`;
  ctx.font = '12px "Segoe UI", Arial, sans-serif';
  const w = ctx.measureText(label).width + 12;
  ctx.fillStyle = dark ? 'rgba(30,36,44,0.85)' : 'rgba(255,255,255,0.85)';
  ctx.fillRect(10, vw.H - 30, w, 20);
  ctx.fillStyle = dark ? '#a9c6ee' : '#2b5c9e';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 16, vw.H - 20);
  ctx.restore();
}

// A selected element with no solid to light up (a recess cut into its slab), or the one under the
// pointer: its outline, as its class gives it (outline3d in categories.register, src/kernel/api.js).
export function drawOutlines(vw: View3D, ctx: CanvasRenderingContext2D): void {
  const view = vw.view;
  if (!view) return;
  const ids = new Set([...app.selection]);
  if (vw.hover) ids.add(vw.hover);
  for (const id of ids) {
    const el = app.doc.el(id);
    const outline = el && categories.get(el.cat)?.outline3d;
    if (!outline || app.scene3d.objs.get(id)?.meshes?.length || !elementShown(view, el, vw.temp)) continue;
    const lines = outline(el, app.regen.get(id)) || [];
    ctx.save();
    ctx.strokeStyle = app.selection.has(id) ? '#1f6fe5' : 'rgba(31,111,229,0.6)';
    ctx.lineWidth = app.selection.has(id) ? 2 : 1.5;
    for (const l of lines) {
      const S: number[][] = l.pts.map((p: number[]) => vw.project(p));
      if (S.some((s) => s[2] < -1 || s[2] > 1)) continue;
      ctx.beginPath();
      S.forEach((s, i) => { if (i) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); });
      if (l.closed) ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------- temporary dimensions
// The selected element's temporary dimensions (see tempDims3d): click a value to type a new
// one and the element moves, or changes height, to suit.
export function drawSelectionDims(vw: View3D, ctx: CanvasRenderingContext2D): void {
  if (app.tool?.name !== 'select' || app.selection.size !== 1 || !vw.cam || lockedMembers([...app.selection]).length) return;
  const id = [...app.selection][0];
  for (const td of tempDims3d(id, vw)) {
    const A = vw.project(td.a), B = vw.project(td.b);
    if ([A, B].some((s) => s[2] < -1 || s[2] > 1) || Math.hypot(B[0] - A[0], B[1] - A[1]) < 6) continue;
    const rect = screenDim(ctx, A, B, `${td.label || ''}${fmtLen(td.value)}`, { away: td.away && vw.project(td.away), offset: td.offset ?? 16 });
    vw.hot.push({
      rect, cursor: 'text', dim: td,
      onClick: (ev) => shell().inlineEdit(ev.sx, ev.sy, fmtLen(td.value), (val: number) => {
        if (!Number.isFinite(val) || val < 0) return;
        app.doc.run('Edit Dimension', () => td.apply(val));
      }, { length: true }),
    });
  }
}

// ---------------------------------------------------------------- wall ends and drag-move
// Grips at the ends of a selected straight or curved wall, on its base.
export function endGrips(vw: View3D): EndGrip[] {
  if (!overlaysShown() || !vw.cam || app.tool?.name !== 'select' || app.selection.size !== 1 || lockedMembers([...app.selection]).length) return [];
  const id = [...app.selection][0];
  const el = app.doc.el(id);
  if (!el || el.pinned || el.cat !== 'wall') return [];
  const g = app.regen.get(id);
  if (!g) return [];
  return (['a', 'b'] as const).flatMap((k) => {
    const q = el[k];
    if (!q) return [];
    const s = vw.project([q[0], q[1], g.z0]);
    return [{ k, id, el, g, s: [s[0], s[1]], hover: vw.gripHover === `end-${k}` }];
  });
}

export function drawEndDrag(vw: View3D, ctx: CanvasRenderingContext2D, d: Extract<Drag, { mode: 'end' }>): void {
  const p = d.p || d.ep.el[d.ep.k];
  const other = d.ep.el[d.ep.k === 'a' ? 'b' : 'a'];
  if (!p || !other) return;
  const g = d.ep.g;
  ctx.save();
  ctx.strokeStyle = '#1f6fe5';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  for (const z of [g.z0, g.z1]) {
    const a = vw.project([other[0], other[1], z]), b = vw.project([p[0], p[1], z]);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  const b0 = vw.project([p[0], p[1], g.z0]), b1 = vw.project([p[0], p[1], g.z1]);
  ctx.beginPath(); ctx.moveTo(b0[0], b0[1]); ctx.lineTo(b1[0], b1[1]); ctx.stroke();
  ctx.setLineDash([]);
  drawDot(ctx, [b0[0], b0[1]], true);
  const L = G.dist(other, p);
  ctx.font = '12px "Segoe UI", Arial, sans-serif';
  const txt = fmtLen(L);
  const w = ctx.measureText(txt).width + 10;
  ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fillRect(b0[0] + 10, b0[1] + 4, w, 18);
  ctx.strokeStyle = '#1f6fe5'; ctx.lineWidth = 1; ctx.strokeRect(b0[0] + 10, b0[1] + 4, w, 18);
  ctx.fillStyle = '#0b4fd1'; ctx.fillText(txt, b0[0] + 15, b0[1] + 17);
  if (vw.snapInfo?.kind && vw.snapInfo.kind !== 'near') { ctx.setTransform(1, 0, 0, 1, 0, 0); drawSnapGlyph(ctx, vw.snapInfo.kind, vw.xf(vw.snapInfo.p), vw.dpr); }
  ctx.restore();
}

// ---------------------------------------------------------------- shape handles
// Arrows at the middle of a selected wall's (or column's) top and bottom, dragged to change
// its height. Storey elevations snap.
export function shapeGrips(vw: View3D): ShapeGrip[] {
  if (!overlaysShown() || !vw.cam || app.tool?.name !== 'select' || app.selection.size !== 1 || lockedMembers([...app.selection]).length) return [];
  const id = [...app.selection][0];
  const el = app.doc.el(id);
  if (!el || el.pinned || !['wall', 'column', 'acolumn'].includes(el.cat)) return [];
  const g = app.regen.get(id);
  if (!g || g.curtain) return [];
  const p = el.cat === 'wall' ? wallFrame(g as WallBase, g.L / 2).p : g.p;
  const out: ShapeGrip[] = [];
  const mk = (kind: 'top' | 'base', z: number, sign: number) => {
    const s = vw.project([p[0], p[1], z]);
    const s2 = vw.project([p[0], p[1], z + 1000]);
    const dir = [s2[0] - s[0], s2[1] - s[1]]; // screen px per metre up
    const len = Math.hypot(dir[0], dir[1]);
    if (len < 4) return; // looking straight down: height can't be dragged here
    const u = [(sign * dir[0]) / len, (sign * dir[1]) / len];
    out.push({ kind, id, el, g, p, z, s, dir, u, tip: [s[0] + u[0] * 14, s[1] + u[1] * 14], hover: vw.gripHover === kind });
  };
  if (!(el.cat === 'wall' && (el.profile || el.attachTop))) mk('top', g.z1, 1);
  mk('base', g.z0, -1);
  return out;
}

export function shapeGripAt(vw: View3D, sx: number, sy: number): ShapeGrip | null {
  return shapeGrips(vw).find((gp) => Math.hypot(gp.tip[0] - sx, gp.tip[1] - sy) < 12) || null;
}

// Elevation under the cursor for a shape-handle drag, snapped to levels within 8 px.
export function shapeDragZ(_vw: View3D, d: ShapeDrag, sx: number, sy: number): number {
  const gp = d.gp;
  const L2 = gp.dir[0] ** 2 + gp.dir[1] ** 2;
  let z = gp.z + (((sx - d.x) * gp.dir[0] + (sy - d.y) * gp.dir[1]) / L2) * 1000;
  const pxPerMm = Math.sqrt(L2) / 1000;
  let best = 8 / pxPerMm;
  d.snapLevel = null;
  for (const l of app.doc.levels()) if (Math.abs(l.elevation - z) < best) { best = Math.abs(l.elevation - z); d.snapLevel = l; }
  if (d.snapLevel) z = d.snapLevel.elevation;
  else z = Math.round(z / 10) * 10;
  return z;
}

export function drawShapeDrag(vw: View3D, ctx: CanvasRenderingContext2D, d: ShapeDrag): void {
  const gp = d.gp;
  const z = d.z ?? gp.z;
  // the edge at its new height
  const pts: number[][] = [];
  if (gp.el.cat === 'wall') {
    const n = gp.g.arc ? 24 : 1;
    for (let i = 0; i <= n; i++) { const q = wallFrame(gp.g as WallBase, (gp.g.L * i) / n).p; pts.push(vw.project([q[0], q[1], z])); }
  } else {
    for (const q of [...gp.g.outer, gp.g.outer[0]]) pts.push(vw.project([q[0], q[1], z]));
  }
  ctx.save();
  ctx.strokeStyle = '#1f6fe5';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  pts.forEach((q, i) => { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
  ctx.stroke();
  ctx.setLineDash([]);
  const s = vw.project([gp.p[0], gp.p[1], z]);
  drawArrow(ctx, [s[0] + gp.u[0] * 14, s[1] + gp.u[1] * 14], gp.u, true);
  const el = gp.el;
  const doc = app.doc;
  let label: string;
  if (gp.kind === 'top' && el.topLevel) { const off = z - doc.elev(el.topLevel); label = `Top: ${doc.level(el.topLevel)?.name} ${off >= 0 ? '+' : '−'} ${fmtLen(Math.abs(off))}`; }
  else if (gp.kind === 'top') label = `Height: ${fmtLen(z - gp.g.z0)}`;
  else { const off = z - doc.elev(el.baseLevel); label = `Base: ${doc.level(el.baseLevel)?.name} ${off >= 0 ? '+' : '−'} ${fmtLen(Math.abs(off))}`; }
  if (d.snapLevel) label += `  (at ${d.snapLevel.name})`;
  ctx.font = '12px "Segoe UI", Arial, sans-serif';
  const w = ctx.measureText(label).width + 10;
  const lx = s[0] + 22, ly = s[1] - 10;
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.strokeStyle = '#1f6fe5';
  ctx.lineWidth = 1;
  ctx.fillRect(lx, ly, w, 18);
  ctx.strokeRect(lx, ly, w, 18);
  ctx.fillStyle = '#0b4fd1';
  ctx.fillText(label, lx + 5, ly + 13);
  ctx.restore();
}

export function commitShapeDrag(_vw: View3D, d: ShapeDrag): void {
  const gp = d.gp;
  const z = d.z;
  if (z == null || Math.abs(z - gp.z) < 1) return;
  const el = app.doc.el(gp.id);
  if (!el) return;
  if (gp.kind === 'top' && z < gp.g.z0 + 50) { shell().toast('The top must stay above the base.', 'warn'); return; }
  if (gp.kind === 'base' && z > gp.g.z1 - 50) { shell().toast('The base must stay below the top.', 'warn'); return; }
  app.doc.run(gp.kind === 'top' ? 'Drag Top' : 'Drag Base', () => app.doc.setEl(gp.id, gp.kind === 'top' ? topPatch(el, z) : basePatch(el, z, gp.g as { z1: number })));
}

// Shape handle: a blue arrow at `p` pointing along unit vector `u` (screen px).
export function drawArrow(ctx: CanvasRenderingContext2D, p: number[], u: number[], hot: boolean): void {
  const n = [-u[1], u[0]];
  const tip = [p[0] + u[0] * 8, p[1] + u[1] * 8];
  const back = [p[0] - u[0] * 6, p[1] - u[1] * 6];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(tip[0], tip[1]);
  ctx.lineTo(back[0] + n[0] * 7, back[1] + n[1] * 7);
  ctx.lineTo(back[0] - n[0] * 7, back[1] - n[1] * 7);
  ctx.closePath();
  ctx.fillStyle = hot ? '#0b4fd1' : '#2a7de1';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// A temporary dimension between screen points A and B (CSS px), drawn clear of the screen point
// `away`, offset px out from the measured points. Returns the value's hit rectangle.
export function screenDim(ctx: CanvasRenderingContext2D, A: number[], B: number[], label: string, { away = null, offset = 16 }: { away?: number[] | null; offset?: number } = {}): number[] {
  const dark = isDarkCanvas();
  const color = dark ? '#5aa0ff' : '#1f6fe5';
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const d = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
  let n = [-d[1], d[0]];
  const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  if (away && n[0] * (M[0] - away[0]) + n[1] * (M[1] - away[1]) < 0) n = [-n[0], -n[1]];
  const A2 = [A[0] + n[0] * offset, A[1] + n[1] * offset], B2 = [B[0] + n[0] * offset, B[1] + n[1] * offset];
  const tick = [(d[0] + n[0]) * 3, (d[1] + n[1]) * 3];
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.setLineDash([]);
  ctx.beginPath();
  if (offset) for (const [P, Q] of [[A, A2], [B, B2]]) { ctx.moveTo(P[0], P[1]); ctx.lineTo(Q[0] + n[0] * 4, Q[1] + n[1] * 4); }
  ctx.moveTo(A2[0], A2[1]); ctx.lineTo(B2[0], B2[1]);
  for (const P of [A2, B2]) { ctx.moveTo(P[0] - tick[0], P[1] - tick[1]); ctx.lineTo(P[0] + tick[0], P[1] + tick[1]); }
  ctx.stroke();
  // the value, upright along the line and just outside it
  let ang = Math.atan2(d[1], d[0]);
  if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
  ctx.font = '12px "Segoe UI", Arial, sans-serif';
  const w = ctx.measureText(label).width;
  const C = [(A2[0] + B2[0]) / 2 + n[0] * 10, (A2[1] + B2[1]) / 2 + n[1] * 10];
  ctx.translate(C[0], C[1]); ctx.rotate(ang);
  ctx.fillStyle = dark ? CANVAS_DARK.overlayBg : 'rgba(255,255,255,0.92)';
  ctx.fillRect(-w / 2 - 3, -8, w + 6, 16);
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0.5);
  ctx.restore();
  const c = Math.abs(Math.cos(ang)), s = Math.abs(Math.sin(ang));
  const hw = c * (w / 2 + 4) + s * 9, hh = s * (w / 2 + 4) + c * 9;
  return [C[0] - hw, C[1] - hh, C[0] + hw, C[1] + hh];
}

export function drawDot(ctx: CanvasRenderingContext2D, p: number[], hot: boolean): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(p[0], p[1], hot ? 6 : 5, 0, Math.PI * 2);
  ctx.fillStyle = hot ? '#0b4fd1' : '#2a7de1';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
