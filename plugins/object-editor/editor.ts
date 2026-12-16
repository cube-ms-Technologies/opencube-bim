// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Object Editor: the workspace for parametric library objects (furniture and other objects, doors,
// windows), with the object's types and forms on the left, Plan, Front, Right and 3D views in the
// middle and properties on the right. Every change is an undo step. It fills the screen, floats over
// the project, or minimises to a bar so the model can be worked on and the object picked up again.
// Its parts: the views (objectEditor/panes.js), Object Types (objectEditor/typesDialog.js), sketching and
// moving forms (objectEditor/edits.js), the open editor and what its parts share (objectEditor/session.js),
// and its types (objectEditor/types.js).
import { app } from '../../src/plugin.js';
import { saveFile, unpack } from '../../src/plugin/io.js';
import { icon } from '../../src/plugin/ui.js';
import { fmtLen } from '../../src/core/units.js';
import { resolveValues, paramNames } from '../families-runtime/public.js';
import { makeTemplate, TEMPLATES, CATEGORY_LABELS } from '../families-runtime/templates.js';
import { familyGeometry, familyForEditing, loadFamilyInto, serializeFamily, parseFamilyFile } from '../families-runtime/eval.js';
import { builtInAsObject, useCopyFor } from '../families-runtime/fromBuiltIn.js';
import { actions as kernelActions } from '../../src/plugin.js'; // (this module has its own actions())
import { WIN_MAX, WIN_RESTORE, WIN_CLOSE } from '../../src/ui/brand.js';
import { storageKey } from '../../src/kernel/namespace.js';
import { OBJECT_EXT, objectFileExts } from './objectFile.js';
import { h, PANE_NAME, section, prow, header } from './objectEditor/util.js';
import { cssColor } from '../../src/core/css.js';
import { Pane2D, Preview3D } from './objectEditor/panes.js';
import { KINDS, GROUPS, showValue, coerceValue, valueInput, refRegex } from './objectEditor/values.js';
import { objectTypesDialog } from './objectEditor/typesDialog.js';
import { fieldInput, hasFormulas, dropFormula } from './formulas.js';
import type { FieldOptions } from './formulas.js';
import type { Expr, PaneKind } from './objectEditor/util.js';
import type { PaneApi } from './objectEditor/panes.js';
import type { FamilyDraft } from '../families-runtime/public.js';
import type { LoadedFamily } from './actions.js';
import type {
  Resolved, FamilyItem, Family, EvaluatedForm, ToolId, ToolDef, FormSel, FloatRect, Mode, PaneEl, SavedUi, Editor,
  OpenOptions,
} from './objectEditor/types.js';
import {
  ed, openEditor, setEditor, redraw, toast, FORM_LABEL, SYM_ICON, SYMBOLS, snap, curType, curValues, redraw2d, formName, symName,
  selObj, commit, evaluateNow,
} from './objectEditor/session.js';
import { sketchPoint, sketchFinish, dragSel, duplicateSel, mirrorSel, deleteSel, moveDialog } from './objectEditor/edits.js';
export type {
  ParamValue, Values, Resolved, FamilyParam, FamilyType, ProfileSpec, FamilyItem, Family, EvaluatedForm,
  EvaluatedSymbol, Evaluation, ToolId, FormSel, SketchState, Editor,
} from './objectEditor/types.js';

// shared with the Custom Object dialogs
export { KINDS, GROUPS, showValue, coerceValue, valueInput, refRegex };

const UI_KEY = storageKey('objectEditor');

const TOOLS: Record<ToolId, ToolDef> = {
  select: { label: 'Select', icon: 'select', hint: 'Click a form in any view to select it, and drag it to move it. Right-drag or Shift-drag pans; the wheel zooms.' },
  box: { label: 'Box', icon: 'box', hint: 'Box: click two opposite corners, in the Plan, Front or Right view.' },
  cylinder: { label: 'Cylinder', icon: 'cylinder', hint: 'Cylinder: click its centre, then a point on its circle.' },
  extrusion: { label: 'Extrusion', icon: 'extrusion', hint: 'Extrusion: click the profile\'s corners; click the first corner, double-click or press Enter to finish. Shift keeps lines square.' },
  blend: { label: 'Blend', icon: 'blend', hints: { base: 'Blend: sketch the base loop, then press Enter (or click its first corner).', top: 'Blend: now sketch the top loop, then press Enter.' } },
  revolve: { label: 'Revolve', icon: 'revolve', hints: { axis: 'Revolve: click two points for the axis it turns about.', profile: 'Revolve: sketch the profile on one side of the axis, then press Enter.' } },
  sweep: { label: 'Sweep', icon: 'sweep', hint: 'Sweep: click the path\'s points, then Enter or double-click (click the first point for a closed path). Set the profile in Properties.' },
  line: { label: 'Line', icon: 'line', hint: 'Plan symbol: click the line\'s points in the Plan view; Esc ends the chain.' },
  arc: { label: 'Arc', icon: 'arc3', hint: 'Plan symbol: click the arc\'s centre, start and end (anticlockwise), in the Plan view.' },
  circle: { label: 'Circle', icon: 'circle', hint: 'Plan symbol: click the circle\'s centre, then a point on it, in the Plan view.' },
};
const MIN_ICON = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3 10.5h8"/></svg>';

function css() {
  if (document.querySelector('link[data-fe-css]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'styles/family.css';
  l.dataset.feCss = '1';
  document.head.append(l);
}

const download = (name: string, text: string) => saveFile(name, text, 'application/json');
function pickFile(accept: string) {
  return new Promise<File | null>((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.onchange = () => resolve(inp.files?.[0] || null);
    inp.click();
  });
}
const safeName = (s: string) => String(s || 'Object').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Object';
const matColor = (id: string) => app.doc?.mat?.(id)?.color || '#c8c8c8';
const kindName = (cat: string) => (cat === 'door' ? 'Door object' : cat === 'window' ? 'Window object' : 'Object');
const loadUI = (): SavedUi => { try { return JSON.parse(localStorage.getItem(UI_KEY) || '{}'); } catch { return {}; } };
function saveUI() {
  if (!ed) return;
  try { localStorage.setItem(UI_KEY, JSON.stringify({ float: ed.float, layout: ed.layout, single: ed.single, mode: ed.mode === 'min' ? ed.lastMode : ed.mode })); } catch { /* storage unavailable */ }
}

// (what the editor's parts ask to have redrawn: ./objectEditor/session.js)
Object.assign(redraw, { state: () => updateState(), edit: () => refresh(), ribbon: () => renderRibbon(), prompt: () => renderPrompt() });

// ---------------------------------------------------------------- public API
export async function openFamilyEditor(opts: OpenOptions = {}) {
  if (ed) {
    // one object at a time: bring the open one back
    const same = opts.familyId && ed.fam.id === opts.familyId;
    if (ed.mode === 'min') setMode(ed.lastMode || 'max');
    if (!same) toast(`"${ed.fam.name}" is open in the Object Editor. Add it to the project or close it before opening another object.`, 'warn');
    return;
  }
  let fam: Family | null;
  let existing = false;
  let swap = null;
  if (opts.fromType) {
    // a built-in door, window or furniture type: an editable copy of it (plugins/families-runtime/fromBuiltIn.js)
    const t = app.doc?.type(opts.fromType);
    fam = builtInAsObject(t) as Family | null;
    if (!fam || !t) { toast('That type cannot be opened in the Object Editor.', 'err'); return; }
    fam.name = uniqueFamilyName(fam.name, fam.cat);
    swap = { from: t.id, ids: [...(opts.swap || [])], typeName: fam.types[0].name };
  } else if (opts.familyId) {
    fam = familyForEditing(app.doc, opts.familyId) as Family | null;
    if (!fam) { toast('That object is not loaded in this project.', 'err'); return; }
    existing = true;
  } else if (opts.cat) {
    fam = makeTemplate(opts.cat) as Family;
  } else {
    const choice = await pickTemplate();
    if (!choice) return;
    fam = makeTemplate(choice.cat) as Family;
    if (choice.category) fam.category = choice.category;
  }
  start(fam, existing);
  if (swap && ed) (ed as Editor).swap = swap;
}

/** The editor, if one is open (also while minimised). */
export const objectEditorOpen = () => !!ed;
/** The open editor's state and actions, for automated tests. */
export const objectEditorForTests = () => (ed ? { ed, setTool, setMode, undo, redo, pick, mirrorSel, duplicateSel, deleteSel, close, loadIntoProject } : null);

export async function loadFamilyFile() {
  const f = await unpack(await pickFile([...objectFileExts(), '.zip'].join(',')), objectFileExts());
  if (!f) return;
  let fam: FamilyDraft;
  const text = await f.text();
  try { fam = parseFamilyFile(text); } catch (err) { toast((err as Error).message, 'err'); return; }
  const doc = app.doc;
  const overwrite = !!(fam.id && doc.family(fam.id)) && await app.dialogs.confirm(`"${fam.name}" is already loaded in this project. Overwrite the existing version and its type values?`, 'Object Already Exists');
  // (the action objects.loadFamily: ./actions.js)
  let r: LoadedFamily;
  try { r = await kernelActions.run('objects.loadFamily', { text, overwrite }); } catch (err) { toast((err as Error).message, 'err'); return; }
  setToolType(r.cat, r.types[0]);
  toast(`${r.name} loaded with ${r.types.length} type(s). ${placeHint(r.cat)}`);
}

export function exportFamilyFile(familyId: string) {
  const fam = familyForEditing(app.doc, familyId);
  if (!fam) { toast('Object not found.', 'err'); return; }
  download(`${safeName(fam.name)}${OBJECT_EXT}`, serializeFamily(fam));
}

function placeHint(cat: string) {
  return cat === 'door' ? 'Place it with Door (DR).' : cat === 'window' ? 'Place it with Window (WN).' : 'Place it with Place Object (CM).';
}

function setToolType(cat: string, id: string | undefined) {
  if (!id) return;
  if (app.ui?.setToolType) app.ui.setToolType(cat, id);
  else if (app.toolTypes) app.toolTypes[cat] = id;
}

function uniqueFamilyName(name: string, cat: string) {
  const used = new Set([...(app.doc?.c.families?.values() || [])].filter((f) => f.cat === cat).map((f) => f.name));
  if (!used.has(name)) return name;
  let i = 2;
  while (used.has(`${name} (${i})`)) i++;
  return `${name} (${i})`;
}

function pickTemplate(): Promise<{ cat: string; category: string } | null> {
  return new Promise((resolve) => {
    let catSel: HTMLSelectElement, labelSel: HTMLSelectElement;
    const fillLabels = () => {
      labelSel.innerHTML = '';
      for (const l of (CATEGORY_LABELS as Record<string, string[]>)[catSel.value] || []) labelSel.append(h('option', { value: l, text: l }));
    };
    app.dialogs.modal({
      title: 'New Object - Select Template', width: 420,
      build: (b: HTMLElement) => {
        b.innerHTML = '';
        catSel = h('select', { onchange: fillLabels });
        for (const [k, t] of Object.entries(TEMPLATES)) catSel.append(h('option', { value: k, text: t.label }));
        labelSel = h('select');
        fillLabels();
        b.append(
          h('div', { class: 'row' }, h('label', { text: 'Template:' }), catSel),
          h('div', { class: 'row' }, h('label', { text: 'Layer:' }), labelSel),
          h('div', { class: 'note', text: 'Objects are placed with Place Object (CM). Door and window objects sit in walls; their Width and Height cut the opening.' }),
        );
      },
      buttons: [
        { label: 'Open', primary: true, run: () => resolve({ cat: catSel.value, category: labelSel.value }) },
        { label: 'Cancel', run: () => resolve(null) },
      ],
    });
  });
}

// ---------------------------------------------------------------- lifecycle
function start(fam: Family, existing: boolean) {
  css();
  fam.types = fam.types?.length ? fam.types : [{ name: 'Type 1', values: {} }];
  fam.solids = fam.solids || [];
  fam.symbolic = fam.symbolic || [];
  fam.params = fam.params || [];
  const ui = loadUI();
  // (o is the editor being opened; the callbacks below read ed, the one open when they are called: none once closed)
  const o = {
    fam, typeIdx: 0, sel: null, existing, unadded: !existing, unsaved: !existing,
    tool: 'select', ts: null, ev: null, edges: new Map(), makeVoid: false,
    hist: [] as string[], hi: 0, mode: 'max', lastMode: 'max', active: true,
    layout: ui.layout === 'single' ? 'single' : 'grid', single: ui.single || '3d', float: ui.float || null,
  } as Editor;
  setEditor(o);
  o.hist = [snap()];
  buildUI();
  const api: PaneApi = {
    ed: () => ed,
    pick: (sel) => pick(sel),
    drag: (sel, kind, d, done) => dragSel(sel, kind, d, done),
    point: (kind, p) => sketchPoint(kind, p),
    finish: (kind) => sketchFinish(kind),
    cursor: (kind, p) => { if (ed) ed.coordEl.textContent = `${PANE_NAME[kind]}  ${fmtLen(p[0])}, ${fmtLen(p[1])}`; },
  };
  o.api = api;
  o.panes = {
    plan: new Pane2D('plan', o.canvas.plan, api),
    front: new Pane2D('front', o.canvas.front, api),
    side: new Pane2D('side', o.canvas.side, api),
  };
  try { o.p3d = new Preview3D(o.gl, api); } catch (err) { console.warn('3D preview unavailable', err); o.p3d = null; o.gl.append(h('div', { class: 'fe-empty', text: 'The 3D view needs WebGL, which this browser has turned off.' })); }
  o.onKey = onKey;
  o.onDown = (e) => { if (ed && ed.mode !== 'min') ed.active = ed.mode === 'max' || ed.root.contains(e.target as Node) || !!(e.target as Element).closest?.('.modal-back, .menu'); };
  o.onResize = () => { if (ed?.mode === 'float') applyFloat(); };
  window.addEventListener('keydown', o.onKey, true);
  window.addEventListener('pointerdown', o.onDown, true);
  window.addEventListener('resize', o.onResize);
  setLayout(o.layout);
  renderRibbon();
  renderAll();
  setMode(ui.mode === 'float' ? 'float' : 'max');
  requestAnimationFrame(() => { if (!ed) return; for (const p of Object.values(ed.panes)) p.fit(); ed.p3d?.fit(); });
}

async function close(force = false) {
  if (!ed) return;
  if (!force && ed.unsaved) {
    if (ed.mode === 'min') setMode(ed.lastMode || 'max');
    if (!(await app.dialogs.confirm(`Close the Object Editor and discard the changes to "${ed.fam.name}" that were not added to the project or saved?`, 'Object Editor'))) return;
  }
  saveUI();
  window.removeEventListener('keydown', ed.onKey, true);
  window.removeEventListener('pointerdown', ed.onDown, true);
  window.removeEventListener('resize', ed.onResize);
  for (const p of Object.values(ed.panes)) p.destroy();
  ed.p3d?.dispose();
  ed.root.remove();
  ed.chip?.remove();
  setEditor(null);
}

// ---------------------------------------------------------------- the window: full screen, floating, minimised
function setMode(m: Mode) {
  if (!ed) return;
  if (m !== 'min') ed.lastMode = m;
  ed.mode = m;
  const root = ed.root;
  root.dataset.mode = m;
  root.hidden = m === 'min';
  if (m === 'float') applyFloat();
  else for (const k of ['left', 'top', 'width', 'height'] as const) root.style[k] = '';
  ed.active = m !== 'min';
  if (m === 'min') {
    showChip();
    if (ed.ts) { ed.ts = null; }
  } else {
    ed.chip?.remove();
    ed.chip = null;
    requestAnimationFrame(() => { if (!ed) return; for (const p of Object.values(ed.panes)) p.draw(); ed.p3d?.render(); });
  }
  const float = m === 'float';
  ed.winBtn.innerHTML = float ? WIN_MAX : WIN_RESTORE;
  ed.winBtn.title = float ? 'Fill the screen' : 'Float as a window over the project';
  ed.winBtn.setAttribute('aria-label', ed.winBtn.title);
  saveUI();
}

function defaultFloat(): FloatRect {
  const W = window.innerWidth, H = window.innerHeight;
  const w = Math.min(1240, Math.round(W * 0.8)), hh = Math.min(840, Math.round(H * 0.82));
  return { x: Math.round((W - w) / 2), y: Math.max(56, Math.round((H - hh) / 2)), w, h: hh };
}

function applyFloat() {
  if (!ed) return;
  ed.float ||= defaultFloat();
  const r = ed.float;
  const W = window.innerWidth, H = window.innerHeight;
  r.w = Math.min(Math.max(r.w, 700), W - 8);
  r.h = Math.min(Math.max(r.h, 460), H - 8);
  r.x = Math.min(Math.max(r.x, 4), W - r.w - 4);
  r.y = Math.min(Math.max(r.y, 4), H - r.h - 4);
  Object.assign(ed.root.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}

// drag the floating window by its header, resize it by its corner
function trackPointer(el: HTMLElement, e: PointerEvent, onMove: (r0: FloatRect, dx: number, dy: number) => void) {
  if (!ed?.float) return;
  try { el.setPointerCapture(e.pointerId); } catch { /* scripted */ }
  const sx = e.clientX, sy = e.clientY;
  const r0 = { ...ed.float };
  const mv = (ev: PointerEvent) => { onMove(r0, ev.clientX - sx, ev.clientY - sy); applyFloat(); };
  const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); saveUI(); };
  el.addEventListener('pointermove', mv);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

function showChip() {
  if (!ed) return;
  ed.chip?.remove();
  ed.chipName = h('small');
  const chip = h('div', { class: 'fe-chip', role: 'region', 'aria-label': 'Object Editor, minimised' },
    h('button', { class: 'fe-chip-main', title: 'Restore the Object Editor', onclick: () => { if (ed) setMode(ed.lastMode || 'max'); } },
      h('span', { class: 'fe-chip-ic', html: icon('family', 20) }),
      h('span', { class: 'fe-chip-t' }, h('b', { text: 'Object Editor' }), ed.chipName)),
    h('button', { class: 'fe-chip-btn', title: 'Restore the Object Editor', onclick: () => { if (ed) setMode(ed.lastMode || 'max'); } }, 'Restore'),
    h('button', { class: 'fe-chip-btn primary', title: 'Add or update this object and its types in the project', onclick: () => loadIntoProject() }, 'Add to Project'),
    h('button', { class: 'fe-chip-x', title: 'Close the Object Editor', 'aria-label': 'Close the Object Editor', html: WIN_CLOSE, onclick: () => close() }));
  document.body.append(chip);
  ed.chip = chip;
  updateState();
}

// ---------------------------------------------------------------- the editor's layout
function buildUI() {
  if (!ed) return;
  const fam = ed.fam;
  const root = h('div', { class: 'fe-root', role: 'dialog', 'aria-label': 'Object Editor' });
  ed.root = root;
  // header
  const name = h('input', { type: 'text', class: 'fe-name', value: fam.name, title: 'Object name', 'aria-label': 'Object name' });
  ed.nameInput = name;
  name.onchange = () => { if (!ed) return; const v = name.value.trim(); if (!v) { name.value = ed.fam.name; return; } ed.fam.name = v; commit(); renderProps(); };
  const layer = h('select', { class: 'fe-layer', title: 'Layer: what the object shows, hides and schedules with', 'aria-label': 'Layer' });
  ed.layerSel = layer;
  for (const l of (CATEGORY_LABELS as Record<string, string[]>)[fam.cat] || [fam.category]) layer.append(h('option', { value: l, text: l }));
  layer.value = fam.category || ((CATEGORY_LABELS as Record<string, string[]>)[fam.cat] || [])[0];
  layer.onchange = () => { if (!ed) return; ed.fam.category = layer.value; commit(); };
  ed.undoBtn = h('button', { class: 'fe-ib', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', html: icon('undo', 18), onclick: undo });
  ed.redoBtn = h('button', { class: 'fe-ib', title: 'Redo (Ctrl+Y)', 'aria-label': 'Redo', html: icon('redo', 18), onclick: redo });
  ed.stateEl = h('span', { class: 'fe-state' });
  ed.winBtn = h('button', { class: 'fe-wc', onclick: () => { if (ed) setMode(ed.mode === 'float' ? 'max' : 'float'); } });
  const head = h('header', { class: 'fe-head' },
    h('span', { class: 'fe-logo', html: icon('family', 22) }),
    h('div', { class: 'fe-titles' }, h('b', { text: 'Object Editor' }), h('small', { text: kindName(fam.cat) })),
    name, layer, ed.stateEl,
    h('span', { class: 'fe-sp' }),
    ed.undoBtn, ed.redoBtn,
    h('span', { class: 'fe-div' }),
    h('button', { class: 'fe-hbtn', title: `Download the object as a ${OBJECT_EXT} file (Ctrl+S)`, onclick: saveObjectFile, html: `${icon('save', 16)}<span>Save ${OBJECT_EXT}</span>` }),
    h('button', { class: 'fe-hbtn primary', title: 'Add or update this object and its types in the project', onclick: () => loadIntoProject(), html: `${icon('finish', 16)}<span>Add to Project</span>` }),
    h('span', { class: 'fe-div' }),
    h('button', { class: 'fe-wc', title: 'Minimise: work on the project, and bring the object back from the bar at the bottom', 'aria-label': 'Minimise', html: MIN_ICON, onclick: () => setMode('min') }),
    ed.winBtn,
    h('button', { class: 'fe-wc close', title: 'Close the Object Editor', 'aria-label': 'Close', html: WIN_CLOSE, onclick: () => close() }));
  head.addEventListener('pointerdown', (e) => {
    if (!ed) return;
    if (ed.mode !== 'float' || e.button !== 0 || (e.target as Element).closest('input, select, button')) return;
    trackPointer(head, e, (r0, dx, dy) => { const f = ed?.float; if (!f) return; f.x = r0.x + dx; f.y = r0.y + dy; });
  });
  head.addEventListener('dblclick', (e) => { if (!ed) return; if (!(e.target as Element).closest('input, select, button')) setMode(ed.mode === 'float' ? 'max' : 'float'); });
  // ribbon
  ed.ribbonEl = h('div', { class: 'fe-ribbon', role: 'toolbar', 'aria-label': 'Object Editor tools' });
  // left: types and forms
  ed.typesEl = h('div', { class: 'fe-types' });
  ed.treeEl = h('div', { class: 'fe-tree', role: 'tree', 'aria-label': 'Forms and plan symbols' });
  ed.countEl = h('span', { class: 'fe-count' });
  const left = h('aside', { class: 'fe-left' },
    h('div', { class: 'fe-panel-h' }, h('span', { text: 'Types' })), ed.typesEl,
    h('div', { class: 'fe-panel-h' }, h('span', { text: 'Forms' }), h('span', { class: 'fe-sp' }), ed.countEl), ed.treeEl);
  // views
  ed.canvas = { plan: h('canvas', { class: 'c2d' }), front: h('canvas', { class: 'c2d' }), side: h('canvas', { class: 'c2d' }) };
  ed.gl = h('div', { class: 'fe-gl' });
  ed.paneEls = {};
  const pane = (kind: PaneKind | '3d', body: HTMLElement, extra: HTMLElement[] = []) => {
    const maxBtn = h('button', { class: 'fe-pane-b fe-pane-max', onclick: () => toggleSingle(kind) });
    const el = h('div', { class: 'fe-pane', 'data-pane': kind },
      h('div', { class: 'fe-pane-h', ondblclick: (e: MouseEvent) => { if (!(e.target as Element).closest('button')) toggleSingle(kind); } },
        h('span', { class: 'fe-pane-t', text: kind === '3d' ? '3D' : `${PANE_NAME[kind]}${kind === 'plan' ? '' : ' Elevation'}` }), h('span', { class: 'fe-sp' }), ...extra, maxBtn),
      body) as PaneEl;
    el.maxBtn = maxBtn;
    if (ed) ed.paneEls[kind] = el;
    return el;
  };
  const v3 = (name: string, label: string) => h('button', { class: 'fe-pane-b', title: `${label} view`, onclick: () => ed?.p3d?.view(name) }, label);
  ed.viewsEl = h('section', { class: 'fe-views' },
    pane('plan', ed.canvas.plan), pane('front', ed.canvas.front), pane('side', ed.canvas.side),
    pane('3d', ed.gl, [v3('iso', 'Iso'), v3('top', 'Top'), v3('front', 'Front'), v3('right', 'Right'), h('button', { class: 'fe-pane-b', title: 'Fit the object in the view (or double-click the view)', html: icon('zoomfit', 14), onclick: () => ed?.p3d?.fit() })]));
  // right: properties
  ed.propsEl = h('div', { class: 'fe-props' });
  const right = h('aside', { class: 'fe-right' }, h('div', { class: 'fe-panel-h' }, h('span', { text: 'Properties' })), ed.propsEl);
  // status bar
  ed.promptEl = h('span', { class: 'fe-prompt' });
  ed.infoEl = h('span', { class: 'fe-info' });
  ed.errEl = h('span', { class: 'fe-errs' });
  ed.coordEl = h('span', { class: 'fe-coord' });
  const grip = h('div', { class: 'fe-grip', title: 'Drag to resize' });
  grip.addEventListener('pointerdown', (e) => { if (!ed) return; if (ed.mode === 'float') trackPointer(grip, e, (r0, dx, dy) => { const f = ed?.float; if (!f) return; f.w = r0.w + dx; f.h = r0.h + dy; }); });
  root.append(head, ed.ribbonEl, h('div', { class: 'fe-main' }, left, ed.viewsEl, right), h('footer', { class: 'fe-status' }, ed.promptEl, ed.infoEl, ed.errEl, ed.coordEl), grip);
  document.body.append(root);
}

function setLayout(layout: 'grid' | 'single', single?: PaneKind | '3d') {
  if (!ed) return;
  ed.layout = layout;
  ed.single = single ?? ed.single;
  ed.viewsEl.dataset.layout = layout;
  for (const [k, el] of Object.entries(ed.paneEls)) {
    el.hidden = layout === 'single' && k !== single;
    const one = layout === 'single';
    el.maxBtn.innerHTML = one ? WIN_RESTORE : WIN_MAX;
    el.maxBtn.title = one ? 'Show all four views' : `Show only the ${k === '3d' ? '3D' : PANE_NAME[k as PaneKind]} view`;
    el.maxBtn.setAttribute('aria-label', el.maxBtn.title);
  }
  if (ed.ribbonEl.childNodes.length) renderRibbon();
  saveUI();
  requestAnimationFrame(() => { if (!ed) return; for (const p of Object.values(ed.panes || {})) p.resize(); ed.p3d?.resize(); });
}
const toggleSingle = (kind: PaneKind | '3d') => { if (ed) setLayout(ed.layout === 'single' ? 'grid' : 'single', kind); };

// ---------------------------------------------------------------- keyboard
function onKey(e: KeyboardEvent) {
  if (!ed || ed.mode === 'min' || !ed.active) return;
  if (document.querySelector('.modal-back')) return; // dialogs handle their own keys
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
  e.stopPropagation(); // the project's shortcuts stay out of the editor
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (ctrl && k === 's') { e.preventDefault(); saveObjectFile(); return; }
  if (ctrl && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
  if (ctrl && k === 'd') { e.preventDefault(); duplicateSel(); return; }
  if (e.key === 'Escape') {
    e.preventDefault();
    if (ed.ts && (ed.ts.pts.length || ed.ts.base || ed.ts.axis)) { ed.ts = null; redraw2d(); renderPrompt(); return; }
    if (ed.tool !== 'select') { setTool('select'); return; }
    if (ed.sel) pick(null);
  } else if ((e.key === 'Delete' || (e.key === 'Backspace' && !ed.ts?.pts?.length)) && ed.sel && ed.tool === 'select') {
    e.preventDefault();
    deleteSel();
  } else if (e.key === 'Backspace' && ed.ts?.pts?.length) {
    e.preventDefault();
    ed.ts.pts.pop();
    redraw2d();
  } else if (e.key === 'Enter' && ed.ts) {
    e.preventDefault();
    sketchFinish(ed.ts.pane);
  }
}

// ---------------------------------------------------------------- undo and redo

function undo() {
  if (!ed) return;
  if (ed.hi <= 0) { toast('Nothing to undo in the Object Editor.'); return; }
  ed.hi--;
  restoreSnap();
}
function redo() {
  if (!ed) return;
  if (ed.hi >= ed.hist.length - 1) { toast('Nothing to redo in the Object Editor.'); return; }
  ed.hi++;
  restoreSnap();
}
function restoreSnap() {
  if (!ed) return;
  const s = JSON.parse(ed.hist[ed.hi]);
  ed.fam = s.fam;
  ed.typeIdx = Math.min(s.typeIdx || 0, ed.fam.types.length - 1);
  ed.ts = null;
  if (ed.sel && !(ed.sel.kind === 'solid' ? ed.fam.solids : ed.fam.symbolic)[ed.sel.i]) ed.sel = null;
  ed.unadded = ed.unsaved = true;
  ed.nameInput.value = ed.fam.name;
  ed.layerSel.value = ed.fam.category || ed.layerSel.value;
  renderAll();
}

// ---------------------------------------------------------------- values and evaluation

function renderAll() {
  if (!ed) return;
  evaluateNow();
  renderTypes();
  renderTree();
  renderProps();
  redraw2d();
  ed.p3d?.rebuild();
  renderStatus();
  updateState();
}

/** After an edit: the views, the forms list and the properties follow. */
function refresh() {
  if (!ed) return;
  evaluateNow();
  renderTree();
  setTimeout(() => { if (ed) renderProps(); });
  redraw2d();
  ed.p3d?.rebuild();
  renderStatus();
  updateState();
}

function setType(i: number) {
  if (!ed) return;
  ed.typeIdx = Math.max(0, Math.min(i, ed.fam.types.length - 1));
  renderTypes();
}

function updateState() {
  if (!ed) return;
  const txt = !ed.existing ? 'Not in the project yet' : ed.unadded ? 'Changes not added' : 'In the project';
  ed.stateEl.textContent = txt;
  ed.stateEl.className = `fe-state${ed.unadded ? ' warn' : ''}`;
  ed.undoBtn.disabled = ed.hi <= 0;
  ed.redoBtn.disabled = ed.hi >= ed.hist.length - 1;
  if (ed.chipName) ed.chipName.textContent = `${ed.fam.name} · ${txt.toLowerCase()}`;
}

function renderStatus() {
  if (!ed) return;
  const fam = ed.fam, ev = ed.ev ?? evaluateNow();
  const errs: { text: string; sel?: FormSel }[] = [];
  for (const [n, m] of Object.entries(ev.errors)) errs.push({ text: `${n}: ${m}` });
  ev.solids.forEach((s) => { if (s.error || s.cutError) errs.push({ text: `${formName(fam.solids[s.index])}: ${s.error || s.cutError}`, sel: { kind: 'solid', i: s.index } }); });
  ev.symbolic.forEach((s) => { if (s.error) errs.push({ text: `${symName(fam.symbolic[s.index])}: ${s.error}`, sel: { kind: 'sym', i: s.index } }); });
  const g = familyGeometry(null, { values: curValues() }, {}, ed.fam as FamilyDraft);
  const b = g?.bbox;
  const nForms = ed.fam.solids.length;
  ed.infoEl.textContent = `${ed.fam.types.length} type${ed.fam.types.length === 1 ? '' : 's'} · ${ed.fam.params.length} properties · ${nForms} form${nForms === 1 ? '' : 's'}${b && Number.isFinite(b.minX) ? ` · ${fmtLen(b.maxX - b.minX)} x ${fmtLen(b.maxY - b.minY)} x ${fmtLen(b.maxZ - b.minZ)}` : ''}`;
  ed.errEl.innerHTML = '';
  if (errs.length) {
    const first = errs[0];
    ed.errEl.append(h('button', { class: 'fe-err', title: errs.map((x) => x.text).join('\n'), onclick: () => { if (first.sel) pick(first.sel); } }, `${errs.length} error${errs.length > 1 ? 's' : ''}: ${first.text}`));
  } else ed.errEl.append(h('span', { class: 'fe-ok', text: 'No errors' }));
  renderPrompt();
}

function renderPrompt() {
  if (!ed) return;
  const t = TOOLS[ed.tool];
  ed.promptEl.textContent = (t.hints ? t.hints[ed.ts?.phase || (ed.tool === 'revolve' ? 'axis' : 'base')] : t.hint) + (ed.makeVoid && !SYMBOLS.has(ed.tool) && ed.tool !== 'select' ? ' (void: it cuts the solids it reaches)' : '');
}

// ---------------------------------------------------------------- ribbon
function renderRibbon() {
  if (!ed) return;
  const el = ed.ribbonEl;
  el.innerHTML = '';
  const tip = (title: string, keys?: string) => `${title}${keys ? ` (${keys})` : ''}`;
  const big = (label: string, ic: string, run: () => void, { on = false, title = label, disabled = false } = {}) => h('button', { class: `rbig${on ? ' on' : ''}`, title, disabled, 'aria-pressed': on ? 'true' : null, onclick: run, html: `${icon(ic, 32)}<span>${label}</span>` });
  const small = (label: string, ic: string, run: () => void, { on = false, title = label, disabled = false } = {}) => h('button', { class: `rsmall${on ? ' on' : ''}`, title, disabled, 'aria-pressed': on ? 'true' : null, onclick: run, html: `${icon(ic, 16)}<span>${label}</span>` });
  const panel = (title: string, cls: string, ...items: HTMLElement[]) => h('div', { class: `rpanel${cls ? ` ${cls}` : ''}`, role: 'group', 'aria-label': title }, h('div', { class: 'rpanel-body' }, ...items), h('div', { class: 'rpanel-title', text: title }));
  const stack = (...b: HTMLElement[]) => h('div', { class: 'rstack' }, ...b);
  const tool = (k: ToolId, sm = false) => (sm ? small : big)(TOOLS[k].label, k === 'extrusion' || k === 'box' || k === 'cylinder' || k === 'blend' || k === 'revolve' || k === 'sweep' ? (ed?.makeVoid ? 'voidform' : TOOLS[k].icon) : TOOLS[k].icon, () => setTool(k), { on: ed?.tool === k, title: TOOLS[k].hint || Object.values(TOOLS[k].hints ?? {})[0] });
  const none = !ed.sel;
  el.append(
    panel('Select', 'rpanel-select', big('Select', 'select', () => setTool('select'), { on: ed.tool === 'select', title: TOOLS.select.hint })),
    panel(ed.makeVoid ? 'Void Forms' : 'Forms', '', tool('extrusion'), tool('blend'), tool('revolve'), tool('sweep'),
      stack(tool('box', true), tool('cylinder', true),
        small(ed.makeVoid ? 'Making voids' : 'Make voids', 'voidform', () => { if (!ed) return; ed.makeVoid = !ed.makeVoid; renderRibbon(); renderPrompt(); }, { on: ed.makeVoid, title: 'New forms are voids: they cut the solids they reach, and leave nothing of their own' }))),
    panel('Plan Symbols', '', stack(tool('line', true), tool('arc', true), tool('circle', true))),
    panel('Modify', '',
      stack(small('Copy', 'copy', duplicateSel, { disabled: none, title: tip('Copy the selection in place', 'Ctrl+D') }),
        small('Mirror Left/Right', 'mirrorpick', () => mirrorSel('x'), { disabled: none, title: 'A mirrored copy, across the left-right centre line' }),
        small('Mirror Front/Back', 'mirrordraw', () => mirrorSel('y'), { disabled: none, title: 'A mirrored copy, across the front-back centre line' })),
      stack(small('Move...', 'move', moveDialog, { disabled: none, title: 'Move the selection by a distance along X, Y and Z' }),
        small('Delete', 'delete', deleteSel, { disabled: none, title: tip('Delete the selection', 'Delete') }))),
    panel('Object', '', big('Object Types', 'familytypes', openTypes, { title: 'Every property and type of the object, side by side' }),
      stack(small('Add Property', 'props', addParamQuick, { title: 'A new property for the object' }))),
    panel('View', '', big('Fit All', 'zoomfit', fitAll, { title: 'Fit the object in every view' }),
      stack(small(ed.layout === 'single' ? 'Four Views' : 'One View', 'tile', () => { if (ed) setLayout(ed.layout === 'single' ? 'grid' : 'single'); }, { title: ed.layout === 'single' ? 'Show Plan, Front, Right and 3D' : `Show only the ${ed.single === '3d' ? '3D' : PANE_NAME[ed.single]} view` }))),
  );
}

function setTool(k: ToolId) {
  if (!ed) return;
  ed.tool = k;
  ed.ts = null;
  if (k !== 'select' && SYMBOLS.has(k) && ed.layout === 'single' && ed.single !== 'plan') setLayout('single', 'plan');
  renderRibbon();
  renderPrompt();
  redraw2d();
}

function fitAll() { if (!ed) return; for (const p of Object.values(ed.panes)) p.fit(); ed.p3d?.fit(); }

// ---------------------------------------------------------------- left: types and forms
function renderTypes() {
  if (!ed) return;
  const el = ed.typesEl;
  el.innerHTML = '';
  const sel = h('select', { 'aria-label': 'Current type', onchange: () => { setType(Number(sel.value)); refresh(); } });
  ed.fam.types.forEach((t, i) => { sel.append(h('option', { value: i, text: t.name })); });
  sel.value = ed.typeIdx as unknown as string;
  const names = () => new Set(ed?.fam.types.map((t) => t.name));
  const add = async (copy: boolean) => {
    if (!ed) return;
    const n = await app.dialogs.prompt(copy ? 'Duplicate Type' : 'New Type', 'Name:', copy ? `${curType().name} 2` : 'New Type');
    if (!n) return;
    if (names().has(n)) { toast('A type with that name already exists.', 'err'); return; }
    ed.fam.types.push({ name: n, values: { ...curValues() } });
    setType(ed.fam.types.length - 1);
    commit(); refresh();
  };
  const rename = async () => {
    const n = await app.dialogs.prompt('Rename Type', 'Name:', curType().name);
    if (!n || n === curType().name) return;
    if (names().has(n)) { toast('A type with that name already exists.', 'err'); return; }
    curType().name = n; commit(); renderTypes();
  };
  const del = () => {
    if (!ed) return;
    if (ed.fam.types.length <= 1) { toast('An object needs at least one type.', 'warn'); return; }
    ed.fam.types.splice(ed.typeIdx, 1);
    setType(0); commit(); refresh();
  };
  el.append(sel, h('div', { class: 'fe-mini-row' },
    h('button', { class: 'fe-mini', onclick: () => add(false), title: 'A new type with the current type\'s values' }, 'New'),
    h('button', { class: 'fe-mini', onclick: () => add(true), title: 'A copy of the current type' }, 'Duplicate'),
    h('button', { class: 'fe-mini', onclick: rename }, 'Rename'),
    h('button', { class: 'fe-mini danger', onclick: del, disabled: ed.fam.types.length <= 1 }, 'Delete')));
}

const isLiteralVisible = (v: unknown) => v === undefined || v === '' || /^(1|true|0|false)$/i.test(String(v).trim());

function renderTree() {
  if (!ed) return;
  const el = ed.treeEl;
  const scroll = el.scrollTop;
  el.innerHTML = '';
  const fam = ed.fam;
  const ev = ed.ev;
  if (!ev) return;
  const values = ev.values;
  const groups: [string, [FamilyItem, number][], FormSel['kind']][] = [
    ['Solids', fam.solids.map((s, i): [FamilyItem, number] => [s, i]).filter(([s]) => !s.void), 'solid'],
    ['Voids', fam.solids.map((s, i): [FamilyItem, number] => { return [s, i]; }).filter(([s]) => s.void), 'solid'],
    ['Plan Symbols', fam.symbolic.map((s, i): [FamilyItem, number] => [s, i]), 'sym'],
  ];
  ed.countEl.textContent = String(fam.solids.length + fam.symbolic.length);
  for (const [title, list, kind] of groups) {
    if (!list.length && title !== 'Solids') continue;
    el.append(h('div', { class: 'fe-tree-h' }, `${title}`, h('span', { class: 'fe-count', text: String(list.length) })));
    if (!list.length) el.append(h('div', { class: 'fe-empty', text: 'None yet: pick a form on the ribbon and sketch it in a view.' }));
    for (const [obj, i] of list) {
      const r: { error?: string; cutError?: string; hidden?: boolean } = (kind === 'solid' ? ev.solids : ev.symbolic)[i] || {};
      const isSel = ed.sel?.kind === kind && ed.sel.i === i;
      const literal = isLiteralVisible(obj.visible);
      const shown = !r.hidden;
      const eye = h('button', {
        class: `fe-eye${shown ? '' : ' off'}`, disabled: !literal, 'aria-pressed': String(shown),
        title: literal ? (shown ? 'Visible: click to hide' : 'Hidden: click to show') : `Shown when: ${obj.visible}`,
        html: shown ? EYE : EYE_OFF,
        onclick: (e: MouseEvent) => { e.stopPropagation(); obj.visible = shown ? 'false' : ''; commit(); refresh(); },
      });
      const matRef = String(obj.mat || '');
      const mat = kind === 'solid' ? (matRef.startsWith('param:') ? values[matRef.slice(6)] as string : obj.mat) : null;
      const row = h('div', {
        class: `fe-node${isSel ? ' sel' : ''}${shown ? '' : ' dim'}`, role: 'treeitem', 'aria-selected': String(isSel), tabindex: isSel ? '0' : '-1',
        onclick: () => pick({ kind, i }),
        ondblclick: () => renameSel({ kind, i }),
      },
        h('span', { class: 'fe-node-ic', html: icon(kind === 'sym' ? (obj.t && SYM_ICON[obj.t]) || 'line' : obj.void ? 'voidform' : obj.kind, 16) }),
        h('span', { class: 'fe-node-n', text: kind === 'sym' ? (obj.name || symName(obj)) : formName(obj) }),
        r.error || r.cutError ? h('span', { class: 'fe-node-err', title: r.error || r.cutError, text: '!' }) : null,
        mat ? h('span', { class: 'fe-node-sw', style: { background: cssColor(matColor(mat), '#c8c8c8') }, title: app.doc?.mat?.(mat)?.name || mat }) : null,
        eye);
      el.append(row);
    }
  }
  el.scrollTop = scroll;
}

const EYE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
const EYE_OFF = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" opacity=".45"/><path d="M4 20 20 4"/></svg>';

async function renameSel(sel: FormSel) {
  if (!ed) return;
  const obj = (sel.kind === 'solid' ? ed.fam.solids : ed.fam.symbolic)[sel.i];
  if (!obj) return;
  const n = await app.dialogs.prompt('Rename', 'Name:', sel.kind === 'solid' ? formName(obj) : obj.name || symName(obj));
  if (n == null) return;
  obj.name = n.trim();
  commit(); refresh();
}

// ---------------------------------------------------------------- selection
function pick(sel: FormSel | null) {
  if (!ed) return;
  ed.sel = sel;
  renderTree();
  renderProps();
  renderRibbon();
  redraw2d();
  ed.p3d?.rebuild();
  if (sel) ed.treeEl.querySelector('.fe-node.sel')?.scrollIntoView({ block: 'nearest' });
}

// ---------------------------------------------------------------- right: properties
function renderProps() {
  if (!ed) return;
  const el = ed.propsEl;
  const keep = el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : null;
  const scroll = el.scrollTop;
  el.innerHTML = '';
  const obj = selObj();
  if (obj && ed.sel?.kind === 'solid') formProps(el, obj);
  else if (obj) symbolProps(el, obj);
  else objectProps(el);
  el.scrollTop = scroll;
  if (keep) el.querySelector<HTMLElement>(`[data-key="${CSS.escape(keep)}"]`)?.focus();
}

// A field's input: it takes a formula where a plugin brings formulas, a number
// otherwise (formulas.js).
function exprInput(value: unknown, len: boolean, onCommit: (value: string) => void, opts: FieldOptions = {}) {
  const o = openEditor();
  const values = o.ev?.values || resolveValues(o.fam, curValues()).values;
  return fieldInput(value, len, onCommit, opts, { values, names: paramNames(o.fam) });
}

/** A form's field: an expression; `then` runs after it changes. */
function field(el: HTMLElement, obj: { [key: string]: unknown }, key: string, label: string, opts: FieldOptions & { len?: boolean; note?: string } = {}) {
  if (!ed) return;
  prow(el, label, exprInput(obj[key] ?? '', opts.len !== false, (v) => { obj[key] = v; commit(); refresh(); }, opts), `${ed.sel?.i}:${key}`, opts.note);
}

function matPicker(value: string | undefined, onChange: (id: string) => void, withParams = true) {
  // the material picker with its search box, the object's material properties listed first (where
  // formulas are on, or the value is one of them already)
  const own = withParams ? (ed?.fam.params || []).filter((q) => q.kind === 'material' && (hasFormulas() || value === `param:${q.name}`)) : [];
  const extra = own.map((p): [string, string] => [`param:${p.name}`, `<${p.name}> (property)`]);
  if (app.dialogs?.materialPicker) return app.dialogs.materialPicker(value || 'm-default', onChange, { extra });
  const s = h('select', { onchange: () => onChange(s.value) });
  for (const p of own) s.append(h('option', { value: `param:${p.name}`, text: `<${p.name}> (property)` }));
  for (const m of [...(app.doc?.c.materials.values() || [])].sort((a, b) => a.name.localeCompare(b.name))) s.append(h('option', { value: m.id, text: m.name }));
  s.value = value || 'm-default';
  return s;
}

const COORD: Record<string, string[]> = { plan: ['X', 'Y'], front: ['X', 'Z'], side: ['Y', 'Z'], Plan: ['X', 'Y'], Front: ['X', 'Z'], Right: ['Y', 'Z'] };

function vertexList(el: HTMLElement, title: string, pts: Expr[][], keyBase: string, axes: string[], { min = 3, fixed = false } = {}) {
  const box = h('details', { class: 'fe-vtx', open: pts.length <= 8 ? '' : null }, h('summary', {}, `${title} `, h('span', { class: 'fe-count', text: `${pts.length} points` })));
  box.append(h('div', { class: 'fe-vtx-row head' }, h('span'), h('span', { text: axes[0] }), h('span', { text: axes[1] }), h('span')));
  pts.forEach((v, i) => {
    box.append(h('div', { class: 'fe-vtx-row' }, h('span', { text: String(i + 1) }),
      exprInput(v[0], true, (x) => { v[0] = x; commit(); refresh(); }),
      exprInput(v[1], true, (y) => { v[1] = y; commit(); refresh(); }),
      fixed ? h('span') : h('button', { class: 'fe-x', title: 'Remove this point', onclick: () => { if (pts.length <= min) { toast(`It needs at least ${min} points.`, 'warn'); return; } pts.splice(i, 1); commit(); refresh(); } }, '×')));
  });
  box.querySelectorAll<HTMLInputElement>('.fe-vtx-row:not(.head) input').forEach((inp, j) => {
    inp.dataset.key = `${keyBase}:${j}`;
    inp.setAttribute('aria-label', `Point ${Math.floor(j / 2) + 1}: ${axes[j % 2]}`);
  });
  if (!fixed) box.append(h('button', { class: 'fe-mini', onclick: () => { const last = pts[pts.length - 1]; pts.push([...last]); commit(); refresh(); } }, '+ Point'));
  el.append(box);
}

function formProps(el: HTMLElement, s: FamilyItem) {
  if (!ed?.sel || !ed.ev) return;
  const i = ed.sel.i;
  const r: Partial<EvaluatedForm> = ed.ev.solids[i] || {};
  const kind = s.kind || '';
  header(el, s.void ? 'voidform' : kind, `${s.void ? 'Void ' : ''}${FORM_LABEL[kind] || 'Form'}`, formName(s));
  if (r.error || r.cutError) el.append(h('div', { class: 'fe-perr', text: r.error || r.cutError }));
  section(el, 'Identity');
  const name = h('input', { type: 'text', value: s.name || '' });
  name.onchange = () => { s.name = name.value.trim(); commit(); refresh(); };
  prow(el, 'Name', name, `${i}:name`);
  const sv = h('select', {}, h('option', { value: 'solid', text: 'Solid' }), h('option', { value: 'void', text: 'Void (cuts the solids)' }));
  sv.value = s.void ? 'void' : 'solid';
  sv.onchange = () => { s.void = sv.value === 'void' || undefined; commit(); refresh(); };
  prow(el, 'Solid/Void', sv, `${i}:void`);
  section(el, 'Graphics');
  if (!s.void) prow(el, 'Material', matPicker(s.mat, (v) => { s.mat = v; commit(); refresh(); }), `${i}:mat`);
  if (hasFormulas()) prow(el, 'Visible', exprInput(s.visible ?? '', false, (v) => { s.visible = v; commit(); refresh(); }, { allowEmpty: true, placeholder: 'Always (or a Yes/No formula)' }), `${i}:visible`, 'Empty: always. A Yes/No property or formula shows it only when true.');
  const plan = h('input', { type: 'checkbox', checked: s.showInPlan !== false, onchange: (e: Event) => { s.showInPlan = (e.target as HTMLInputElement).checked; commit(); refresh(); } });
  prow(el, 'Show in Plan', plan, `${i}:plan`);
  section(el, 'Geometry');
  if (s.kind === 'box') {
    field(el, s, 'x', 'Centre X'); field(el, s, 'y', 'Centre Y'); field(el, s, 'z', 'Bottom Z');
    field(el, s, 'w', 'Width (X)'); field(el, s, 'd', 'Depth (Y)'); field(el, s, 'h', 'Height (Z)');
  } else if (s.kind === 'cylinder') {
    const ax = h('select', {}, ...['z', 'x', 'y'].map((a) => h('option', { value: a, text: `${a.toUpperCase()} axis${a === 'z' ? ' (upright)' : ''}` })));
    ax.value = (s.axis || 'z') as string;
    ax.onchange = () => { s.axis = ax.value; commit(); refresh(); };
    prow(el, 'Axis', ax, `${i}:axis`);
    field(el, s, 'cx', 'Base Centre X'); field(el, s, 'cy', 'Base Centre Y'); field(el, s, 'cz', 'Base Centre Z');
    field(el, s, 'r', 'Radius'); field(el, s, 'h', 'Length');
    field(el, s, 'segments', 'Segments', { len: false });
  } else if (s.kind === 'extrusion' && !s.loops) {
    const pl = h('select', {}, ...[['plan', 'Plan (X/Y, extruded up)'], ['front', 'Front (X/Z, extruded along Y)'], ['side', 'Right (Y/Z, extruded along X)']].map(([k, l]) => h('option', { value: k, text: l })));
    pl.value = s.plane || 'plan';
    pl.onchange = () => { s.plane = pl.value; commit(); refresh(); };
    prow(el, 'Sketched in', pl, `${i}:plane`);
    field(el, s, 'from', 'Start'); field(el, s, 'to', 'End');
    vertexList(el, 'Profile', s.profile as Expr[][], `${i}:p`, COORD[s.plane || 'plan']);
  } else {
    prow(el, 'Sketched in', h('span', { class: 'fe-ro', text: `${s.wp?.label || 'Plan'} view` }));
    const axes = COORD[s.wp?.label ?? ''] || ['S', 'T'];
    if (s.kind === 'extrusion') {
      field(el, s, 'from', 'Start'); field(el, s, 'to', 'End');
      (s.loops || []).forEach((l, li) => { vertexList(el, li ? `Loop ${li + 1}` : 'Profile', l, `${i}:l${li}`, axes); });
    } else if (s.kind === 'blend') {
      field(el, s, 'from', 'Base at'); field(el, s, 'to', 'Top at');
      if (!s.base) s.base = [];
      if (!s.top) s.top = [];
      vertexList(el, 'Base', s.base, `${i}:b`, axes);
      vertexList(el, 'Top', s.top, `${i}:t`, axes);
    } else if (s.kind === 'revolve') {
      field(el, s, 'a0', 'Start Angle', { len: false }); field(el, s, 'a1', 'End Angle', { len: false });
      vertexList(el, 'Axis', s.axis as Expr[][], `${i}:a`, axes, { min: 2, fixed: true });
      (s.loops || []).forEach((l, li) => { vertexList(el, 'Profile', l, `${i}:l${li}`, axes); });
    } else if (s.kind === 'sweep') {
      s.profileSpec ||= { kind: 'rect', w: '50', h: '50', d: '50', just: 'bottom' };
      const sp = s.profileSpec;
      const pk = h('select', {}, h('option', { value: 'rect', text: 'Rectangle' }), h('option', { value: 'circle', text: 'Circle' }));
      pk.value = sp.kind || 'rect';
      pk.onchange = () => { sp.kind = pk.value; commit(); refresh(); };
      prow(el, 'Profile', pk, `${i}:pk`);
      if (sp.kind === 'circle') field(el, sp, 'd', 'Diameter');
      else { field(el, sp, 'w', 'Profile Width'); field(el, sp, 'h', 'Profile Height'); }
      const just = h('select', {}, h('option', { value: 'bottom', text: 'Sitting on the path' }), h('option', { value: 'center', text: 'Centred on the path' }));
      just.value = sp.just || 'bottom';
      just.onchange = () => { sp.just = just.value; commit(); refresh(); };
      prow(el, 'On the Path', just, `${i}:just`);
      prow(el, 'Path', h('span', { class: 'fe-ro', text: s.closed ? 'Closed loop' : 'Open' }));
      if (!s.path) s.path = [];
      vertexList(el, 'Path', s.path, `${i}:pa`, axes, { min: 2 });
    }
  }
  actions(el);
}

function symbolProps(el: HTMLElement, it: FamilyItem) {
  if (!ed?.sel) return;
  const i = ed.sel.i;
  header(el, (it.t && SYM_ICON[it.t]) || 'line', 'Plan Symbol', it.name || symName(it));
  el.append(h('div', { class: 'fe-note', text: 'Plan symbols draw only in plan views (door swings, furniture symbols).' }));
  section(el, 'Geometry');
  const pt = (label: string, p: Expr[], key: string) => vertexList(el, label, [p], key, ['X', 'Y'], { min: 1, fixed: true });
  if (it.t === 'line' && it.a && it.b) { pt('Start', it.a, `${i}:a`); pt('End', it.b, `${i}:b`); }
  if (it.t === 'pl' && it.pts) vertexList(el, 'Points', it.pts, `${i}:p`, ['X', 'Y'], { min: 2 });
  if ((it.t === 'circle' || it.t === 'arc') && it.c) { pt('Centre', it.c, `${i}:c`); field(el, it, 'r', 'Radius'); }
  if (it.t === 'arc') { field(el, it, 'a0', 'Start Angle', { len: false }); field(el, it, 'a1', 'End Angle', { len: false }); }
  section(el, 'Graphics');
  const w = h('select', {}, ...[['fine', 'Thin'], ['proj', 'Medium'], ['heavy', 'Wide']].map(([k, l]) => h('option', { value: k, text: l })));
  w.value = (it.w || 'proj') as string;
  w.onchange = () => { it.w = w.value; commit(); refresh(); };
  prow(el, 'Line Weight', w, `${i}:w`);
  const dash = h('input', { type: 'checkbox', checked: !!it.dash, onchange: (e: Event) => { it.dash = (e.target as HTMLInputElement).checked || undefined; commit(); refresh(); } });
  prow(el, 'Dashed', dash, `${i}:dash`);
  if (hasFormulas()) prow(el, 'Visible', exprInput(it.visible ?? '', false, (v) => { it.visible = v; commit(); refresh(); }, { allowEmpty: true, placeholder: 'Always (or a Yes/No formula)' }), `${i}:visible`);
  actions(el);
}

function actions(el: HTMLElement) {
  el.append(h('div', { class: 'fe-pacts' },
    h('button', { class: 'fe-mini', onclick: duplicateSel, title: 'Copy in place (Ctrl+D)' }, 'Copy'),
    h('button', { class: 'fe-mini', onclick: () => mirrorSel('x'), title: 'Mirrored copy across the left-right centre line' }, 'Mirror ↔'),
    h('button', { class: 'fe-mini', onclick: () => mirrorSel('y'), title: 'Mirrored copy across the front-back centre line' }, 'Mirror ↕'),
    h('button', { class: 'fe-mini', onclick: moveDialog }, 'Move...'),
    h('button', { class: 'fe-mini danger', onclick: deleteSel }, 'Delete')));
}

/** Nothing selected: the object and its current type's property values. */
function objectProps(el: HTMLElement) {
  if (!ed) return;
  const fam = ed.fam;
  header(el, 'family', `${kindName(fam.cat)} · ${fam.category || ''}`, fam.name);
  const { values, errors }: Resolved = resolveValues(fam, curValues());
  el.append(h('div', { class: 'fe-note' }, 'Values of the type ', h('b', { text: curType().name }), '. Select a form in a view or in Forms to see its properties.'));
  const groups = [...new Set([...GROUPS, ...fam.params.map((p) => p.group || 'Other')])];
  for (const g of groups) {
    const list = fam.params.filter((p) => (p.group || 'Other') === g);
    if (!list.length) continue;
    section(el, g);
    for (const p of list) {
      const label = `${p.name}${p.instance ? ' ◆' : ''}`;
      let input: HTMLElement;
      if (p.formula && hasFormulas()) input = h('span', { class: `fe-ro fx${errors[p.name] ? ' err' : ''}`, title: errors[p.name] || `= ${p.formula}`, text: `${showValue(p, values[p.name])}` }, h('i', { text: 'fx' }));
      else input = valueInput(p, p.formula ? values[p.name] : curValues()[p.name] ?? values[p.name], (v) => { dropFormula(p, fam.types, fam.types.map((t) => resolveValues(fam, t.values || {}))); curValues()[p.name] = v; commit(); refresh(); });
      prow(el, label, input, `param:${p.name}`, p.instance ? `${p.name}: an occurrence property, set on each placed element (this is its default)` : p.name);
    }
  }
  if (!fam.params.length) el.append(h('div', { class: 'fe-empty', text: 'No properties yet.' }));
  el.append(h('div', { class: 'fe-pacts' },
    h('button', { class: 'fe-mini', onclick: addParamQuick }, '+ Property'),
    h('button', { class: 'fe-mini', onclick: openTypes }, 'Object Types...')));
  if (fam.params.some((p) => p.instance)) el.append(h('div', { class: 'fe-note', text: '◆ Occurrence property: set on each placed element.' }));
}

function openTypes() {
  objectTypesDialog({ ed: () => ed, commit, refresh: () => { renderTypes(); refresh(); }, setType: (i) => setType(i) });
}

async function addParamQuick() {
  if (!ed) return;
  const n = await app.dialogs.prompt('New Property', 'Name:', 'New Property');
  if (!n) return;
  const name = n.trim();
  if (!name || /[[\]"]/.test(name) || ed.fam.params.some((q) => q.name.toLowerCase() === name.toLowerCase())) { toast('Use a unique name without [ ] or ".', 'err'); return; }
  ed.fam.params.push({ name, kind: 'len', group: 'Dimensions', instance: false, formula: '' });
  for (const t of ed.fam.types) { t.values ||= {}; t.values[name] = 0; }
  commit();
  pick(null);
  refresh();
  toast(`${name} added. Use Object Types to set its kind${hasFormulas() ? ', group and formula' : ' and group'}.`);
}

// ---------------------------------------------------------------- saving and adding to the project
function saveObjectFile() {
  if (!ed) return;
  download(`${safeName(ed.fam.name)}${OBJECT_EXT}`, serializeFamily(ed.fam as FamilyDraft));
  ed.unsaved = false;
}

async function loadIntoProject() {
  if (!ed) return;
  const fam = ed.fam;
  const ev = evaluateNow();
  const nErr = Object.keys(ev.errors).length + ev.solids.filter((s) => s.error).length + ev.symbolic.filter((s) => s.error).length;
  if (nErr && !(await app.dialogs.confirm(`The object has ${nErr} error(s) for the current type. Add it anyway? Forms with errors are left out.`, 'Add to Project'))) return;
  if (fam.cat !== 'furniture' && !(fam.params.some((p) => p.name === 'Width') && fam.params.some((p) => p.name === 'Height'))) {
    toast('Door and window objects need Width and Height properties (they size the wall opening).', 'err');
    return;
  }
  const doc = app.doc;
  if (!doc) { toast('Open a project to add the object to.', 'warn'); return; }
  if (!fam.id) fam.id = doc.newId('f');
  const clash = [...doc.c.families.values()].find((f) => f.id !== fam.id && f.cat === fam.cat && f.name === fam.name);
  if (clash) {
    fam.name = uniqueFamilyName(fam.name, fam.cat);
    ed.nameInput.value = fam.name;
    toast(`Another object already uses that name; this one is added as "${fam.name}".`, 'warn');
  }
  let ids!: string[];
  let swapped = 0;
  try {
    doc.run(`Load Object: ${fam.name}`, () => {
      if (!ed) return;
      ids = loadFamilyInto(doc, fam as FamilyDraft);
      // an editable copy of a built-in type: the elements it was opened from switch to it
      const swap = ed.swap;
      if (swap) {
        const tid = ids.find((x) => doc.type(x)?.name === swap.typeName) || ids[0];
        swapped = useCopyFor(doc, swap.ids, swap.from, tid);
      }
    });
  } catch (err) { console.error(err); toast(`Could not add the object: ${(err as Error).message}`, 'err'); return; }
  if (ed.swap) {
    ed.swap = null;
    if (swapped) { toast(`${fam.name} is in the project, and the ${swapped} selected element${swapped === 1 ? ' now uses' : 's now use'} it.`); setToolType(fam.cat, ids[ed.typeIdx] || ids[0]); ed.unadded = false; ed.unsaved = false; ed.existing = true; updateState(); return; }
  }
  setToolType(fam.cat, ids[ed.typeIdx] || ids[0]);
  ed.unadded = false;
  ed.unsaved = false;
  ed.existing = true;
  updateState();
  toast(`${fam.name} is in the project (${ids.length} type${ids.length === 1 ? '' : 's'}). ${placeHint(fam.cat)}${ed.mode !== 'min' ? ' Minimise the editor to try it in the model.' : ''}`);
}
