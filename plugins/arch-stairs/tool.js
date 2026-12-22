// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Stair by component: click the start and end of each run; landings are made between runs.
// In 3D views the runs are clicked on the base level and the stair builds up as you draw.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt, levelOptions } from '../../src/tools/tool.js';
import { fmtLen } from '../../src/core/units.js';
import { MOST_RISERS } from './geom.js';
import { shell } from '../../src/plugin/ui.js';
                                                                   
                                                            
                                                                  
                                                                            
                                                        
                                          

export class StairTool extends Tool {
                                 
  /** The top storey is the one above the base storey (until one is chosen). */
                           
                             
  /** The height of a stair with no top storey. */
                         
                        
                        
                          
                       
                            
                           
  /** The start of the run being drawn. */
                                
  /** The top storey ('' for a fixed height; undefined until it is set). */
                                       
                          
                               
  constructor() {
    super();
    this.name = 'stair';
    this.label = 'Stair';
    this.typeCat = 'stair';
    this.runs = [];
    this.start0 = null;
    this.railings = true;
    this.topLevel = undefined;
    this.height = 3000;
    this.width = null;
    this.acceptsLength = true;
    this.in3d = true; this.drawsIn3d = true;
  }
  // (with the riser and tread the stair's geometry takes: 50 mm at least, geom.ts stairGeo)
  // (no stair type: the sizes a stair without one takes, geom.ts)
  get type()                                                                           {
    const t = app.doc.type(shell().toolType('stair')) || app.doc.defaultType('stair');
    return { ...t, maxRiser: Math.max(50, t?.maxRiser || 175), tread: Math.max(50, t?.tread || 250), width: t?.width || 1200 };
  }
  start() {
    const lv = this.planLevel();
    if (!lv) { this.exit(); return; }
    this.levelId = lv;
    if (this.topLevel === undefined) { this.topLevel = app.doc.levelAbove(lv)?.id || ''; this.autoTop = true; }
    this.prompt0();
  }
  // Runs lie on the base storey; a new storey (3D Tool Options, another plan) applies until the
  // first run is drawn.
  planeLevel() { return this.levelId; }
  levelChanged(v                ) {
    const lv = this.levelOf(v);
    if (!lv || this.runs.length || this.start0) return;
    this.levelId = lv;
    if (this.autoTop) this.topLevel = app.doc.levelAbove(lv)?.id || '';
    this.prompt0();
  }
  // The stair as drawn so far (with the pending run to the cursor) and its railings, for the
  // 3D preview. It shows only the risers drawn: Finish gives the last run what is left.
  ghosts(v                ) {
    const runs = [...this.runs];
    if (this.start0 && v.cursor && G.dist(this.start0, v.cursor) > 100) {
      const t = this.type;
      const d = G.norm(G.sub(v.cursor, this.start0));
      runs.push({ a: this.start0, b: G.add(this.start0, G.mul(d, Math.max(1, Math.round(G.dist(this.start0, v.cursor) / t.tread)) * t.tread)) });
    }
    if (!runs.length) return [];
    const st = { ...this.stairEl(runs), id: '__stair', partial: true };
    const rails = this.railings && app.doc.defaultType('railing') ? ['left', 'right'].map((side) => ({ cat: 'railing', typeId: app.doc.defaultType('railing')?.id, hostId: '__stair', side, levelId: this.levelId })) : [];
    return [st, ...rails];
  }
  stairEl(runs            ) {
    return {
      cat: 'stair', typeId: this.type.id, baseLevel: this.levelId, baseOffset: 0, topLevel: this.topLevel || null, topOffset: 0, height: this.topLevel ? undefined : this.height,
      runs: runs.map((r) => ({ a: r.a, b: r.b })), width: this.width || undefined,
    };
  }
  prompt0() {
    const s = this.stats();
    this.setPrompt(this.start0 ? `Click the end of the run (${s.risersHere} risers). ${s.created} risers created, ${s.remaining} remaining.` : (this.runs.length ? `${s.created} risers created, ${s.remaining} remaining. Click the start of the next run, or Finish.` : `Click the start of the first run (centreline). ${s.N} risers of ${fmtLen(s.R)} needed.`));
  }
  options() {
    return [
      opt.select('Top Storey:', this.topLevel || '', levelOptions('Fixed height'), (v        ) => { this.topLevel = v; this.autoTop = false; shell().refreshOptions(); this.prompt0(); }),
      ...(this.topLevel ? [] : [opt.len('Height:', this.height, (v        ) => { this.height = v; this.prompt0(); })]),
      opt.len('Run Width:', this.width || this.type.width, (v        ) => { this.width = v; }),
      ...(app.doc.defaultType('railing') ? [opt.check('Railings', this.railings, (v         ) => { this.railings = v; })] : []),
      opt.sep(),
      opt.button('✓ Finish', () => this.finishStair(), { cls: 'ob-ok' }),
      opt.button('✗ Cancel', () => { this.runs = []; this.exit(); }, { cls: 'ob-cancel' }),
    ];
  }
  contextTab() {
    return { title: 'Sketch: Stair', panels: [{ title: 'Mode', items: [{ big: true, label: 'Finish', icon: 'finish', run: () => this.finishStair() }, { big: true, label: 'Cancel', icon: 'cancel', run: () => { this.runs = []; this.exit(); } }] }] };
  }
  H() {
    const z0 = app.doc.elev(this.levelId);
    return this.topLevel ? app.doc.elev(this.topLevel) - z0 : this.height;
  }
  stats(extra                  = null) {
    const t = this.type;
    const H = this.H();
    const N = Math.min(MOST_RISERS, Math.max(1, Math.ceil(H / t.maxRiser - 1e-6)) || 1);
    const R = H / N;
    let created = 0;
    for (const r of this.runs) created += Math.min(N - created, Math.round(G.dist(r.a, r.b) / t.tread) + 1);
    let risersHere = 0;
    if (extra) risersHere = Math.min(N - created, Math.round(G.dist(extra.a, extra.b) / t.tread) + 1);
    return { N, R, created, remaining: N - created, risersHere };
  }
  snapRef() { return this.start0; }
  escape() {
    if (this.start0) { this.start0 = null; this.prompt0(); this.redraw(); return true; }
    if (this.runs.length) { this.runs.pop(); this.prompt0(); this.redraw(); return true; }
    return false;
  }
  onDown(e              ) {
    if (!this.start0) { this.start0 = e.p; this.prompt0(); return; }
    if (G.dist(this.start0, e.p) < 100) return;
    this.addRun(this.start0, e.p);
  }
  onLength(L        ) {
    const v = this.view;
    if (!this.start0 || !v?.cursor) return;
    const d = G.norm(G.sub(v.cursor, this.start0));
    this.addRun(this.start0, G.add(this.start0, G.mul(d, L)));
  }
  addRun(a           , b           ) {
    const t = this.type;
    // snap the run length to whole treads
    const d = G.norm(G.sub(b, a));
    const n = Math.max(1, Math.round(G.dist(a, b) / t.tread));
    this.runs.push({ a, b: G.add(a, G.mul(d, n * t.tread)) });
    this.start0 = null;
    const s = this.stats();
    if (s.remaining <= 0) { this.finishStair(); return; }
    this.prompt0();
    this.redraw();
  }
  onMove() { if (this.start0) this.prompt0(); this.redraw(); }
  drawOverlay(g            , v                ) {
    const t = this.type;
    const w = this.width || t.width;
    const drawRun = (a           , b           , color        ) => {
      const d = G.norm(G.sub(b, a));
      const n = G.perp(d);
      const L = G.dist(a, b);
      const P = (u        , s        ) => G.add(G.add(a, G.mul(d, u)), G.mul(n, s * w / 2));
      g.pl([P(0, -1), P(L, -1), P(L, 1), P(0, 1)], true, { color, w: 1.4, fill: 'rgba(31,111,229,0.06)' });
      for (let u = 0; u <= L + 1; u += t.tread) g.line(P(u, -1), P(u, 1), { color, w: 0.8 });
      g.line(a, b, { color, w: 0.8, dash: [6, 3] });
    };
    for (const r of this.runs) drawRun(r.a, r.b, '#1f6fe5');
    for (let i = 0; i + 1 < this.runs.length; i++) {
      const r = this.runs[i], q = this.runs[i + 1];
      const rd = G.norm(G.sub(r.b, r.a)), rn = G.perp(rd), qn = G.perp(G.norm(G.sub(q.b, q.a)));
      const pts = [G.add(r.b, G.mul(rn, w / 2)), G.add(r.b, G.mul(rn, -w / 2)), G.add(q.a, G.mul(qn, w / 2)), G.add(q.a, G.mul(qn, -w / 2))];
      g.pl(G.convexHull(pts), true, { color: '#1f6fe5', w: 1 });
    }
    if (this.start0 && v.cursor) {
      const d = G.norm(G.sub(v.cursor, this.start0));
      const n = Math.max(1, Math.round(G.dist(this.start0, v.cursor) / t.tread));
      const b = G.add(this.start0, G.mul(d, n * t.tread));
      drawRun(this.start0, b, '#3d8bff');
      const s = this.stats({ a: this.start0, b });
      g.text(G.add(b, G.mul(G.perp(d), w / 2 + 30 / v.k)), `${s.created + s.risersHere} risers created, ${Math.max(0, s.remaining - s.risersHere)} remaining`, { px: 11.5, bg: 'rgba(255,255,255,.9)' });
    }
  }
  finishStair() {
    if (!this.runs.length) { shell().toast('Draw at least one run first.', 'warn'); return; }
    app.doc.run('Stair', () => {
      const st = app.doc.addEl(this.stairEl(this.runs));
      if (this.railings) {
        const rt = app.doc.defaultType('railing');
        if (rt) for (const side of ['left', 'right']) app.doc.addEl({ cat: 'railing', typeId: rt.id, hostId: st.id, side, levelId: this.levelId });
      }
    });
    this.runs = [];
    this.exit();
  }
}
