// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// MEP placement tools. Runs are drawn by clicks at a Middle Elevation: starting on a run continues
// its size, system and elevation; ending on a run's middle tees into it; ending or starting on a
// component connector connects to it, with a drop or rise where the elevations differ. Components
// are placed by clicking; electrical devices snap to wall faces. In 3D views runs are drawn on a
// plane at their Middle Elevation and snap to ends and connectors at any height.
import * as G from '../../src/core/geom.js';
import { app, listed } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { viewRange, isCatVisible } from '../../src/plugin/views.js';
import { wallProject } from '../../src/plugin/geometry.js';
import { fmtLen } from '../../src/core/units.js';
import { ensureMEP, DOMAIN_OF, mepDef, sectionOf, shapeOf } from './catalog.js';
import { systemAssigner } from './network.js';
import { splitRun } from '../../src/model/ops.js';
import { shell } from '../../src/plugin/ui.js';
                                                                               
                                                                        
                                                        
                                                                          
                                                            
                                                       
                                            
                                                                              
                                                                            

/** What the cursor connects a run to (targetAt): a component's connector, a run's end, or the middle of a run. */
             
                                                                                               
                                                                              
                                                                
                                                    
/** What a run tool keeps of its class while the app runs (toolMemory[`mep-${cat}`]): its centre elevation, system, slope and size. */
                                                                                                                        
                                   
                                                                              
 
/** A run as the tool adds it: its class, type, size and system. */
                                                                                                                            
/** What opens a plan that shows an element of a class placed at height z (planOpeners); true when it opened one. */
                                                                                                                                                                        

// What a class says of itself (mepClass in classes.js): its discipline, its section, how a run
// starts, where a component goes.
const cls = mepDef;

function storeyHeight(levelId        )         {
  const doc = app.doc;
  const above = doc.levelAbove(levelId);
  return above ? above.elevation - doc.elev(levelId) : 3600;
}
// Before placing something at elevation z (absolute): when the active plan does not show it,
// whoever offers a plan that does opens it. planOpeners.add(fn({ cat, discipline, z, view, range }))
// returns true when it opened one.
export const planOpeners = listed            ('mep.planOpeners');
function showInPlan(cat        , z        ) {
  const v = shell().activeView;
  const view = v?.kind === 'plan' ? v.view : undefined;
  if (!view) return true;
  const R = viewRange(app.doc, view);
  if (z <= R.top + 1 && z >= R.depth - 1 && isCatVisible(view, cat)) return true;
  return !planOpeners.all().some((open) => open({ cat, discipline: cls(cat).mep, z, view, range: R }));
}

// ---------------------------------------------------------------- runs
export class MEPRunTool extends Tool {
                                 
                      
  /** The height the next stretch starts at (absolute). */
                       
                                
                             
  /** The centre elevation above the storey (null until the tool starts). */
                              
                                
                        
                        
                       
                        
                                
                                     
                                
                          
                                
  constructor(cat        ) {
    super();
    this.cat = cat;
    this.name = cat;
    this.label = cls(cat).one ?? cat;
    this.typeCat = cat;
    this.acceptsLength = true;
    this.start0 = null;
    const mem                        = app.toolMemory?.[`mep-${cat}`] || {};
    this.elev = mem.elev ?? null; // set from the storey height when the tool starts
    this.system = mem.system || systemAssigner.now?.startsWith(cat) || null;
    this.slope = mem.slope || 0;
    this.w = mem.w; this.h = mem.h; this.d = mem.d;
    this.in3d = true; this.drawsIn3d = true;
  }

  get type()                                { return app.doc.type(shell().toolType(this.cat)) || app.doc.defaultType(this.cat); }
  get section()             { return sectionOf(this.cat); }
  // sized by nominal diameter (pipes, conduits): drawn as a line, from its centre
  get nominal() { return !!this.section.sizes; }
  get round() { return shapeOf(this.section, this.type) === 'round'; }

  /** The centre elevation above the storey: 0 until the tool starts. */
  get centreElev()         { return this.elev ?? 0; }

  remember() { if (app.toolMemory) app.toolMemory[`mep-${this.cat}`] = { elev: this.elev, system: this.system, slope: this.slope, w: this.w, h: this.h, d: this.d }; }

  start() {
    const v = this.view;
    const lv = this.levelOf(v);
    if (!lv) { shell().toast(`Draw ${this.label.toLowerCase()}s in a plan or 3D view.`, 'warn'); this.exit(); return; }
    ensureMEP();
    const t = this.type;
    this.w ??= t?.w; this.h ??= t?.h; this.d ??= t?.d;
    const half = this.nominal ? 0 : ((this.round ? this.d : this.h) ?? 0) / 2;
    this.elev ??= Math.max(300, storeyHeight(lv) - (cls(this.cat).run?.belowSlab ?? 200) - half);
    if (v?.kind === 'plan') showInPlan(this.cat, app.doc.elev(lv) + this.elev);
    this.setPrompt(this.firstPrompt());
  }

  firstPrompt() { return `${this.label}: click the start point (an open end, a run or a connector to connect to). Centre elevation ${fmtLen(this.elev)}.`; }
  escape() { if (this.start0) { this.start0 = null; this.setPrompt(this.firstPrompt()); this.redraw(); return true; } return false; }
  snapRef() { return this.start0; }

  levelZ()         { return app.doc.elev(this.levelOf()); }
  // In 3D the run is drawn on a plane at its Middle Elevation.
  planeZ() { return this.levelZ() + this.centreElev; }

  // Open ends of runs and connectors of components snap like endpoints (in 3D at their height).
  snapOpts() {
    const extraPts                                                     = [];
    for (const R of (app.regen.shared('mep')              ).runs.values()) if (R.cat === this.cat) { extraPts.push({ p: [R.A[0], R.A[1]], z: R.A[2], kind: 'end', id: R.id }, { p: [R.B[0], R.B[1]], z: R.B[2], kind: 'end', id: R.id }); }
    for (const c of this.connectors()) extraPts.push({ p: [c.p[0], c.p[1]], z: c.p[2], kind: 'center', id: c.compId });
    return { extraPts };
  }

  connectors() {
    const dom = DOMAIN_OF[this.cat];
    const out                                     = [];
    for (const el of app.doc.elements()) {
      const g = el.p && app.regen.get(el.id);
      for (const c of g?.conns || []) if (c.domain === dom) out.push({ ...c, compId: el.id });
    }
    return out;
  }

  // What the cursor connects to: a connector, a run end, or the middle of a run.
  targetAt(p           , v                )                {
    const tol = 12 / v.k;
    const z0 = (v.snapInfo?.z                      ) ?? this.levelZ() + this.centreElev; // (a 3D view's snap has its height)
    let best                = null;
    for (const c of this.connectors()) {
      const d = G.dist(p, c.p);
      if (d < tol && (!best || d < best.d)) best = { kind: 'conn', d, p3: c.p, vertical: Math.abs(c.dir[2]) > 0.9, c };
    }
    if (best) return best;
    for (const R of (app.regen.shared('mep')              ).runs.values()) {
      if (R.cat !== this.cat) continue;
      for (const [which, P] of [['a', R.A], ['b', R.B]]                    ) {
        const d = G.dist(p, P) + Math.abs(P[2] - z0) * 1e-6;
        if (d < tol && (!best || d < best.d)) best = { kind: 'end', d, p3: P, id: R.id, which, R };
      }
    }
    if (best) return best;
    for (const R of (app.regen.shared('mep')              ).runs.values()) {
      if (R.cat !== this.cat || Math.abs(R.dir[2]) > 0.999) continue;
      const pr = G.closestOnSeg(p, [R.A[0], R.A[1]], [R.B[0], R.B[1]]);
      if (pr.d < tol && pr.t > 0.02 && pr.t < 0.98 && (!best || pr.d < best.d)) {
        best = { kind: 'mid', d: pr.d, p3: [pr.p[0], pr.p[1], R.A[2] + (R.B[2] - R.A[2]) * pr.t], id: R.id, R };
      }
    }
    return best;
  }

  // Starting on a run: carry on with its type, size, system and elevation.
  inherit(tg                             ) {
    const el = tg.R.el;
    if (el.typeId && app.doc.type(el.typeId)) shell().setToolType(this.cat, el.typeId);
    if (el.w != null) this.w = el.w;
    if (el.h != null) this.h = el.h;
    if (el.d != null) this.d = el.d          ;
    if (el.system) this.system = el.system;
    this.elev = Math.round(tg.p3[2] - this.levelZ());
    shell().refreshOptions();
  }

  options() {
    const out               = [];
    const t = this.type;
    if (this.nominal) out.push(opt.select('Diameter:', String(this.d ?? t?.d), (this.section.sizes ?? []).map((s) => [String(s), `${s} mm`]), (x        ) => { this.d = Number(x); this.remember(); }));
    else if (this.round) out.push(opt.len('Diameter:', this.d ?? t?.d ?? 300, (x        ) => { this.d = x; this.remember(); }));
    else {
      out.push(opt.len('Width:', this.w ?? t?.w ?? 0, (x        ) => { this.w = x; this.remember(); }));
      out.push(opt.len('Height:', this.h ?? t?.h ?? 0, (x        ) => { this.h = x; this.remember(); }));
    }
    out.push(opt.len('Centre Elevation:', this.centreElev, (x        ) => { this.elev = x; this.remember(); this.setPrompt(this.start0 ? 'A riser will be added at the last point. Click the next point.' : this.firstPrompt()); }));
    const systems = (systemAssigner.now?.typesFor(app.doc, this.cat) || []).map((s)                   => [s.id, s.name]); // for runs that take a system
    if (systems.length) out.push(opt.select('System Type:', this.system || '', systems, (x        ) => { this.system = x; this.remember(); }));
    if (cls(this.cat).run?.slope) out.push(opt.select('Slope:', String(this.slope), [['0', 'Off'], ['0.005', '0.5% down'], ['0.01', '1% down'], ['0.02', '2% down']], (x        ) => { this.slope = Number(x); this.remember(); }));
    return out;
  }

  props()                  {
    const t = this.type;
    if (!t) return null;
    const p           = { cat: this.cat, typeId: t.id };
    if (this.nominal || this.round) p.d = this.d ?? t.d;
    else { p.w = this.w ?? t.w; p.h = this.h ?? t.h; }
    const system = this.system || systemAssigner.now?.startsWith(this.cat);
    if (system) p.system = system;
    return p;
  }

  // A run from A to B (absolute 3D points) as an element object.
  runProps(A      , B      ) {
    const p = this.props(), levelId = this.levelOf();
    if (!p || !levelId || Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) < 1) return null;
    const lz = this.levelZ();
    const r1 = (x        ) => Math.round(x * 10) / 10;
    return { ...p, levelId, a: [A[0], A[1]], b: [B[0], B[1]], offA: r1(A[2] - lz), offB: r1(B[2] - lz) };
  }

  addRun(A      , B      ) { const el = this.runProps(A, B); return el && app.doc.addEl(el); }

  // The runs the next click would add (risers and drops included), for the 3D preview.
  ghosts(v                ) {
    const cur = v.cursor;
    if (!cur || !this.start0) return [];
    const tg = this.targetAt(v.snapInfo?.p || cur, v);
    const pts = this.plan(tg ? [tg.p3[0], tg.p3[1]] : cur, tg);
    const out             = [];
    for (let i = 1; i < pts.length; i++) { const el = this.runProps(pts[i - 1], pts[i]); if (el) out.push(el); }
    return out;
  }

  onDown(e              , v                ) {
    if (e.button !== 0) return;
    const tg = this.targetAt(e.p, v);
    if (!this.start0) {
      if (tg?.kind === 'end' || tg?.kind === 'mid') this.inherit(tg);
      // starting on a connector: the run takes the connector's system
      const ofConn = tg?.kind === 'conn' && systemAssigner.now?.startsWith(this.cat) ? systemAssigner.now.ofConnector(tg.c.cls) : null;
      if (ofConn && app.doc.type(ofConn)) {
        this.system = ofConn;
        if (this.section.sizes?.includes((tg              ).c.size)) this.d = (tg              ).c.size;
        shell().refreshOptions();
      }
      this.start0 = tg ? [tg.p3[0], tg.p3[1]] : e.p;
      this.curZ = tg ? tg.p3[2] : this.levelZ() + this.centreElev;
      this.startTarget = tg;
      this.setPrompt(`${this.label}: click the next point, or type a length. Esc finishes.`);
      return;
    }
    const end         = tg ? [tg.p3[0], tg.p3[1]] : e.p;
    this.commit(end, tg);
  }

  onLength(L        ) {
    const v = this.view;
    if (!this.start0 || !v?.cursor) return;
    const dir = G.norm(G.sub(v.snapInfo?.p || v.cursor, this.start0));
    if (!dir[0] && !dir[1]) return;
    this.commit(G.add(this.start0, G.mul(dir, L)), null);
  }

  // Points of the next stretch: a riser where the chain changes height, the run at the Middle
  // Elevation (sloped for pipes), and a drop or rise into what it connects to.
  plan(end           , tg               ) {
    const s0 = this.start0;
    if (!s0) return [];
    const [sx, sy] = s0;
    const zE = this.levelZ() + this.centreElev;
    const zH = tg?.kind === 'conn' && !tg.vertical ? tg.p3[2] : zE;
    const pts = [[sx, sy, this.curZ]];
    if (Math.abs(this.curZ - zH) > 1) pts.push([sx, sy, zH]);
    const run = G.dist(s0, end);
    if (run > 1) pts.push([end[0], end[1], zH - (cls(this.cat).run?.slope ? this.slope * run : 0)]);
    const last = pts[pts.length - 1];
    if (tg && Math.abs(tg.p3[2] - last[2]) > 1) pts.push([end[0], end[1], tg.p3[2]]);
    return pts;
  }

  commit(end        , tg               ) {
    const pts = this.plan(end, tg);
    if (pts.length < 2) return;
    const st = this.startTarget, s0 = this.start0;
    app.doc.run(`Draw ${this.label}`, () => {
      // starting or ending on the middle of a run splits it so the new run tees in
      if (st?.kind === 'mid' && s0 && app.doc.el(st.id)) splitRun(st.id, s0);
      if (tg?.kind === 'mid' && app.doc.el(tg.id)) splitRun(tg.id, end);
      for (let i = 1; i < pts.length; i++) this.addRun(pts[i - 1], pts[i]);
    });
    this.startTarget = null;
    if (tg) { this.start0 = null; this.setPrompt(`Connected. ${this.firstPrompt()}`); return; }
    this.start0 = end;
    this.curZ = pts[pts.length - 1][2];
  }

  onMove() { this.redraw(); }

  drawOverlay(g            , v                ) {
    const cur = v.cursor;
    if (!cur) return;
    const tg = this.targetAt(v.snapInfo?.p || cur, v);
    if (tg) g.circle([tg.p3[0], tg.p3[1]], 0, { px: 9, w: 2, color: '#1f6fe5' });
    if (!this.start0) return;
    const end = tg ? [tg.p3[0], tg.p3[1]] : cur;
    const t = this.type;
    const width = this.nominal ? 0 : this.round ? this.d ?? t?.d : this.w ?? t?.w;
    if (width && G.dist(this.start0, end) > 1) {
      const d = G.norm(G.sub(end, this.start0)), n = G.mul(G.perp(d), width / 2);
      g.pl([G.add(this.start0, n), G.add(end, n), G.sub(end, n), G.sub(this.start0, n)], true, { w: 1.4, dash: [6, 3] });
    } else g.line(this.start0, end, { w: 2 });
    const L = G.dist(this.start0, end);
    if (L > 1) g.tempDim(this.start0, end, fmtLen(L), { offset: 18 + (width ? (width / 2) * v.k : 0) });
    const zE = this.levelZ() + this.centreElev;
    const riser = Math.abs(this.curZ - zE) > 1 || (tg && Math.abs(tg.p3[2] - zE) > 1);
    g.text(G.add(end, [14 / v.k, -14 / v.k]), `${fmtLen(this.elev)}${riser ? '  (riser)' : ''}`, { px: 11, align: 'left', bg: 'rgba(255,255,255,.85)' });
  }
}

// ---------------------------------------------------------------- components
export class MEPComponentTool extends Tool {
                      
                             
                        
                        
                       
  /** The elevation set in the options bar, or null for the type's. */
                                
                      
                          
  constructor(cat        , label        ) {
    super();
    this.cat = cat;
    this.name = cat;
    this.label = label;
    this.typeCat = cat;
    this.rot = 0;
    this.offset = null;
    this.in3d = true; this.drawsIn3d = true;
  }

  get type()                                { return app.doc.type(shell().toolType(this.cat)) || app.doc.defaultType(this.cat); }
  get wallHosted() { return !!cls(this.cat).onWall; }

  start() {
    const v = this.view;
    const lv = this.levelOf(v);
    if (!lv) { shell().toast(`Place ${this.label.toLowerCase()}s in a plan or 3D view.`, 'warn'); this.exit(); return; }
    ensureMEP();
    if (v?.kind === 'plan') showInPlan(this.cat, app.doc.elev(lv) + this.elevation());
    this.setPrompt(`Click to place the ${this.label.toLowerCase()}. Space rotates 90°.${this.wallHosted ? ' Near a wall it sits on the wall face.' : ''}`);
  }

  // Ceiling-mounted types sit at their default height, or lower in a low storey; so do types of a
  // class that says ceilingAbove set higher than that.
  elevation()         {
    if (this.offset != null) return this.offset;
    const t = this.type;
    const off = t?.offset ?? 0;
    const { ceiling, ceilingAbove } = cls(this.cat);
    if (!ceiling && !(ceilingAbove != null && off > ceilingAbove)) return off;
    const lv = this.levelOf();
    return lv ? Math.min(off, storeyHeight(lv) - 900) : off; // leaves a plenum for ducts and necks
  }
  // In 3D it is placed on a plane at its mounting height.
  planeZ(v                ) { return app.doc.elev(this.levelOf(v)) + this.elevation(); }

  options() {
    return [opt.len('Elevation:', this.elevation(), (x        ) => { this.offset = x; })];
  }

  onKey(ev               ) {
    if (ev.key === ' ') { ev.preventDefault(); this.rot = (this.rot + Math.PI / 2) % (Math.PI * 2); this.redraw(); return true; }
    return false;
  }

  // Where and how it goes: devices near a wall face sit on it, facing out.
  placement(p           )                                                  {
    if (!this.wallHosted) return { p, rot: this.rot };
    let best                                                                          = null;
    for (const w of app.doc.byCat('wall')) {
      const g = app.regen.get         (w.id);
      if (!g || g.curtain) continue;
      const pr = wallProject(g, p);
      if (pr.u < 0 || pr.u > g.L) continue;
      const face = pr.dist - g.T / 2;
      if (face < 400 && (!best || face < best.face)) best = { face, g, pr };
    }
    if (!best) return { p, rot: this.rot };
    const { g, pr } = best;
    const side = Math.sign(pr.off) || 1;
    const n = G.norm(G.sub(p, pr.p));
    const D = this.type?.d || 40;
    const at = G.add(pr.p, G.mul(n, g.T * 0.5 + D / 2));
    void side;
    return { p: at, rot: Math.atan2(n[1], n[0]) - Math.PI / 2, onWall: true };
  }

  footprint(pl                               ) {
    const t                      = this.type || {};
    const W = (t.w || 500) / 2, D = (t.d || 500) / 2;
    return [[-W, -D], [W, -D], [W, D], [-W, D]].map((q) => G.add(G.rotate(q, pl.rot), pl.p));
  }

  onMove() { this.redraw(); }

  drawOverlay(g            , v                ) {
    if (!v.cursor) return;
    const pl = this.placement(v.cursor);
    g.pl(this.footprint(pl), true, { w: 1.4, fill: 'rgba(31,111,229,0.1)' });
    const t                      = this.type || {};
    for (const c of t.conns || []) {
      const q = G.add(G.rotate([c.at[0], c.at[1]], pl.rot), pl.p);
      g.circle(q, 0, { px: 4, color: '#c2187a' });
    }
  }

  props(p           , v                ) {
    const t = this.type, levelId = this.levelOf(v);
    if (!t || !levelId) return null;
    const pl = this.placement(p);
    return { cat: this.cat, typeId: t.id, levelId, p: pl.p, rot: pl.rot, offset: this.elevation() };
  }
  ghosts(v                ) { const el = v.cursor && this.props(v.cursor, v); return el ? [el] : []; }

  onDown(e              , v                ) {
    const el = e.button === 0 && this.props(e.p, v);
    if (el) app.doc.run(this.label, () => app.doc.addEl(el));
  }
}
