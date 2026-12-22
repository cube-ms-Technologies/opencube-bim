// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Terrain tools. Terrain by points: click survey points at an elevation, Finish makes
// the terrain. Edit Points: add, drag, re-level or delete the points of a selected terrain.
// Import Points reads survey files (survey.js) into a new terrain.
import * as G from '../../src/core/geom.js';
import { app, actions } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { fmtLen } from '../../src/core/units.js';
import { ensureCivil, rl } from './catalog.js';
import { openSitePlan } from './tools.js';
import { shell } from '../../src/plugin/ui.js';
export { parsePoints } from './survey.js';
                                                        
                                                         
                                                                                          
                                                                            
                                               

const PT = '#c2187a';

                                   
                        
                                                                                                
                      
   
 

function drawPoints(g            , v                , pts                                , sel              = new Set()) {
  const r = 5 / v.k;
  pts.forEach((p, i) => {
    const on = sel.has(i);
    g.line([p[0] - r, p[1] - r], [p[0] + r, p[1] + r], { color: on ? '#1f6fe5' : PT, w: on ? 2.4 : 1.6 });
    g.line([p[0] - r, p[1] + r], [p[0] + r, p[1] - r], { color: on ? '#1f6fe5' : PT, w: on ? 2.4 : 1.6 });
    g.text([p[0] + r * 1.6, p[1] + r * 1.6], rl(p[2]), { px: 10, align: 'left', color: on ? '#1f6fe5' : PT, bg: 'rgba(255,255,255,.75)' });
  });
}

function toSite(v                                   ) {
  const view = v?.kind === 'plan' ? v.view : undefined;
  if (view?.levelId && view.sub !== 'site') openSitePlan(view.levelId);
}

// ---------------------------------------------------------------- create by points
export class ToposolidTool extends Tool {
                             
  /** The elevation of the next point, above the storey (mm). */
                       
                        
                        
  /** The storey of the terrain. */
                                 
                       
  /** The points clicked, absolute [x, y, z] (mm). */
                      
                          
  constructor() {
    super();
    this.name = 'toposolid';
    this.label = 'Terrain';
    this.typeCat = 'topo';
    this.elev = app.toolMemory?.topoElev ?? 0;
    this.pts = [];
    this.in3d = this.drawsIn3d = true;
  }
  get isSketch() { return true; }
  start() {
    if (!this.levelOf(this.view)) { shell().toast('Create terrain in a plan or 3D view.', 'warn'); this.exit(); return; }
    this.levelId = this.levelOf(this.view);
    ensureCivil();
    toSite(this.view);
    this.setPrompt('Terrain: click survey points at the Elevation in Tool Options (change it between clicks). Finish with at least three points.');
  }
  levelZ() { return app.doc.elev(this.levelId || this.levelOf(this.view)); }
  // in 3D, points are picked on a plane at the elevation they get
  planeZ() { return this.levelZ() + this.elev; }
  levelChanged(v                ) { if (!this.pts.length) this.levelId = this.levelOf(v); }
  ghosts() {
    const lv = this.levelId || this.levelOf(this.view);
    if (this.pts.length < 3 || !lv) return [];
    const t = app.doc.type(shell().toolType('topo')) || app.doc.defaultType('topo');
    return [{ cat: 'topo', typeId: t?.id, levelId: lv, points: this.pts }];
  }
  options()               {
    return [
      opt.len('Elevation:', this.elev, (x        ) => { this.elev = x; if (app.toolMemory) app.toolMemory.topoElev = x; this.redraw(); }),
      opt.info(`${this.pts.length} point${this.pts.length === 1 ? '' : 's'}`),
      opt.sep(),
      opt.button('Import Points…', () => importPointsDialog()),
      opt.button('✓ Finish', () => this.finishTopo(), { cls: 'ob-ok' }),
      opt.button('✗ Cancel', () => shell().setTool(null), { cls: 'ob-cancel' }),
    ];
  }
  contextTab()             {
    return { title: 'Sketch: Terrain', panels: [{ title: 'Mode', items: [{ big: true, label: 'Finish', icon: 'finish', run: () => this.finishTopo() }, { big: true, label: 'Cancel', icon: 'cancel', run: () => shell().setTool(null) }] }] };
  }
  onDown(e              ) {
    if (e.button !== 0) return;
    this.pts.push([e.p[0], e.p[1], this.levelZ() + this.elev]);
    shell().refreshOptions();
    this.redraw();
  }
  onKey(ev               ) {
    if (ev.key === 'Enter') { ev.preventDefault(); this.finishTopo(); return true; }
    if ((ev.key === 'Backspace' || ev.key === 'Delete') && this.pts.length) { ev.preventDefault(); this.pts.pop(); shell().refreshOptions(); this.redraw(); return true; }
    return false;
  }
  escape() { return true; }
  onMove() { this.redraw(); }
  drawOverlay(g            , v                ) {
    drawPoints(g, v, this.pts);
    if (this.pts.length >= 3) g.pl(G.convexHull(this.pts.map((p) => [p[0], p[1]])), true, { color: PT, w: 1, dash: [6, 4] });
  }
  finishTopo() {
    if (this.pts.length < 3) { shell().toast('Place at least three points.', 'warn'); return; }
    const t = app.doc.type(shell().toolType('topo')) || app.doc.defaultType('topo');
    const lv = this.levelId || this.levelOf(this.view);
    if (!t || !lv) { shell().toast('A terrain needs a storey and a terrain type.', 'warn'); return; }
    let id         ;
    app.doc.run('Terrain', () => { id = app.doc.addEl({ cat: 'topo', typeId: t.id, levelId: lv, points: this.pts }).id; });
    shell().setTool(null);
    shell().setSelection([id]);
  }
}

// ---------------------------------------------------------------- edit points
export class TopoPointsTool extends Tool {
  /** A drag of the selected points: where it started, whether it has moved, and where it is. */
                                                                             
  /** The elevation of a new point, above the storey (mm). */
                       
                        
                       
  /** The selected points, by index. */
                           
  /** The terrain edited. */
                         
  constructor(topoId        ) {
    super();
    this.name = 'topoPoints';
    this.label = 'Edit Points';
    this.topoId = topoId;
    this.sel = new Set();
    this.elev = app.toolMemory?.topoElev ?? 0;
  }
  get isSketch() { return true; }
  get topo()                         { return app.doc.el(this.topoId); }
  /** The terrain's points (none once it is gone). */
  get points()         { return this.topo?.points ?? []; }
  start() {
    if (!this.topo) { shell().toast('Select a terrain first.', 'warn'); this.exit(); return; }
    toSite(this.view);
    this.setPrompt('Edit Points: click to add a point at the Elevation; click a point to select it (Shift adds), drag to move, Delete removes. Finish when done.');
  }
  levelZ() { return app.doc.elev(this.topo?.levelId ?? this.view?.view?.levelId); }
  options() {
    const out               = [];
    if (this.sel.size) {
      const pts = this.points;
      const zs = [...this.sel].map((i) => pts[i]?.[2]).filter(Number.isFinite);
      const same = zs.every((z) => Math.abs(z - zs[0]) < 0.5);
      out.push(opt.len(`Selected (${this.sel.size}) elevation:`, same ? zs[0] - this.levelZ() : this.elev, (x        ) => this.setElevation(x)));
    }
    out.push(opt.len('New point elevation:', this.elev, (x        ) => { this.elev = x; if (app.toolMemory) app.toolMemory.topoElev = x; }));
    out.push(opt.sep(), opt.button('✓ Finish', () => this.finishEdit(), { cls: 'ob-ok' }));
    return out;
  }
  contextTab()             {
    return { title: 'Selected: Terrain > Edit Points', panels: [{ title: 'Mode', items: [{ big: true, label: 'Finish', icon: 'finish', run: () => this.finishEdit() }] }] };
  }
  finishEdit() { const id = this.topoId; shell().setTool(null); shell().setSelection([id]); }
  escape() { if (this.sel.size) { this.sel.clear(); shell().refreshOptions(); this.redraw(); } return true; }
  wantsSnap() { return !this.drag; }

  pointAt(e              , v                ) {
    const pts = this.topo?.points || [];
    let best                                  = null;
    pts.forEach((p, i) => { const d = G.dist([p[0], p[1]], e.raw) * v.k; if (d < 8 && (!best || d < best.d)) best = { i, d }; });
    return (best                                   )?.i ?? null; // (set in the callback above, which TypeScript does not follow)
  }
  setPoints(pts        , label        ) { if (this.topo) app.doc.run(label, () => app.doc.setEl(this.topoId, { points: pts })); }
  setElevation(x        ) {
    const z = this.levelZ() + x;
    this.setPoints(this.points.map((p, i) => (this.sel.has(i) ? [p[0], p[1], z] : p)), 'Point Elevation');
  }
  onDown(e              , v                ) {
    if (e.button !== 0) return;
    const hit = this.pointAt(e, v);
    if (hit == null) {
      this.sel.clear();
      this.setPoints([...this.points, [e.p[0], e.p[1], this.levelZ() + this.elev]], 'Add Point');
      shell().refreshOptions();
      return;
    }
    if (e.shift || e.ctrl) { if (this.sel.has(hit)) this.sel.delete(hit); else this.sel.add(hit); } else if (!this.sel.has(hit)) { this.sel.clear(); this.sel.add(hit); }
    this.drag = { start: e.p, moved: false };
    shell().refreshOptions();
    this.redraw();
  }
  onMove(e              ) {
    if (this.drag && G.dist(e.p, this.drag.start) > 1) { this.drag.moved = true; this.drag.cur = e.p; }
    this.redraw();
  }
  onUp(e              ) {
    const d = this.drag;
    this.drag = null;
    if (!d?.moved) return;
    const delta = G.sub(e.p, d.start);
    this.setPoints(this.points.map((p, i) => (this.sel.has(i) ? [p[0] + delta[0], p[1] + delta[1], p[2]] : p)), 'Move Points');
  }
  onKey(ev               ) {
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.sel.size) {
      ev.preventDefault();
      const pts = this.points.filter((_, i) => !this.sel.has(i));
      if (pts.length < 3) { shell().toast('A terrain needs at least three points.', 'warn'); return true; }
      this.sel.clear();
      this.setPoints(pts, 'Delete Points');
      shell().refreshOptions();
      return true;
    }
    return false;
  }
  drawOverlay(g            , v                ) {
    const pts = this.topo?.points || [];
    const delta = this.drag?.moved && this.drag.cur ? G.sub(this.drag.cur, this.drag.start) : null;
    drawPoints(g, v, pts.map((p, i) => (delta && this.sel.has(i) ? [p[0] + delta[0], p[1] + delta[1], p[2]] : p)), this.sel);
  }
}

// ---------------------------------------------------------------- import survey points
/** What the import's Move choice does in this project (the action civil.importPoints): by its survey point once it has one. */
export function recenterLabel(doc                                                              ) {
  return doc.settings.survey ? 'Move the survey by the project\'s survey point, as the surveys imported before (keep elevations)' : 'Move the survey near the project origin (keep elevations)';
}

export function importPointsDialog() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.csv,.txt,.xyz,.pnezd';
  inp.onchange = async () => {
    const file = inp.files?.[0];
    if (!file) return;
    const text = await file.text();
    const { h } = app.dialogs;
    let order = 'auto', units = 'm', recenter = true;
    app.dialogs.modal({
      title: `Import Survey Points — ${file.name}`, width: 460,
      build: (b             ) => {
        const sel = (label        , value        , options                                  , onChange                         ) => {
          const s = h('select', { onchange: (ev                               ) => onChange(ev.target.value) }, ...options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
          return h('div', { class: 'row' }, h('label', {}, label), s);
        };
        const sample = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 4).join('\n');
        b.append(
          h('pre', { class: 'note', style: 'max-height:80px;overflow:auto;margin:0 0 8px' }, sample),
          sel('Columns', order, [['auto', 'Detect (X Y Z, or P E N Z)'], ['XYZ', 'X Y Z'], ['PENZ', 'Point, Easting, Northing, Z'], ['PNEZ', 'Point, Northing, Easting, Z'], ['NEZ', 'Northing, Easting, Z']], (v) => { order = v; }),
          sel('Units', units, [['m', 'Metres'], ['mm', 'Millimetres'], ['ft', 'Feet']], (v) => { units = v; }),
          h('label', { class: 'row', style: 'gap:6px' }, h('input', { type: 'checkbox', checked: true, onchange: (ev                              ) => { recenter = ev.target.checked; } }), recenterLabel(app.doc)),
        );
      },
      buttons: [
        {
          label: 'Import', primary: true,
          run: () => {
            const lv = shell().activeView?.view?.levelId || app.doc.levels()[0].id;
            return actions.run('civil.importPoints', { text, order, units, recenter, levelId: lv }).then(({ id, points, shift }) => {
              if (app.tool?.name === 'toposolid') shell().setTool(null);
              openSitePlan(lv);
              shell().setSelection([id]);
              shell().activeView?.zoomToFit?.();
              shell().toast(`Imported ${points} points${recenter ? ` (moved by E ${fmtLen(-shift[0])}, N ${fmtLen(-shift[1])})` : ''}.`, 'info');
              return true;
            }, (e) => { shell().toast(e.message, 'err'); return false; });
          },
        },
        { label: 'Cancel' },
      ],
    });
  };
  inp.click();
}
