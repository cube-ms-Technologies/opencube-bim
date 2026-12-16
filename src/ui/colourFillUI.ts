// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Colour Fills (CF): the dialog of the project's colour fills: what each colours, by which
// property, and its colours or ranges. The engine is src/model/colourFill.js; the classes that can
// be coloured, and the fills offered ready-made, are what plugins register (colourFill.subject).
import { app, shell } from '../ctx.js';
import { modal } from './dialogs.js';
import { h, listbox } from './widgets.js';
import { fmtLen, parseLen, fmtArea } from '../core/units.js';
import { uniqueName } from '../model/ops.js';
import { fills, fillCats, fillFields, isNumeric, legendRows, makeFill, fillPresets, saveFills, evenRanges, unitFactor, unitName, fieldKind, seedColours, PALETTE } from '../model/colourFill.js';
import type { Kid } from './dialogs.js';
import type { ViewRec } from '../model/doc.js';
import type { ViewController } from './shell.js';

/** The plan view with the focus: its record is there while it is open (the shell closes a view whose record goes). */
type ActivePlan = ViewController & { readonly view: ViewRec };

const stop = <T extends HTMLElement>(inp: T): T => { inp.addEventListener('keydown', (e) => e.stopPropagation()); return inp; };
const btn = (label: string, onclick: () => void, extra: { cls?: string; title?: string } = {}) => h('button', { class: `btn${extra.cls ? ` ${extra.cls}` : ''}`, type: 'button', onclick, title: extra.title }, label);
const activePlan = () => (app.ui?.activeView?.kind === 'plan' ? app.ui.activeView as ActivePlan : null);
const LIST = 'height:300px;overflow:auto;border:1px solid var(--border);background:var(--surface)';

const showNum = (key: string, v: number | '' | null | undefined) => {
  if (v == null || v === '') return '';
  if (fieldKind(key) === 'len') return fmtLen(v);
  return String(Math.round((v / unitFactor(key)) * 10000) / 10000);
};
const readNum = (key: string, s: unknown) => {
  const t = String(s ?? '').trim();
  if (!t) return null;
  if (fieldKind(key) === 'len') { const v = parseLen(t); return Number.isFinite(v) ? v : undefined; }
  const v = Number(t.replace(',', '.'));
  return Number.isFinite(v) ? v * unitFactor(key) : undefined;
};

export function colourFillsDialog(opts: { id?: string } = {}) {
  const doc = app.doc, regen = app.regen;
  let list = structuredClone(fills(doc));
  const plan = activePlan();
  const viewFillId = plan?.view.colorScheme;
  let cur = opts.id || (list.some((f) => f.id === viewFillId) ? viewFillId : list[0]?.id) || null;
  let useHere = !!plan && !!cur && viewFillId === cur;
  let left: HTMLDivElement, form: HTMLDivElement, useBox: HTMLInputElement;
  const f = () => list.find((x) => x.id === cur) || null;
  const drawList = () => {
    left.innerHTML = '';
    if (!list.length) left.append(h('div', { class: 'note', style: 'padding:8px' }, 'No colour fills yet: New makes one from a starting point.'));
    const rows = list.map((x) => h('div', { class: 'recent-item', style: `padding:4px 6px;cursor:pointer;${x.id === cur ? 'background:var(--press)' : ''}`, onclick: () => { cur = x.id; drawList(); drawForm(); } },
      h('div', {}, x.name), h('div', { style: `font-size:11px;color:var(${x.id === cur ? '--ink-2' : '--muted'})` }, `${fillCats().find(([k]) => { return k === x.cat; })?.[1] || x.cat} by ${fillFields(x.cat).find(([k]) => k === x.by)?.[1] || x.by}${x.mode === 'range' ? ', in ranges' : ''}`)));
    left.append(...rows);
    listbox(left, 'Colour fills', rows, rows[list.findIndex((x) => x.id === cur)]);
  };
  const row = (label: string, ...kids: Kid[]) => h('div', { class: 'row' }, h('label', {}, label), ...kids);
  const drawForm = () => {
    form.innerHTML = '';
    const x = f();
    if (!x) { form.append(h('p', { class: 'note' }, 'Pick a colour fill on the left, or make a new one.')); return; }
    const name = stop(h('input', { type: 'text', value: x.name, style: 'flex:1', onchange: () => { x.name = name.value.trim() || x.name; drawList(); } }));
    const title = stop(h('input', { type: 'text', value: x.title || '', style: 'flex:1', onchange: () => { x.title = title.value; } }));
    const cat = h('select', { style: 'flex:1', onchange: () => { x.cat = cat.value; x.by = fillFields(x.cat)[0]?.[0] || 'name'; x.mode = 'value'; x.colors = {}; x.hidden = []; seedColours(doc, regen, x); drawList(); drawForm(); } });
    for (const [k, l] of fillCats()) cat.append(h('option', { value: k }, l));
    cat.value = x.cat;
    const by = h('select', { style: 'flex:1', onchange: () => { x.by = by.value; if (x.mode === 'range' && !isNumeric(x.by)) x.mode = 'value'; x.colors = {}; x.hidden = []; if (x.mode === 'range' && !x.ranges?.length) x.ranges = evenRanges(0, 10 * unitFactor(x.by), 4); seedColours(doc, regen, x); drawList(); drawForm(); } });
    for (const [k, l] of fillFields(x.cat)) by.append(h('option', { value: k }, l));
    by.value = x.by;
    const mode = h('select', { style: 'flex:1', onchange: () => { x.mode = mode.value; if (x.mode === 'range' && !x.ranges?.length) x.ranges = evenRanges(0, 10 * unitFactor(x.by), 4); else seedColours(doc, regen, x); drawList(); drawForm(); } });
    mode.append(h('option', { value: 'value' }, 'A colour for each value'));
    if (isNumeric(x.by)) mode.append(h('option', { value: 'range' }, 'A colour for each range'));
    mode.value = x.mode || 'value';
    form.append(row('Name', name), row('Legend title', title), row('Colours', cat), row('By', by), row('How', mode));
    const tbl = h('table', { class: 'grid', style: 'width:100%' });
    const box = h('div', { style: 'max-height:250px;overflow:auto;margin-top:6px' }, tbl);
    form.append(box);
    if (x.mode === 'range') {
      const unit = unitName(x.by);
      tbl.append(h('tr', {}, h('th', {}, 'Colour'), h('th', {}, `From${unit ? ` (${unit})` : ''}`), h('th', {}, `Up to${unit ? ` (${unit})` : ''}`), h('th', {}, 'How many'), h('th', {}, '')));
      const counted = legendRows(doc, regen, x, { all: true });
      (x.ranges || []).forEach((r, i) => {
        const col = h('input', { type: 'color', value: r.color || PALETTE[0], onchange: () => { r.color = col.value; } });
        col.setAttribute('aria-label', `Colour of range ${i + 1}`);
        const from = stop(h('input', { type: 'text', 'aria-label': `Range ${i + 1} from`, value: showNum(x.by, r.from), placeholder: 'any', style: 'width:90px', onchange: () => { const v = readNum(x.by, from.value); if (v === undefined) from.value = showNum(x.by, r.from); else { r.from = v; drawForm(); } } }));
        const to = stop(h('input', { type: 'text', 'aria-label': `Range ${i + 1} up to`, value: showNum(x.by, r.to), placeholder: 'and over', style: 'width:90px', onchange: () => { const v = readNum(x.by, to.value); if (v === undefined) to.value = showNum(x.by, r.to); else { r.to = v; drawForm(); } } }));
        tbl.append(h('tr', {}, h('td', {}, col), h('td', {}, from), h('td', {}, to), h('td', { style: 'text-align:right' }, String(counted[i]?.count ?? 0)),
          h('td', {}, btn('×', () => { x.ranges?.splice(i, 1); drawForm(); }, { title: 'Remove this range' }))));
      });
      const start = stop(h('input', { type: 'text', 'aria-label': 'Even ranges from', value: '0', style: 'width:60px' }));
      const step = stop(h('input', { type: 'text', 'aria-label': 'Each range', value: '10', style: 'width:60px' }));
      const n = stop(h('input', { type: 'number', 'aria-label': 'How many ranges', value: '4', min: '1', max: '16', style: 'width:52px' }));
      form.append(h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
        btn('Add Range', () => { const last = x.ranges?.[x.ranges.length - 1]; x.ranges = [...(x.ranges || []), { from: last?.to ?? last?.from ?? 0, to: null, color: PALETTE[(x.ranges?.length || 0) * 3 % PALETTE.length] }]; drawForm(); }),
        h('span', { style: 'margin-left:10px' }, 'Even ranges from'), start, h('span', {}, 'by'), step, h('span', {}, '×'), n,
        btn('Make', () => {
          const s0 = readNum(x.by, start.value), st = readNum(x.by, step.value), k = Math.max(1, Math.min(16, Math.round(Number(n.value) || 4)));
          if (s0 == null || !st || st <= 0) { shell().toast('Give a start and a step above zero.', 'warn'); return; }
          x.ranges = evenRanges(s0, st, k); drawForm();
        })));
    } else {
      tbl.append(h('tr', {}, h('th', {}, 'Colour'), h('th', {}, 'Value'), h('th', {}, 'How many'), h('th', {}, 'Area'), h('th', {}, 'Show')));
      const rows = legendRows(doc, regen, x, { all: true });
      if (!rows.length) tbl.append(h('tr', {}, h('td', { colspan: '5', class: 'note' }, 'No values yet: the elements this colours have none for this property.')));
      for (const r of rows) {
        const val = r.value ?? '';
        const col = h('input', { type: 'color', 'aria-label': `Colour of ${r.label}`, value: /^#[0-9a-f]{6}$/i.test(r.color || '') ? r.color : PALETTE[0], onchange: () => { x.colors = { ...(x.colors || {}), [val]: col.value }; } });
        const show = h('input', { type: 'checkbox', 'aria-label': `Show ${r.label}`, checked: !r.hidden, onchange: () => { const hid = new Set(x.hidden || []); if (show.checked) hid.delete(val); else hid.add(val); x.hidden = [...hid]; } });
        tbl.append(h('tr', {}, h('td', {}, col), h('td', {}, r.label), h('td', { style: 'text-align:right' }, String(r.count)), h('td', { style: 'text-align:right' }, fmtArea(r.area)), h('td', {}, show)));
      }
      form.append(h('div', { class: 'row', style: 'gap:6px' }, btn('New Colours', () => { x.colors = {}; seedColours(doc, regen, x); drawForm(); }, { title: 'Give every value a fresh colour from the palette' })));
    }
  };
  modal({
    title: 'Colour Fills', width: 'min(860px, 96vw)',
    build: (b) => {
      left = h('div', { style: LIST });
      form = h('div', { style: 'padding:0 6px;min-width:0' });
      const preset = h('select', { style: 'flex:1;min-width:0', 'aria-label': 'Starting point of a new colour fill' });
      for (const [k, l] of fillPresets()) preset.append(h('option', { value: k }, l));
      const leftCol = h('div', {}, left,
        h('div', { class: 'row', style: 'gap:4px;margin-top:6px' }, preset, btn('New', () => { const x = makeFill(doc, regen, preset.value); if (!x) return; list.push(x); cur = x.id; drawList(); drawForm(); })),
        h('div', { class: 'row', style: 'gap:4px' },
          btn('Duplicate', () => { const x = f(); if (!x) return; const c = { ...structuredClone(x), id: doc.newId('cf'), name: uniqueName(`${x.name} (copy)`, new Set(list.map((y) => y.name))) }; list.push(c); cur = c.id; drawList(); drawForm(); }),
          btn('Delete', () => { if (!f()) return; list = list.filter((y) => y.id !== cur); cur = list[0]?.id || null; drawList(); drawForm(); }, { cls: 'danger' })));
      b.append(h('p', { class: 'note' }, 'A colour fill colours rooms, spaces or services zones in plans by one of their properties, a colour for each value or for each range of a number. A plan picks one in its Properties (Graphics > Colour Fill), and a Colour Fill Legend placed in the plan explains it, on sheets too.'));
      b.append(h('div', { style: 'display:grid;grid-template-columns:240px 1fr;gap:12px' }, leftCol, form));
      if (plan) {
        useBox = h('input', { type: 'checkbox', checked: useHere, onchange: () => { useHere = useBox.checked; } });
        b.append(h('div', { class: 'row' }, h('label', { style: 'width:auto' }, useBox, ` Show the chosen colour fill in ${plan.view.name}`)));
      }
      drawList(); drawForm();
    },
    buttons: [
      {
        label: 'OK', primary: true,
        run: () => {
          app.doc.run('Colour Fills', () => {
            saveFills(app.doc, list);
            if (plan && app.doc.view(plan.id)) {
              if (useHere && f() && cur) app.doc.patch('views', plan.id, { colorScheme: cur });
              else if (!useHere && plan.view.colorScheme === cur) app.doc.patch('views', plan.id, { colorScheme: 'none' });
            }
          });
        },
      },
      { label: 'Cancel' },
    ],
  });
}
