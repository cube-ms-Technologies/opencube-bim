// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Measure. (The Dimension tool is plugins/annotate-dimensions.)
import * as G from '../core/geom.js';
import { app } from '../ctx.js';
import { Tool } from './tool.js';
import { fmtLen } from '../core/units.js';
import { modelSnap, drawSnap3d } from '../views/modelSnap.js';
import type { OverlayGfx, PointLike, View3dController, ViewController } from './tool.js';
import type { Point2, Point3 } from '../plugin-api/model.js';
import type { PointerInput } from '../plugin-api/tools.js';

/** A snap on the model in a 3D view (src/views/modelSnap.js): its point (mm), what it is ('end', 'mid', 'center', 'edge', 'face', ...) and the element it is on. */
interface ModelSnap { P: Point3; kind: string; id?: string | null }

// Measure between two points (no element is created). In a plan or section the points are on
// the view's plane; in a 3D view they are on the model and snap as in Revit or Navisworks
// (views/modelSnap.js): the nearest corner, the middle of an edge, a centre, a point on an edge,
// or the face under the cursor, with a marker and the name of the snap at the cursor. The
// distance is measured straight, with its X, Y and Z parts.
export class MeasureTool extends Tool {
  /** In a plan or section: the first point, and the measurement once it has two. */
  declare a: Point2 | null;
  declare result: [Point2, Point2] | null;
  /** In a 3D view: the first point, the measurement once it has two, and the snap under the pointer. */
  declare a3: Point3 | null;
  declare r3: [Point3, Point3] | null;
  declare h3: ModelSnap | null;
  /** The pointer the next frame works the snap out for, and that frame's request. */
  declare moveAt: [sx: number, sy: number, view: View3dController];
  declare moveRaf?: number;
  constructor() { super(); this.name = 'measure'; this.label = 'Measure'; this.a = null; this.result = null; this.a3 = null; this.r3 = null; this.h3 = null; }
  snapRef() { return this.a; }
  start() { this.setPrompt('Click the first point to measure from.'); }
  escape() {
    if (!this.a && !this.result && !this.a3 && !this.r3) return false;
    this.a = null; this.result = null; this.a3 = null; this.r3 = null;
    this.setPrompt('Click the first point to measure from.');
    this.redraw();
    return true;
  }

  // ---------------------------------------------------------------- 3D views
  point3d(sx: number, sy: number, v: View3dController): ModelSnap | null { return modelSnap(v, sx, sy) as ModelSnap | null; }
  // the snap under the pointer, worked out once a frame however fast the pointer moves
  on3dMove(sx: number, sy: number, _e: PointerEvent, v: View3dController) {
    if (typeof requestAnimationFrame !== 'function') { this.h3 = this.point3d(sx, sy, v); return; }
    this.moveAt = [sx, sy, v];
    if (this.moveRaf) return;
    this.moveRaf = requestAnimationFrame(() => {
      this.moveRaf = 0;
      const [x, y, view] = this.moveAt;
      if (app.tool !== this) return;
      this.h3 = this.point3d(x, y, view);
      view.schedule?.();
    });
  }
  on3dDown(sx: number, sy: number, _e: PointerEvent, v: View3dController) {
    const q = this.point3d(sx, sy, v);
    if (!q) { this.setPrompt('Click a point on the model to measure from.'); return true; }
    if (!this.a3 || this.r3) { this.a3 = q.P; this.r3 = null; this.setPrompt('Click the second point.'); return true; }
    const r3: [Point3, Point3] = [this.a3, q.P];
    this.r3 = r3;
    const d = r3[1].map((x, i) => x - r3[0][i]);
    this.setPrompt(`Length ${fmtLen(Math.hypot(...d))}  (ΔX ${fmtLen(Math.abs(d[0]))}, ΔY ${fmtLen(Math.abs(d[1]))}, ΔZ ${fmtLen(Math.abs(d[2]))}). Click to measure again.`);
    return true;
  }
  draw3d(ctx: CanvasRenderingContext2D, v: View3dController) {
    const pair = this.r3 || (this.a3 && this.h3 ? [this.a3, this.h3.P] : null);
    ctx.save();
    ctx.setLineDash([]);
    const dot = (S: PointLike, r: number, fill: string) => { ctx.beginPath(); ctx.arc(S[0], S[1], r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.stroke(); };
    if (pair) {
      const A = v.project(pair[0]), B = v.project(pair[1]);
      // a finished measurement also shows its X, Y and Z parts as legs from the first point
      if (this.r3 && Math.abs(A[2]) <= 1 && Math.abs(B[2]) <= 1) {
        const [p, q] = pair;
        const corners = [p, [q[0], p[1], p[2]], [q[0], q[1], p[2]], q];
        const legs: [colour: string, name: string, axis: number][] = [['#d64545', 'X', 0], ['#2f9e44', 'Y', 1], ['#1f6fe5', 'Z', 2]];
        ctx.lineWidth = 1.2;
        ctx.font = '600 11px "Source Sans 3", "Segoe UI", sans-serif';
        for (let i = 0; i < 3; i++) {
          const [col, name, k] = legs[i];
          const len = Math.abs(q[k] - p[k]);
          if (len < 1) continue;
          const S0 = v.project(corners[i]), S1 = v.project(corners[i + 1]);
          if (Math.abs(S0[2]) > 1 || Math.abs(S1[2]) > 1) continue;
          ctx.strokeStyle = col; ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(S0[0], S0[1]); ctx.lineTo(S1[0], S1[1]); ctx.stroke();
          ctx.setLineDash([]);
          const t = `${name} ${fmtLen(len)}`, tw = ctx.measureText(t).width + 8, mx = (S0[0] + S1[0]) / 2, my = (S0[1] + S1[1]) / 2 + 12;
          ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(mx - tw * 0.5, my - 8, tw, 16);
          ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, mx, my);
        }
      }
      if (Math.abs(A[2]) <= 1 && Math.abs(B[2]) <= 1) {
        ctx.strokeStyle = '#1f6fe5'; ctx.lineWidth = 1.6;
        if (!this.r3) ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
        ctx.setLineDash([]);
        dot(A, 3.5, '#1f6fe5'); dot(B, 3.5, '#1f6fe5');
        const txt = fmtLen(Math.hypot(...pair[1].map((x, i) => x - pair[0][i])));
        ctx.font = '600 12px "Source Sans 3", "Segoe UI", sans-serif';
        const w = ctx.measureText(txt).width + 12, M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2 - 14];
        ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.strokeStyle = '#1f6fe5'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(M[0] - w * 0.5, M[1] - 10, w, 20, 5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#0b4fd1'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, M[0], M[1] + 0.5);
      }
    }
    // the point the next click would take: the edge it is on, the snap's marker and its name
    if (this.h3) drawSnap3d(ctx, v, this.h3);
    ctx.restore();
  }
  onDown(e: PointerInput) {
    if (!this.a || this.result) { this.a = e.p; this.result = null; this.setPrompt('Click the second point.'); return; }
    this.result = [this.a, e.p];
    const d = G.dist(this.a, e.p);
    const dx = Math.abs(e.p[0] - this.a[0]), dy = Math.abs(e.p[1] - this.a[1]);
    this.setPrompt(`Length ${fmtLen(d)}  (ΔX ${fmtLen(dx)}, ΔY ${fmtLen(dy)}). Click to measure again.`);
  }
  onMove() { this.redraw(); }
  drawOverlay(g: OverlayGfx, v: ViewController) {
    const pair = this.result || (this.a && v.cursor ? [this.a, v.cursor] : null);
    if (!pair) return;
    g.line(pair[0], pair[1], { w: 1.5 });
    g.tempDim(pair[0], pair[1], fmtLen(G.dist(pair[0], pair[1])), { offset: 16 });
  }
}
