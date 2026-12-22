// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Custom Object (Architecture > Objects > Custom Object): Object Class and Properties (dialogs.js),
// a name, then the custom object editor in the project's own views with the rest of the model
// faint. Edit Custom Object (or a double-click) reopens the editor. The whole session is one undo
// step. The model side is plugins/families-runtime/inplace.js.
import * as G from '../../../src/core/geom.js';
import { isPlainNumber } from '../../families-runtime/public.js';
import { app } from '../../../src/plugin.js';
import { Tool, opt, SketchTool, viewWorkPlane } from '../../../src/plugin/tools.js';
import { catLabel } from '../../../src/plugin/model.js';
import { icon, esc, shell } from '../../../src/plugin/ui.js';
import { fmtLen } from '../../../src/core/units.js';
import { ensurePlanForLevel } from '../../../src/model/ops.js';
import * as IP from '../../families-runtime/inplace.js';
import { wpPoint, LEVEL_WP, hullXY, profileLoops } from '../../families-runtime/forms.js';
import { buildSolid, resolveValues, paramNames } from '../../families-runtime/build.js';
import { categoryDialog, nameDialog, familyTypesDialog } from './dialogs.js';
import { formParams } from './formParams.js';
                                                                     
                                                               
                                                               
                                                                                
                                                                              
                                                           
                                                                                                                
                                                                 
                                                                   
                                                                                   
                                                               

// ---------------------------------------------------------------- what this module reads of the views, the shell and the sketch, as types
/** A view's controller as the custom object editor reads it (src/tools/tool.js): a plan, a section or elevation, or a 3D view, with a 3D view's camera and the face under a screen point (three's hit). */
                                          
               
                                            
 
/** What the Properties palette gives a row's set: a number (a length), Yes/No, or a text (an option's value, a name). */
/** The Properties palette's helpers a tool's propsPanel is given: the rows for some records, each change given back with its row. */
                                                                                                                               
/** A form's outline in a view: the convex hull of its mesh, in the view's coordinates. */
                                                                        
/** What SketchTool's loops() finds in a sketch: its closed loops, each with its points, or its one open path, or what is wrong with it. */
                                                                                          
/** A new form starts on the view's level working plane, where the view has one (views.workPlane): its storey and offset. */
export function seedFormPlane(tool                                                          , v                            ) {
  if (!v?.view || (v.kind !== 'plan' && v.kind !== '3d')) return;
  const plane = viewWorkPlane();
  const F = plane?.frame(v);
  const levelId = v.kind === 'plan' ? v.view.levelId : F?.levelId;
  if (!plane || !F?.set || !F.horizontal || !levelId) return;
  const h = plane.place(v, levelId);
  if (h) { tool.wpLevel = h.levelId; tool.wpOffset = h.offset; }
}

const toast = (m        , k            ) => app.ui?.toast?.(m, k);
const SEL = '#1f6fe5';
const VOID = '#e0731c';
const FORMS                     = [['extrusion', 'Extrusion'], ['blend', 'Blend'], ['revolve', 'Revolve'], ['sweep', 'Sweep']];

// ---------------------------------------------------------------- the session
class Session {
                   
  /** The custom object's element, and whether the session made it. */
                       
                         
  /** The last undo step before the session: Cancel Object rolls back to it, Finish Object makes one step of what follows. */
                                
  /** The steps there were to redo when it began. */
                            
  /** The selected form's index, or null. */
                             
  constructor(doc     , elId        , isNew         , mark                 ) { this.doc = doc; this.elId = elId; this.isNew = isNew; this.mark = mark; this.sel = null; this.redo0 = [...doc.redoStack]; }
  // steps undone inside the session cannot be redone once it ends
  dropRedo() { this.doc.redoStack = this.doc.redoStack.filter((e) => this.redo0.includes(e)); }
  get el() { return this.doc.el(this.elId); }
  get fam()                { return IP.famOf(this.doc, this.el)                 ; } // (the object's record, as the editor reads and writes it)
  get name() { return this.fam?.name || 'Custom Object'; }
  get typeValues()         { return this.doc.type(this.el?.typeId)?.values || {}; }
  form(i                = this.sel)                    { const f = i == null ? null : this.fam?.solids?.[i]; if (!f && i === this.sel) this.sel = null; return f || null; }
}

                                      
                        
                                                                                                                               
                             
   
 

const live = ()                 => {
  const s = app.inplace;
  return s && s.doc === app.doc && s.el ? s : null;
};
export const inPlaceSession = live;

// What "no tool" is while a session runs (tools.idle in index.js): the custom object editor.
export function inPlaceIdle()                     {
  const s = live();
  if (!s) { app.inplace = null; return null; }
  return new InPlaceTool(s);
}

function refreshAll() {
  for (const c of app.ui?.controllers?.values() || []) c.schedule?.(true);
  app.ui?.refreshRibbon?.();
  app.ui?.refreshOptions?.();
  app.props?.refresh?.();
}

function begin(elId        , isNew         , mark                 ) {
  app.inplace = new Session(app.doc, elId, isNew, mark);
  shell().setSelection([]);
  shell().setTool(null);
  refreshAll();
}

function startLevel() {
  const v = app.ui?.activeView;
  const doc = app.doc;
  return (v?.kind === 'plan' && v.view?.levelId) || (v?.kind === '3d' && v.drawLevelId?.()) || (doc.level(app.lastPlanLevel) && app.lastPlanLevel) || doc.levels()[0]?.id || null;
}

// Architecture > Objects > Custom Object
export async function modelInPlace() {
  if (live()) { toast('You are already editing a custom object: Finish Object or Cancel Object first.', 'warn'); return; }
  const doc = app.doc;
  const levelId = startLevel();
  if (!levelId) { toast('The project needs a storey first.', 'warn'); return; }
  let last = 'generic';
  try { last = app.prefs?.inPlaceCategory || last; } catch { /* no saved preference */ }
  const choice = await categoryDialog({ category: last });
  if (!choice) return;
  const name = (await nameDialog(IP.uniqueFamilyName(doc, `${catLabel(choice.category, false)} 1`)))?.trim();
  if (!name) return;
  if ([...doc.c.families.values()].some((f) => f.name === name)) { toast(`The name "${name}" is already in use by an object in this project.`, 'err'); return; }
  try { app.prefs.inPlaceCategory = choice.category; } catch { /* preferences not saved */ }
  const mark = IP.undoMark(doc);
  let el             ;
  doc.run('Custom Object', () => { el = IP.createInPlace(doc, { category: choice.category, fparams: choice.fparams, name, levelId }); });
  begin(el.id, true, mark);
  toast(`Modelling "${name}" (${catLabel(choice.category, false)}) as a custom object: create forms, then Finish Object.`, 'info');
}

// Selected: <class> > Edit Custom Object, or a double-click on the element
export function editInPlace(id         ) {
  if (live()) { toast('Finish or cancel the custom object you are editing first.', 'warn'); return; }
  const doc = app.doc;
  const el = doc.el(id || [...(app.selection || [])].find((x        ) => doc.el(x)?.cat === 'inplace'));
  if (!el || !IP.isInPlace(el)) { toast('Select a custom object to edit it.', 'warn'); return; }
  if (!IP.famOf(doc, el)) { toast('This element has lost its custom object definition.', 'err'); return; }
  begin(el.id, false, IP.undoMark(doc));
}

export function finishModel() {
  const s = live();
  if (!s) { app.inplace = null; return false; }
  const fam = s.fam;
  if (!fam?.solids?.length) { toast('The custom object has no forms yet: create an Extrusion, Blend, Revolve or Sweep, or Cancel Object.', 'warn'); return false; }
  if (app.regen.get(s.elId)?.empty) { toast('The forms make no solid geometry (only voids, or forms with errors). Add a solid form, or Cancel Object.', 'warn'); return false; }
  IP.squashSince(s.doc, s.mark, `${s.isNew ? 'Custom Object' : 'Edit Custom Object'}: ${fam.name}`);
  s.dropRedo();
  app.inplace = null;
  shell().setTool(null);
  shell().setSelection([s.elId]);
  refreshAll();
  return true;
}

export function cancelModel() {
  const s = live();
  app.inplace = null;
  if (!s) { shell().setTool(null); return; }
  shell().setTool(null);
  IP.rollbackSince(s.doc, s.mark);
  s.dropRedo();
  shell().setSelection(!s.isNew && s.doc.el(s.elId) ? [s.elId] : []);
  refreshAll();
}

async function familyCategory(s         ) {
  const fam = s.fam;
  if (!fam) return;
  const r = await categoryDialog({ category: fam.category, fparams: fam.fparams, intro: `"${fam.name}" is a ${catLabel(fam.category ?? '', false)} custom object. A new layer changes how it shows, schedules and exports.` });
  if (!r || !live()) return;
  app.doc.run('Object Layer and Properties', () => IP.setCategory(app.doc, s.elId, r.category, r.fparams));
  refreshAll();
}

async function familyTypes(s         ) {
  const fam = s.fam;
  if (!fam) return;
  const r = await familyTypesDialog(fam, s.typeValues);
  if (!r || !live()) return;
  try { app.doc.run('Object Types', () => IP.setFamilyParams(app.doc, s.elId, r.params, r.values, r.solids                 )); } catch (err) { toast((err         ).message, 'err'); }
  refreshAll();
}

// Commands that stay available while modelling a custom object (views, undo, reference lines...).
const PASS = new Set(['undo', 'redo', 'select', 'zoomFit', 'zoomOut', 'zoomSel', 'view3d', 'section', 'elevation', 'tileViews', 'tabViews', 'popOutView', 'closeInactive', 'vg', 'viewRange',
  'thinLines', 'theme', 'shortcuts', 'about', 'props', 'save', 'saveAs', 'refplane', 'measure', 'resetTemp', 'tempHideElements', 'isolateElements', 'tempHideCategory', 'isolateCategory',
  'sectionBox', 'selectionBox', 'newPlan', 'materials', 'units', 'snapsSettings', 'workPlane', 'pickWorkPlane', 'showWorkPlane']);
function gate(s         , id        ) {
  if (id === 'undo' && !IP.changedSince(s.doc, s.mark)) { toast('Nothing more to undo in this custom object. Cancel Object discards it.'); return true; }
  if (PASS.has(id) || id.startsWith('panel.') || id.startsWith('snap')) return false;
  toast('Not available while editing a custom object: Finish Object or Cancel Object first.', 'warn');
  return true;
}

// a sweep's profile from its spec (shared with the Object Editor and the form engine)
export { profileLoops };

function header(body             , ic        , top        , bottom        ) {
  const d = document.createElement('div');
  d.className = 'type-selector static';
  d.innerHTML = `<div class="type-thumb">${icon(ic, 36)}</div><div class="type-names"><div class="type-fam">${esc(top)}</div><div class="type-name">${esc(bottom)}</div></div>`;
  body.append(d);
}
const noteEl = (t        ) => { const d = document.createElement('div'); d.className = 'props-empty'; d.textContent = t; return d; };

// ---------------------------------------------------------------- views
const isHorizontal = (wp                       ) => Math.abs(Math.abs((wp || LEVEL_WP).n[2]) - 1) < 1e-6;

// World point -> a plan's or a section's own 2D coordinates.
function viewMapper(v                            )                                     {
  if (v?.kind === 'plan') return (w) => [w[0], w[1]];
  if (v?.kind === 'section') {
    const geo = v.geometry?.();
    if (!geo) return null;
    return (w) => [(w[0] - geo.a[0]) * geo.d[0] + (w[1] - geo.a[1]) * geo.d[1], w[2]];
  }
  return null;
}

function hull2(pts            )             {
  const flat           = [];
  for (const p of pts) flat.push(p[0], p[1], 0);
  return hullXY(flat);
}

// Outline of each form seen in a view: [{ index, void, hull }]
function formOutlines(s         , map                                    )                {
  const g = app.regen.get(s.elId);
  if (!g || !map) return [];
  return (g.forms || []).map((f                                                  ) => {
    const pts             = [];
    for (let i = 0; i < f.pos.length; i += 3) pts.push(map([f.pos[i], f.pos[i + 1], f.pos[i + 2]]));
    return { index: f.index, void: !!f.void, hull: hull2(pts) };
  });
}

function pickOutline(outlines               , p           , tol        )                {
  let best = null;
  for (const o of outlines) {
    if (o.hull.length < 3) continue;
    const inside = G.pointInPoly(p, o.hull);
    const d = inside ? 0 : G.polyDistance(p, o.hull, true);
    if (d > tol) continue;
    const area = Math.abs(G.polyArea(o.hull));
    if (!best || d < best.d - 1e-6 || (Math.abs(d - best.d) < 1e-6 && area < best.area)) best = { index: o.index, d, area };
  }
  return best ? best.index : null;
}

// ---------------------------------------------------------------- the custom object editor (idle tool)
class InPlaceTool extends Tool {
  /** Move or Copy of the selected form, and the point it is moved from once clicked. */
                                       
                              
                         
                        
                       
                     
  constructor(s         ) {
    super();
    this.s = s;
    this.name = 'inplace';
    this.label = 'Custom Object';
    this.cursor = 'default';
    this.mode = null; // 'move' | 'copy' a form
    this.base = null;
  }

  get isSketch() { return true; } // stays on when other views are activated; Esc does not end it
  wantsSnap() { return !!this.mode; }
  snapRef() { return this.base; }
  start() { this.status(); }

  status() {
    const f = this.s.form();
    this.setPrompt(this.mode ? (this.base ? `${this.mode === 'move' ? 'Move' : 'Copy'}: click the point to move to.` : `${this.mode === 'move' ? 'Move' : 'Copy'} ${IP.formLabel(f)}: click the point to move from.`)
      : `Custom Object: ${this.s.name}. Create forms (Extrusion, Blend, Revolve, Sweep, solid or void); click a form to select it, double-click to edit it. Finish Object when done.`);
  }

  select(i               ) {
    this.s.sel = i;
    this.mode = null; this.base = null;
    this.status();
    refreshAll();
  }

  setMode(m                        ) {
    if (m && this.s.form() == null) { toast('Select a form first: click it, or pick it in Tool Options.', 'warn'); return; }
    this.mode = m; this.base = null;
    this.status();
    shell().refreshRibbon(); shell().refreshOptions();
    this.redraw();
  }

  contextTab() {
    const s = this.s;
    const formBtn = (k        , label        , isVoid         ) => ({ label: `${isVoid ? 'Void ' : ''}${label}`, icon: isVoid ? 'voidform' : k, big: !isVoid, run: () => startForm(s, k, isVoid) });
    return {
      title: `Custom Object (${catLabel(s.el?.category ?? 'generic', false)}): ${s.name}`,
      panels: [
        { title: 'Select', items: [{ big: true, label: 'Select', icon: 'select', on: !this.mode, run: () => this.setMode(null) }] },
        { title: 'Properties', items: [[{ label: 'Object Layer and Properties', icon: 'familycat', run: () => familyCategory(s) }, { label: 'Object Types', icon: 'familytypes', run: () => familyTypes(s) }]] },
        {
          title: 'Forms',
          items: [...FORMS.map(([k, label]) => formBtn(k, label, false)),
            { split: [{ label: 'Void Forms', icon: 'voidform', big: true, run: () => startForm(s, 'extrusion', true) }, ...FORMS.slice(1).map(([k, label]) => formBtn(k, label, true))], labels: FORMS.map(([, l]) => `Void ${l}`), title: 'Void Forms' }],
        },
        {
          title: 'Selected Form',
          items: [{ big: true, label: 'Edit Form', icon: 'editprofile', run: () => this.editSel() },
            [{ label: 'Move', icon: 'move', on: this.mode === 'move', run: () => this.setMode('move') }, { label: 'Copy', icon: 'copy', on: this.mode === 'copy', run: () => this.setMode('copy') }, { label: 'Delete', icon: 'delete', run: () => this.deleteSel() }]],
        },
        { title: 'Guides', items: [[{ label: 'Reference Line', icon: 'refplane', run: () => app.commands.run('refplane') }, { label: 'Set Working Plane', icon: 'workplane', run: () => app.commands.run('workPlane') }]] },
        { title: 'Custom Object', items: [{ big: true, label: 'Finish Object', icon: 'finish', run: () => finishModel() }, { big: true, label: 'Cancel Object', icon: 'cancel', run: () => cancelModel() }] },
      ],
    };
  }

  options() {
    const s = this.s, fam = s.fam;
    const out = [opt.info(`${catLabel(s.el?.category ?? 'generic', false)}: ${s.name}`)];
    if (fam?.solids?.length) {
      out.push(opt.select('Form:', s.sel == null ? '' : String(s.sel), [['', '<none>'], ...fam.solids.map((f, i)                   => [String(i), IP.formLabel(f)])], (v        ) => this.select(v === '' ? null : Number(v))));
    } else out.push(opt.info('No forms yet: Extrusion, Blend, Revolve or Sweep'));
    return out;
  }

  // Properties palette: the selected form's properties, or the family's
  propsPanel(body             , props              ) {
    const s = this.s, fam = s.fam;
    if (!fam) return;
    const f = s.form();
    if (f) {
      const label = (f.kind && (IP.FORM_LABEL                          )[f.kind]) || 'Form';
      header(body, f.void ? 'voidform' : f.kind || 'form', `${f.void ? 'Void ' : ''}${label}`, IP.formLabel(f));
      const params = formParams(fam, f.kind).filter((p) => !p.when || p.when(f));
      body.append(props.grid(params, [f], (p, v) => {
        const cur = s.form(), i = s.sel;
        const patch = cur && p.set?.(v, cur);
        if (!patch || i == null) { app.props.refresh(); return; }
        try { app.doc.run('Change Form', () => IP.updateForm(app.doc, s.elId, i, patch)); } catch (err) { toast((err         ).message, 'err'); }
        const err = app.regen.get(s.elId)?.errors?.find((e                                  ) => e.index === s.sel);
        if (err) toast(`${IP.formLabel(s.form())}: ${err.error}`, 'warn');
      }));
      return;
    }
    header(body, 'inplace', `${catLabel(fam.category ?? '', false)} (Custom)`, fam.name);
    const rec = { name: fam.name, category: catLabel(fam.category ?? '', true), forms: fam.solids.length, params: (fam.params || []).length };
    const params                        = [
      { key: 'name', label: 'Name', group: 'Identification', kind: 'text', get: (r) => r.name, set: (v) => ({ name: v }) },
      { key: 'category', label: 'Layer', group: 'Identification', kind: 'ro', readonly: true, get: (r) => r.category },
      { key: 'forms', label: 'Forms', group: 'Other', kind: 'ro', readonly: true, get: (r) => String(r.forms) },
      { key: 'params', label: 'Object Properties', group: 'Other', kind: 'ro', readonly: true, get: (r) => String(r.params) },
    ];
    body.append(props.grid(params, [rec], (p, v) => {
      if (p.key !== 'name' || !String(v).trim()) return;
      app.doc.run('Rename Custom Object', () => IP.renameInPlace(app.doc, s.elId, String(v).trim()));
      refreshAll();
    }));
    body.append(noteEl('Click a form to see and change its properties. Object Types adds properties; Object Layer and Properties changes the layer.'));
  }

  editSel() {
    const i = this.s.sel;
    if (this.s.form() == null || i == null) { toast('Select a form to edit: click it, or pick it in Tool Options.', 'warn'); return; }
    startFormEdit(this.s, i);
  }

  deleteSel() {
    const s = this.s;
    const i = s.sel;
    if (s.form() == null || i == null) { toast('Select a form to delete.', 'warn'); return; }
    app.doc.run('Delete Form', () => IP.deleteForm(app.doc, s.elId, i));
    this.select(null);
  }

  sketchCommand(id        ) {
    if (id === 'delete') { this.deleteSel(); return true; }
    if (id === 'move' || id === 'copy') { this.setMode(id); return true; }
    if (id === 'editInPlace' || id === 'modelInPlace') { toast('You are editing a custom object: Finish Object or Cancel Object first.', 'warn'); return true; }
    return gate(this.s, id);
  }

  escape() {
    if (this.mode) { this.setMode(null); return true; }
    if (this.s.sel != null) this.select(null);
    return true;
  }

  onKey(ev               ) {
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.s.form() != null) { ev.preventDefault(); this.deleteSel(); return true; }
    return false;
  }

  // ---- picking and moving forms in plans and sections
  onDown(e              , v         ) {
    if (this.mode) { this.moveClick(e, v); return; }
    const map = viewMapper(v);
    if (!map) return;
    this.select(pickOutline(formOutlines(this.s, map), e.raw || e.p, 8 / (v.k || 1)));
  }

  onDbl(e              , v         ) {
    const map = viewMapper(v);
    const i = map && pickOutline(formOutlines(this.s, map), e.raw || e.p, 8 / (v.k || 1));
    if (i != null) { this.s.sel = i; startFormEdit(this.s, i); }
  }

  moveClick(e              , v         ) {
    const s = this.s;
    if (!this.base) { this.base = e.p; this.status(); return; }
    const d = G.sub(e.p, this.base);
    let w          ;
    if (v.kind === 'plan') w = [d[0], d[1], 0];
    else if (v.kind === 'section') {
      const geo = v.geometry?.();
      if (!geo) return;
      w = [geo.d[0] * d[0], geo.d[1] * d[0], d[1]];
    } else return;
    const el = s.el;
    if (!el) return;
    const F = IP.frameOf(app.doc, el);
    const dl = IP.dirToLocal(F, w);
    const f = s.form();
    if (!f) return;
    const wp = f.wp || LEVEL_WP;
    const moved = { ...wp, o: [wp.o[0] + dl[0], wp.o[1] + dl[1], wp.o[2] + dl[2]] };
    const copy = this.mode === 'copy';
    let idx = s.sel;
    const at = s.sel;
    if (at == null) return;
    app.doc.run(copy ? 'Copy Form' : 'Move Form', () => {
      if (copy) { const { name, ...rest } = f; void name; idx = IP.addForm(app.doc, s.elId, { ...rest, wp: moved }               ); } else IP.updateForm(app.doc, s.elId, at, { wp: moved }                        );
    });
    this.s.sel = idx;
    this.base = null;
    if (!copy) this.mode = null;
    this.status();
    refreshAll();
  }

  // ---- 3D
  on3dDown(sx        , sy        , _e            , v         ) {
    if (this.mode) { toast('Move and copy forms in a plan, section or elevation.', 'warn'); this.setMode(null); return true; }
    this.select(this.pick3d(sx, sy, v));
    return true;
  }
  on3dDbl(sx        , sy        , _e            , v         ) {
    const i = this.pick3d(sx, sy, v);
    if (i != null) { this.s.sel = i; startFormEdit(this.s, i); }
    return true;
  }
  pick3d(sx        , sy        , v         )                {
    const hit = v.pick?.(sx, sy);
    if (!hit || hit.object?.userData?.id !== this.s.elId) return null;
    const p = [hit.point.x * 1000, hit.point.y * 1000, hit.point.z * 1000];
    const g = app.regen.get(this.s.elId);
    let best = null;
    for (const f of g?.forms || []) {
      if (f.void) continue;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < f.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], f.pos[i + k]); hi[k] = Math.max(hi[k], f.pos[i + k]); }
      if (![0, 1, 2].every((k) => p[k] >= lo[k] - 2 && p[k] <= hi[k] + 2)) continue;
      const vol = (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]);
      if (!best || vol < best.vol) best = { index: f.index, vol };
    }
    return best ? best.index : null;
  }
  draw3d(ctx                          , v         ) {
    const project = v.project, dpr = v.dpr ?? 1;
    if (!v.cam || !project) return;
    const outlines = formOutlines(this.s, (w) => { const q = project(w); return [q[0], q[1]]; });
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const o of outlines) {
      if (!o.void && o.index !== this.s.sel) continue;
      ctx.beginPath();
      o.hull.forEach((p, i) => { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.closePath();
      ctx.strokeStyle = o.index === this.s.sel ? SEL : VOID;
      ctx.lineWidth = o.index === this.s.sel ? 2 : 1.2;
      ctx.setLineDash(o.void ? [5, 3] : []);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawOverlay(g            , v         ) {
    const map = viewMapper(v);
    if (!map) return;
    for (const o of formOutlines(this.s, map)) {
      if (!o.void && o.index !== this.s.sel) continue;
      g.pl(o.hull, true, { color: o.index === this.s.sel ? SEL : VOID, w: o.index === this.s.sel ? 2.2 : 1.2, dash: o.void ? [5, 3] : [] });
      if (this.mode && this.base && v.cursor && o.index === this.s.sel) {
        const d = G.sub(v.cursor, this.base);
        g.pl(o.hull.map((p) => G.add(p, d)), true, { color: SEL, w: 1.2, dash: [6, 3] });
        g.line(this.base, v.cursor, { dash: [5, 3] });
        g.tempDim?.(this.base, v.cursor, fmtLen(G.len(d)), { offset: 16 });
      }
    }
  }

  // the rest of the model is faint while modelling in place: plans go faint around the element,
  // 3D views, sections and elevations show the rest of the model as glass
  dimsBase(v                            ) { return v?.kind === 'plan' ? { keep: [this.s.elId] } : false; }
  sceneOpts() { return { ghost: true, keepId: this.s.elId }; }
  sectionSceneOpts() { return this.sceneOpts(); }
}

// ---------------------------------------------------------------- sketching a form
function startForm(s         , kind        , isVoid         ) {
  const v = shell().activeView;
  if (!v || !['plan', '3d', 'section'].includes(v.kind)) { toast('Sketch forms in a plan, section, elevation or 3D view.', 'warn'); return; }
  shell().setTool(new FormSketchTool(s, kind, isVoid));
}

function startFormEdit(s         , i        ) {
  const f = s.form(i);
  if (!f) return;
  const wp            = f.wp || LEVEL_WP;
  const v = shell().activeView;
  if (isHorizontal(wp)) {
    if (!(v?.kind === 'plan' || v?.kind === '3d')) {
      const doc = app.doc;
      const lv = wp.ref?.kind === 'level' && doc.level(wp.ref.id) ? wp.ref.id : s.el?.levelId;
      const pv = lv ? ensurePlanForLevel(lv) : null;
      if (!pv) { toast('Open a plan view to edit this form.', 'warn'); return; }
      shell().openView(pv.id);
    }
  } else if (!(v?.kind === 'section' && sameVerticalPlane(v, s, wp))) {
    const ref = wp.ref?.kind === 'view' && app.doc.view(wp.ref.id);
    if (!ref) { toast('This form was sketched in a section or elevation that no longer exists: delete and sketch it again.', 'warn'); return; }
    shell().openView(ref.id);
    if (!sameVerticalPlane(shell().activeView, s, wp)) { toast('That section has moved off the form\'s working plane: edit the form in a section along it.', 'warn'); return; }
  }
  if (f.kind) shell().setTool(new FormSketchTool(s, f.kind, !!f.void, i));
}

function sameVerticalPlane(v                                                       , s         , wp           ) {
  const geo = v?.kind === 'section' && v.geometry?.();
  const el = s.el;
  if (!geo || !el) return false;
  const F = IP.frameOf(app.doc, el);
  const n = IP.dirToWorld(F, wp.n), o = IP.toWorld(F, wp.o);
  return Math.abs(n[0] * geo.look[0] + n[1] * geo.look[1]) > 0.999 && Math.abs((o[0] - geo.a[0]) * geo.look[0] + (o[1] - geo.a[1]) * geo.look[1]) < 1;
}

// Extrusion, Blend, Revolve and Sweep: the sketch modes for forms. Lines are kept in the view's
// own coordinates (plan X/Y, or a section's along/up), and the working plane maps them into the object.
export class FormSketchTool extends SketchTool {
                     
  /** The kind of form: extrusion, blend, revolve or sweep. */
                       
                          
  /** The saved form it edits again (Edit Form), or null for a new one; loaded once that form's lines are in the sketch. */
                                   
                          
                       
                       
                        
  /** The sketch's settings (src/tools/sketch.js): its label, and closed loops (all but a sweep's path). */
                          
                                 
                        
                             
                              
  /** What is sketched now: a blend's base or top, a sweep's path, or the main loops; the lines of the blend's other loop. */
                                                  
                              
                                              
  /** A revolve's axis, and the first point of an Axis Line or a circle being drawn. */
                                   
                                      
                                
  /** The form's fields: from, to, a0, a1, mat and visible. */
                                    
                                    
  /** The view it is sketched in (sections and elevations have a plane of their own; plans and 3D views share plan X/Y), and its storey. */
                         
                                    
                          
  /** The working plane on a storey: the storey, and the offset above it. */
                                             
                           
  constructor(s         , form        , isVoid = false, editIndex                = null) {
    super('floor');
    this.s = s;
    this.form = form;
    this.isVoid = !!isVoid;
    this.editIndex = editIndex;
    this.kind = `ip-${form}`;
    this.name = `sketch-ip-${form}`;
    this.cfg = { label: `${isVoid ? 'Void ' : ''}${(IP.FORM_LABEL                          )[form]}`, typeCat: null, closed: form !== 'sweep', pick: 'lines', in3d: true };
    this.label = this.cfg.label;
    this.typeCat = null;
    this.in3d = this.drawsIn3d = true;
    this.inSections = true;
    this.phase = form === 'blend' ? 'base' : form === 'sweep' ? 'path' : 'main';
    this.other = { base: [], top: [] };
    this.axis = null;
    this.axisStart = null;
    this.p = { from: '0', to: form === 'sweep' ? '0' : '1000', a0: '0', a1: '360', mat: 'm-default', visible: '' };
    this.profileSpec = { kind: 'rect', w: 100, h: 100, d: 100, just: 'bottom' };
    this.wpLevel = null;
    this.wpOffset = 0;
  }

  get fam() { return this.s.fam; }

  start() {
    const v = this.view;
    if (!v || !['plan', '3d', 'section'].includes(v.kind)) { toast('Sketch forms in a plan, section, elevation or 3D view.', 'warn'); this.exit(); return; }
    this.viewId = v.id;
    this.vkind = v.kind === 'section' ? 'section' : 'plan';
    const el = this.s.el;
    if (!el) { this.exit(); return; }
    this.levelId = this.levelOf(v) || el.levelId || '';
    if (!this.wpLevel) {
      this.wpLevel = this.vkind === 'section' ? el.levelId : this.levelId;
      if (this.editIndex == null) seedFormPlane(this, v); // a new form starts on the view's level working plane (Set Working Plane)
    }
    if (this.editIndex != null && !this.loaded) {
      this.loaded = true;
      if (!this.loadForm(v)) { this.exit(); return; }
    }
    this.status();
    shell().refreshRibbon();
    app.props?.refresh?.();
  }

  // the sketch lives in one view's coordinates: plans and 3D share plan X/Y, a section has its own
  sameView(v                            ) { return this.vkind === 'section' ? v?.id === this.viewId : v?.kind === 'plan' || v?.kind === '3d'; }
  levelChanged(v                            ) {
    if (v?.kind === 'plan' && v.view && !this.lines.length && this.editIndex == null) this.wpLevel = v.view.levelId;
  }
  planeLevel() { return this.wpLevel; }
  planeZ() { return app.doc.elev(this.wpLevel || this.s.el?.levelId) + (this.wpOffset || 0); }

  status() {
    const what = this.form === 'blend' ? (this.phase === 'base' ? 'the base loop (then Edit Top)' : 'the top loop (then Finish)')
      : this.form === 'revolve' ? 'the boundary loop(s), and an Axis Line to turn them about'
        : this.form === 'sweep' ? 'the path (a chain of lines, open or closed); the profile is set in Properties'
          : 'closed loops (loops inside loops are holes)';
    const m = this.mode === 'circle' ? (this.start0 ? 'Click to set the radius.' : 'Circle: click the centre.')
      : this.mode === 'axis' ? (this.axisStart ? 'Click the end of the axis.' : 'Axis Line: click its start.') : null;
    this.setPrompt(m || `${this.cfg.label}: sketch ${what}${this.vkind === 'section' ? ' on this view\'s plane' : ' on the working plane'}. Then Finish (✓).`);
  }

  setMode(m        ) {
    this.axisStart = null;
    super.setMode(m);
    if (m === 'circle' || m === 'axis' || m === 'line' || m === 'rect' || m === 'polygon') this.status();
  }

  // (the tab is changed in place: the plugin API's ContextTab is read-only)
  contextTab() {
    const t = super.contextTab()           ;
    t.title = `Sketch: ${this.cfg.label}${this.form === 'blend' ? ` ${this.phase === 'top' ? 'Top' : 'Base'} Boundary` : ''}`;
    const draw = t.panels.find((p) => p.title === 'Draw');
    if (draw) {
      (draw.items             ).splice(4, 0, { label: 'Circle', icon: 'polygon', on: this.mode === 'circle', run: () => this.setMode('circle') });
      if (this.form === 'revolve') (draw.items             ).push({ label: 'Axis Line', icon: 'modelline', on: this.mode === 'axis', run: () => this.setMode('axis') });
    }
    if (this.form === 'blend') {
      t.panels.splice(1, 0, { title: 'Blend', items: [{ big: true, label: this.phase === 'top' ? 'Edit Base' : 'Edit Top', icon: 'blend', run: () => this.switchPhase() }] });
    }
    return t;
  }

  switchPhase() {
    if (this.form !== 'blend') return;
    const next = this.phase === 'base' ? 'top' : 'base';
    this.other[this.phase] = this.lines;
    this.lines = this.other[next];
    if (next === 'top' && !this.lines.length) this.lines = this.other.base.map((l) => ({ ...l, a: [...l.a], b: [...l.b] })); // start the top as a copy of the base
    this.other[next] = [];
    this.phase = next;
    this.sel.clear();
    this.setMode('modify');
    this.status();
    shell().refreshRibbon();
    this.redraw();
  }

  options() {
    const doc      = app.doc;
    const out = [opt.info(`${this.cfg.label}${this.form === 'blend' ? ` (${this.phase === 'top' ? 'top' : 'base'})` : ''}`)];
    if (this.vkind === 'section') out.push(opt.info(`Working Plane: ${doc.view(this.viewId)?.name || 'this view'}`));
    else {
      out.push(opt.select('Working Plane:', this.wpLevel || '', doc.levels().map((l) => [l.id, l.name]), (v        ) => { this.wpLevel = v; this.redraw(); }));
      out.push(opt.len('Offset:', this.wpOffset, (x        ) => { this.wpOffset = x; this.redraw(); }));
    }
    const num = (k        ) => (isPlainNumber(String(this.p[k])) ? Number(this.p[k]) : null);
    const from = num('from'), to = num('to');
    if ((this.form === 'extrusion' || this.form === 'blend') && from != null && to != null) {
      out.push(opt.len('Depth:', to - from, (x        ) => { const f = num('from'); if (f == null) return; this.p.to = String(f + x); app.props.refresh(); }));
    }
    if (this.form === 'revolve') out.push(opt.num('End Angle (°):', num('a1') ?? 360, (x        ) => { this.p.a1 = String(x); app.props.refresh(); }));
    if (this.form === 'sweep') {
      out.push(opt.select('Profile:', this.profileSpec.kind ?? 'rect', [['rect', 'Rectangle'], ['circle', 'Circle']], (v        ) => { this.profileSpec.kind = v; shell().refreshOptions(); app.props.refresh(); }));
      if (this.profileSpec.kind === 'circle') out.push(opt.len('Diameter:', this.profileSpec.d ?? 100, (x        ) => { if (x > 0) this.profileSpec.d = x; }));
      else {
        out.push(opt.len('Width:', this.profileSpec.w ?? 100, (x        ) => { if (x > 0) this.profileSpec.w = x; }));
        out.push(opt.len('Height:', this.profileSpec.h ?? 100, (x        ) => { if (x > 0) this.profileSpec.h = x; }));
      }
    }
    out.push(opt.check('Void', this.isVoid, (x         ) => { this.isVoid = x; this.cfg.label = `${x ? 'Void ' : ''}${(IP.FORM_LABEL                          )[this.form]}`; this.label = this.cfg.label; shell().refreshRibbon(); app.props.refresh(); }));
    return [...out, ...super.options().slice(1)];
  }

  // Properties palette: the form being sketched
  draft()            {
    return { kind: this.form, ...this.p, void: this.isVoid, wp: { label: this.wpLabel() }, profileSpec: this.profileSpec };
  }
  propsPanel(body             , props              ) {
    const fam = this.fam;
    if (!fam) return;
    header(body, this.isVoid ? 'voidform' : this.form, `${this.isVoid ? 'Void ' : ''}${(IP.FORM_LABEL                          )[this.form]}`, this.editIndex != null ? IP.formLabel(fam.solids[this.editIndex]) : 'New form');
    const d = this.draft();
    const params = formParams(fam, this.form).filter((p) => !p.when || p.when(d));
    body.append(props.grid(params, [d], (p, v) => {
      const patch = p.set?.(v, d);
      if (!patch) { app.props.refresh(); return; }
      for (const [k, val] of Object.entries(patch)) {
        if (k === 'void') { this.isVoid = val           ; this.cfg.label = `${val ? 'Void ' : ''}${(IP.FORM_LABEL                          )[this.form]}`; this.label = this.cfg.label; shell().refreshRibbon(); }
        else if (k === 'profileSpec') this.profileSpec = val                ;
        else if (k !== 'profile') this.p[k] = val          ;
      }
      shell().refreshOptions();
      app.props.refresh();
    }));
  }

  wpLabel() {
    if (this.vkind === 'section') { const v = app.doc.view(this.viewId); return `${v?.elevation ? 'Elevation' : 'Section'} : ${v?.name || ''}`; }
    const lv = app.doc.level(this.wpLevel);
    return `${lv?.name || 'Storey'}${this.wpOffset ? ` + ${fmtLen(this.wpOffset)}` : ''}`;
  }

  // The working plane in the object's frame, so that sketch (s, t) are this view's own coordinates.
  workPlane()                   {
    const doc = app.doc, el = this.s.el;
    if (!el) return null;
    const F = IP.frameOf(doc, el);
    if (this.vkind === 'section') {
      const vc = shell().controllers?.get(this.viewId);
      const geo = vc?.geometry?.();
      if (!geo) return null;
      return {
        o: IP.toLocal(F, [geo.a[0], geo.a[1], 0]), u: IP.dirToLocal(F, [geo.d[0], geo.d[1], 0]), v: [0, 0, 1], n: IP.dirToLocal(F, [geo.look[0], geo.look[1], 0]),
        label: this.wpLabel(), ref: { kind: 'view', id: this.viewId },
      };
    }
    const lv = doc.level(this.wpLevel) || doc.level(el.levelId);
    const z = (lv?.elevation || 0) + (this.wpOffset || 0);
    return { o: IP.toLocal(F, [0, 0, z]), u: IP.dirToLocal(F, [1, 0, 0]), v: IP.dirToLocal(F, [0, 1, 0]), n: [0, 0, 1], label: this.wpLabel(), ref: { kind: 'level', id: lv?.id, offset: this.wpOffset || 0 } };
  }

  // Bring a saved form back as sketch lines in the active view (Edit Form).
  loadForm(v         ) {
    const f = this.editIndex == null ? undefined : this.fam?.solids?.[this.editIndex];
    const doc = app.doc, el = this.s.el;
    if (!f || !el) return false;
    const F = IP.frameOf(doc, el);
    const wp            = f.wp || LEVEL_WP;
    let toView                           ;
    if (isHorizontal(wp)) {
      if (v.kind === 'section') { toast('This form was sketched on a storey: edit it in a plan or 3D view.', 'warn'); return false; }
      toView = (q) => { const w = IP.toWorld(F, q); return [w[0], w[1]]; };
      const z = IP.toWorld(F, wpPoint(wp, 0, 0))[2];
      this.wpLevel = wp.ref?.kind === 'level' && doc.level(wp.ref.id) ? wp.ref.id : el.levelId;
      this.wpOffset = Math.round((z - doc.elev(this.wpLevel)) * 10) / 10;
    } else {
      if (v.kind !== 'section' || !sameVerticalPlane(v, this.s, wp)) { toast('Edit this form in the section or elevation it was sketched in.', 'warn'); return false; }
      const geo = v.geometry?.();
      if (!geo) return false;
      toView = (q) => { const w = IP.toWorld(F, q); return [(w[0] - geo.a[0]) * geo.d[0] + (w[1] - geo.a[1]) * geo.d[1], w[2]]; };
    }
    const map = (pt        ) => toView(wpPoint(wp, pt[0]          , pt[1]          )); // (a sketched form's points are numbers)
    const loopLines = (loop          ) => loop.map((p, i) => ({ a: map(p), b: map(loop[(i + 1) % loop.length]), slope: null }));
    switch (f.kind) {
      case 'extrusion': for (const l of f.loops || []) this.lines.push(...loopLines(l)); break;
      case 'blend': this.lines = loopLines(f.base || []); this.other.top = loopLines(f.top || []); break;
      case 'revolve': for (const l of f.loops || []) this.lines.push(...loopLines(l)); this.axis = ((f.axis || [])            ).map(map); break;
      case 'sweep': {
        const P = (f.path || []).map(map);
        for (let i = 0; i + 1 < P.length; i++) this.lines.push({ a: P[i], b: P[i + 1], slope: null });
        if (f.closed && P.length > 2) this.lines.push({ a: P[P.length - 1], b: P[0], slope: null });
        if (f.profileSpec) this.profileSpec = { ...f.profileSpec }                ; // (its sizes as the sketch tool sets them: numbers)
        break;
      }
      default: toast('This form cannot be sketched again.', 'warn'); return false;
    }
    for (const k of ['from', 'to', 'a0', 'a1', 'mat', 'visible']) if (f[k] != null) this.p[k] = String(f[k]);
    this.isVoid = !!f.void;
    return true;
  }

  // Closed loops of a set of lines (the base sketch's checks), as point lists.
  loopsOf(lines              )                                           {
    const keep = [this.lines, this.cfg.closed]         ;
    this.lines = lines; this.cfg.closed = true;
    try {
      const r = SketchTool.prototype.loops.call(this)               ;
      return r.error ? r                      : { loops: (r.loops ?? []).map((l) => l.pts) };
    } finally { [this.lines, this.cfg.closed] = keep; }
  }

  pathOf(lines              )                                                          {
    const keep = [this.lines, this.cfg.closed]         ;
    try {
      this.lines = lines;
      this.cfg.closed = true;
      const c = SketchTool.prototype.loops.call(this)               ;
      if (!c.error && c.loops?.length === 1) return { path: c.loops[0].pts, closed: true };
      this.cfg.closed = false;
      const o = SketchTool.prototype.loops.call(this)               ;
      return o.error ? { error: 'The sweep path must be one chain of lines, open or closed.' } : { path: o.path, closed: false };
    } finally { [this.lines, this.cfg.closed] = keep; }
  }

  // The form Finish would make: { form } or { error }.
  buildForm()                                        {
    const wp = this.workPlane();
    if (!wp) return { error: 'The sketch\'s view is closed: sketch the form again.' };
    const common = { mat: this.p.mat, visible: this.p.visible, void: this.isVoid, wp };
    switch (this.form) {
      case 'extrusion': {
        if (!this.lines.length) return { error: 'Sketch at least one closed loop.' };
        const r = this.loopsOf(this.lines);
        if (r.error) return r;
        return { form: { kind: 'extrusion', loops: r.loops, from: this.p.from, to: this.p.to, ...common } };
      }
      case 'blend': {
        const base = this.phase === 'base' ? this.lines : this.other.base;
        const top = this.phase === 'top' ? this.lines : this.other.top;
        const rb = this.loopsOf(base);
        if (rb.error || rb.loops?.length !== 1) return { error: rb.error || 'The blend\'s base must be one closed loop.' };
        if (!top.length) return { error: 'Sketch the blend\'s top: click Edit Top.' };
        const rt = this.loopsOf(top);
        if (rt.error || rt.loops?.length !== 1) return { error: rt.error || 'The blend\'s top must be one closed loop.' };
        return { form: { kind: 'blend', base: rb.loops[0], top: rt.loops[0], from: this.p.from, to: this.p.to, ...common } };
      }
      case 'revolve': {
        if (!this.lines.length) return { error: 'Sketch the boundary as closed loops.' };
        const r = this.loopsOf(this.lines);
        if (r.error) return r;
        if (!this.axis) return { error: 'Draw the axis to revolve about: Axis Line.' };
        return { form: { kind: 'revolve', loops: r.loops, axis: this.axis.map((p) => [...p]), a0: this.p.a0, a1: this.p.a1, ...common } };
      }
      case 'sweep': {
        if (!this.lines.length) return { error: 'Sketch the sweep\'s path.' };
        const r = this.pathOf(this.lines);
        if (r.error) return r;
        return { form: { kind: 'sweep', path: r.path, closed: r.closed, profileSpec: { ...this.profileSpec }, profile: profileLoops(this.profileSpec), ...common } };
      }
      default: return { error: 'Unknown form.' };
    }
  }

  finishSketch() {
    const s = this.s;
    if (!live()) { this.done(); return; }
    const res = this.buildForm();
    if (res.error) { toast(res.error, 'err'); return; }
    const fam = s.fam;
    if (!fam) return;
    try { buildSolid(res.form               , resolveValues(fam, s.typeValues).values, paramNames(fam)); } catch (err) { toast(`${this.cfg.label}: ${(err         ).message}`, 'err'); return; }
    const doc = app.doc;
    let idx = this.editIndex;
    doc.run(this.editIndex != null ? `Edit ${this.cfg.label}` : this.cfg.label, () => {
      if (this.editIndex != null) IP.updateForm(doc, s.elId, this.editIndex, res.form               );
      else idx = IP.addForm(doc, s.elId, res.form               );
    });
    s.sel = idx;
    this.done();
  }

  cancelSketch() { this.done(); }
  done() { shell().setTool(null); } // back to the custom object editor

  sketchCommand(id        ) {
    if (super.sketchCommand(id)) return true;
    if (id === 'editInPlace' || id === 'modelInPlace') { toast('Finish the sketch, then Finish Object or Cancel Object.', 'warn'); return true; }
    return gate(this.s, id);
  }

  onDown(e              , v         ) {
    if (!this.sameView(v)) { toast(this.vkind === 'section' ? 'This sketch is on another view\'s plane: go back to that view to sketch.' : 'This sketch is on a storey: sketch in a plan or 3D view.', 'warn'); return; }
    if (this.mode === 'circle') {
      if (!this.start0) { this.start0 = e.p; this.status(); this.redraw(); return; }
      const c = this.start0, r = G.dist(c, e.p);
      if (r > 1) {
        const n = 36;
        const pts = Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((i / n) * Math.PI * 2), c[1] + r * Math.sin((i / n) * Math.PI * 2)]);
        for (let i = 0; i < n; i++) this.addLine(pts[i], pts[(i + 1) % n]);
      }
      this.start0 = null;
      this.status();
      this.redraw();
      return;
    }
    if (this.mode === 'axis') {
      if (!this.axisStart) { this.axisStart = e.p; this.status(); this.redraw(); return; }
      if (G.dist(this.axisStart, e.p) > 1) this.axis = [this.axisStart, e.p];
      this.axisStart = null;
      this.setMode('line');
      return;
    }
    super.onDown(e, v);
  }

  drawOverlay(g            , v         ) {
    if (!this.sameView(v)) return;
    for (const l of this.other[this.phase === 'top' ? 'base' : 'top'] || []) g.line(l.a, l.b, { color: '#9aa6b2', w: 1.2, dash: [4, 3] });
    super.drawOverlay(g, v);
    const cur = v.cursor;
    if (this.axis) g.line(this.axis[0], this.axis[1], { color: SEL, w: 1.6, dash: [10, 3, 2, 3] });
    if (this.mode === 'axis' && this.axisStart && cur) g.line(this.axisStart, cur, { color: SEL, w: 1.2, dash: [10, 3, 2, 3] });
    const c0 = this.start0;
    if (this.mode === 'circle' && c0 && cur) {
      const r = G.dist(c0, cur);
      const pts = Array.from({ length: 48 }, (_, i) => [c0[0] + r * Math.cos((i / 48) * Math.PI * 2), c0[1] + r * Math.sin((i / 48) * Math.PI * 2)]);
      g.pl(pts, true, { color: '#e0731c', w: 1.4 });
      g.tempDim?.(c0, cur, `R ${fmtLen(r)}`, { offset: 14 });
    }
  }

  dimsBase(v                            ) { return v?.kind === 'plan' ? { keep: [this.s.elId] } : false; }
  sceneOpts() { return { ghost: true, keepId: this.s.elId }; }
  sectionSceneOpts() { return this.sceneOpts(); }
}
