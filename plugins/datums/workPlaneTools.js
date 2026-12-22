// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Tools on the working plane (./workPlane.js): Pick Working Plane (a model face, a storey line, or
// in a plan a reference line, grid or wall face); 3D Line, drawn on the plane in any view but kept as
// plan ends a, b on its storey with heights offA, offB above it; and where an object goes in a view
// with a working plane of its own (3D Text and Custom Object forms ask views.workPlane themselves).
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { catLabel, hasEnds,          } from '../../src/plugin/model.js';
import { wallProject } from '../../src/plugin/geometry.js';
import { fmtLen } from '../../src/core/units.js';
import { lineStyleOptions, isLineStyle, DEFAULT_LINE_STYLE } from '../../src/model/lines.js';
import { planeFrame, setWorkPlane, wpFromFace, levelAt, onHorizontalPlane } from './workPlane.js';
import { add3, sub3, mul3, len3, norm3, ontoPlane } from '../../src/core/vec3.js';
import { faceHit, pointOnPlane } from '../../src/views/pick3d.js';
import { shell } from '../../src/plugin/ui.js';
                                                              
                                                                    
                                                                   
                                                            
                                                                  
                                                                                              
                                                          
                                                
                                                             

                                          
                  
                                                                    
                            
   
 

/**
 * A plan, section, elevation or 3D view's controller, as the working plane's tools, commands and
 * drawing use it (src/views/canvasView.js and the views that extend it, src/views/view3d.js): one
 * that picking on the plane takes (src/views/pick3d.js), and a screen point in its coordinates.
 */
                                                     
                                                  
                                        
  

/** A 3D view's controller, as the working plane's tools and drawing use it: its camera, and model points on the screen. */
                                                  

/** A view's controller as the working plane's placing asks it: what kind of view, and the view it shows. */
                                                                    

/** A 3D Line to add: its plan ends on its storey, and the heights of its ends above it where it is not flat on it. */
                                                                                                                                      

const fmt = (v        ) => fmtLen(v, { suffix: true });
const VIEWS = new Set(['plan', 'section', '3d']);

// ---------------------------------------------------------------- Pick Working Plane
export class WorkPlanePickTool extends Tool {
  constructor() {
    super();
    this.name = 'pickWorkPlane';
    this.label = 'Pick Working Plane';
    this.cursor = 'pointer';
  }
  wantsSnap() { return false; }
  start() {
    const v = this.view;
    if (!v || !VIEWS.has(v.kind)) { shell().toast('Open a plan, section, elevation or 3D view: each keeps its own working plane.', 'warn'); this.exit(); return; }
    this.setPrompt(v.kind === 'plan' ? 'Pick a reference line, a grid or the face of a wall: its upright plane becomes the working plane.'
      : v.kind === 'section' ? 'Pick a storey line, or a face of the model, for the working plane.'
        : 'Pick a face of the model: its plane becomes the working plane (a horizontal face gives a storey plane at its height).');
  }
  apply(wp                  , v           ) {
    if (!wp) return;
    setWorkPlane(app.doc, v.id, wp, { show: true });
    shell().toast(`Working Plane: ${planeFrame(app.doc, app.regen, app.doc.view(v.id), undefined, fmt).label}`);
    v.schedule?.(true);
    app.props?.refresh?.();
    this.exit();
  }
  // a plan: reference lines (by their line), grids and wall faces stand up as upright planes
  planPick(e              , v           )                   {
    const doc = app.doc;
    const h = v.hitTest(e.sx, e.sy, { tolPx: 8, filter: (it) => ['refplane', 'grid', 'wall'].includes(it.cat) })[0];
    const el = h && doc.el(h.id), levelId = v.view?.levelId;
    if (!el || !levelId) return null;
    const z = doc.elev(levelId);
    if (el.cat === 'refplane') return { kind: 'refline', id: el.id, levelId };
    if (el.cat === 'grid') {
      if (!hasEnds(el)) return null;
      const d = G.norm(G.sub(el.b, el.a));
      return { kind: 'face', o: [el.a[0], el.a[1], z], n: [d[1], -d[0], 0], levelId, name: `Grid ${el.name || ''}`.trim() };
    }
    const g = app.regen.get          (el.id);
    if (!g || g.arc) { shell().toast('Pick a straight wall.', 'warn'); return null; }
    const side = wallProject(g, e.raw        ).off >= 0 ? 1 : -1;
    const off = side > 0 ? g.leftOff : g.rightOff;
    const p = G.add(g.a, G.mul(g.n, off));
    return { kind: 'face', o: [p[0], p[1], z], n: [g.n[0] * side, g.n[1] * side, 0], elId: el.id, levelId, name: `Wall face${el.mark ? ` ${el.mark}` : ''}` };
  }
  facePick(v           , sx        , sy        ) {
    const f = faceHit(v, sx, sy);
    if (!f) return null;
    // (a face of something the view shows but the project no longer has, until the view is made again, is just a face)
    const el = app.doc.el(f.id);
    return wpFromFace(app.doc, f.P, f.n, el ? `${catLabel(el.cat, false)} face${el.mark ? ` ${el.mark}` : ''}` : undefined, f.id);
  }
  onDown(e              , v           ) {
    if (e.button !== 0) return;
    let wp                   = null;
    if (v.kind === 'plan') wp = this.planPick(e, v);
    else if (v.kind === 'section') {
      const lv = v.hitTest(e.sx, e.sy, { tolPx: 6, filter: (it) => it.cat === 'level' })[0];
      wp = lv ? { kind: 'storey', levelId: lv.id, offset: 0 } : this.facePick(v, e.sx, e.sy);
    }
    if (wp) this.apply(wp, v); else shell().toast('Nothing to take a plane from there.', 'warn');
  }
  on3dDown(sx        , sy        , e            , v        ) {
    if (e.button !== 0) return false;
    const wp = this.facePick(v, sx, sy);
    if (wp) this.apply(wp, v); else shell().toast('Pick a face of the model.', 'warn');
    return true;
  }
}

// ---------------------------------------------------------------- 3D Line on the working plane
/** The 3D line between model points A and B, on the storey `levelId` (or the one under its lower end). */
export function modelLineProps(doc     , A          , B          , levelId                           , lineStyle = DEFAULT_LINE_STYLE) {
  const lid = levelId && doc.level(levelId) ? levelId : levelAt(doc, Math.min(A[2], B[2]))?.id;
  const z = doc.elev(lid);
  const r = (x        ) => Math.round(x * 10) / 10;
  const el                 = { cat: 'modelLine', a: [r(A[0]), r(A[1])], b: [r(B[0]), r(B[1])], levelId: lid, lineStyle };
  const oa = r(A[2] - z), ob = r(B[2] - z);
  if (Math.abs(oa) > 0.05 || Math.abs(ob) > 0.05) { el.offA = oa; el.offB = ob; }
  return el;
}

export class PlaneLineTool extends Tool {
  /** Whether each line starts where the last one ended. */
                         
  /** The point on the plane under the pointer, in the model (x, y, z). */
                           
                              
  /** Says the views show the working plane while it runs. */
                                 
  constructor() {
    super();
    this.name = 'modelLine';
    this.label = '3D Line';
    this.chain = true;
    this.acceptsLength = true;
    this.usesWorkPlane = true;
    this.start0 = null; // the last point, in the model (x, y, z)
    this.cur = null;
  }
  get lineStyle()         {
    const s = app.toolMemory?.modelLineStyle;
    return s && isLineStyle(app.doc, s) ? s : DEFAULT_LINE_STYLE;
  }
  frame(v = this.view) { return planeFrame(app.doc, app.regen, v?.view, undefined, fmt); }
  start() {
    const v = this.view;
    if (!v || !VIEWS.has(v.kind)) { shell().toast('Draw 3D Lines in a plan, section, elevation or 3D view.', 'warn'); this.exit(); return; }
    this.setPrompt(this.firstPrompt());
  }
  firstPrompt() { return `3D Line on the working plane (${this.frame().label}): click the start, then each next point. Esc to finish.`; }
  options() {
    return [
      opt.info(`Working Plane: ${this.frame().label}`),
      opt.button('Set...', () => app.commands.run('workPlane')),
      opt.select('Line Style:', this.lineStyle, lineStyleOptions(app.doc), (s        ) => { if (app.toolMemory) app.toolMemory.modelLineStyle = s; }),
      opt.check('Chain', this.chain, (c         ) => { this.chain = c; }),
    ];
  }
  snapRef()                {
    const v = this.view;
    if (!this.start0 || !v) return null;
    if (v.kind === 'plan') return [this.start0[0], this.start0[1]];
    if (v.kind === 'section') { const g = v.geometry?.(); return g ? [G.dot(G.sub([this.start0[0], this.start0[1]], g.a), g.d), this.start0[2]] : null; }
    return null;
  }
  escape() {
    if (this.start0) { this.start0 = null; this.setPrompt(this.firstPrompt()); this.redraw(); return true; }
    return false;
  }
  // a model point (on the plane) to where the view draws it
  toView(P          , v                )              {
    if (v.kind === 'plan') return [P[0], P[1]];
    const g = v.geometry?.();
    return g ? [G.dot(G.sub([P[0], P[1]], g.a), g.d), P[2]] : null;
  }
  click(P             , v                ) {
    if (!P) { shell().toast('That point is not on the working plane: look at the plane, or Set Working Plane.', 'warn'); return; }
    if (!this.start0) { this.start0 = P; this.setPrompt('Click the next point, or type a length. Esc to finish.'); return; }
    if (len3(sub3(P, this.start0)) < 1) return;
    this.commit(this.start0, P, v);
    this.start0 = this.chain ? P : null;
    if (!this.start0) this.setPrompt(this.firstPrompt());
  }
  commit(A          , B          , v                ) {
    const lid = v.kind === 'plan' ? v.view?.levelId : this.frame(v).levelId;
    return app.doc.run('3D Line', () => app.doc.addEl(modelLineProps(app.doc, A, B, lid, this.lineStyle)).id);
  }
  onDown(e              , v           ) { if (e.button === 0) this.click(pointOnPlane(this.frame(v), v, e)               , v); }
  onMove(e              , v           ) { this.cur = pointOnPlane(this.frame(v), v, e)               ; this.redraw(); }
  onLength(L        ) {
    const v = this.view;
    if (!v || !this.start0 || !this.cur || !(L > 0)) return;
    const d = sub3(this.cur, this.start0);
    if (len3(d) < 1e-6) return;
    const B = add3(this.start0, mul3(norm3(d), L));
    this.commit(this.start0, B, v);
    this.start0 = this.chain ? B : null;
  }
  // 3D: the plane under the pointer, pulled to a model point or line end within 10 px
  snap3d(v        , sx        , sy        ) {
    const F = this.frame(v);
    let P = pointOnPlane(F, v, null, sx, sy)               ;
    let best = 10;
    const cands             = [...(v.snapPts3d?.() || []).map((q) => [q.p[0], q.p[1], q.z])];
    for (const el of app.doc.byCat('modelLine')) { const g = app.regen.get(el.id); if (g?.A) cands.push(g.A, g.B); }
    if (this.start0) cands.push(this.start0);
    for (const Q of cands) {
      const s = v.project(Q);
      if (Math.abs(s[2]) > 1) continue;
      const d = Math.hypot(s[0] - sx, s[1] - sy);
      if (d < best) { best = d; P = ontoPlane(F, Q); }
    }
    return P;
  }
  on3dDown(sx        , sy        , e            , v        ) {
    if (e.button !== 0) return false;
    this.click(this.snap3d(v, sx, sy), v);
    return true;
  }
  on3dMove(sx        , sy        , _e            , v        ) { this.cur = this.snap3d(v, sx, sy); }
  drawOverlay(g            , v                ) {
    if (!this.start0 || !this.cur) return;
    const a = this.toView(this.start0, v), b = this.toView(this.cur, v);
    if (!a || !b) return;
    g.line(a, b, { w: 1.6 });
    const L = len3(sub3(this.cur, this.start0));
    if (L > 1) g.tempDim(a, b, fmtLen(L), { offset: 18 });
  }
  draw3d(ctx                          , v        ) {
    if (!this.cur) return;
    const C = v.project(this.cur);
    if (Math.abs(C[2]) > 1) return;
    ctx.save();
    ctx.strokeStyle = '#1f6fe5'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(C[0] - 6, C[1]); ctx.lineTo(C[0] + 6, C[1]); ctx.moveTo(C[0], C[1] - 6); ctx.lineTo(C[0], C[1] + 6); ctx.stroke();
    if (this.start0) {
      const A = v.project(this.start0);
      if (Math.abs(A[2]) <= 1) {
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(C[0], C[1]); ctx.stroke();
        ctx.fillStyle = '#1f6fe5';
        ctx.font = '600 11px "Source Sans 3", "Segoe UI", sans-serif';
        ctx.fillText(fmtLen(len3(sub3(this.cur, this.start0))), (A[0] + C[0]) / 2 + 6, (A[1] + C[1]) / 2 - 6);
      }
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------- placing on the working plane
/** The storey and offset for an object placed in a view (its level working plane, else the storey itself). */
export function placeOnWorkPlane(v                           , levelId        ) {
  if (!v?.view || !levelId) return { levelId, offset: 0 };
  const F = planeFrame(app.doc, app.regen, v.view, undefined, fmt);
  if (!F.set) return { levelId, offset: 0 };
  return onHorizontalPlane(app.doc, F, levelId) || { levelId, offset: 0 };
}

/** Elevation of a view's own level working plane (null without one): where drawing tools pick points in 3D. */
export function workPlaneZ(v                           ) {
  if (!v?.view) return null;
  const F = planeFrame(app.doc, app.regen, v.view, undefined, fmt);
  return F.set && F.horizontal ? F.o[2] : null;
}

/** The plan point where the working plane's trace is nearest p (for upright planes in plans). */
export function onTrace(F       , p           )       {
  const P = ontoPlane(F, [p[0], p[1], F.o[2]]);
  return [P[0], P[1]];
}
