// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Dash Patterns, Line Styles, Filters, Graphic Settings and Graphic Override (element,
// class, filter): the dialogs. The data and the drawing rules are in model/lines.js and
// model/overrides.js.
import { app } from '../ctx.js';
import { modal, prompt, confirm } from './dialogs.js';
import { CATS, catLabel } from '../model/categories.js';
import { uniqueName } from '../model/ops.js';
import { fmtLen, parseLen } from '../core/units.js';
import {
  PEN_MM, linePatterns, linePattern, linePatternOptions, patternOnOff, validatePattern, saveLinePatterns,
  lineStyles, saveLineStyles, styleUsage, BUILTIN_STYLES, SOLID,
} from '../model/lines.js';
import {
  FILL_PATTERNS, RULE_OPS, cleanOverride, projectFilters, ruleFields, fieldKind, isNumericField, saveFilters,
  setElementOverride, viewGraphics,
} from '../model/overrides.js';
import { esc, h, listbox } from './widgets.js';
import { cssColor } from '../core/css.js';
import type { Kid } from './dialogs.js';
import type { LineLook, LinePattern, LineStyle, LineStyleEdit, PatternSeg } from '../model/lines.js';
import type { LineOverride, Override, PatternOverride, ProjectFilter, ViewFilter } from '../model/overrides.js';
import type { TypeRec, ViewRec } from '../model/doc.js';
import { entryIn } from '../core/lists.js';

/** Where Graphic Settings opens: on a tab ('model', 'annotation', 'imported' or 'filters'), at a class (focusCat). */
export interface GraphicsOpts { tab?: string; focusCat?: string }
/** What a cell of Graphic Settings overrides: lines, a pattern, or a transparency (0 to 100). */
type OvValue = LineOverride | PatternOverride | number;
/** The overrides of a class in a view (view.vg[cat]): shown or not, and its override. */
type CatGraphics = Override & { visible?: boolean };
/** An override as Graphic Override edits it: a field cleared is null until it is saved. */
type OvDraft = { [K in keyof Override]?: Override[K] | null };
// (a row of a dash pattern as the form edits it: its kind changes, and a dot drops its length)
type SegRow = [kind: string, length?: number];

const stop = <T extends HTMLElement>(el: T): T => { el.onkeydown = (e) => e.stopPropagation(); return el; };
// a row: its label names its field (the first one, where the field is a group of several)
let rowSeq = 0;
const row = (label: string, ...kids: Kid[]) => {
  const lab = h('label', {}, label);
  const fieldOf = (k: Kid) => (k instanceof HTMLElement ? (k.matches('input, select, textarea') ? k : k.querySelector('input, select, textarea')) : null);
  const field = kids.map(fieldOf).find(Boolean);
  if (field) { if (!field.id) field.id = `gx-field-${++rowSeq}`; lab.htmlFor = field.id; }
  return h('div', { class: 'row' }, lab, ...kids);
};
const GRAPHIC_KINDS = new Set(['plan', 'section', '3d']);

// ---------------------------------------------------------------- small fields
function selectField(options: readonly (readonly string[])[], value: string | null | undefined, onChange: (value: string) => void, cls = '') {
  const s = h('select', { class: cls });
  for (const [v, l] of options) s.append(h('option', { value: v }, l));
  s.value = value ?? '';
  s.onchange = () => onChange(s.value);
  return s;
}
const penOptions = (none = true) => [...(none ? [['', 'No override']] : []), ...PEN_MM.map((mm, i) => [String(i + 1), `${i + 1}   (${mm} mm)`])];
const linePatOptions = (none = true) => [...(none ? [['', 'No override']] : []), ...linePatternOptions(app.doc)];
const fillOptions = () => [['', 'No override'], ...FILL_PATTERNS];

// A colour with "no override": the check turns the override on, the swatch picks the colour.
function colorField(value: string | null | undefined, onChange: (color: string | null) => void) {
  const chk = h('input', { type: 'checkbox', title: 'Override the colour' });
  chk.checked = !!value;
  const inp = h('input', { type: 'color', value: value || '#000000' });
  const txt = h('span', { class: 'gx-muted' }, value ? '' : 'No override');
  inp.disabled = !value;
  chk.onchange = () => { inp.disabled = !chk.checked; txt.textContent = chk.checked ? '' : 'No override'; onChange(chk.checked ? inp.value : null); };
  inp.oninput = () => { if (chk.checked) onChange(inp.value); };
  return h('span', { class: 'gx-color' }, chk, inp, txt);
}

// Inline previews used in tables and buttons. (A colour comes from the project file, so it is a colour
// (cssColor) before it is used, and escaped like any other text put into HTML.)
export function lineSampleHTML(ln: LineOverride | null | undefined, w = 64, hgt = 14, px = 3): string {
  const oo = ln?.pattern && ln.pattern !== SOLID ? patternOnOff(linePattern(app.doc, ln.pattern).segs) : null;
  const dash = oo ? oo.map((v, i) => (i % 2 ? v * px : Math.max(v * px, 1))).join(' ') : '';
  const sw = ln?.pen ? Math.min(8, Math.max(0.8, PEN_MM[ln.pen - 1] * 4)) : 1.2;
  const color = cssColor(ln?.color);
  const ink = color && !/^#0{6}$/i.test(color) ? color : 'currentColor'; // black reads on the dark theme too
  return `<svg width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}" aria-hidden="true"><line x1="2" y1="${hgt / 2}" x2="${w - 2}" y2="${hgt / 2}" stroke="${esc(ink)}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/></svg>`;
}
function fillSample(fp: PatternOverride) {
  const name = FILL_PATTERNS.find((f) => f[0] === fp.pattern)?.[1] || '';
  if (fp.visible === false) return h('span', { class: 'gx-muted' }, 'Hidden');
  return h('span', { class: 'gx-fill' }, h('span', { class: 'gx-sw', style: { background: fp.pattern === 'solid' ? cssColor(fp.color, '#808080') : 'transparent', 'border-color': cssColor(fp.color, 'var(--muted)') } }), name || (fp.color ? 'Colour' : ''));
}

// ---------------------------------------------------------------- override forms
function lineForm(box: HTMLElement, cur: LineOverride | null | undefined, onChange: (ov: LineOverride | null) => void) {
  const v: LineOverride = { ...(cur || {}) };
  const ch = () => onChange(Object.keys(v).length ? { ...v } : null);
  const set = <K extends keyof LineOverride>(k: K, x: LineOverride[K] | '' | null) => { if (x === '' || x == null) delete v[k]; else v[k] = x; ch(); };
  box.append(
    row('Pattern:', selectField(linePatOptions(), v.pattern, (x) => set('pattern', x))),
    row('Color:', colorField(v.color, (x) => set('color', x))),
    row('Weight:', selectField(penOptions(), v.pen ? String(v.pen) : '', (x) => set('pen', x ? Number(x) : null))),
  );
}
function fillForm(box: HTMLElement, cur: PatternOverride | null | undefined, onChange: (ov: PatternOverride | null) => void) {
  const v: PatternOverride = { ...(cur || {}) };
  const ch = () => onChange(Object.keys(v).length ? { ...v } : null);
  const set = <K extends keyof PatternOverride>(k: K, x: PatternOverride[K] | '' | null) => { if (x === '' || x == null || (k === 'visible' && x === true)) delete v[k]; else v[k] = x; ch(); };
  const vis = h('input', { type: 'checkbox' });
  vis.checked = v.visible !== false;
  vis.onchange = () => set('visible', vis.checked);
  box.append(
    row('Visible:', vis),
    row('Pattern:', selectField(fillOptions(), v.pattern, (x) => set('pattern', x))),
    row('Color:', colorField(v.color, (x) => set('color', x))),
  );
}
function transparencyField(value: number | null | undefined, onChange: (value: number) => void) {
  const r = h('input', { type: 'range', min: 0, max: 100, step: 5, value: value || 0, style: 'flex:1' });
  const n = stop(h('input', { type: 'number', min: 0, max: 100, value: value || 0, style: 'width:64px' }));
  r.oninput = () => { n.value = r.value; onChange(Number(r.value)); };
  // (the fields take the number as their text)
  n.onchange = () => { const x = Math.min(100, Math.max(0, Math.round(Number(n.value) || 0))); n.value = x as unknown as string; r.value = x as unknown as string; onChange(x); };
  return h('span', { class: 'gx-range' }, r, n, h('span', { class: 'gx-muted' }, '%'));
}

// The small line, hatch pattern and transparency dialogs.
function subDialog(kind: string, title: string, cur: OvValue | undefined, onOk: (value: OvValue | null) => void) {
  let val: OvValue | null = cur ? structuredClone(cur) : null;
  modal({
    title, width: 400,
    build: (b) => {
      if (kind === 'line') lineForm(b, cur as LineOverride, (x) => { val = x; });
      else if (kind === 'fill') fillForm(b, cur as PatternOverride, (x) => { val = x; });
      else b.append(row('Transparency:', transparencyField(cur as number || 0, (x) => { val = x; })));
    },
    buttons: [
      { label: 'Clear Overrides', left: true, run: () => { onOk(kind === 'transparency' ? 0 : null); } },
      { label: 'OK', primary: true, run: () => { onOk(val); } },
      { label: 'Cancel' },
    ],
  });
}

// Override cells for a row of Graphic Settings (a class or a view filter): rec holds the
// override fields; update(patch) changes them. cols: which cells.
const COLS: [key: Exclude<keyof Override, 'halftone'>, kind: string, label: string][] = [['proj', 'line', 'Projection Lines'], ['surf', 'fill', 'Surface Patterns'], ['transparency', 'transparency', 'Surface Transparency'], ['cut', 'line', 'Cut Lines'], ['cutPat', 'fill', 'Cut Patterns']];
function ovCells(rec: Override, update: (patch: Override) => void, cols: readonly string[], title: string) {
  return COLS.map(([k, kind, label]) => {
    if (!cols.includes(k)) return h('td', { class: 'gx-na' });
    const v = rec[k];
    const btn = h('button', { class: `gx-cell${v ? ' on' : ''}`, title: `${label}: ${title}`, onclick: () => subDialog(kind, `${label}: ${title}`, v, (x) => update({ [k]: x || undefined })) });
    if (!v) btn.append(h('span', { class: 'gx-muted' }, 'Override...'));
    else if (kind === 'line') btn.append(h('span', { html: lineSampleHTML(v as LineOverride) }));
    else if (kind === 'fill') btn.append(fillSample(v as PatternOverride));
    else btn.append(`${v}%`);
    return h('td', {}, btn);
  });
}
const MODEL_COLS = ['proj', 'surf', 'transparency', 'cut', 'cutPat'];
const ANNO_COLS = ['proj'];
const colsFor = (cat: string) => (CATS[cat]?.group === 'annotation' ? ANNO_COLS : CATS[cat]?.group === 'imported' ? ['proj', 'surf', 'transparency'] : MODEL_COLS);
const OV_FIELDS: (keyof Override)[] = ['proj', 'surf', 'transparency', 'cut', 'cutPat', 'halftone'];
const resetOv = <T extends Override>(rec: T): T => { const out = { ...rec }; for (const k of OV_FIELDS) delete out[k]; return out; };

function headRows(first: [label: string, width?: number][]) {
  return [
    h('tr', {}, ...first.map(([t, w]) => h('th', { rowspan: 2, style: w ? `width:${w}px` : '' }, t)),
      h('th', { colspan: 3, class: 'gx-c' }, 'Projection/Surface'), h('th', { colspan: 2, class: 'gx-c' }, 'Cut'),
      h('th', { rowspan: 2, style: 'width:70px' }, 'Halftone'), h('th', { rowspan: 2, style: 'width:48px' }, 'Reset')),
    h('tr', {}, h('th', {}, 'Lines'), h('th', {}, 'Patterns'), h('th', {}, 'Transparency'), h('th', {}, 'Lines'), h('th', {}, 'Patterns')),
  ];
}

// ---------------------------------------------------------------- Graphic Settings
// opts: { tab: 'model' | 'annotation' | 'imported' | 'filters', focusCat }
export function visibilityGraphics(viewId: string, opts: GraphicsOpts = {}) {
  const v = app.doc.view(viewId);
  if (!v) return null;
  const vg: { [cat: string]: CatGraphics } = structuredClone(v.vg || {});
  let vf: ViewFilter[] = structuredClone(v.vgFilters || []);
  const focusCat = opts.focusCat && CATS[opts.focusCat] ? opts.focusCat : null;
  let tab = opts.tab || (focusCat ? CATS[focusCat].group : 'model'), query = '', selFilter = 0;
  let host: HTMLDivElement;
  const TABS = [['model', 'Model Layers'], ['annotation', 'Annotation Layers'], ['imported', 'Imported Layers'], ['filters', 'Filters']];
  // what a search can find in each category: its families and types, and its named elements
  const holds = new Map<string, Set<string>>();
  const add = (cat: string, s: unknown) => { if (!s) return; entryIn(holds, cat, () => new Set()).add(String(s)); };
  for (const t of app.doc.c.types.values()) { add(t.cat, t.family); add(t.cat, `${t.family}: ${t.name}`); }
  for (const el of app.doc.elements()) add(el.cat, el.name || el.mark);
  const search = h('input', { type: 'search', class: 'dlg-search', placeholder: 'Search layers, objects, types or elements' });
  const draw = () => {
    host.innerHTML = '';
    const q = query.trim().toLowerCase();
    const tabs = h('div', { class: 'tabs' });
    for (const [k, lab] of TABS) {
      tabs.append(h('button', { class: tab === k && !q ? 'on' : '', 'data-tab': k, onclick: () => { tab = k; query = ''; search.value = ''; draw(); } }, lab));
    }
    host.append(tabs);
    search.style.display = tab === 'filters' && !q ? 'none' : '';
    if (tab === 'filters' && !q) { drawFilters(); return; }
    const tbl = h('table', { class: 'grid gx-vg' }, ...headRows([['Visible', 70], [q ? 'Layer (all tabs)' : 'Layer']]));
    let shown = 0, focusRow: HTMLTableRowElement | null = null;
    for (const [cat, meta] of Object.entries(CATS)) {
      if (!q && meta.group !== tab) continue;
      let found: string[] = [];
      if (q && !meta.label.toLowerCase().includes(q)) {
        found = [...(holds.get(cat) || [])].filter((s) => s.toLowerCase().includes(q));
        if (!found.length) continue;
      }
      shown++;
      const cur = vg[cat] || {};
      const update = (patch: Override) => { vg[cat] = { ...(vg[cat] || {}), ...patch }; for (const k of Object.keys(patch) as (keyof Override)[]) if (patch[k] === undefined) delete vg[cat][k]; draw(); };
      const vis = h('input', { type: 'checkbox', 'aria-label': `${meta.label}: visible`,
        onchange: () => { vg[cat] = { ...(vg[cat] || {}), visible: vis.checked }; } });
      vis.checked = cur.visible !== false;
      const ht = h('input', { type: 'checkbox', 'aria-label': `${meta.label}: halftone`,
        onchange: () => { vg[cat] = { ...(vg[cat] || {}), halftone: ht.checked }; } });
      ht.checked = !!cur.halftone;
      const where = q ? h('span', { class: 'vg-tab' }, (TABS.find((x) => x[0] === meta.group)?.[1] || '').split(' ')[0]) : '';
      const hint = found.length ? h('div', { class: 'vg-hint' }, `${found.slice(0, 3).join(', ')}${found.length > 3 ? ` and ${found.length - 3} more` : ''}`) : '';
      const reset = h('button', { class: 'gx-reset', title: `Reset the overrides of ${meta.label}`, onclick: () => { vg[cat] = resetOv(vg[cat] || {}); draw(); } }, '↺');
      reset.disabled = !cleanOverride(cur);
      const tr = h('tr', { 'data-cat': cat, class: cat === focusCat ? 'sel' : '' }, h('td', { style: 'text-align:center' }, vis), h('td', {}, meta.label, where, hint),
        ...ovCells(cur, update, colsFor(cat), meta.label), h('td', { style: 'text-align:center' }, ht), h('td', { style: 'text-align:center' }, reset));
      if (cat === focusCat) focusRow = tr;
      tbl.append(tr);
    }
    if (!shown) tbl.append(h('tr', {}, h('td', { colspan: 10, class: 'vg-none' }, `Nothing matches "${query.trim()}".`)));
    host.append(h('div', { class: 'gx-scroll' }, tbl));
    if (focusRow) setTimeout(() => focusRow.scrollIntoView({ block: 'nearest' }), 0);
  };
  const drawFilters = () => {
    const defs = projectFilters(app.doc);
    const name = (id: string) => defs.find((f) => f.id === id)?.name || '(missing)';
    const tbl = h('table', { class: 'grid gx-vg' }, ...headRows([['Name'], ['Enabled', 64], ['Visible', 70]]));
    vf.forEach((f, i) => {
      const update = (patch: Override) => { vf[i] = { ...vf[i], ...patch }; for (const k of Object.keys(patch) as (keyof Override)[]) if (patch[k] === undefined) delete vf[i][k]; draw(); };
      const en = h('input', { type: 'checkbox', 'aria-label': `${name(f.id)}: enabled`, onchange: () => { vf[i].enabled = en.checked; } });
      en.checked = f.enabled !== false;
      const vis = h('input', { type: 'checkbox', 'aria-label': `${name(f.id)}: visible`, onchange: () => { vf[i].visible = vis.checked; } });
      vis.checked = f.visible !== false;
      const ht = h('input', { type: 'checkbox', 'aria-label': `${name(f.id)}: halftone`, onchange: () => { vf[i].halftone = ht.checked; } });
      ht.checked = !!f.halftone;
      const reset = h('button', { class: 'gx-reset', title: 'Reset the overrides of this filter', onclick: () => { vf[i] = resetOv(vf[i]); draw(); } }, '↺');
      reset.disabled = !cleanOverride(f);
      tbl.append(h('tr', { class: i === selFilter ? 'sel' : '', 'data-filter': f.id, onclick: (e: MouseEvent) => { if ((e.target as HTMLElement).tagName === 'TD') mark(i); }, onfocusin: () => mark(i) },
        h('td', {}, name(f.id)), h('td', { style: 'text-align:center' }, en), h('td', { style: 'text-align:center' }, vis),
        ...ovCells(f, update, MODEL_COLS, name(f.id)), h('td', { style: 'text-align:center' }, ht), h('td', { style: 'text-align:center' }, reset)));
    });
    if (!vf.length) tbl.append(h('tr', {}, h('td', { colspan: 11, class: 'vg-none' }, defs.length ? 'No filters in this view yet: add one below.' : 'The project has no filters yet: Edit/New... makes one.')));
    const avail = defs.filter((d) => !vf.some((f) => f.id === d.id));
    const pick = selectField(avail.map((d) => [d.id, d.name]), avail[0]?.id || '', () => {});
    pick.setAttribute('aria-label', 'Filter to add');
    pick.disabled = !avail.length;
    const btn = (label: string, fn: () => unknown, dis?: boolean) => { const b = h('button', { class: 'btn', onclick: fn }, label); b.disabled = !!dis; return b; };
    const up = btn('Up', () => { if (selFilter > 0) { [vf[selFilter - 1], vf[selFilter]] = [vf[selFilter], vf[selFilter - 1]]; selFilter--; draw(); } });
    const down = btn('Down', () => { if (selFilter < vf.length - 1) { [vf[selFilter + 1], vf[selFilter]] = [vf[selFilter], vf[selFilter + 1]]; selFilter++; draw(); } });
    // a click on a row, or the focus coming to one of its fields, picks it: the row is marked where it is, and
    // nothing is drawn again, so the focus stays
    const mark = (i: number) => {
      selFilter = i;
      tbl.querySelectorAll('tr[data-filter]').forEach((r, k) => { r.classList.toggle('sel', k === i); });
      up.disabled = i <= 0; down.disabled = i >= vf.length - 1;
    };
    mark(selFilter);
    const bar = h('div', { class: 'gx-bar' },
      pick, btn('Add', () => { if (pick.value) { vf.push({ id: pick.value, enabled: true, visible: true }); selFilter = vf.length - 1; draw(); } }, !avail.length),
      btn('Remove', () => { vf.splice(selFilter, 1); selFilter = Math.max(0, selFilter - 1); draw(); }, !vf.length),
      up, down,
      btn('Edit/New...', () => filtersDialog({ selectId: vf[selFilter]?.id }).then(() => { const ids = new Set(projectFilters(app.doc).map((d) => d.id)); vf = vf.filter((f) => ids.has(f.id)); draw(); })),
    );
    host.append(h('div', { class: 'gx-scroll' }, tbl), bar);
    if (focusCat) {
      const t = firstSelectedType(focusCat);
      host.append(h('div', { class: 'gx-bar' }, h('span', { class: 'gx-muted' }, `Selected: ${catLabel(focusCat)}${t ? ` (${t.family}: ${t.name})` : ''}`),
        btn(`New Filter for ${catLabel(focusCat)}...`, async () => {
          const id = await newFilterFor(focusCat, t);
          if (id && !vf.some((f) => f.id === id)) { vf.push({ id, enabled: true, visible: true }); selFilter = vf.length - 1; }
          draw();
        })));
    }
    host.append(h('div', { class: 'note' }, 'Filters higher in the list win where an element passes more than one; a filter\'s overrides win over its layer\'s, and an element\'s own (Graphic Override: Element) over both.'));
  };
  search.oninput = () => { query = search.value; draw(); };
  stop(search);
  const commit = () => app.doc.run('Graphic Settings', () => app.doc.patch('views', viewId, { vg: structuredClone(vg), vgFilters: vf.length ? structuredClone(vf) : undefined }));
  return modal({
    title: `Graphic Settings for ${v.name}`, width: 'min(1020px, 96vw)',
    build: (b) => { host = h('div'); b.append(search, host); draw(); if (tab !== 'filters') setTimeout(() => search.focus(), 0); },
    buttons: [
      { label: 'OK', primary: true, run: commit },
      { label: 'Cancel' },
      { label: 'Apply', run: () => { commit(); return false; } },
    ],
  });
}

function firstSelectedType(cat: string): TypeRec | null | undefined {
  for (const id of app.selection || []) { const el = app.doc.el(id); if (el?.cat === cat && el.typeId) return app.doc.type(el.typeId); }
  return null;
}

// A filter for a category (with the selected element's type as its rule), made and saved; resolves to its id.
async function newFilterFor(cat: string, type: TypeRec | null | undefined): Promise<string | null> {
  const used = new Set(projectFilters(app.doc).map((f) => f.name));
  const name = await prompt('New Filter', 'Filter name:', uniqueName(type ? `${catLabel(cat)} - ${type.name}` : catLabel(cat), used));
  if (!name) return null;
  const f: ProjectFilter = { id: app.doc.newId('f'), name, cats: [cat], any: false, rules: type ? [{ param: 'type', op: 'eq', value: type.name }] : [] };
  app.doc.run('New Filter', () => saveFilters(app.doc, [...projectFilters(app.doc), f]));
  return f.id;
}

// ---------------------------------------------------------------- Graphic Override
const activeGraphicView = (): ViewRec | null => {
  const v = app.ui?.activeView?.view;
  if (!v || !GRAPHIC_KINDS.has(v.kind)) { app.ui?.toast?.('Open a plan, section, elevation or 3D view first.', 'warn'); return null; }
  return v;
};
const selectedElements = (): string[] => [...(app.selection || [])].filter((id) => app.doc.el(id));

// Graphic Override: Element, for the selection in the active view.
export function overrideByElement(ids = selectedElements(), viewId = activeGraphicView()?.id) {
  const v = viewId && app.doc.view(viewId);
  if (!v) return null;
  if (!ids.length) { app.ui?.toast?.('Select elements to override their graphics in this view.', 'warn'); return null; }
  let ov: OvDraft = structuredClone(v.elOverrides?.[ids[0]] || {});
  let visible = !(v.hidden || []).includes(ids[0]);
  let body: HTMLDivElement;
  const section = (title: string, fill: (box: HTMLDivElement) => void) => { const box = h('div', { class: 'gx-group' }, h('div', { class: 'gx-gtitle' }, title)); fill(box); return box; };
  const draw = () => {
    body.innerHTML = '';
    const vis = h('input', { type: 'checkbox', onchange: () => { visible = vis.checked; } });
    vis.checked = visible;
    const ht = h('input', { type: 'checkbox', onchange: () => { ov.halftone = ht.checked; } });
    ht.checked = !!ov.halftone;
    const cats = [...new Set(ids.map((id) => app.doc.el(id)?.cat).filter((c) => c !== undefined))];
    body.append(
      h('div', { class: 'note' }, `${ids.length === 1 ? catLabel(cats[0], false) : `${ids.length} elements`} in ${v.name}. Overrides here win over the layer's and the view filters'.`),
      h('div', { class: 'gx-two' }, row('Visible:', vis), row('Halftone:', ht)),
      h('div', { class: 'gx-cols' },
        h('div', {},
          section('Projection Lines', (b) => lineForm(b, ov.proj, (x) => { ov.proj = x; })),
          section('Surface Patterns', (b) => fillForm(b, ov.surf, (x) => { ov.surf = x; })),
          section('Surface Transparency', (b) => b.append(row('Transparency:', transparencyField(ov.transparency || 0, (x) => { ov.transparency = x; }))))),
        h('div', {},
          section('Cut Lines', (b) => lineForm(b, ov.cut, (x) => { ov.cut = x; })),
          section('Cut Patterns', (b) => fillForm(b, ov.cutPat, (x) => { ov.cutPat = x; })))),
    );
  };
  const commit = () => {
    app.doc.run('Graphic Override', () => setElementOverride(app.doc, v.id, ids, ov as Override, visible));
    if (!visible) app.ui?.setSelection?.([]);
  };
  return modal({
    title: 'Graphic Override: Element', width: 'min(760px, 96vw)',
    build: (b) => { body = b; draw(); },
    buttons: [
      { label: 'Reset', left: true, run: () => { ov = {}; visible = true; draw(); return false; } },
      { label: 'OK', primary: true, run: commit },
      { label: 'Cancel' },
      { label: 'Apply', run: () => { commit(); return false; } },
    ],
  });
}

// Class: Graphic Settings at the selected element's class.
export function overrideByCategory() {
  const v = activeGraphicView();
  if (!v) return null;
  const n = new Map<string, number>();
  for (const id of selectedElements()) { const c = app.doc.el(id)?.cat; if (c) n.set(c, (n.get(c) || 0) + 1); }
  const cat = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return visibilityGraphics(v.id, { focusCat: cat });
}

// Filter: Graphic Settings on its Filters tab, offering a filter for the selected class.
export function overrideByFilter() {
  const v = activeGraphicView();
  if (!v) return null;
  const cat = app.doc.el(selectedElements()[0])?.cat;
  return visibilityGraphics(v.id, { tab: 'filters', focusCat: cat });
}

// ---------------------------------------------------------------- Filters (project filters)
export function filtersDialog(opts: { selectId?: string } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    let list = structuredClone(projectFilters(app.doc));
    let cur = list.find((f) => f.id === opts.selectId)?.id || list[0]?.id || null;
    let listBox: HTMLDivElement, catBox: HTMLDivElement, ruleBox: HTMLDivElement, catQuery = '';
    const curF = () => list.find((f) => f.id === cur);
    const drawList = () => {
      listBox.innerHTML = '';
      const rows = list.map((f) => h('div', { class: `gx-item${f.id === cur ? ' sel' : ''}`, onclick: () => { cur = f.id; drawAll(); } }, f.name));
      listBox.append(...rows);
      if (!list.length) listBox.append(h('div', { class: 'note', style: 'padding:8px' }, 'No filters yet.'));
      listbox(listBox, 'Filters', rows, rows[list.findIndex((f) => f.id === cur)]);
    };
    const drawCats = () => {
      catBox.innerHTML = '';
      const f = curF();
      if (!f) return;
      const q = catQuery.trim().toLowerCase();
      for (const [cat, meta] of Object.entries(CATS)) {
        if (meta.group === 'imported') continue;
        if (q && !meta.label.toLowerCase().includes(q)) continue;
        const c = h('input', { type: 'checkbox', 'data-cat': cat });
        c.checked = (f.cats || []).includes(cat);
        c.onchange = () => { f.cats = c.checked ? [...new Set([...(f.cats || []), cat])] : (f.cats || []).filter((x) => x !== cat); drawRules(); };
        catBox.append(h('label', { class: 'gx-check' }, c, ` ${meta.label}`));
      }
    };
    const drawRules = () => {
      ruleBox.innerHTML = '';
      const f = curF();
      if (!f) { ruleBox.append(h('div', { class: 'note' }, 'Make a filter with New, then pick its layers and rules.')); return; }
      const fields = ruleFields(f.cats);
      ruleBox.append(row('Elements that pass:', selectField([['all', 'All rules (AND)'], ['any', 'Any rule (OR)']], f.any ? 'any' : 'all', (x) => { f.any = x === 'any'; })));
      f.rules ||= [];
      const rules = f.rules;
      rules.forEach((r, i) => {
        const kind = fieldKind(r.param);
        const showVal = !['has', 'hasnot'].includes(r.op);
        const shown = typeof r.value === 'number' ? (kind === 'len' ? fmtLen(r.value) : kind === 'area' ? String(r.value / 1e6) : kind === 'vol' ? String(r.value / 1e9) : String(r.value)) : r.value ?? '';
        const val = stop(h('input', { type: 'text', value: shown, placeholder: kind === 'area' ? 'm²' : kind === 'vol' ? 'm³' : kind === 'len' ? 'length' : 'value', style: 'flex:1;min-width:80px' }));
        val.onchange = () => {
          if (isNumericField(r.param)) {
            const n = kind === 'len' ? parseLen(val.value) : Number(val.value) * (kind === 'area' ? 1e6 : kind === 'vol' ? 1e9 : 1);
            if (!Number.isFinite(n)) { app.ui?.toast?.(`"${val.value}" is not a number.`, 'err'); return; }
            r.value = n;
          } else r.value = val.value;
        };
        val.style.visibility = showVal ? '' : 'hidden';
        const opts = fields.some((x) => x.key === r.param) ? fields : [...fields, { key: r.param, label: r.param }];
        ruleBox.append(h('div', { class: 'row gx-rule' },
          selectField(opts.map((x) => [x.key, x.label]), r.param, (x) => { r.param = x; r.value = isNumericField(x) ? 0 : ''; drawRules(); }),
          selectField(RULE_OPS, r.op, (x) => { r.op = x; drawRules(); }),
          val,
          h('button', { class: 'btn', title: 'Remove this rule', onclick: () => { rules.splice(i, 1); drawRules(); } }, '×')));
      });
      const b = h('button', { class: 'btn', onclick: () => { rules.push({ param: fields[0]?.key || 'type', op: 'eq', value: '' }); drawRules(); } }, 'Add Rule');
      b.disabled = !(f.cats || []).length;
      ruleBox.append(b, h('div', { class: 'note' }, (f.cats || []).length ? 'Text matches ignore case; lengths are typed in the project units, areas in m² and volumes in m³. A filter without rules takes every element of its layers.' : 'Pick at least one layer.'));
    };
    const drawAll = () => { drawList(); drawCats(); drawRules(); };
    const used = () => new Set(list.map((f) => f.name));
    const newF = async (copy: ProjectFilter | null | undefined) => {
      const name = await prompt(copy ? 'Duplicate Filter' : 'New Filter', 'Filter name:', uniqueName(copy ? `${copy.name} (copy)` : 'Filter 1', used()));
      if (!name) return;
      const f = copy ? { ...structuredClone(copy), id: app.doc.newId('f'), name } : { id: app.doc.newId('f'), name, cats: [], any: false, rules: [] };
      list.push(f); cur = f.id; drawAll();
    };
    modal({
      title: 'Filters', width: 'min(980px, 96vw)',
      build: (b) => {
        listBox = h('div', { class: 'gx-list' });
        catBox = h('div', { class: 'gx-list gx-cats' });
        ruleBox = h('div', {});
        const catSearch = stop(h('input', { type: 'search', class: 'dlg-search', placeholder: 'Search layers' }));
        catSearch.oninput = () => { catQuery = catSearch.value; drawCats(); };
        const bar = h('div', { class: 'gx-bar' },
          h('button', { class: 'btn', onclick: () => newF(null) }, 'New'),
          h('button', { class: 'btn', onclick: () => { if (curF()) newF(curF()); } }, 'Duplicate'),
          h('button', { class: 'btn', onclick: async () => { const f = curF(); if (!f) return; const n = await prompt('Rename Filter', 'Filter name:', f.name); if (n && n !== f.name) { if (used().has(n)) { app.ui?.toast?.(`A filter called "${n}" exists.`, 'err'); return; } f.name = n; drawList(); } } }, 'Rename'),
          h('button', { class: 'btn danger', onclick: async () => { const f = curF(); if (!f) return; const inViews = [...app.doc.c.views.values()].filter((x) => x.vgFilters?.some((y: ViewFilter) => y.id === f.id)).length; if (inViews && !(await confirm(`"${f.name}" is used in ${inViews} view(s); deleting it removes it from them. Continue?`))) return; list = list.filter((x) => x !== f); cur = list[0]?.id || null; drawAll(); } }, 'Delete'));
        b.append(h('div', { class: 'gx-filters' },
          h('div', {}, h('div', { class: 'gx-gtitle' }, 'Filters'), listBox, bar),
          h('div', {}, h('div', { class: 'gx-gtitle' }, 'Layers'), catSearch, catBox),
          h('div', {}, h('div', { class: 'gx-gtitle' }, 'Filter Rules'), ruleBox)));
        drawAll();
      },
      buttons: [
        { label: 'OK', primary: true, run: () => {
          const blank = list.find((f) => !(f.cats || []).length);
          if (blank) { app.ui?.toast?.(`Pick at least one layer for "${blank.name}".`, 'err'); cur = blank.id; drawAll(); return false; }
          app.doc.run('Filters', () => saveFilters(app.doc, list));
          resolve(true);
          return true;
        } },
        { label: 'Cancel', run: () => resolve(false) },
      ],
      onClose: () => resolve(false),
    });
  });
}

// ---------------------------------------------------------------- Dash Patterns
export function linePatternsDialog() {
  let user = structuredClone(linePatterns(app.doc).filter((p) => !p.builtin));
  const builtins = linePatterns(app.doc).filter((p) => p.builtin);
  let cur = builtins[1]?.id || 'dash';
  let listBox: HTMLDivElement, form: HTMLDivElement;
  const all = () => [...builtins, ...user];
  const get = () => all().find((p) => p.id === cur);
  const used = () => new Set(all().map((p) => p.name));
  const preview = (segs: readonly PatternSeg[], w = 300) => {
    const oo = patternOnOff(segs);
    const px = 4;
    const dash = oo.length ? oo.map((v, i) => (i % 2 ? v * px : Math.max(v * px, 1.5))).join(' ') : '';
    return h('span', { class: 'gx-preview', html: `<svg width="${w}" height="18" viewBox="0 0 ${w} 18" aria-hidden="true"><line x1="4" y1="9" x2="${w - 4}" y2="9" stroke="currentColor" stroke-width="1.6"${dash ? ` stroke-dasharray="${dash}"` : ''}/></svg>` });
  };
  const drawList = () => {
    listBox.innerHTML = '';
    const rows = all().map((p) => h('div', { class: `gx-item${p.id === cur ? ' sel' : ''}`, onclick: () => { cur = p.id; drawList(); drawForm(); } },
      h('span', { class: 'gx-name' }, p.name, p.builtin ? h('span', { class: 'gx-muted' }, ' (built-in)') : ''), h('span', { html: lineSampleHTML({ pattern: p.id }, 90, 12, 2.5) })));
    listBox.append(...rows);
    listbox(listBox, 'Dash patterns', rows, rows[all().findIndex((p) => p.id === cur)]);
  };
  const drawForm = () => {
    form.innerHTML = '';
    const p = get();
    if (!p) return;
    form.append(h('div', { class: 'gx-gtitle' }, p.name));
    if (p.builtin) {
      form.append(preview(p.segs), h('table', { class: 'grid' }, h('tr', {}, h('th', {}, 'Type'), h('th', {}, 'Value (paper mm)')),
        ...p.segs.map(([k, v]) => h('tr', {}, h('td', {}, k[0].toUpperCase() + k.slice(1)), h('td', {}, k === 'dot' ? '' : String(v))))),
      h('div', { class: 'note' }, 'Built-in patterns cannot be changed. Duplicate one to make your own.'));
      return;
    }
    const tbl = h('table', { class: 'grid' }, h('tr', {}, h('th', { style: 'width:34px' }, '#'), h('th', {}, 'Type'), h('th', {}, 'Value (paper mm)'), h('th', { style: 'width:40px' }, '')));
    const pv = h('div', {}, preview(p.segs));
    const refresh = () => { pv.innerHTML = ''; pv.append(preview(p.segs)); const err = validatePattern(p.segs); msg.textContent = err || ''; drawList(); };
    const msg = h('div', { class: 'gx-err' });
    (p.segs as SegRow[]).forEach((s, i) => {
      const val = stop(h('input', { type: 'number', min: 0.1, step: 0.5, value: s[0] === 'dot' ? '' : s[1] }));
      val.disabled = s[0] === 'dot';
      val.oninput = () => { s[1] = Number(val.value); refresh(); };
      tbl.append(h('tr', {}, h('td', {}, String(i + 1)),
        h('td', {}, selectField([['dash', 'Dash'], ['space', 'Space'], ['dot', 'Dot']], s[0], (x) => { s[0] = x; if (x === 'dot') s.length = 1; else if (!(s[1] as number > 0)) s[1] = x === 'space' ? 1 : 3; drawForm(); })),
        h('td', {}, val),
        h('td', {}, h('button', { class: 'btn', title: 'Remove this row', onclick: () => { p.segs.splice(i, 1); drawForm(); } }, '×'))));
    });
    form.append(tbl, h('div', { class: 'gx-bar' },
      h('button', { class: 'btn', onclick: () => { const last = p.segs[p.segs.length - 1]?.[0]; p.segs.push(!last || last === 'space' ? ['dash', 3] : ['space', 1.5]); drawForm(); } }, 'Add Row')),
    h('div', { class: 'gx-gtitle', style: 'margin-top:10px' }, 'Preview'), pv, msg,
    h('div', { class: 'note' }, 'Dashes and spaces are in paper millimetres and scale with the view: at 1:100 a 3 mm dash is 300 mm of model. Start with a dash or dot and alternate with spaces.'));
    refresh();
  };
  const newP = async (copy: LinePattern | null | undefined) => {
    const name = await prompt(copy ? 'Duplicate Dash Pattern' : 'New Dash Pattern', 'Name:', uniqueName(copy ? `${copy.name} 2` : 'Dash Pattern 1', used()));
    if (!name) return;
    if (used().has(name)) { app.ui?.toast?.(`A dash pattern called "${name}" exists.`, 'err'); return; }
    const p: LinePattern = { id: app.doc.newId('lp'), name, segs: copy ? structuredClone(copy.segs.length ? copy.segs : [['dash', 3], ['space', 1.5]]) : [['dash', 3], ['space', 1.5]] };
    user.push(p); cur = p.id; drawList(); drawForm();
  };
  return modal({
    title: 'Dash Patterns', width: 'min(820px, 96vw)',
    build: (b) => {
      listBox = h('div', { class: 'gx-list', style: 'height:330px' });
      form = h('div', { class: 'gx-form' });
      const bar = h('div', { class: 'gx-bar' },
        h('button', { class: 'btn', onclick: () => newP(null) }, 'New'),
        h('button', { class: 'btn', onclick: () => newP(get()) }, 'Duplicate'),
        h('button', { class: 'btn', onclick: async () => { const p = get(); if (!p || p.builtin) { app.ui?.toast?.('Built-in patterns cannot be renamed.', 'warn'); return; } const n = await prompt('Rename Dash Pattern', 'Name:', p.name); if (n && n !== p.name) { if (used().has(n)) { app.ui?.toast?.(`A dash pattern called "${n}" exists.`, 'err'); return; } p.name = n; drawList(); drawForm(); } } }, 'Rename'),
        h('button', { class: 'btn danger', onclick: async () => {
          const p = get();
          if (!p || p.builtin) { app.ui?.toast?.('Built-in patterns cannot be deleted.', 'warn'); return; }
          const n = lineStyles(app.doc).filter((s) => s.pattern === p.id).length;
          if (n && !(await confirm(`${n} line style(s) use "${p.name}"; they will draw solid. Delete it?`))) return;
          user = user.filter((x) => x !== p); cur = 'dash'; drawList(); drawForm();
        } }, 'Delete'));
      b.append(h('div', { class: 'gx-split' }, h('div', {}, listBox, bar), form));
      drawList(); drawForm();
    },
    buttons: [
      { label: 'OK', primary: true, run: () => {
        for (const p of user) { const err = validatePattern(p.segs); if (err) { app.ui?.toast?.(`${p.name}: ${err}`, 'err'); cur = p.id; drawList(); drawForm(); return false; } }
        app.doc.run('Dash Patterns', () => saveLinePatterns(app.doc, user.map((p) => ({ id: p.id, name: p.name, segs: p.segs.map((s) => (s[0] === 'dot' ? ['dot'] : [s[0], Number(s[1])])) }))));
        return true;
      } },
      { label: 'Cancel' },
    ],
  });
}

// ---------------------------------------------------------------- Line Styles
export function lineStylesDialog() {
  const rec: { id?: string; styles?: LineStyle[]; edits?: Record<string, LineStyleEdit> } = app.doc.c.meta.get('lineStyles') || {};
  let styles: LineStyle[] = structuredClone(rec.styles || []);
  const edits: Record<string, LineStyleEdit> = structuredClone(rec.edits || {});
  const moved: Record<string, string> = {};
  let cur: string | null = null, host: HTMLDivElement;
  const builtins = (): LineStyle[] => BUILTIN_STYLES.map((s) => ({ ...s, ...(edits[s.id] || {}), builtin: true }));
  const all = () => [...builtins(), ...styles].sort((a, b) => a.name.localeCompare(b.name));
  const used = () => new Set(all().map((s) => s.name));
  const setField = (s: LineStyle, k: keyof LineLook, v: unknown) => {
    if (s.builtin) edits[s.id] = { ...(edits[s.id] || {}), [k]: v };
    else { const own = styles.find((x) => x.id === s.id); if (own) Object.assign(own, { [k]: v }); }
    draw();
  };
  const draw = () => {
    host.innerHTML = '';
    const tbl = h('table', { class: 'grid gx-styles' }, h('tr', {}, h('th', {}, 'Line Style'), h('th', { style: 'width:150px' }, 'Line Weight'), h('th', { style: 'width:120px' }, 'Line Color'), h('th', { style: 'width:170px' }, 'Dash Pattern'), h('th', { style: 'width:110px' }, 'Preview')));
    tbl.append(h('tr', {}, h('td', { colspan: 5, class: 'gx-group-row' }, 'Lines')));
    for (const s of all()) {
      const col = h('input', { type: 'color', value: s.color || '#000000' });
      col.onchange = () => setField(s, 'color', col.value);
      tbl.append(h('tr', { class: s.id === cur ? 'sel' : '', 'data-style': s.id, onclick: (e: MouseEvent) => { if ((e.target as HTMLElement).tagName === 'TD') mark(s.id); }, onfocusin: () => mark(s.id) },
        h('td', { style: 'padding-left:22px' }, s.builtin ? `<${s.name}>` : s.name),
        h('td', {}, selectField(penOptions(false), String(s.pen || 1), (x) => setField(s, 'pen', Number(x)))),
        h('td', {}, col),
        h('td', {}, selectField(linePatOptions(false), s.pattern || SOLID, (x) => setField(s, 'pattern', x))),
        h('td', { html: lineSampleHTML(s, 96, 14, 2.5) })));
    }
    const picked = () => all().find((s) => s.id === cur);
    const btn = (label: string, fn: () => unknown, dis?: boolean, cls = 'btn') => { const b = h('button', { class: cls, onclick: fn }, label); b.disabled = !!dis; return b; };
    const rename = btn('Rename', async () => {
      const sel = picked();
      if (!sel) return;
      const n = await prompt('Rename Line Style', 'Name:', sel.name);
      if (!n || n === sel.name) return;
      if (used().has(n)) { app.ui?.toast?.(`A line style called "${n}" exists.`, 'err'); return; }
      const own = styles.find((x) => x.id === sel.id);
      if (own) own.name = n;
      draw();
    });
    const del = btn('Delete', () => { const sel = picked(); if (sel) deleteStyle(sel); }, false, 'btn danger');
    // a click on a row, or the focus coming to one of its fields, picks it, as in Graphic Settings' filters
    const mark = (id: string | null) => {
      cur = id;
      for (const r of tbl.querySelectorAll<HTMLElement>('tr[data-style]')) r.classList.toggle('sel', r.dataset.style === id);
      const sel = picked();
      rename.disabled = del.disabled = !sel || !!sel.builtin;
    };
    mark(cur);
    host.append(h('div', { class: 'gx-scroll' }, tbl), h('div', { class: 'gx-bar' },
      h('span', { class: 'gx-muted' }, 'Line styles:'),
      btn('New', async () => {
        const base = picked() || builtins()[0];
        const name = await prompt('New Line Style', 'Name:', uniqueName('Line Style 1', used()));
        if (!name) return;
        if (used().has(name)) { app.ui?.toast?.(`A line style called "${name}" exists.`, 'err'); return; }
        const s = { id: app.doc.newId('ls'), name, pen: base.pen || 1, color: base.color || '#000000', pattern: base.pattern || SOLID };
        styles.push(s); cur = s.id; draw();
      }),
      rename, del),
    h('div', { class: 'note' }, 'Weights are pen numbers 1 to 16, printed at the widths shown; patterns come from Dash Patterns. Built-in styles (in angle brackets) can be changed but not renamed or deleted.'));
  };
  const deleteStyle = (s: LineStyle) => {
    const n = (styleUsage(app.doc).get(s.id) || 0) + Object.values(moved).filter((x) => x === s.id).length;
    const finish = (to: string) => { moved[s.id] = to; styles = styles.filter((x) => x.id !== s.id); for (const k of Object.keys(moved)) if (moved[k] === s.id) moved[k] = to; cur = null; draw(); };
    if (!n) { finish('ls-thin'); return; }
    let pick: HTMLSelectElement;
    modal({
      title: 'Delete Line Style', width: 420,
      build: (b) => {
        pick = selectField(all().filter((x) => x.id !== s.id).map((x) => [x.id, x.name]), 'ls-thin', () => {});
        b.append(h('p', {}, `${n} line${n === 1 ? '' : 's'} use "${s.name}". Move them to:`), row('Line style:', pick));
      },
      buttons: [{ label: 'Delete', primary: true, run: () => finish(pick.value) }, { label: 'Cancel' }],
    });
  };
  return modal({
    title: 'Line Styles', width: 'min(760px, 96vw)',
    build: (b) => { host = h('div'); b.append(host); draw(); },
    buttons: [
      { label: 'OK', primary: true, run: () => app.doc.run('Line Styles', () => saveLineStyles(app.doc, styles, edits, moved)) },
      { label: 'Cancel' },
    ],
  });
}

// For tests and the console: what a view overrides, as worked out for drawing.
export const graphicsOf = (viewId: string) => { const v = app.doc.view(viewId); return v ? viewGraphics(app.doc, app.regen, v) : null; };
