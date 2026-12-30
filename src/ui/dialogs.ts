// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Modal dialogs: framework plus Type Settings, Edit Assembly, Graphic Settings,
// Plan Cut Range, Units, Project Information, Materials and helpers.
import { app, shell } from '../ctx.js';
import { viewKinds, keynoteChoices, paramInputs, categories, fileOpeners } from '../kernel/api.js';
import { explorerKinds, explorerLabel, explorerCompare } from './explorerKinds.js';
import { typeParams } from '../model/params.js';
import { fmtLen, parseLen, lengthProblem, LENGTH_UNITS, fmtAngle } from '../core/units.js';
import { CATS } from '../model/categories.js';
import { LAYER_FUNCTIONS, PATTERNS } from '../model/catalog.js';
import { uniqueName } from '../model/ops.js';
import { esc, h, listbox } from './widgets.js';
import { cssColor } from '../core/css.js';
import { BUILD, COMMIT, branding, sourceOf, APP_NAME, NOTICES_PAGE, openCubeMark, uiIcon } from './brand.js';
import { projectFormat } from '../io/save.js';
import { openingViewId, setOpeningView } from '../model/openingView.js';
import { propSheet, idCard } from './propsheet.js';
import { graphicsTarget } from '../model/viewLinks.js';
import type { Choice, Param, ParamCtx } from '../model/params.js';
import type { MaterialRec, Rec, TypeRec, ViewRec } from '../model/doc.js';
import type { Layer } from '../geometry/regen.js';
import type { Patch } from '../model/ops.js';
import type { Command } from '../kernel/commands.js';
import type { GraphicsOpts } from './graphics.js';
import { byId, part } from './dom.js';
import { keyStyle, keysOf } from './controls.js';

/** What h() puts into an element: a node, or the text of anything else (null and undefined are left out). */
export type Child = Node | string | number | boolean | null | undefined;
/** h()'s children: each a child or a list of them. */
export type Kid = Child | readonly Child[];
/**
 * An element's attributes for h(): class, style (CSS text, or an object of properties), on<event> (a
 * listener), html (its inner HTML), and any other attribute (true: there with no value; false, null and
 * undefined: left out).
 */
export type Attrs = { [name: string]: unknown };
/** An open dialog: close() closes it; body is where its content goes, dlg the dialog itself. */
export interface DialogApi { close(): void; body: HTMLDivElement; dlg: HTMLDivElement }
/**
 * A button of a dialog's footer. run(dialog) may return false, or a promise of false, to keep the dialog
 * open; primary is the one Enter presses; left puts it at the left of the footer.
 */
export interface DialogButton { label: string; primary?: boolean; left?: boolean; run?(api: DialogApi): unknown }
/** What modal() makes: the title, the width (pixels or any CSS width), what fills the body, the buttons, and what runs however it closes. */
export interface ModalOpts {
  title: string;
  width?: number | string;
  build?(body: HTMLDivElement, api: DialogApi): void;
  buttons?: DialogButton[];
  onClose?(): void;
}
/**
 * A property row as paramInput shows it (Param, src/model/params.js), with what its kinds read besides:
 * a 'material' row's choices listed before the materials, what an empty value stands for, and what a
 * 'button' row does in Type Settings (edit(type, apply)).
 */
export type InputParam = Param<Rec> & {
  extra?(ctx?: ParamCtx): [value: string, label: string][];
  placeholder?: string | ((ctx?: ParamCtx) => string);
  edit?(type: TypeRec, apply: (patch: Patch) => void): void;
};
/**
 * How paramInput shows a value: mixed (the selection's values differ), the context its row reads, a
 * read-only number shown as a length (lenLike), and what a 'button' row's press does (onAction).
 */
export interface ParamInputOpts {
  mixed?: boolean;
  ctx?: ParamCtx;
  lenLike?: boolean;
  onAction?(action: string | undefined, p: InputParam): void;
}
/** A material picker's choices: mixed (the selection's materials differ), extra choices before the materials, and materials left out (skip). */
export interface MaterialPickOpts { mixed?: boolean; extra?: [value: string, label: string][]; skip?: Iterable<string> }
/** A layer of a type's build-up as Edit Build-up edits it: a slab's Variable layer takes up the change where its top is shaped. */
interface BuildLayer extends Layer { fn: string; mat: string; variable?: boolean }

const root = () => byId('modal-root');
const stack: DialogApi[] = [];

// width: pixels, or any CSS width ('min(980px, 94vw)'). A button's run may return false (or a
// promise of false) to keep the dialog open; `left: true` puts a button at the left of the footer.
// onClose runs however the dialog closes.
// A dialog is one to assistive technology too (role, modal, named by its title); the focus goes into it,
// Tab stays inside it, Escape closes it from any field in it (but one that uses the key itself), and the
// focus goes back where it was.
let dialogSeq = 0;
export function modal({ title, width, build, buttons = [{ label: 'OK', primary: true }, { label: 'Cancel' }], onClose }: ModalOpts): DialogApi {
  const back = h('div', { class: 'modal-back' });
  const titleId = `dlg-title-${++dialogSeq}`;
  const dlg = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1', style: width ? `width:${typeof width === 'number' ? `${width}px` : width}` : '' });
  const opener = (typeof document !== 'undefined' ? document.activeElement : null) as HTMLElement | null;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true; back.remove(); const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1); onClose?.();
    if (opener?.isConnected && opener !== document.body) { try { opener.focus({ preventScroll: true }); } catch { /* gone */ } }
  };
  const head = h('div', { class: 'dialog-head' }, h('span', { id: titleId }, title),
    h('button', { onclick: close, title: 'Close', 'aria-label': 'Close', html: uiIcon('cross', 20) }));
  const body = h('div', { class: 'dialog-body' });
  const foot = h('div', { class: 'dialog-foot' });
  const api = { close, body, dlg };
  const press = (b: DialogButton) => {
    const r = b.run ? b.run(api) : undefined;
    if (r && typeof (r as Promise<unknown>).then === 'function') (r as Promise<unknown>).then((v) => { if (v !== false) close(); });
    else if (r !== false) close();
  };
  for (const b of buttons) foot.append(h('button', { class: `btn${b.primary ? ' primary' : ''}${b.left ? ' left' : ''}`, onclick: () => press(b) }, b.label));
  dlg.append(head, body, foot);
  back.append(dlg);
  back.addEventListener('pointerdown', (e) => { if (e.target === back) { /* modal: ignore outside clicks */ } });
  root().append(back);
  stack.push(api);
  build?.(body, api);
  dlg.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA' && (e.target as HTMLElement).tagName !== 'BUTTON') {
      const p = buttons.find((b) => b.primary);
      if (p) press(p);
    }
  });
  // (before any field's own handler, which may keep the key: Escape closes the dialog on top, and only it,
  // wherever the focus is, once the key has been to the fields, unless one used it itself (a find box
  // emptied, a sketch stopped: it says so with preventDefault); Tab goes round the dialog's own controls)
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { const top = stack[stack.length - 1]; setTimeout(() => { if (!e.defaultPrevented) top?.close(); }); return; }
    if (stack[stack.length - 1] !== api) return;
    if (e.key === 'Tab') {
      const all = [...dlg.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !(x as HTMLButtonElement).disabled && x.getClientRects().length);
      if (!all.length) return;
      const i = all.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? all.length - 1 : i - 1) : (i < 0 || i === all.length - 1 ? 0 : i + 1);
      if ((e.shiftKey && i <= 0) || (!e.shiftKey && (i < 0 || i === all.length - 1))) { e.preventDefault(); all[next].focus(); }
    }
  }, true);
  // (a field with no name of its own takes the text of the label beside it, for assistive technology)
  const nameFields = () => {
    if (typeof body.querySelectorAll !== 'function') return; // (a page that cannot be asked: nothing to name)
    for (const c of [...(body.querySelectorAll<HTMLInputElement>('input, select, textarea') || [])]) {
      if (c.type === 'hidden' || c.labels?.length || c.getAttribute('aria-label') || c.getAttribute('aria-labelledby')) continue;
      const lab = c.closest('.row, .ps-row, tr, .gx-row')?.querySelector('label, .ps-label, th, td');
      const text = (lab && !lab.contains(c) ? lab.textContent : '').trim() || c.placeholder || c.title;
      if (text) c.setAttribute('aria-label', text.slice(0, 120));
    }
  };
  nameFields();
  setTimeout(() => { nameFields(); (body.querySelector?.<HTMLElement>('input,select,textarea') || foot.querySelector?.<HTMLElement>('.btn.primary') || dlg).focus?.(); }, 30);
  return api;
}

export function closeTop() { stack[stack.length - 1]?.close(); }

export function confirm(message: string, title = APP_NAME): Promise<boolean> {
  return new Promise((resolve) => {
    // (closed any other way, by Escape or its ×, it is a Cancel: the promise always settles)
    modal({ title, width: 420, build: (b) => b.append(h('p', {}, message)), buttons: [{ label: 'OK', primary: true, run: () => resolve(true) }, { label: 'Cancel', run: () => resolve(false) }], onClose: () => resolve(false) });
  });
}

export function prompt(title: string, label: string, value = ''): Promise<string | null> {
  return new Promise((resolve) => {
    let inp: HTMLInputElement;
    modal({
      title, width: 380,
      build: (b) => { inp = h('input', { type: 'text', value }); b.append(h('div', { class: 'row' }, h('label', {}, label), inp)); },
      buttons: [{ label: 'OK', primary: true, run: () => { return resolve(inp.value.trim() || null); } }, { label: 'Cancel', run: () => resolve(null) }],
      onClose: () => resolve(null),
    });
  });
}

// ---------------------------------------------------------------- shared input for parameters
export function paramInput(p: InputParam, value: unknown, onChange: (v: unknown) => void, opts: ParamInputOpts = {}): HTMLElement {
  const ro = p.readonly || p.kind === 'ro';
  // (a button is named by what it does and to what, "Edit Profile": its text, "Edit...", says the first alone)
  if (p.kind === 'button') {
    const text = p.button || 'Edit...';
    const name = p.label ? `${text.replace(/(\.\.\.|…)$/, '')} ${p.label}` : null;
    return h('button', { type: 'button', class: 'btn btn-param', 'aria-label': name, onclick: () => opts.onAction?.(p.action, p) }, text);
  }
  const own = paramInputs.get(p.kind); // a kind of property a plugin brings the input for (params.input: a profile's picker)
  if (own) return own(value, onChange, p);
  if (ro) {
    let txt = value;
    if (p.kind === 'len' || (p.kind === 'ro' && typeof value === 'number' && opts.lenLike)) txt = fmtLen(value as number);
    if (p.kind === 'bool') return h('input', { type: 'checkbox', checked: !!value, disabled: true });
    return h('span', { class: 'ro' }, txt == null ? '' : String(txt));
  }
  if (p.kind === 'bool') {
    const i = h('input', { type: 'checkbox' });
    i.checked = !!value;
    i.indeterminate = value === undefined && opts.mixed as boolean;
    i.onchange = () => onChange(i.checked);
    return i;
  }
  if (p.kind === 'material') return materialPicker(value as string, onChange, { mixed: opts.mixed, extra: p.extra?.(opts.ctx) });
  if (p.kind === 'enum' || p.kind === 'level') {
    const s = h('select');
    let options: Choice[] = [];
    if (p.kind === 'enum') options = p.options?.(opts.ctx) ?? [];
    if (p.kind === 'level') { if (p.none) options.push(['', p.none]); for (const l of app.doc.levels()) options.push([l.id, l.name]); }
    if (opts.mixed) s.append(h('option', { value: '__mixed' }, '<varies>'));
    for (const [v, l] of options) s.append(h('option', { value: v }, l));
    s.value = opts.mixed ? '__mixed' : (value ?? '') as string;
    s.onchange = () => { if (s.value !== '__mixed') onChange(s.value); };
    return s;
  }
  const i = h('input', { type: 'text' });
  const show = (v: unknown): string => (p.kind === 'len' ? fmtLen(v as number) : p.kind === 'angle' ? fmtAngle(v as number || 0) : (v ?? '') as string);
  i.value = opts.mixed ? '' : show(value);
  if (opts.mixed) { i.placeholder = '<varies>'; i.classList.add('mixed'); }
  else if (p.placeholder) i.placeholder = typeof p.placeholder === 'function' ? p.placeholder(opts.ctx) : p.placeholder; // what an empty value stands for
  const commit = () => {
    if (opts.mixed && i.value === '') return;
    let v: string | number = i.value;
    if (p.kind === 'len') { v = parseLen(v); if (!Number.isFinite(v)) { shell().toast(lengthProblem(i.value) || `"${i.value}" is not a valid length.`, 'err'); i.value = show(value); return; } }
    else if (p.kind === 'num') { v = parseFloat(v); if (!Number.isFinite(v)) { i.value = show(value); return; } }
    else if (p.kind === 'angle') { v = (parseFloat(String(v).replace('°', '')) * Math.PI) / 180; if (!Number.isFinite(v)) { i.value = show(value); return; } }
    onChange(v);
  };
  i.onchange = commit;
  i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { commit(); i.blur(); } };
  return i;
}

// ---------------------------------------------------------------- material picker
// A material chooser: a button showing the material that opens a list with a search box (name or
// class); Enter takes the first match, Esc closes the list. Everywhere a material is picked (Properties,
// Type Settings, Build-up, Apply Material to Face, the Object Editor) uses it. opts.extra: choices
// listed before the materials ([[value, label]], such as an object's material properties);
// opts.skip: material ids left out.
export function materialPicker(value: string | null | undefined, onChange: (id: string) => void, opts: MaterialPickOpts = {}): HTMLButtonElement {
  let mixed = !!opts.mixed;
  const extra = opts.extra || [];
  const btn = h('button', { type: 'button', class: 'mat-pick', title: 'Choose a material (type to search)' });
  const paint = (id: string | null | undefined) => {
    const x = extra.find(([v]) => v === id);
    const m = (!x && id && app.doc.mat(id)) as MaterialRec | undefined;
    btn.innerHTML = '';
    btn.append(h('span', { class: 'mat-sw', style: { background: cssColor(m?.color, 'transparent') } }), h('span', { class: 'mat-nm' }, mixed ? '<varies>' : x ? x[1] : m?.name || 'None'));
  };
  paint(value);
  btn.onclick = () => openMaterialList(btn, value, (id) => { value = id; mixed = false; paint(id); onChange(id); }, opts);
  return btn;
}

function openMaterialList(anchor: HTMLElement, cur: string | null | undefined, pick: (id: string) => void, opts: MaterialPickOpts = {}) {
  shell().closeMenus();
  const d = anchor.ownerDocument, w = d.defaultView ?? window;
  const root = d.getElementById('menus') || byId('menus');
  const skip = new Set(opts.skip || []);
  const mats: { id: string; name: string; color?: string; cls?: string }[] = [...(opts.extra || []).map(([id, name]) => ({ id, name, color: 'transparent' })), ...[...app.doc.c.materials.values() as Iterable<MaterialRec>].filter((m) => !skip.has(m.id)).sort((a, b) => a.name.localeCompare(b.name))];
  const search = h('input', { type: 'search', placeholder: `Search ${mats.length} materials` });
  const list = h('div', { class: 'mat-list' });
  const m = h('div', { class: 'menu mat-menu', role: 'listbox' }, search, list);
  const close = () => m.remove();
  const fill = () => {
    const q = search.value.trim().toLowerCase();
    list.innerHTML = '';
    const hits = mats.filter((x) => !q || x.name.toLowerCase().includes(q) || String(x.cls || '').toLowerCase().includes(q));
    for (const x of hits) list.append(h('div', { class: `mi${x.id === cur ? ' cur' : ''}`, role: 'option', onclick: () => { close(); pick(x.id); } }, h('span', { class: 'mat-sw', style: { background: cssColor(x.color, 'transparent') } }), h('span', { class: 'mat-nm' }, x.name)));
    if (!hits.length) list.append(h('div', { class: 'note' }, 'No material matches.'));
  };
  search.oninput = fill;
  search.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); anchor.focus(); }
    if (e.key === 'Enter') { e.preventDefault(); list.querySelector<HTMLElement>('.mi')?.click(); }
  };
  root.append(m);
  fill();
  const r = anchor.getBoundingClientRect();
  const mw = Math.max(r.width, 260);
  m.style.width = `${mw}px`;
  const mr = m.getBoundingClientRect();
  m.style.left = `${Math.max(6, Math.min(r.left, w.innerWidth - mw - 6))}px`;
  m.style.top = `${r.bottom + 4 + mr.height > w.innerHeight ? Math.max(6, r.top - mr.height - 4) : r.bottom + 4}px`;
  search.focus();
  list.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
}

// ---------------------------------------------------------------- Type Properties
export function typeProperties(typeId: string, opts: { assignTo?: string[] } = {}): void {
  let cur = typeId;
  let working = new Map<string, Patch>(); // typeId -> patch
  let pending: { id: string; p: InputParam; v: unknown }[] = []; // rows whose change reaches beyond the type: { id, p, v }, applied on OK (their apply)
  const created: string[] = [];
  const renames = new Map<string, string>();
  const t0 = app.doc.type(typeId);
  if (!t0) return;
  // a class whose types have an editor of their own (a profile's outline: the Profile Editor)
  if (categories.get(t0.cat)?.typeSettings?.(typeId)) return;
  // what the class's types pick from is brought into the project first (the built-in profiles)
  categories.get(t0.cat)?.beforeTypeSettings?.(t0, app.doc);
  const assignTo = opts.assignTo || [];
  // Two panes: the class's types by object with their use counts (a dot marks unapplied changes),
  // and the chosen type's card, what OK does to the selection and its property sheet (propsheet.js).
  const typeOf = (id: string): TypeRec => ({ id, cat: '', name: '', ...app.doc.type(id), ...(working.get(id) || {}) });
  const nameOf = (id: string): string => renames.get(id) || app.doc.type(id)?.name || '';
  const countUses = () => { const m = new Map<string, number>(); for (const e of app.doc.elements()) if (e.typeId) m.set(e.typeId, (m.get(e.typeId) || 0) + 1); return m; };
  let uses = countUses();
  let typeQ = '', findQ = '';
  const closed = new Set<string>(app.prefs?.closedTypeGroups || []);
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const drawRail = () => {
    listHost.innerHTML = '';
    const q = typeQ.trim().toLowerCase();
    let fam = null, shown = 0;
    for (const x of app.doc.typesOf(t0.cat) as TypeRec[]) {
      const name = nameOf(x.id);
      if (q && !`${x.family} ${name}`.toLowerCase().includes(q)) continue;
      if (x.family !== fam) { fam = x.family; listHost.append(h('div', { class: 'ts-fam', title: fam }, fam)); }
      const n = uses.get(x.id) || 0;
      const changed = working.has(x.id) || renames.has(x.id);
      listHost.append(h('button', { type: 'button', class: `ts-type${x.id === cur ? ' cur' : ''}`, title: `${name}: ${plural(n, 'element')}`, onclick: () => { cur = x.id; draw(); } },
        h('span', { class: 'ts-tname' }, name),
        changed ? h('span', { class: 'ts-dot', title: 'Changed: OK or Apply saves it' }) : null,
        created.includes(x.id) ? h('span', { class: 'ts-new' }, 'New') : null,
        h('span', { class: 'ts-uses' }, String(n))));
      shown++;
    }
    if (!shown) listHost.append(h('div', { class: 'ts-empty' }, 'No type matches.'));
    listHost.querySelector('.ts-type.cur')?.scrollIntoView({ block: 'nearest' });
  };
  const drawMain = () => {
    const t = typeOf(cur);
    const keep = mainHost.scrollTop;
    mainHost.innerHTML = '';
    const cl = CATS[t.cat]?.one || t.cat;
    mainHost.append(idCard(t.cat, t.family && t.family !== cl ? `${cl} · ${t.family}` : cl, nameOf(cur)));
    const n = uses.get(cur) || 0;
    const chips = h('div', { class: 'ts-chips' }, h('span', { class: 'ts-chip' }, n ? `Used by ${plural(n, 'element')}` : 'Not used yet'));
    if (assignTo.length) chips.append(h('span', { class: `ts-chip${cur !== typeId ? ' accent' : ''}` }, cur !== typeId ? `OK changes the ${plural(assignTo.length, 'selected element')} to this type` : `${plural(assignTo.length, 'selected element')} of this type`));
    mainHost.append(chips);
    // a layered type: its build-up drawn to scale, outside (or top) to inside (or bottom); a click edits it
    const L = (t.layers as Layer[] || []).filter((l) => l.thk > 0);
    if (L.length) {
      const T = L.reduce((s, l) => s + l.thk, 0);
      const edit = () => editStructure(cur, t, (layers) => { working.set(cur, { ...(working.get(cur) || {}), layers }); draw(); });
      const strip = h('button', { type: 'button', class: 'ts-layers', title: 'Edit the build-up', 'aria-label': 'Edit the build-up', onclick: edit });
      for (const l of L) {
        const m = app.doc.mat(l.mat);
        strip.append(h('span', { class: `ts-layer${l.core ? ' core' : ''}`, style: { flex: `${Math.max(0, Number(l.thk) || 0)} 1 0`, 'background-color': cssColor(m?.color, '#c3ccd3') }, title: `${m?.name || 'No material'} · ${fmtLen(l.thk)}${l.core ? ' · core' : ''}` }));
      }
      const wall = t.cat === 'wall';
      mainHost.append(h('div', { class: 'ts-build' },
        h('div', { class: 'ts-build-head' }, h('span', {}, 'Build-up'), h('span', { class: 'ts-build-sum' }, `${plural(L.length, 'layer')} · ${fmtLen(T)}`)),
        strip,
        h('div', { class: 'ts-build-ends' }, h('span', {}, wall ? 'Exterior' : 'Top'), h('span', {}, 'Core hatched'), h('span', {}, wall ? 'Interior' : 'Bottom'))));
    }
    const ctx: ParamCtx = { doc: app.doc, regen: app.regen }; // (what a row reads besides the type, as in Properties)
    const rows = (typeParams(t, app.doc) as InputParam[]).filter((p) => !p.when || p.when(t, ctx)).map((p) => {
      const input = paramInput(p, p.get ? p.get(t, ctx) : undefined, (v) => {
        working.set(cur, { ...(working.get(cur) || {}), ...(p.set ? p.set(v, t, ctx) : {}) });
        // a row whose change reaches beyond the type (its apply) is applied on OK, after the patches
        if (p.apply) { const id = cur; pending = pending.filter((x) => !(x.id === id && x.p.key === p.key)); pending.push({ id, p, v }); }
        draw();
      }, { onAction: (a, row) => {
        if (a === 'editStructure') editStructure(cur, t, (layers) => { working.set(cur, { ...(working.get(cur) || {}), layers }); draw(); });
        // a button that brings what it does (edit in the row): what it applies joins the dialog's changes
        else if (row?.edit) row.edit(t, (patch) => { working.set(cur, { ...(working.get(cur) || {}), ...patch }); draw(); });
      } });
      return { group: p.group, label: p.label, input, ro: p.readonly || p.kind === 'ro' };
    });
    mainHost.append(propSheet(rows, {
      closed, onToggle: () => { if (app.prefs) app.prefs.closedTypeGroups = [...closed]; },
      find: findQ, onFind: (q) => { findQ = q; },
    }));
    mainHost.scrollTop = keep;
  };
  const drawStatus = () => {
    const n = new Set([...working.keys(), ...renames.keys()]).size;
    status.textContent = n ? `${plural(n, 'type')} changed: OK or Apply saves ${n === 1 ? 'it' : 'them'}` : 'Changes apply to every element of a type.';
    status.classList.toggle('dirty', !!n);
  };
  const draw = () => { drawRail(); drawMain(); drawStatus(); };
  const apply = () => {
    if (!working.size && !renames.size && !(assignTo.length && cur !== typeId)) return;
    app.doc.run('Type Settings', () => {
      for (const [id, patch] of working) app.doc.patch('types', id, patch);
      for (const [id, name] of renames) app.doc.patch('types', id, { name });
      for (const { id, p, v } of pending) { const t = app.doc.type(id); if (t) p.apply?.(v, t, { doc: app.doc, regen: app.regen }); }
      if (assignTo.length && cur !== typeId) for (const id of assignTo) app.doc.setEl(id, { typeId: cur });
    });
    working = new Map();
    pending = [];
    renames.clear();
    uses = countUses();
  };
  const duplicate = async () => {
    const t = typeOf(cur);
    const used = new Set((app.doc.typesOf(t.cat) as TypeRec[]).map((x) => nameOf(x.id)));
    const name = await prompt('Duplicate Type', 'Name of the new type:', uniqueName(`${nameOf(cur)} 2`, used));
    if (!name) return;
    if (used.has(name)) { shell().toast('A type with that name already exists.', 'err'); return; }
    let nid!: string;
    app.doc.run('Duplicate Type', () => { nid = app.doc.add('types', { ...structuredClone(t), id: undefined, name }).id; });
    created.push(nid);
    cur = nid;
    draw();
  };
  const rename = async () => {
    const name = await prompt('Rename Type', 'New name:', nameOf(cur));
    if (name && name !== nameOf(cur)) { renames.set(cur, name); draw(); }
  };
  let listHost: HTMLDivElement, mainHost: HTMLDivElement, status: HTMLDivElement;
  const api = modal({
    title: 'Type Settings', width: 'min(880px, 95vw)',
    build: (b) => {
      const search = h('input', { type: 'search', class: 'ts-search', placeholder: 'Find a type', 'aria-label': 'Find a type' });
      search.oninput = () => { typeQ = search.value; drawRail(); };
      search.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); listHost.querySelector<HTMLElement>('.ts-type')?.click(); } if (e.key === 'Escape' && search.value) { e.preventDefault(); search.value = ''; typeQ = ''; drawRail(); } };
      listHost = h('div', { class: 'ts-list', role: 'listbox', 'aria-label': 'Types' });
      const rail = h('div', { class: 'ts-rail' },
        h('div', { class: 'ts-rail-head' }, h('div', { class: 'ts-rail-title' }, h('span', {}, `${CATS[t0.cat]?.one || t0.cat} types`), h('span', { title: 'Elements of each type' }, 'In use')), search),
        listHost,
        h('div', { class: 'ts-rail-foot' },
          h('button', { type: 'button', class: 'btn', title: 'A copy of the chosen type, to change without changing this one', onclick: duplicate }, 'Duplicate'),
          h('button', { type: 'button', class: 'btn', title: 'Rename the chosen type', onclick: rename }, 'Rename')));
      mainHost = h('div', { class: 'ts-main' });
      b.append(rail, mainHost);
    },
    buttons: [
      { label: 'Cancel' },
      { label: 'Apply', run: () => { apply(); draw(); return false; } },
      { label: 'OK', primary: true, run: () => apply() },
    ],
  });
  api.dlg.classList.add('ts-dlg');
  status = h('div', { class: 'ts-status', role: 'status' });
  part(api.dlg, '.dialog-foot').prepend(status);
  draw();
}

// ---------------------------------------------------------------- Edit Assembly (layers)
export function editStructure(_typeId: string, t: TypeRec, onDone: (layers: BuildLayer[]) => void): void {
  const layers = structuredClone(t.layers || []) as BuildLayer[];
  let selRow = 0;
  let host: HTMLDivElement, preview: HTMLDivElement, total: HTMLDivElement;
  const isWall = t.cat === 'wall';
  // a slab's Variable layer thickens or thins where its top is shaped (Edit Shape); one at most
  const hasVar = t.cat === 'floor';
  const cols = hasVar ? 5 : 4;
  const draw = () => {
    host.innerHTML = '';
    const tbl = h('table', { class: 'grid' }, h('tr', {}, h('th', {}, ''), h('th', {}, 'Function'), h('th', {}, 'Material'), h('th', { style: 'width:90px' }, 'Thickness'), h('th', { style: 'width:44px' }, 'Core'), hasVar ? h('th', { style: 'width:60px', title: 'Where the top of the slab is shaped (Edit Shape), this layer takes up the change and the underside stays flat.' }, 'Variable') : null));
    tbl.append(h('tr', { class: 'core-bound' }, h('td', {}, ''), h('td', { colspan: cols }, isWall ? 'EXTERIOR SIDE' : 'TOP')));
    layers.forEach((l, i) => {
      const fn = h('select', { onchange: () => { l.fn = fn.value; } });
      for (const [v, lab] of LAYER_FUNCTIONS) fn.append(h('option', { value: v }, lab));
      fn.value = l.fn;
      const mat = materialPicker(l.mat, (id) => { l.mat = id; drawPreview(); });
      const th = h('input', { type: 'text', value: fmtLen(l.thk) });
      th.onchange = () => { const v = parseLen(th.value); if (Number.isFinite(v) && v >= 0) { l.thk = v; } th.value = fmtLen(l.thk); updateTotal(); drawPreview(); };
      th.onkeydown = (e) => e.stopPropagation();
      const core = h('input', { type: 'checkbox', onchange: () => { l.core = core.checked; drawPreview(); } });
      core.checked = !!l.core;
      let vary: HTMLInputElement | null = null;
      if (hasVar) {
        vary = h('input', { type: 'checkbox', onchange: () => { for (const o of layers) delete o.variable; if (vary?.checked) l.variable = true; draw(); } });
        vary.checked = !!l.variable;
      }
      const tr = h('tr', { class: i === selRow ? 'sel' : '', onclick: () => { selRow = i; for (const r of tbl.querySelectorAll('tr')) r.classList.remove('sel'); tr.classList.add('sel'); } }, h('td', {}, String(i + 1)), h('td', {}, fn), h('td', {}, mat), h('td', {}, th), h('td', { style: 'text-align:center' }, core), vary ? h('td', { style: 'text-align:center' }, vary) : null);
      tbl.append(tr);
    });
    tbl.append(h('tr', { class: 'core-bound' }, h('td', {}, ''), h('td', { colspan: cols }, isWall ? 'INTERIOR SIDE' : 'BOTTOM')));
    host.append(tbl);
    updateTotal();
    drawPreview();
  };
  const updateTotal = () => { total.textContent = `Total thickness: ${fmtLen(layers.reduce((s, l) => s + l.thk, 0))}`; };
  const drawPreview = () => {
    const T = layers.reduce((s, l) => s + l.thk, 0) || 1;
    const W = 420, H = 70;
    let x = 0;
    let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true" style="background:var(--surface);border:1px solid var(--border)">`;
    for (const l of layers) {
      const w = (l.thk / T) * (W - 20);
      const m = app.doc.mat(l.mat);
      svg += `<rect x="${10 + x}" y="10" width="${w}" height="${H - 20}" fill="${esc(cssColor(m?.color, '#c3ccd3'))}" stroke="#333" stroke-width="${l.core ? 1.6 : 0.6}"/>`;
      if (l.variable) svg += `<path d="M${10 + x + w / 2 - 5} 22l5-6 5 6M${10 + x + w / 2 - 5} ${H - 22}l5 6 5-6" fill="none" stroke="#1d1d1d" stroke-width="1.4"/>`;
      x += w;
    }
    svg += '</svg>';
    preview.innerHTML = svg;
  };
  const move = (d: number) => {
    const j = selRow + d;
    if (j < 0 || j >= layers.length) return;
    [layers[selRow], layers[j]] = [layers[j], layers[selRow]];
    selRow = j;
    draw();
  };
  modal({
    title: `Edit Build-up — ${t.family}: ${t.name}`, width: 620,
    build: (b) => {
      total = h('div', { class: 'note' });
      preview = h('div', { style: 'margin:6px 0' });
      host = h('div');
      b.append(total, preview, host, h('div', { class: 'row', style: 'margin-top:8px' },
        h('button', { class: 'btn', onclick: () => { layers.splice(selRow + 1, 0, { fn: 'finish2', mat: 'm-plaster', thk: 12, core: false }); selRow++; draw(); } }, 'Insert'),
        h('button', { class: 'btn', onclick: () => { if (layers.length > 1) { layers.splice(selRow, 1); selRow = Math.max(0, selRow - 1); draw(); } } }, 'Delete'),
        h('button', { class: 'btn', onclick: () => move(-1) }, 'Up'),
        h('button', { class: 'btn', onclick: () => move(1) }, 'Down')));
      draw();
    },
    buttons: [
      { label: 'OK', primary: true, run: () => { if (!layers.some((l) => l.core)) { shell().toast('At least one material layer must be in the core.', 'err'); return false; } if (layers.some((l) => l.thk <= 0)) { shell().toast('Material layer thickness must be greater than zero.', 'err'); return false; } onDone(layers); return true; } },
      { label: 'Cancel' },
    ],
  });
}

// ---------------------------------------------------------------- Graphic Settings
// The dialog (classes with their overrides, and the view's filters) is in graphics.js, with
// Line Styles, Dash Patterns, Filters and Graphic Override. opts: { tab, focusCat }.
export function visibilityGraphics(viewId: string, opts: GraphicsOpts = {}) {
  viewId = graphicsTarget(app.doc, viewId, (msg) => app.ui?.toast?.(msg)); // a view following a View Standard edits the standard
  return import('./graphics.js').then((m) => m.visibilityGraphics(viewId, opts));
}

// ---------------------------------------------------------------- Plan Cut Range
export function viewRange(viewId: string): void {
  const v = app.doc.view(viewId);
  if (v?.kind !== 'plan') return;
  const r: { [key: string]: number | null | undefined } = { ...v.range };
  const fields: { [key: string]: HTMLInputElement } = {};
  modal({
    title: 'Plan Cut Range', width: 440,
    build: (b) => {
      b.append(h('div', { class: 'note' }, `Offsets are measured from ${app.doc.level(v.levelId)?.name || 'the view\'s storey'}.`));
      const row = (key: string, label: string, allowAbove?: boolean) => {
        const inp = h('input', { type: 'text', value: r[key] == null ? '' : fmtLen(r[key]) });
        inp.onkeydown = (e) => e.stopPropagation();
        fields[key] = inp;
        const kids = [h('label', {}, label), inp];
        if (allowAbove) {
          const chk = h('input', { type: 'checkbox' });
          chk.checked = r[key] == null;
          inp.disabled = chk.checked;
          chk.onchange = () => { inp.disabled = chk.checked; if (chk.checked) inp.value = ''; };
          fields[`${key}Above`] = chk;
          kids.push(h('label', { style: 'width:auto' }, chk, ' Storey Above'));
        }
        b.append(h('div', { class: 'row' }, ...kids));
      };
      row('top', 'Top:', true);
      row('cut', 'Cut plane:');
      row('bottom', 'Bottom:');
      row('depth', 'Depth limit:');
    },
    buttons: [
      {
        label: 'OK', primary: true, run: () => {
          const out = {} as { top: number | null; cut: number; bottom: number; depth: number };
          for (const k of ['top', 'cut', 'bottom', 'depth'] as const) {
            if (k === 'top' && fields.topAbove?.checked) { out.top = null; continue; }
            const val = parseLen(fields[k].value);
            if (!Number.isFinite(val)) { shell().toast(`Enter a valid ${k} offset.`, 'err'); return false; }
            out[k] = val;
          }
          if (out.top != null && out.cut > out.top) { shell().toast('The cut plane must be below the top of the range.', 'err'); return false; }
          if (out.bottom > out.cut) { shell().toast('The bottom must be below the cut plane.', 'err'); return false; }
          if (out.depth > out.bottom) out.depth = out.bottom;
          app.doc.run('Plan Cut Range', () => app.doc.patch('views', viewId, { range: out }));
          return true;
        },
      },
      { label: 'Cancel' },
    ],
  });
}

// ---------------------------------------------------------------- Units / Project Information
export function projectUnits() {
  const s = app.doc.settings;
  let sel: HTMLSelectElement, dec: HTMLInputElement;
  modal({
    title: 'Units', width: 420,
    build: (b) => {
      sel = h('select');
      for (const [k, d] of Object.entries(LENGTH_UNITS)) sel.append(h('option', { value: k }, d.label));
      sel.value = s.units?.length || 'mm';
      dec = h('input', { type: 'number', min: 0, max: 4, value: s.units?.decimals ?? '' , placeholder: 'default' });
      b.append(h('div', { class: 'row' }, h('label', {}, 'Length:'), sel), h('div', { class: 'row' }, h('label', {}, 'Decimal places:'), dec),
        h('div', { class: 'note' }, 'Values are always stored in millimetres; units only change display and typed input. You can type any unit, e.g. 3m, 250cm, 10\'6", or =1200+600.'));
    },
    buttons: [
      { label: 'OK', primary: true, run: () => app.doc.run('Units', () => app.doc.patch('meta', 'settings', { units: { length: sel.value, decimals: dec.value === '' ? null : Number(dec.value) } })) },
      { label: 'Cancel' },
    ],
  });
}

export function projectInfo() {
  const info = { ...app.doc.info };
  // the title block shows these: the practice (Organization, with its address), the stage (Status)
  // and the consultants
  const fields: [key: string, label: string][] = [['name', 'Name'], ['number', 'Number'], ['client', 'Client'], ['address', 'Address'], ['organization', 'Organization'], ['orgAddress', 'Organization Address'], ['author', 'Author'], ['status', 'Status'], ['issueDate', 'Issue Date'],
    ['architect', 'Architect'], ['structuralEngineer', 'Structural Engineer'], ['mepEngineer', 'MEP Engineer'], ['civilEngineer', 'Civil & Landscape']];
  const inputs: { [key: string]: HTMLInputElement } = {};
  modal({
    title: 'Project Details', width: 480,
    build: (b) => {
      b.append(h('p', { class: 'note' }, 'These go into the files you save and export: the author and organization are also written into an IFC file\'s header and as its owner, and the author as a PDF\'s. Leave them empty to leave them out.'));
      for (const [k, lab] of fields) {
        const i = h('input', { type: 'text', value: info[k] || '', style: 'flex:1' });
        i.onkeydown = (e) => e.stopPropagation();
        inputs[k] = i;
        b.append(h('div', { class: 'row' }, h('label', {}, lab), i));
      }
    },
    buttons: [
      { label: 'OK', primary: true, run: () => { const patch: { [key: string]: string } = {}; for (const [k] of fields) patch[k] = inputs[k].value; app.doc.run('Project Details', () => app.doc.patch('meta', 'info', patch)); } },
      { label: 'Cancel' },
    ],
  });
}

// ---------------------------------------------------------------- Opening View
// The view the project shows first when its file is opened (a cover sheet, a 3D view, any view).
export function openingView() {
  const doc = app.doc;
  const views = [...doc.c.views.values() as Iterable<ViewRec>].filter((v) => viewKinds.has(v.kind)); // (only kinds a loaded module can show)
  const byName = (a: ViewRec, b: ViewRec) => a.name.localeCompare(b.name, undefined, { numeric: true });
  const named = (v: ViewRec) => { const def = viewKinds.get(v.kind); return def?.explorer ? explorerLabel(def)(v) : v.name; };
  const groups: [label: string, views: ViewRec[]][] = [
    // the kinds with a heading of their own in the Project Explorer first (a plugin's: sheets)
    ...explorerKinds().map(([kind, def]) => [def.explorer.folder, views.filter((v) => v.kind === kind).sort(explorerCompare(def))] as [string, ViewRec[]]),
    ['3D Views', views.filter((v) => v.kind === '3d')],
    ['Plans', views.filter((v) => v.kind === 'plan').sort(byName)],
    ['Sections and Elevations', views.filter((v) => v.kind === 'section').sort(byName)],
    ['Schedules', views.filter((v) => v.kind === 'schedule').sort(byName)],
    ['2D Views and Legends', views.filter((v) => v.kind === 'drafting' || v.kind === 'legend').sort(byName)],
  ];
  let sel: HTMLSelectElement;
  modal({
    title: 'Opening View', width: 480,
    build: (b) => {
      sel = h('select', { style: 'flex:1' }, h('option', { value: '' }, 'None (the first floor plan)'));
      for (const [label, list] of groups) {
        if (!list.length) continue;
        sel.append(h('optgroup', { label }, list.map((v) => h('option', { value: v.id }, named(v)))));
      }
      sel.value = openingViewId(doc) || '';
      b.append(h('div', { class: 'row' }, h('label', {}, 'Open on:'), sel),
        h('div', { class: 'note' }, 'The view the project shows first whenever its file is opened, by you or by anyone you send it to: a 3D view, a plan or any other view. It is saved in the project. You can also tick Opening View in a view\'s Properties, or right-click a view in the Project Explorer.'));
    },
    buttons: [
      { label: 'OK', primary: true, run: () => app.doc.run('Opening View', () => setOpeningView(app.doc, sel.value || null)) },
      { label: 'Cancel' },
    ],
  });
}

// ---------------------------------------------------------------- Materials
export function materials() {
  let cur = [...app.doc.c.materials.keys()][0];
  const edits = new Map<string, Patch>();
  let list: HTMLDivElement, form: HTMLDivElement, search: HTMLInputElement;
  const val = (id: string): MaterialRec => ({ id, name: '', ...app.doc.mat(id), ...(edits.get(id) || {}) });
  const drawList = () => {
    list.innerHTML = '';
    const q = (search?.value || '').trim().toLowerCase();
    const rows: HTMLElement[] = [];
    let picked: HTMLElement | null = null;
    for (const m of [...app.doc.c.materials.values()].sort((a, b) => val(a.id).name.localeCompare(val(b.id).name))) {
      const vm = val(m.id);
      if (q && !vm.name.toLowerCase().includes(q) && !String(vm.cls || '').toLowerCase().includes(q)) continue;
      const row = h('div', { class: `recent-item${m.id === cur ? ' sel' : ''}`, style: m.id === cur ? 'background:var(--press)' : '', onclick: () => { cur = m.id; drawList(); drawForm(); } },
        h('span', {}, h('span', { style: { display: 'inline-block', width: '12px', height: '12px', background: cssColor(vm.color, 'transparent'), border: '1px solid #888', 'margin-right': '6px', 'vertical-align': '-2px' } }), vm.name));
      rows.push(row);
      if (m.id === cur) picked = row;
      list.append(row);
    }
    listbox(list, 'Materials', rows, picked);
  };
  const drawForm = () => {
    form.innerHTML = '';
    const m = val(cur);
    const set = (k: string, v: unknown) => { edits.set(cur, { ...(edits.get(cur) || {}), [k]: v }); };
    const name = h('input', { type: 'text', value: m.name, style: 'flex:1', onchange: () => { set('name', name.value); drawList(); } });
    name.onkeydown = (e) => e.stopPropagation();
    const color = h('input', { type: 'color', value: m.color, onchange: () => { set('color', color.value); drawList(); } });
    const pat = h('select', { onchange: () => set('cut', pat.value) });
    for (const p of PATTERNS) pat.append(h('option', { value: p }, p));
    pat.value = m.cut || 'none';
    const cls = h('input', { type: 'text', value: m.cls || '', onchange: () => set('cls', cls.value) });
    cls.onkeydown = (e) => e.stopPropagation();
    const tr = h('input', { type: 'number', min: 0, max: 0.95, step: 0.05, value: m.transparency || 0, onchange: () => set('transparency', Number(tr.value)) });
    tr.onkeydown = (e) => e.stopPropagation(); // (Enter takes what was typed, as in Name and Layer, and does not press OK before it is)
    // the material's keynote (Drafting > Keynotes), shown by keynote tags on elements of this material
    const kn = h('select', { onchange: () => set('keynote', kn.value || undefined) });
    const keynotes = keynoteChoices(app.doc); // (null where no plugin brings the keynote list: the row is left out)
    for (const [k, l] of keynotes || []) kn.append(h('option', { value: k }, l));
    kn.value = m.keynote || '';
    form.append(
      h('div', { class: 'row' }, h('label', {}, 'Name'), name),
      h('div', { class: 'row' }, h('label', {}, 'Shading color'), color),
      h('div', { class: 'row' }, h('label', {}, 'Cut pattern'), pat),
      h('div', { class: 'row' }, h('label', {}, 'Layer'), cls),
      h('div', { class: 'row' }, h('label', {}, 'Transparency'), tr),
      ...(keynotes ? [h('div', { class: 'row' }, h('label', {}, 'Keynote'), kn)] : []),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => { const nid = app.doc.newId('m'); app.doc.run('New Material', () => app.doc.add('materials', { ...val(cur), id: nid, name: `${val(cur).name} (copy)` })); cur = nid; drawList(); drawForm(); } }, 'Duplicate'),
        h('button', {
          class: 'btn danger', onclick: () => {
            const used = [...app.doc.c.types.values() as Iterable<TypeRec>].some((t) => JSON.stringify(t).includes(`"${cur}"`));
            if (used) { shell().toast('This material is used by a type and cannot be deleted.', 'err'); return; }
            app.doc.run('Delete Material', () => app.doc.remove('materials', cur));
            cur = [...app.doc.c.materials.keys()][0]; drawList(); drawForm();
          },
        }, 'Delete')),
    );
  };
  modal({
    title: 'Materials', width: 640,
    build: (b) => {
      list = h('div', { style: 'height:322px;overflow:auto;border:1px solid var(--border);background:var(--surface)' });
      form = h('div', { style: 'padding:0 6px' });
      search = h('input', { type: 'search', class: 'dlg-search', placeholder: 'Search materials' });
      search.oninput = () => { drawList(); if (!list.children.length) list.append(h('div', { class: 'note' }, 'No material matches.')); };
      search.onkeydown = (e) => e.stopPropagation();
      b.append(h('div', { style: 'display:grid;grid-template-columns:260px 1fr;gap:12px' }, h('div', {}, search, list), form));
      setTimeout(() => search.focus(), 0);
      drawList(); drawForm();
    },
    buttons: [
      { label: 'OK', primary: true, run: () => { if (edits.size) app.doc.run('Edit Materials', () => { for (const [id, p] of edits) app.doc.patch('materials', id, p); }); } },
      { label: 'Cancel' },
    ],
  });
}

// ---------------------------------------------------------------- Paste aligned to selected levels
export function pickLevels(title = 'Select Storeys'): Promise<string[] | null> {
  return new Promise((resolve) => {
    const checks: HTMLInputElement[] = [];
    modal({
      title, width: 360,
      build: (b) => {
        b.append(h('div', { class: 'note' }, 'Paste the copied elements onto these storeys (same plan position):'));
        for (const l of [...app.doc.levels()].reverse()) {
          const c = h('input', { type: 'checkbox', value: l.id });
          checks.push(c);
          b.append(h('div', { class: 'row' }, h('label', { style: 'width:auto' }, c, ` ${l.name}  (${fmtLen(l.elevation)})`)));
        }
      },
      buttons: [{ label: 'OK', primary: true, run: () => resolve(checks.filter((c) => c.checked).map((c) => c.value)) }, { label: 'Cancel', run: () => resolve(null) }],
    });
  });
}

// ---------------------------------------------------------------- shortcuts and about
export function shortcuts() {
  const style = keyStyle();
  const list = app.commands.all().filter((c: Command) => keysOf(c.id).length).sort((a: Command, b: Command) => a.label.localeCompare(b.label));
  modal({
    title: 'Keyboard Shortcuts', width: 560,
    build: (b) => {
      const filt = h('input', { type: 'text', placeholder: 'Filter', style: 'width:100%;margin-bottom:8px' });
      const tbl = h('table', { class: 'grid' });
      const draw = () => {
        const q = filt.value.toLowerCase();
        tbl.innerHTML = '<tr><th>Command</th><th>Shortcut</th><th>Ribbon</th></tr>';
        for (const c of list) if (!q || c.label.toLowerCase().includes(q) || keysOf(c.id).join(' ').toLowerCase().includes(q)) tbl.append(h('tr', {}, h('td', {}, c.label), h('td', {}, keysOf(c.id).join(', ')), h('td', {}, app.ribbon?.where?.(c.id) || c.path || '')));
      };
      filt.oninput = draw;
      filt.onkeydown = (e) => e.stopPropagation();
      // (the list scrolls from the keyboard too: it takes the focus)
      const scroller = h('div', { style: 'max-height:58vh;overflow:auto', tabindex: '0', role: 'region', 'aria-label': 'Shortcuts' }, tbl);
      b.append(filt, scroller, h('div', { class: 'note' }, `${style === 'single' ? 'Type the letter anywhere in a view. Ctrl+K finds the other commands.' : `Type the two letters anywhere in a view${style === 'typed' ? ', then Enter' : ' (no Enter needed)'}.`} Esc cancels; Enter repeats the last command; Ctrl+Z / Ctrl+Y undo and redo; Tab cycles selection; Space flips while placing. File > Set Up the Interface changes how shortcuts are typed.`));
      draw();
    },
    buttons: [{ label: 'Close', primary: true }],
  });
}

// What About says the build opens and exports, from what its plugins registered (a command's `exports`
// names the format it writes; in the order the commands were registered).
export function formatsLine() {
  const has = (id: string) => !!app.commands?.get?.(id);
  const ifcIn = fileOpeners.has('.ifc'), ifcOut = has('exportIFC');
  const out = [...new Set<string>((app.commands?.all?.() || []).map((c: Command) => c.exports).filter(Boolean) as string[])];
  const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] || '');
  const ifc = ifcIn && ifcOut ? 'Opens and exports IFC4' : ifcIn ? 'Opens IFC4' : ifcOut ? 'Exports IFC4' : '';
  if (ifc && out.length) return `${ifc}; exports ${list(out)}.`;
  return ifc ? `${ifc}.` : out.length ? `Exports ${list(out)}.` : '';
}

// What About says of the project file: the format Save writes (the one the edition names, as its plugin
// registered it), and that the project is kept in this browser as you work.
export function projectLine() {
  const fmt = projectFormat();
  return fmt
    ? `Projects are saved as ${esc(fmt.label)} files (<code>${esc(fmt.ext)}</code>) and kept in this browser as you work.`
    : 'Projects are kept in this browser as you work.';
}

// What About says of the build's terms: the edition's copyright line, its licence and where its source code
// is (the AGPL-3.0 asks a program people use over a network to offer its source), and the third-party
// notices every build carries beside its page. Under a licence, that it comes with no warranty (part of what the
// AGPL-3.0 calls the appropriate legal notices), and its source at the commit it was built from where that is known.
export function legalLines(B = branding(), commit = COMMIT) {
  const a = (url: string, label: string) => (url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>` : esc(label));
  const terms = [...(B.licence ? [`Licence: ${a(B.licence.url, B.licence.label)}`] : []), ...(B.sourceUrl ? [a(sourceOf(B.sourceUrl, commit), 'Source code')] : []), a(NOTICES_PAGE, 'Third-party notices')];
  return `${B.copyright ? `<p class="note">${esc(B.copyright)}</p>` : ''}<p class="note">${terms.join(' · ')}</p>${B.licence ? '<p class="note">It comes with no warranty, to the extent the law allows: its licence says so.</p>' : ''}`;
}

export function about() {
  // (the product's name, what it is, its links and its terms are the edition's: its manifest's branding)
  const B = branding();
  const links = B.links.length ? `<p class="note">${B.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join(' · ')}</p>` : '';
  const mark = B.mark === 'opencube' ? `<div class="about-mark">${openCubeMark(44)}</div>` : '';
  modal({
    title: `About ${B.name}`, width: 460,
    build: (b) => b.append(h('div', { html: `${mark}<p><b>${esc(B.name)}</b> — ${esc(B.about)}</p>${links}<p class="note">Version ${esc(BUILD)}</p>${legalLines(B)}<p class="note">Runs entirely in the browser. ${projectLine()} ${esc(formatsLine())}</p><p class="note">${esc(`${app.doc.c.elements.size} elements · ${app.doc.c.types.size} types · ${app.doc.c.views.size} views`)}</p>` })),
    buttons: [{ label: 'Close', primary: true }],
  });
}

export const dialogs = { modal, closeTop, confirm, prompt, typeProperties, editStructure, visibilityGraphics, viewRange, projectUnits, projectInfo, openingView, materials, materialPicker, pickLevels, shortcuts, about, h };
