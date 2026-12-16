// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// MEP in plan views. Ducts and cable trays draw double-line (single-line at Low detail); runs
// sized by nominal diameter (pipes, conduits) single-line (double-line at High detail). Runs take
// their system type's colour in every view. Vertical runs show as their section with a rise/drop
// diagonal, open channels (cable trays) their rungs; components draw schematic symbols.
import { isMEP, RUN_CATS, mepDef, sectionOf } from './catalog.js';
import * as G from '../../src/core/geom.js';
import { planSilhouette } from '../../src/geometry/sweep3d.js';
import type { ElementRecord, ViewRecord } from '../../src/plugin-api/declared.js';
import type { Vec2, Vec3 } from '../../src/plugin/geometry.js';
import type { CompGeo, RunGeo } from './regen.js';

/** An item of a plan (src/views/display.js): what it is (t: 'line', 'poly', 'circle', ...) and its fields for that. */
type PlanItem = { t: string; [field: string]: unknown };
/** Adds an item to the plan. */
type Push = (item: PlanItem) => void;
/** Adds a snap point of an element (kind: 'end', 'mid', 'center'). */
type SnapPoint = (p: Vec2, kind: string, id: string) => void;
/** Adds a segment an element snaps to. */
type SnapSeg = (a: Vec2, b: Vec2, id: string) => void;
/** What a plan pass's element is drawn with (src/views/display.js): the view, its range and detail, whether it is a ceiling plan, where items and snaps go, and whether geometry is in the range. */
interface PlanCtx { view: ViewRecord; R: { cut: number; top: number }; detail: string; rcp: boolean; push: Push; pt: SnapPoint; seg: SnapSeg; inRange(g: { z0: number; z1: number }): boolean }

const INK = '#202020';

const xy = (p: Vec3): Vec2 => [p[0], p[1]];

// Plan outlines of a run and its fittings, cached on the run's geometry.
function silhouettes(g: RunGeo) {
  if (!g._plan) {
    g._plan = {
      run: planSilhouette(g.run),
      fittings: g.fittings.map((f) => f.pieces.flatMap((st) => planSilhouette(st))),
    };
  }
  return g._plan;
}

/** Rungs drawn along a cable tray, at most. */
export const MOST_RUNGS = 2000;

export function drawMEPRun(el: ElementRecord, g: RunGeo, push: Push, pt: SnapPoint, seg: SnapSeg, detail: string, opts: { halftone?: boolean } = {}) {
  const id = el.id, cat = el.cat;
  const color = opts.halftone ? '#9aa3ad' : g.color;
  const thin = !!sectionOf(cat).sizes;
  const single = detail === 'coarse' || (thin && detail !== 'fine');
  const A = xy(g.A), B = xy(g.B);
  if (!g.vertical) { pt(A, 'end', id); pt(B, 'end', id); pt(G.mid(A, B), 'mid', id); seg(A, B, id); } else pt(A, 'center', id);
  if (single) {
    if (g.vertical) {
      const r = Math.max(g.w * 0.5, 40);
      push({ id, cat, t: 'circle', c: A, r, stroke: color, w: 'proj', z: 58, pick: 'edge' });
      push({ id, cat, t: 'line', a: G.add(A, [-r * 0.7, -r * 0.7]), b: G.add(A, [r * 0.7, r * 0.7]), stroke: color, w: 'thin', z: 58, pick: 'none' });
    } else push({ id, cat, t: 'line', a: xy(g.P0), b: xy(g.P1), stroke: color, w: thin ? 'heavy' : 'cut', z: 58, pick: 'edge' });
    for (const f of g.fittings) {
      for (const st of f.pieces) {
        if (st.noAxis) continue; // tray walls: the floor carries the line
        const pts = st.map((s) => xy(s.from || s.p)); // branches drawn from the node
        if (G.dist(pts[0], pts[pts.length - 1]) < 1 && pts.length < 3) continue;
        push({ id, cat, t: 'pl', pts, stroke: color, w: thin ? 'heavy' : 'cut', z: 58, pick: 'edge', fitting: f.kind });
      }
    }
    return;
  }
  const sil = silhouettes(g);
  for (const s of sil.run) push({ id, cat, t: 'poly', pts: s.outer, stroke: color, w: 'proj', z: 58, pick: 'area' });
  if (g.vertical && sil.run[0]) {
    // rise/drop: a diagonal across the section
    const bb = G.bbox(sil.run[0].outer);
    push({ id, cat, t: 'line', a: [bb.minX, bb.minY], b: [bb.maxX, bb.maxY], stroke: color, w: 'thin', z: 58, pick: 'none' });
  }
  if (g.shape === 'channel' && !g.vertical) {
    // ladder rungs
    const L = G.dist(xy(g.P0), xy(g.P1));
    const d = G.norm(G.sub(xy(g.P1), xy(g.P0))), n = G.perp(d);
    const step = Math.max(300, (L - 200) / MOST_RUNGS); // (a tray longer than MOST_RUNGS rungs has them further apart)
    for (let s = 150, k = 0; s < L - 50 && k < MOST_RUNGS; s += step, k++) {
      const c = G.add(xy(g.P0), G.mul(d, s));
      push({ id, cat, t: 'line', a: G.add(c, G.mul(n, g.w / 2)), b: G.sub(c, G.mul(n, g.w / 2)), stroke: color, w: 'fine', z: 57, pick: 'none' });
    }
  }
  sil.fittings.forEach((shapes, i) => {
    for (const s of shapes) push({ id, cat, t: 'poly', pts: s.outer, stroke: color, w: 'proj', z: 58, pick: 'area', fitting: g.fittings[i].kind });
  });
}

// Schematic plan symbols for components, in the component's local frame.
export function drawMEPComp(el: ElementRecord, g: CompGeo, push: Push, pt: SnapPoint, opts: { halftone?: boolean; color?: string } = {}) {
  const id = el.id, cat = el.cat;
  const color = opts.halftone ? '#9aa3ad' : opts.color || INK;
  const ax = [Math.cos(g.rot), Math.sin(g.rot)], ay = [-Math.sin(g.rot), Math.cos(g.rot)];
  const at = (x: number, y: number) => G.add(G.add(g.p, G.mul(ax, g.mirrored && !g.family ? -x : x)), G.mul(ay, y)); // (a library fixture's symbol is turned over already)
  const W = g.w / 2, D = g.d / 2;
  const line = (x0: number, y0: number, x1: number, y1: number, w = 'thin') => push({ id, cat, t: 'line', a: at(x0, y0), b: at(x1, y1), stroke: color, w, z: 60, pick: 'none' });
  const rect = (x0: number, y0: number, x1: number, y1: number, w = 'proj', pick = 'none') => push({ id, cat, t: 'poly', pts: [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], stroke: color, w, z: 60, pick });
  const circle = (x: number, y: number, r: number, w = 'proj', pick = 'none') => push({ id, cat, t: 'circle', c: at(x, y), r, stroke: color, w, z: 60, pick });
  pt(g.p, 'center', id);
  if (g.family) { // interior library fixture: its own plan symbol (local frame), picked by its footprint
    push({ id, cat, t: 'poly', pts: g.rect, z: 60, pick: 'area' });
    for (const it of g.family.plan || []) {
      const base = { id, cat, stroke: color, w: it.w || 'thin', dash: it.dash || null, z: 60, pick: 'none' };
      if (it.t === 'line') push({ ...base, t: 'line', a: at(...it.a), b: at(...it.b) });
      else if (it.t === 'pl') push({ ...base, t: 'pl', pts: it.pts.map((q) => at(...q)), closed: it.closed });
      else if (it.t === 'circle') push({ ...base, t: 'circle', c: at(...it.c), r: it.r });
      else if (it.t === 'text') push({ id, cat, t: 'text', p: at(...it.p), text: it.text, size: it.size, align: 'center', base: 'middle', color, rot: G.uprightAngle(g.rot), z: 61, pick: 'none' });
    }
    return;
  }
  switch (g.shape) {
    case 'diffuser':
      rect(-W, -D, W, D, 'proj', 'area'); rect(-W * 0.6, -D * 0.6, W * 0.6, D * 0.6);
      line(-W, -D, W, D); line(-W, D, W, -D);
      break;
    case 'grille':
      rect(-W, -D, W, D, 'proj', 'area');
      for (let i = -2; i <= 2; i++) line(-W * 0.8, (i * D) / 3, W * 0.8, (i * D) / 3, 'fine');
      break;
    case 'ahu': case 'fcu':
      rect(-W, -D, W, D, 'proj', 'area'); line(-W, -D, W, D); line(-W, D, W, -D);
      push({ id, cat, t: 'text', p: g.p, text: g.shape === 'ahu' ? 'AHU' : 'FCU', size: Math.min(g.d * 0.25, 250), align: 'center', base: 'middle', color, z: 61, pick: 'none' });
      break;
    case 'tank': case 'pump': case 'sump': // overhead tank, transfer pump, underground sump (dashed: below the floor)
      push({ id, cat, t: 'poly', pts: [at(-W, -D), at(W, -D), at(W, D), at(-W, D)], stroke: color, w: 'proj', dash: g.shape === 'sump' ? 'hidden' : null, z: 60, pick: 'area' });
      if (g.shape === 'pump') circle(W / 2, 0, Math.min(D * 0.75, W * 0.4));
      else { line(-W, -D, W, D); line(-W, D, W, -D); }
      push({ id, cat, t: 'text', p: g.p, text: { tank: 'OHT', pump: 'P', sump: 'SUMP' }[g.shape], size: Math.min(g.d * 0.25, 250), align: 'center', base: 'middle', color, z: 61, pick: 'none' });
      break;
    case 'heater':
      circle(0, 0, Math.min(W, D), 'proj', 'area');
      push({ id, cat, t: 'text', p: g.p, text: 'WH', size: Math.min(g.d * 0.3, 200), align: 'center', base: 'middle', color, z: 61, pick: 'none' });
      break;
    case 'wc':
      rect(-W, D - 140, W, D, 'proj', 'area'); circle(0, -D * 0.15, Math.min(W, D * 0.6)); rect(-W, -D, W, D, 'fine');
      break;
    case 'basin':
      rect(-W, -D, W, D, 'proj', 'area'); circle(0, -D * 0.1, Math.min(W, D) * 0.65);
      break;
    case 'sink':
      rect(-W, -D, W, D, 'proj', 'area'); rect(-W * 0.85, -D * 0.75, W * 0.1, D * 0.6); circle(-W * 0.38, -D * 0.1, 25);
      break;
    case 'drain':
      rect(-W, -D, W, D, 'proj', 'area'); line(-W, 0, W, 0); line(0, -D, 0, D);
      break;
    case 'sprinkler':
      circle(0, 0, 90, 'proj', 'area'); line(-63, -63, 63, 63); line(-63, 63, 63, -63);
      break;
    case 'troffer': case 'linear':
      rect(-W, -D, W, D, 'proj', 'area'); line(-W, -D, W, D);
      break;
    case 'downlight':
      circle(0, 0, W, 'proj', 'area'); circle(0, 0, W * 0.45, 'thin');
      break;
    case 'socket':
      circle(0, 70, 75, 'proj', 'area'); line(-30, 40, -30, 100); line(30, 40, 30, 100); line(-75, 0, 75, 0, 'proj');
      break;
    case 'switch':
      circle(0, 70, 60, 'proj', 'area');
      push({ id, cat, t: 'text', p: at(0, 70), text: 'S', size: 90, align: 'center', base: 'middle', color, z: 61, pick: 'none' });
      break;
    case 'data':
      push({ id, cat, t: 'poly', pts: [at(-70, 0), at(70, 0), at(0, 120)], stroke: color, w: 'proj', z: 60, pick: 'area' });
      break;
    case 'panel':
      rect(-W, -D, W, D, 'proj', 'area');
      push({ id, cat, t: 'poly', pts: [at(-W, -D), at(W, -D), at(W, D)], stroke: color, w: 'thin', fill: { pat: 'solid', color }, z: 60, pick: 'none' });
      break;
    default:
      rect(-W, -D, W, D, 'proj', 'area');
  }
}

// ---------------------------------------------------------------- the plan pass
// Runs show wherever they fall in the plan cut range (above the cut too, as services plans
// need); ceiling plans show what hangs under the slab above (terminals, lights, sprinklers: the
// classes that say ceiling). One element at a time.
export const planMEP = {
  elements: [{
    test: (el: ElementRecord) => isMEP(el.cat),
    draw({ view, R, detail, rcp, push, pt, seg, inRange }: PlanCtx, el: ElementRecord, g: RunGeo | CompGeo) {
      if (RUN_CATS.has(el.cat)) {
        if (rcp || !inRange(g)) return;
        drawMEPRun(el, g as RunGeo, push, pt, seg, detail, { halftone: !!view.vg?.[el.cat]?.halftone });
      } else {
        if (rcp ? g.z1 < R.cut - 1 || g.z0 > R.top + 1 || !mepDef(el.cat).ceiling : !inRange(g)) return;
        drawMEPComp(el, g as CompGeo, push, pt, { halftone: !!view.vg?.[el.cat]?.halftone });
      }
    },
  }],
};
