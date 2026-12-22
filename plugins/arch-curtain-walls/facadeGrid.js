// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Edit Facade Grid: the facade's grid lines, segments, panels and profile bars, edited in an
// elevation or section that sees the facade side-on, in 3D, or (vertical lines only) in plan.
// Every click is its own undoable change; Esc goes back to Select Lines, then ends the tool.
import * as THREE from 'three';
import * as G from '../../src/core/geom.js';
import { app, actions } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { fmtLen } from '../../src/core/units.js';
import { wallFrame, arcParam, wallProject } from '../../src/geometry/regen.js';
import { panelAt, PANEL_KINDS } from './facade.js';
import * as FE from './facadeEdit.js';
import { profilesOf, ensureEnvelopeKit } from '../profiles/profiles.js';
import { shell } from '../../src/plugin/ui.js';
                                                   
                                                                   
                                                                                          
                                                                            
                                                        
                                                                                        

/** How a view shows a facade (facadeViewMap): S, a point (u, z) to screen px (in plan, u alone); W, screen px back to (u, z) (in plan, with how far from the facade), or null. */
                                                                                                                                        
// A view's controller as the grid editor reads it (src/tools/tool.js), with a 3D view's camera and size, and a point of the screen
// in the view's coordinates.
                                           
               
            
            
                                            
 
// A grid line under the pointer (hitLine): the line, its segment there, and how far it is (px).
                                                             

const AMBER = '#e0731c';
const BLUE = '#1f6fe5';
const GREY = '#8794a2';
const HIT = 8; // px

export const GRID_MODES                                                = [
  ['select', 'Select Lines', 'select'], ['addV', 'Vertical Line', 'gridlinev'], ['addH', 'Horizontal Line', 'gridlineh'],
  ['segments', 'Segments On/Off', 'segments'], ['panels', 'Panels', 'facadepanel'], ['bars', 'Profile Bars', 'profilebar'],
];
const PROMPTS                             = {
  select: 'Facade Grid: click a grid line to select it, drag it to move it, Delete removes it. Tool Options set its position and profile bar.',
  addV: 'Vertical Line: click where the line goes on the facade (it snaps to round distances and to other lines).',
  addH: 'Horizontal Line: click where the line goes on the facade (it snaps to storeys, round heights and other lines).',
  segments: 'Segments On/Off: click a piece of a grid line between two crossings to take it out (the panels either side join), or a dashed one to put it back.',
  panels: 'Panels: click a facade panel to make it glass, solid or empty.',
  bars: 'Profile Bars: click a grid line to switch its profile bar off, or back on.',
};

// ---------------------------------------------------------------- facade plane <-> screen
function rayToFacade(v          , g       , sx        , sy        )                  {
  const cam = v.cam; // (a view with a camera: facadeViewMap)
  if (!cam) return null;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((sx / v.W) * 2 - 1, -(sy / v.H) * 2 + 1), cam);
  const o = ray.ray.origin.clone().multiplyScalar(1000), d = ray.ray.direction;
  if (g.arc) {
    const A = g.arc;
    const ox = o.x - A.c[0], oy = o.y - A.c[1];
    const a = d.x * d.x + d.y * d.y;
    if (a < 1e-9) return null;
    const b = 2 * (ox * d.x + oy * d.y), c = ox * ox + oy * oy - A.rc * A.rc;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const meets = [(-b - Math.sqrt(disc)) / (2 * a), (-b + Math.sqrt(disc)) / (2 * a)].map((t) => {
      const ang = arcParam(A, [o.x + d.x * t, o.y + d.y * t]);
      return { score: (ang >= -0.2 && ang <= Math.abs(A.sweep) + 0.2 ? 0 : 1e12) + t, u: ang * A.rc, z: o.z + d.z * t };
    });
    const best = meets.reduce((p, q) => (q.score < p.score ? q : p)); // (the first of the best)
    return [best.u, best.z];
  }
  const c0 = wallFrame(g, 0).p;
  const den = d.x * g.n[0] + d.y * g.n[1];
  if (Math.abs(den) < 1e-6) return null;
  const t = ((c0[0] - o.x) * g.n[0] + (c0[1] - o.y) * g.n[1]) / den;
  return [G.dot(G.sub([o.x + d.x * t, o.y + d.y * t], c0), g.d), o.z + d.z * t];
}

/** How a view shows the facade: { kind, S([u, z]) -> screen px, W(sx, sy) -> [u, z] } or null. */
export function facadeViewMap(v                             , g       )                       {
  if (v?.kind === '3d') {
    const project = v.project;
    if (!v.cam || !project) return null;
    return {
      kind: '3d',
      S: ([u, z]) => { const p = wallFrame(g, u).p; const s = project([p[0], p[1], z]); return [s[0], s[1]]; },
      W: (sx, sy) => rayToFacade(v, g, sx, sy),
    };
  }
  if (v?.kind === 'section' && !g.arc) {
    const geo = v.geometry?.();
    if (!geo) return null;
    const k = G.dot(g.d, geo.d);
    if (Math.abs(k) < 0.25) return null;
    const U0 = G.dot(G.sub(wallFrame(g, 0).p, geo.a), geo.d);
    return { kind: 'section', S: ([u, z]) => v.toScreen([U0 + u * k, z]), W: (sx, sy) => { const m = v.toModel(sx, sy); return [(m[0] - U0) / k, m[1]]; } };
  }
  if (v?.kind === 'plan') {
    // seen from above: only the vertical lines, along the facade
    return {
      kind: 'plan',
      S: ([u]) => v.toScreen(wallFrame(g, u).p),
      W: (sx, sy) => { const pr = wallProject(g, v.toModel(sx, sy)); return [pr.u, (g.z0 + g.z1) / 2, pr.dist]; },
    };
  }
  return null;
}

// Start editing the selected facade's grid (mode: one of GRID_MODES), in a view that can show it.
export async function startFacadeGrid(mode         = 'select') {
  const id = [...app.selection].find((x) => FE.isFacade(app.doc, app.doc.el(x))) || (app.tool                              )?.wallId;
  if (!id) { shell().toast('Select a glazed facade first.', 'warn'); return; }
  ensureEnvelopeKit(app.doc);
  const g                    = app.regen.get(id);
  if (!g?.facade) { shell().toast('The facade has no grid to edit.', 'warn'); return; }
  const v = shell().activeView                   ;
  if (!facadeViewMap(v, g)) {
    const open3d = [...shell().controllers.values()].find((c) => c.kind === '3d');
    if (open3d) shell().activateView(open3d.id);
    else { const v3 = [...app.doc.c.views.values()].find((x) => x.kind === '3d'); if (v3) shell().openView(v3.id); else await app.commands.run('view3d'); }
    shell().toast('This view does not see the facade side-on, so its grid opens in 3D.', 'info');
  }
  if (app.tool instanceof FacadeGridTool && app.tool.wallId === id) { app.tool.setMode(mode); return; }
  shell().setTool(new FacadeGridTool(id, mode));
}

export function resetFacadeGrid() {
  const ids = [...app.selection].filter((x) => { const e = app.doc.el(x); return FE.isFacade(app.doc, e) && !!e.facade; });
  const id = app.tool instanceof FacadeGridTool ? app.tool.wallId : null;
  const list = ids.length ? ids : id && app.doc.el(id)?.facade ? [id] : [];
  if (!list.length) { shell().toast('The selected facades follow their type\'s grid already.', 'info'); return; }
  // (the action facade.resetGrid: ./actions.js)
  actions.run('facade.resetGrid', { walls: list }).then(() => shell().toast('The grid follows the type\'s layout again.'));
}

// ---------------------------------------------------------------- the tool
export class FacadeGridTool extends Tool {
  /** The facade's point (u, z) under the pointer, or null. */
                                   
  /** The line being dragged: where the drag started (u, z and screen px), where the line goes, and whether it moved. */
                                                                                                     
  /** The grid line under the pointer. */
                                
                        
  /** The mapping the pointer last moved in. */
                              
  /** One of GRID_MODES. */
                       
                       
  /** What a click on a panel makes it: 'cycle' (the next kind), or a kind. */
                            
  /** The selected line: its direction and key. */
                                                    
                         
  constructor(wallId        , mode         = 'select') {
    super();
    this.name = 'facadeGrid';
    this.label = 'Edit Facade Grid';
    this.wallId = wallId;
    this.mode = GRID_MODES.some((m) => m[0] === mode) ? mode : 'select';
    this.sel = null; // { dir, key }
    this.hover = null;
    this.pointer = null;
    this.panelKind = 'cycle';
  }

  get isSketch() { return true; }
  wantsSnap() { return false; }
  get g()                         { return app.regen.get(this.wallId) ?? undefined; }
  get F()                      { return this.g?.facade || null; }

  start() {
    if (!this.F) { this.exit(); return; }
    shell().setSelection([this.wallId]);
    this.setPrompt(PROMPTS[this.mode]);
  }
  finish() { this.views(); }
  views() { for (const c of shell().controllers.values()) c.schedule?.(true); }

  setMode(m        ) {
    this.mode = m;
    this.drag = null;
    if (m !== 'select') this.sel = null;
    this.setPrompt(PROMPTS[m]);
    shell().refreshOptions?.();
    shell().refreshRibbon?.();
    this.views();
  }

  escape() {
    if (this.drag) { this.drag = null; this.views(); return true; }
    if (this.mode !== 'select') { this.setMode('select'); return true; }
    if (this.sel) { this.sel = null; shell().refreshOptions?.(); this.views(); return true; }
    return false;
  }

  // ---------------------------------------------------------------- ribbon and options
  contextTab()             {
    const m = (id        ) => {
      const d = GRID_MODES.find((x) => x[0] === id) ?? [id, id, ''];
      return { label: d[1], icon: d[2], on: this.mode === id, run: () => this.setMode(id) };
    };
    return {
      title: 'Selected: Glazed Facades > Edit Facade Grid',
      panels: [
        { title: 'Mode', items: [{ big: true, label: 'Done', icon: 'finish', run: () => this.done() }] },
        { title: 'Grid Lines', items: [{ ...m('select'), big: true }, [m('addV'), m('addH')]] },
        { title: 'Edit', items: [{ ...m('segments'), big: true }, [m('panels'), m('bars'), { label: 'Reset Facade Grid', icon: 'facadereset', run: () => resetFacadeGrid() }]] },
      ],
    };
  }

  options() {
    const out               = [opt.select('Mode:', this.mode, GRID_MODES.map(([k, l]) => [k, l]), (v        ) => this.setMode(v))];
    const F = this.F, sel = this.sel;
    const line = sel && F?.lines[sel.dir].find((l) => l.key === sel.key);
    if (this.mode === 'select' && line) {
      const isV = line.dir === 'v';
      out.push(opt.len(isV ? 'Along facade:' : 'Height above base:', line.at, (x        ) => this.moveTo(line, x)));
      const bars                                   = [['', 'Type\'s'], ['none', 'None'], ['on', 'Type\'s or Rectangle'], ...profilesOf(app.doc, 'bar').map((t         )                   => [t.id, t.name])];
      out.push(opt.select('Profile Bar:', line.bar || '', bars, (v        ) => {
        const nid = this.act('Profile Bar', () => FE.setLineBar(app.doc, app.regen, this.wallId, line.dir, line.key, v || undefined), true);
        if (nid) { this.sel = { dir: line.dir, key: nid }; shell().refreshOptions?.(); }
      }));
      out.push(opt.button('Remove Line', () => this.removeSel()));
    } else if (this.mode === 'panels') {
      out.push(opt.select('Click makes:', this.panelKind, [['cycle', 'Next (Glass, Solid, Empty)'], ...PANEL_KINDS], (v        ) => { this.panelKind = v; }));
    }
    if (F) out.push(opt.info(`${F.lines.v.length} vertical, ${F.lines.h.length} horizontal lines; ${F.counts.glass} glass, ${F.counts.solid} solid, ${F.counts.empty} empty panels`));
    out.push(opt.sep());
    out.push(opt.button('✓ Done', () => this.done(), { cls: 'ob-ok' }));
    return out;
  }

  done() { const id = this.wallId; shell().setTool(null); shell().setSelection([id]); }

  // One undoable change; errors (a line outside the facade, ...) come up as a message.
  act   (name        , fn         , keepSel = false)                {
    let r               ;
    try { app.doc.run(name, () => { r = fn(); }); } catch (err) { shell().toast((err         ).message, 'warn'); return undefined; }
    const sel = this.sel;
    if (!keepSel && sel && !(this.F?.lines[sel.dir] || []).some((l) => l.key === sel.key)) this.sel = null;
    shell().refreshOptions?.();
    this.views();
    return r;
  }

  moveTo(line          , at        ) {
    if (!Number.isFinite(at)) return;
    const nid = this.act('Move Grid Line', () => FE.moveGridLine(app.doc, app.regen, this.wallId, line.dir, line.key, at), true);
    if (nid) this.sel = { dir: line.dir, key: nid };
    shell().refreshOptions?.();
  }

  removeSel() {
    if (!this.sel) return;
    const { dir, key } = this.sel;
    this.sel = null;
    this.act('Remove Grid Line', () => FE.removeGridLine(app.doc, app.regen, this.wallId, dir, key));
  }

  onKey(ev               ) {
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.sel) { ev.preventDefault(); this.removeSel(); return true; }
    return false;
  }

  map(v                             ) { const g = this.g; return g ? facadeViewMap(v, g) : null; }

  // ---------------------------------------------------------------- hit testing (screen px)
  segPts(M               , line          , s         ) {
    const g = this.g;
    const a = line.dir === 'v' ? [line.abs, s.a] : [s.a, line.abs];
    const b = line.dir === 'v' ? [line.abs, s.b] : [s.b, line.abs];
    const n = g?.arc && line.dir === 'h' ? Math.min(G.MOST_STEPS, Math.max(1, Math.ceil((s.b - s.a) / 300))) : 1;
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(M.S(G.lerp(a, b, i / n)));
    return pts;
  }

  hitLine(sx        , sy        , M               )                 {
    const F = this.F;
    if (!F) return null;
    if (M.kind === 'plan') {
      let best                 = null;
      for (const l of F.lines.v) { const d = G.dist(M.S([l.abs]), [sx, sy]); if (d <= HIT && (!best || d < best.d)) best = { line: l, seg: l.segs[0], d }; }
      return best;
    }
    let best                 = null;
    for (const dir of ['v', 'h']         ) {
      for (const l of F.lines[dir]) {
        for (const s of l.segs) {
          const pts = this.segPts(M, l, s);
          for (let k = 1; k < pts.length; k++) {
            const pr = G.closestOnSeg([sx, sy], pts[k - 1], pts[k]);
            if (pr.d <= HIT && (!best || pr.d < best.d)) best = { line: l, seg: s, d: pr.d };
          }
        }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- snapping (u, z)
  snapAt(p          , dir         , M               )         {
    const F = this.F, g = this.g;
    if (!F || !g) return dir === 'v' ? p[0] : p[1]; // (the facade gone: no snapping)
    const s0 = M.S(p);
    const s1 = M.S(dir === 'v' ? [p[0] + 100, p[1]] : [p[0], p[1] + 100]);
    const k = Math.max(G.dist(s0, s1) / 100, 1e-6); // px per mm along the snapped axis
    const x = dir === 'v' ? p[0] : p[1];
    const refs = dir === 'v'
      ? [0, g.L, ...F.lines.v.map((l) => l.abs)]
      : [F.base, ...app.doc.levels().map((l          ) => l.elevation), ...F.lines.h.map((l) => l.abs), ...F.shapes.flatMap((s) => s.outer.map((q) => q[1]))];
    let best                                  = null;
    for (const r of refs) { const d = Math.abs(r - x) * k; if (d < HIT && (!best || d < best.d)) best = { d, x: r }; }
    if (best) return best.x;
    // round distances from the start (vertical lines) or the base (horizontal ones), to suit the zoom
    const step = [1, 5, 10, 50, 100, 500, 1000].find((s) => s * k >= 6) || 1000;
    const o = dir === 'v' ? 0 : F.base;
    return o + Math.round((x - o) / step) * step;
  }

  // ---------------------------------------------------------------- input
  down(sx        , sy        , _e         , M               ) {
    const F = this.F;
    if (!F) return;
    const raw = M.W(sx, sy);
    if (this.mode === 'addV' || this.mode === 'addH') {
      if (!raw) return;
      const dir = this.mode === 'addV' ? 'v' : 'h';
      if (dir === 'h' && M.kind === 'plan') { shell().toast('Add horizontal lines in an elevation, a section or 3D.', 'warn'); return; }
      const x = this.snapAt(raw, dir, M);
      const id = this.act(dir === 'v' ? 'Add Vertical Grid Line' : 'Add Horizontal Grid Line', () => FE.addGridLine(app.doc, app.regen, this.wallId, dir, dir === 'v' ? x : x - F.base));
      if (id) shell().setPrompt(`${PROMPTS[this.mode]} Added at ${fmtLen(dir === 'v' ? x : x - F.base)}.`);
      return;
    }
    if (this.mode === 'panels') {
      if (!raw || M.kind === 'plan') return;
      const p = panelAt(F, raw[0], raw[1]);
      if (!p) return;
      this.act('Facade Panel', () => (this.panelKind === 'cycle' ? FE.cyclePanel(app.doc, app.regen, this.wallId, raw[0], raw[1]) : FE.setPanelKind(app.doc, app.regen, this.wallId, raw[0], raw[1], this.panelKind)));
      return;
    }
    const hit = this.hitLine(sx, sy, M);
    if (this.mode === 'segments') {
      if (!hit || M.kind === 'plan') return;
      const on = this.act('Segment On/Off', () => FE.toggleSegment(app.doc, app.regen, this.wallId, hit.line.dir, hit.line.key, hit.seg.mid));
      if (on !== undefined) shell().setPrompt(on ? 'Segment put back: the panels either side are split again.' : 'Segment taken out: the panels either side are one now.');
      return;
    }
    if (this.mode === 'bars') {
      if (!hit) return;
      const on = this.act('Profile Bar', () => FE.toggleLineBar(app.doc, app.regen, this.wallId, hit.line.dir, hit.line.key));
      if (on !== undefined) shell().setPrompt(on ? 'The line has a profile bar again.' : 'The line has no profile bar now.');
      return;
    }
    // select: pick a line, and drag it
    if (!hit) { this.sel = null; shell().refreshOptions?.(); this.views(); return; }
    this.sel = { dir: hit.line.dir, key: hit.line.key };
    this.drag = raw ? { line: hit.line, start: raw, s0: [sx, sy], to: hit.line.abs, moved: false } : null;
    shell().refreshOptions?.();
    this.views();
  }

  move(sx        , sy        , M               ) {
    const raw = M.W(sx, sy);
    this.pointer = raw;
    this.map0 = M;
    const D = this.drag;
    if (D && raw) {
      if (!D.moved && G.dist(D.s0, [sx, sy]) < 3) return;
      D.moved = true;
      const dir = D.line.dir;
      const delta = dir === 'v' ? raw[0] - D.start[0] : raw[1] - D.start[1];
      D.to = this.snapAt(dir === 'v' ? [D.line.abs + delta, raw[1]] : [raw[0], D.line.abs + delta], dir, M);
      this.views();
      return;
    }
    this.hover = this.mode === 'panels' ? null : this.hitLine(sx, sy, M);
    this.views();
  }

  up() {
    const D = this.drag;
    this.drag = null;
    const F = this.F;
    if (!D?.moved || !F) return;
    const at = D.line.dir === 'v' ? D.to : D.to - F.base;
    if (Math.abs(D.to - D.line.abs) > 0.5) this.moveTo(D.line, at);
    this.views();
  }

  // 3D views (screen px)
  on3dDown(sx        , sy        , e            , v          ) { const M = this.map(v); if (M && e.button === 0) { this.down(sx, sy, e, M); return true; } return false; }
  on3dMove(sx        , sy        , _e            , v          ) { const M = this.map(v); if (M) this.move(sx, sy, M); }
  on3dUp() { this.up(); }
  draw3d(ctx                          , v          ) {
    const M = this.map(v);
    if (!M) return;
    ctx.save();
    ctx.setTransform(v.dpr || 1, 0, 0, v.dpr || 1, 0, 0);
    this.paint(ctx, M);
    ctx.restore();
  }

  // plan and section views
  onDown(ev              , v          ) {
    const M = this.map(v);
    if (!M) { this.setPrompt('Edit the grid in an elevation or section that sees the facade side-on, in 3D, or (vertical lines) in plan.'); return; }
    if (ev.button !== 0) return;
    this.down(ev.sx, ev.sy, ev, M);
  }
  onMove(ev              , v          ) { const M = this.map(v); if (M) this.move(ev.sx, ev.sy, M); }
  onUp() { this.up(); }
  drawOverlay(g            , v          ) {
    const M = this.map(v);
    if (!M) return;
    const ctx = g.ctx;
    ctx.save();
    ctx.setTransform(v.dpr || 1, 0, 0, v.dpr || 1, 0, 0);
    this.paint(ctx, M);
    ctx.restore();
  }

  // ---------------------------------------------------------------- drawing (CSS px)
  paint(ctx                          , M               ) {
    const F = this.F;
    if (!F) return;
    ctx.font = '11px "Segoe UI", Arial, sans-serif';
    const path = (pts            ) => { ctx.beginPath(); pts.forEach((q, i) => { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); };
    const g = this.g;
    if (M.kind === 'plan' && g) {
      // ticks across the facade at its vertical lines
      for (const l of F.lines.v) {
        const f = wallFrame(g, l.abs);
        const sel = this.sel?.dir === 'v' && this.sel.key === l.key, hov = this.hover?.line === l;
        ctx.strokeStyle = sel ? BLUE : hov ? BLUE : AMBER;
        ctx.lineWidth = sel ? 3 : 2;
        path([M.S([l.abs]), M.S([l.abs])].map((q, i) => G.add(q, G.mul([f.n[0], -f.n[1]], (i ? 1 : -1) * 12))));
        ctx.stroke();
      }
      this.paintPreview(ctx, M);
      return;
    }
    // panels in the Panels mode: tinted by kind
    if (this.mode === 'panels') {
      for (const p of F.panels) {
        ctx.beginPath();
        for (const ring of [p.shape.outer, ...p.shape.holes]) { ring.forEach((q, i) => { const s = M.S(q); if (i) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); }); ctx.closePath(); }
        ctx.fillStyle = p.kind === 'glass' ? 'rgba(80,160,220,0.22)' : p.kind === 'solid' ? 'rgba(90,90,90,0.35)' : 'rgba(255,255,255,0.0)';
        ctx.fill('evenodd');
        if (p.kind === 'empty') { ctx.strokeStyle = '#c4342a'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]); }
      }
    }
    // the outline
    ctx.strokeStyle = 'rgba(224,115,28,0.55)';
    ctx.lineWidth = 1.5;
    for (const s of F.shapes) for (const ring of [s.outer, ...s.holes]) { ctx.beginPath(); ring.forEach((q, i) => { const p = M.S(q); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); ctx.stroke(); }
    // the lines, segment by segment: removed segments dashed, lines without a bar thin
    for (const dir of ['v', 'h']         ) {
      for (const l of F.lines[dir]) {
        const sel = this.sel?.dir === dir && this.sel.key === l.key;
        for (const s of l.segs) {
          const hov = this.hover?.line === l && (this.mode !== 'segments' || this.hover.seg === s);
          ctx.strokeStyle = sel || hov ? BLUE : s.on ? AMBER : GREY;
          ctx.lineWidth = sel ? 3 : hov ? 2.6 : l.shape ? 2 : 1;
          ctx.setLineDash(s.on ? (l.shape ? [] : [2, 3]) : [6, 4]);
          path(this.segPts(M, l, s));
          ctx.stroke();
        }
      }
    }
    ctx.setLineDash([]);
    // where the selected line is, and how far from its neighbours
    const sel = this.sel;
    const line = sel && F.lines[sel.dir].find((l) => l.key === sel.key);
    if (line && this.mode === 'select') this.labelGaps(ctx, M, line.dir, this.drag?.moved ? this.drag.to : line.abs, line);
    this.paintPreview(ctx, M);
  }

  // the line an add click would make, or the one being dragged, with its distances
  paintPreview(ctx                          , M               ) {
    const F = this.F;
    if (!F) return;
    let dir                 = null, x                = null;
    if (this.drag?.moved) { dir = this.drag.line.dir; x = this.drag.to; }
    else if ((this.mode === 'addV' || this.mode === 'addH') && this.pointer) {
      dir = this.mode === 'addV' ? 'v' : 'h';
      if (dir === 'h' && M.kind === 'plan') return;
      x = this.snapAt(this.pointer, dir, M);
    }
    if (dir == null || x == null) return;
    const bb = G.bbox(F.shapes.flatMap((s) => s.outer));
    ctx.strokeStyle = BLUE;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 3]);
    const pts = M.kind === 'plan' ? null : dir === 'v' ? [[x, bb.minY], [x, bb.maxY]] : [[bb.minX, x], [bb.maxX, x]];
    if (pts) {
      const n = this.g?.arc && dir === 'h' ? 24 : 1;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const q = M.S(G.lerp(pts[0], pts[1], i / n)); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
      ctx.stroke();
    } else {
      const q = M.S([x]);
      ctx.beginPath(); ctx.arc(q[0], q[1], 6, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.setLineDash([]);
    if (M.kind !== 'plan') this.labelGaps(ctx, M, dir, x, this.drag?.line || null);
  }

  // distances from x to the nearest line (or the outline) either side, as labels
  labelGaps(ctx                          , M               , dir         , x        , self                 ) {
    const F = this.F;
    if (!F) return;
    const bb = G.bbox(F.shapes.flatMap((s) => s.outer));
    const others = [dir === 'v' ? bb.minX : bb.minY, dir === 'v' ? bb.maxX : bb.maxY, ...F.lines[dir].filter((l) => l !== self).map((l) => l.abs)];
    const lo = Math.max(...others.filter((o) => o < x - 0.5), -Infinity), hi = Math.min(...others.filter((o) => o > x + 0.5), Infinity);
    const mid = dir === 'v' ? (bb.minY + bb.maxY) / 2 : (bb.minX + bb.maxX) / 2;
    const label = (a        , b        ) => {
      if (!Number.isFinite(a) || !Number.isFinite(b)) return;
      const p = M.S(dir === 'v' ? [(a + b) / 2, mid] : [mid, (a + b) / 2]);
      const txt = fmtLen(b - a);
      const w = ctx.measureText(txt).width + 8;
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = BLUE; ctx.lineWidth = 1;
      ctx.fillRect(p[0] - w / 2, p[1] - 8, w, 15); ctx.strokeRect(p[0] - w / 2, p[1] - 8, w, 15);
      ctx.fillStyle = BLUE; ctx.fillText(txt, p[0] - w / 2 + 4, p[1] + 3);
    };
    label(lo, x);
    label(x, hi);
  }
}
