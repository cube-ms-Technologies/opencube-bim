// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Massing commands shared by the massing plugins: sketches, the building tool, the Massing
// Settings dialog and the floor stack.
import { app, listed, actions } from '../../src/plugin.js';
import { SketchTool, PointTool, opt } from '../../src/plugin/tools.js';
import { h, numIn, select, shell } from '../../src/plugin/ui.js';
import { fmtLen } from '../../src/core/units.js';
import { settingsTabs, settingsRows } from './settings.js';
import { ensureMassing, massingSettings, TYPOLOGIES, TYPOLOGY_PARAM_LABEL, ROOFS } from './catalog.js';
import { footprintOf, stackOf } from './geom.js';
import { massingChanged } from './drawn.js';
                                                   
                                                            
                                                                              
                                                                
                                                 
                                                     
                                                           

/** What the Building tool remembers (app.toolMemory.building): its typology, each typology's sizes, its floors, floor height (mm), function and roof, as last set. */
                                                                                                                                            
                                   
                                                    
 

export const doc = ()      => app.doc;
export const selMasses = () => [...app.selection].map((id) => doc().el(id)).filter((e)                  => e?.cat === 'mass');

// What else is brought up to date when the massing is drawn again: redrawn.add(fn).
export const redrawn = listed            ('massing.redrawn');
export function redraw() {
  massingChanged();
  for (const c of shell().controllers.values()) c.invalidate?.();
  for (const fn of redrawn.all()) fn();
}

export function needView(threeD = true) {
  const v = shell().activeView;
  if (v?.kind === 'plan' || (threeD && v?.kind === '3d')) return v;
  shell().toast(threeD ? 'Open a plan or 3D view first.' : 'Open a plan view first.', 'warn');
  return null;
}

// ------------------------------------------------------------------ sketches and tools
export function sketch(kind        ) {
  if (!needView()) return;
  ensureMassing(doc());
  shell().setTool(new SketchTool(kind));
}

// Parametric buildings placed with a click: typology, size, floors and function in Tool Options.
export class BuildingTool extends PointTool {
  /** The typology placed (TYPOLOGIES). */
                        
  /** The sizes of each typology, by typology. */
                                                 
                         
                         
  /** The function of its floors. */
                     
  /** The kind of roof ('flat', 'gable', 'hip', 'shed'). */
                       
                                 
  constructor(type = 'bar') {
    super('mass', 'Building');
    this.typeCat = null;
    const mem                          = app.toolMemory?.building || {};
    this.btype = mem.btype || type;
    this.dims = { ...Object.fromEntries(Object.entries(TYPOLOGIES).map(([k, t]) => [k, { ...t.def }])), ...(mem.dims || {}) };
    this.floors = mem.floors || 6; this.floorH = mem.floorH || 3000; this.fn = mem.fn || 'residential'; this.roof = mem.roof || 'flat';
  }
  get type() { return null; }
  remember() { if (app.toolMemory) app.toolMemory.building = { btype: this.btype, dims: this.dims, floors: this.floors, floorH: this.floorH, fn: this.fn, roof: this.roof }; }
  start() {
    if (!this.planLevel()) { this.exit(); return; }
    ensureMassing(doc());
    this.setPrompt(`Click to place the ${TYPOLOGIES[this.btype].label.toLowerCase()}. Space rotates 90°; size, floors and function are in Tool Options.`);
  }
  gen(p      )          { return { type: this.btype, c: p, rot: this.rot, ...this.dims[this.btype] }; }
  props(p      , v                ) {
    const stack = this.btype === 'podiumTower'
      ? [{ fn: 'retail', n: 3, h: 4500 }, { fn: this.fn, n: Math.max(1, this.floors - 3), h: this.floorH, inset: this.dims.podiumTower.inset ?? 7000 }]
      : [{ fn: this.fn, n: this.floors, h: this.floorH }];
    return { cat: 'mass', levelId: this.levelOf(v) ?? undefined, gen: this.gen(p), stack, roof: this.roof === 'flat' ? undefined : this.roof, name: '' };
  }
  footprint(p      ) { return footprintOf({ gen: this.gen(p) })[0]?.outer || [p]; }
  onDown(e              , v                ) { this.remember(); app.doc.run(TYPOLOGIES[this.btype].label, () => this.create(e.p, v)); }
  options() {
    const out               = [opt.select('', this.btype, Object.entries(TYPOLOGIES).filter(([k]) => k !== 'line').map(([k, t]) => [k, t.label]), (v        ) => { this.btype = v; shell().refreshOptions?.(); this.redraw(); }, { name: 'Typology' })];
    for (const k of TYPOLOGIES[this.btype].params) out.push(opt.len(`${TYPOLOGY_PARAM_LABEL[k]}:`, this.dims[this.btype][k] ?? 0, (v        ) => { if (v > 0) { this.dims[this.btype][k] = v; this.redraw(); } }));
    out.push(opt.num('Floors:', this.floors, (v        ) => { this.floors = Math.max(1, Math.round(v)); }));
    out.push(opt.len('Floor Height:', this.floorH, (v        ) => { if (v > 0) this.floorH = v; }));
    out.push(opt.select('Function:', this.fn, massingSettings(doc()).functions.map((f) => [f.id, f.name]), (v        ) => { this.fn = v; }));
    out.push(opt.select('Roof:', this.roof, ROOFS, (v        ) => { this.roof = v; }));
    return out;
  }
}

export function buildingTool() { if (needView()) shell().setTool(new BuildingTool()); }
// Massing Settings: tabs, each with the rows plugins add to it (settings.js).
export function settingsDialog() {
  const d = doc();
  ensureMassing(d);
  const S = massingSettings(d);
  const s                        = structuredClone({ ...(d.settings.massing || {}) });
  const cur = (k        ) => s[k] ?? S[k];
  const set = (k        ) => (v         ) => { s[k] = v; };
  const tabs = settingsTabs.all().sort((a, b) => a.order - b.order).map((t) => [t.id, t.label]);
  let tab = tabs[0][0];
  let body             ;
  const render = () => {
    body.innerHTML = '';
    body.append(h('div', { class: 'row', style: 'gap:4px;margin-bottom:10px' }, ...tabs.map(([k, l]) => h('button', { class: `btn${k === tab ? ' primary' : ''}`, onclick: () => { tab = k; render(); } }, l))));
    for (const r of settingsRows.all().filter((x) => x.tab === tab).sort((a, b) => a.order - b.order)) r.build({ body, s, S, cur, set, render, doc: d });
  };
  app.dialogs.modal({
    title: 'Massing Settings', width: 640,
    build: (b             ) => { body = b; render(); },
    buttons: [{ label: 'OK', primary: true, run: () => actions.run('massing.setSettings', s).then(() => { redraw(); }, (e) => { shell().toast(e.message, 'err'); return false; }) }, { label: 'Cancel' }],
  });
}

// ------------------------------------------------------------------ floor stack
export function editStackDialog() {
  const d = doc();
  const m = selMasses()[0];
  if (!m) { shell().toast('Select a mass to edit its floors.', 'warn'); return; }
  const S = massingSettings(d);
  const st = stackOf(m).map((g) => ({ ...g }));
  let body             ;
  const render = () => {
    body.innerHTML = '';
    const tbl = h('table', { class: 'grid' }, h('tr', {}, ...['Group (bottom up)', 'Function', 'Floors', 'Floor height (mm)', 'Inset (mm)', ''].map((x) => h('th', {}, x))));
    st.forEach((g, i) => {
      tbl.append(h('tr', {}, h('td', {}, String(i + 1)),
        h('td', {}, select(S.functions.map((f) => [f.id, f.name]), g.fn, (v        ) => { g.fn = v; })),
        h('td', {}, numIn(g.n, (v        ) => { g.n = Math.max(0, Math.round(v)); }, { style: 'width:60px' })),
        h('td', {}, numIn(g.h, (v        ) => { g.h = v; })),
        h('td', {}, numIn(g.inset || 0, (v        ) => { g.inset = Math.max(0, v); })),
        h('td', {}, h('button', { class: 'btn', onclick: () => { if (st.length > 1) { st.splice(i, 1); render(); } } }, '−'))));
    });
    const total = st.reduce((s, g) => s + g.n, 0), H = st.reduce((s, g) => s + g.n * g.h, 0);
    body.append(tbl, h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn', onclick: () => { st.push({ ...st[st.length - 1] }); render(); } }, 'Add Group'),
      h('span', { class: 'note' }, `${total} floors, ${fmtLen(H)}. An inset shrinks that group's floor plates (podium and tower, terraces).`)));
  };
  app.dialogs.modal({
    title: `Floor Stack — ${m.name || 'Mass'}`, width: 600,
    build: (b             ) => { body = b; render(); },
    buttons: [{ label: 'OK', primary: true, run: () => actions.run('massing.setStack', { mass: m.id, stack: st }).catch((e) => { shell().toast(e.message, 'err'); return false; }) }, { label: 'Cancel' }],
  });
}
