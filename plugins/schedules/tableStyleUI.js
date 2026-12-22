// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Table Style: the tab of Schedule Settings that sets how a schedule's table looks (title, headings,
// rows, lines, each column) and the right-click menu that formats one cell of the schedule view.
// The settings live in view.tableStyle (./scheduleTable.js), so they are saved and undone with the project.
import { app, actions } from '../../src/plugin.js';
import { FIELD_DEFS } from '../../src/model/params.js';
import { tableStyleOf, compactTableStyle, cellKey, LINE_WEIGHTS, ALIGNS, FILLS, DEFAULT_TABLE_STYLE } from './scheduleTable.js';
import { shell } from '../../src/plugin/ui.js';
                                                            
                                                         
                                                                
                                                      

/** A listener el() adds: the controls that read the event are inputs. */
                                                                       
/** What el() sets on an element: attributes (true: there, false or null: left out), its class and style, and `on...` listeners. */
                                                                                              
/** What el() puts in an element: elements and texts, in lists or not; null and undefined are left out. */
                                            

function el                                       (tag   , attrs        = {}, ...kids                 )                           {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v          ;
    else if (k === 'style') n.style.cssText = v          ;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v                 );
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v          );
  }
  for (const c of kids.flat()) if (c != null) n.append(c);
  return n;
}

const stop =                        (i   )    => { i.addEventListener('keydown', (e) => e.stopPropagation()); return i; };
const select = (options                                                      , value                    , onChange                         ) => {
  const s = el('select', { onchange: () => onChange(s.value) });
  for (const [v, l] of options) s.append(el('option', { value: v }, l));
  s.value = value ?? '';
  return s;
};
const check = (label        , value         , onChange                       ) => {
  const i = el('input', { type: 'checkbox', checked: !!value, onchange: () => onChange(i.checked) });
  return el('label', { style: 'width:auto;display:inline-flex;align-items:center;gap:4px;margin-right:10px' }, i, label);
};
const num = (value                    , onChange                                     , opts                                                                    = {}) => stop(el('input', { type: 'number', step: opts.step || 0.1, min: opts.min ?? 0.5, value: value ?? '', placeholder: opts.placeholder || '', style: `width:${opts.w || 64}px`, onchange: (e) => { const v = e.target.value === '' ? undefined : Number(e.target.value); onChange(Number.isFinite(v) ? v : undefined); } }));
const row = (label        , ...kids       ) => el('div', { class: 'row', style: 'align-items:center;gap:6px;flex-wrap:wrap' }, el('label', { style: 'min-width:92px' }, label), ...kids);
const head = (t        ) => el('div', { style: 'font-weight:700;margin:10px 0 4px;font-size:12px;letter-spacing:.04em' }, t);

/**
 * The Table Style tab: edits st.tableStyle (a full style from tableStyleOf) in place; the dialog's
 * OK saves it. `fields` are the schedule's columns as chosen on the Fields tab.
 */
export function tableStyleTab(st                             , view         , fields          , rebuild             ) {
  if (!st.tableStyle) st.tableStyle = tableStyleOf(view);
  const s = st.tableStyle;
  const wrap = el('div', { style: 'max-height:62vh;overflow:auto;padding-right:4px' });
  const sizeRow = (part                             ) => [num(s[part].size, (v) => { s[part].size = v || DEFAULT_TABLE_STYLE[part].size; }), el('span', { class: 'note' }, 'mm'),
    check('Bold', s[part].bold, (v) => { s[part].bold = v; }), check('Italic', s[part].italic, (v) => { s[part].italic = v; })];

  wrap.append(head('Title'));
  const titleText = stop(el('input', { type: 'text', value: s.title.text || '', placeholder: view.name, style: 'flex:1;min-width:160px', oninput: (e) => { s.title.text = e.target.value; } }));
  wrap.append(row('Show', check('Show the title', s.title.show !== false, (v) => { s.title.show = v; })));
  wrap.append(row('Text', titleText));
  wrap.append(row('Text size', ...sizeRow('title'), select(ALIGNS, s.title.align, (v) => { s.title.align = v; })));

  wrap.append(head('Headings'));
  wrap.append(row('Text size', ...sizeRow('header')));
  wrap.append(row('Align', select([...ALIGNS, ['column', 'As the column']], s.header.align, (v) => { s.header.align = v; }), el('label', { style: 'width:auto;margin-left:10px' }, 'Fill'), select(FILLS, s.header.fill || '', (v) => { s.header.fill = v; })));

  wrap.append(head('Rows'));
  wrap.append(row('Text size', ...sizeRow('body')));
  wrap.append(row('Row height', num(s.rowHeight, (v) => { s.rowHeight = v || 5.5; }, { min: 2, step: 0.5 }), el('span', { class: 'note' }, 'mm on paper'),
    check('Banded rows', s.banding, (v) => { s.banding = v; }), select(FILLS.slice(1), s.bandFill || '#f2f2f2', (v) => { s.bandFill = v; })));

  wrap.append(head('Lines'));
  wrap.append(row('Cell lines', select(LINE_WEIGHTS, s.grid, (v) => { s.grid = v; }),
    el('label', { style: 'width:auto;margin-left:10px' }, 'Outline'), select(LINE_WEIGHTS, s.outline, (v) => { s.outline = v; }),
    el('label', { style: 'width:auto;margin-left:10px' }, 'Under headings'), select(LINE_WEIGHTS, s.headerLine, (v) => { s.headerLine = v; })));

  wrap.append(head('Columns'));
  const tbl = el('table', { class: 'grid', style: 'width:100%' }, el('tr', {}, el('th', {}, 'Field'), el('th', {}, 'Heading'), el('th', {}, 'Width (mm)'), el('th', {}, 'Align'), el('th', {}, 'Bold'), el('th', {}, 'Italic')));
  for (const key of fields) {
    const c = { ...(s.columns[key] || {}) };
    s.columns[key] = c;
    const def = FIELD_DEFS[key];
    const lbl = stop(el('input', { type: 'text', value: c.label || '', placeholder: def?.label || key, style: 'width:100%', oninput: (e) => { c.label = e.target.value || undefined; } }));
    const bold = el('input', { type: 'checkbox', checked: !!c.bold, onchange: (e) => { c.bold = e.target.checked || undefined; } });
    const ital = el('input', { type: 'checkbox', checked: !!c.italic, onchange: (e) => { c.italic = e.target.checked || undefined; } });
    tbl.append(el('tr', {},
      el('td', {}, def?.label || key),
      el('td', {}, lbl),
      el('td', {}, num(c.width, (v) => { c.width = v != null && v > 0 ? v : undefined; }, { min: 0, step: 1, placeholder: 'auto', w: 70 })),
      el('td', {}, select([['', 'Automatic'], ...ALIGNS], c.align || '', (v) => { c.align = v || undefined; })),
      el('td', { style: 'text-align:center' }, bold),
      el('td', { style: 'text-align:center' }, ital)));
  }
  if (!fields.length) tbl.append(el('tr', {}, el('td', { colspan: 6, class: 'note' }, 'Add fields first.')));
  wrap.append(tbl);

  const nCells = Object.keys(s.cells || {}).length;
  wrap.append(el('div', { class: 'note', style: 'margin-top:8px' }, 'Single cells: right-click a cell in the schedule for bold, italic, alignment and fill. The style shows the same on screen, printed and in PDF and DXF.'));
  wrap.append(el('div', { class: 'row', style: 'justify-content:flex-end;gap:6px;margin-top:6px' },
    nCells ? el('button', { class: 'btn', onclick: () => { s.cells = {}; rebuild?.(); } }, `Clear Cell Formatting (${nCells})`) : null,
    el('button', { class: 'btn', onclick: () => { st.tableStyle = tableStyleOf({}); rebuild?.(); } }, 'Reset to Default')));
  return wrap;
}

/** What the dialog saves for the style. */
export const savedTableStyle = (st                            ) => compactTableStyle(st.tableStyle);

// ---------------------------------------------------------------- one cell
/** Changes one cell's formatting (patch values of undefined clear that setting). */
export function formatCell(doc     , viewId        , rowId        , colKey        , patch                                ) {
  const v = doc.view(viewId);
  if (!v) return;
  const s = tableStyleOf(v);
  const key = cellKey(rowId, colKey);
  const next            = { ...(s.cells[key] || {}), ...patch };
  for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === '' || next[k] === false) delete next[k];
  if (Object.keys(next).length) s.cells[key] = next; else delete s.cells[key];
  doc.patch('views', viewId, { tableStyle: compactTableStyle(s) });
}

/** The right-click menu on a schedule cell. */
export function cellMenu(sv              , e            ) {
  const td = (e.target           ).closest             ('td[data-col]');
  const r = sv.data?.rows?.[Number(td?.dataset.row)];
  const col = sv.data?.columns?.[Number(td?.dataset.col)];
  if (!r || !col) return;
  // (the action schedules.formatCell: ./actions.js; a setting given as undefined is cleared)
  const go = (_name        , patch           ) => () => actions.run('schedules.formatCell', { schedule: sv.id, row: r.id, column: col.key, format: Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? null : v])) });
  if (r.type !== 'item' || r.id == null) {
    shell().menu(e.clientX, e.clientY, [{ head: 'Format' }, { label: 'Table Style...', run: () => app.commands.run('scheduleTableStyle') }]);
    return;
  }
  const cur            = tableStyleOf(sv.view).cells[cellKey(r.id, col.key)] || {};
  const on = (b         ) => (b ? '  (on)' : '');
  shell().menu(e.clientX, e.clientY, [
    { head: `Cell: ${col.label}` },
    { label: `Bold${on(cur.bold)}`, run: go('Format Cell', { bold: cur.bold ? undefined : true }) },
    { label: `Italic${on(cur.italic)}`, run: go('Format Cell', { italic: cur.italic ? undefined : true }) },
    '-',
    ...ALIGNS.map(([a, l]) => ({ label: `Align ${l}${on(cur.align === a)}`, run: go('Format Cell', { align: cur.align === a ? undefined : a }) })),
    '-',
    ...FILLS.map(([f, l]) => ({ label: `Fill: ${l}${on((cur.fill || '') === f)}`, run: go('Format Cell', { fill: f || undefined }) })),
    { label: `Red Text${on(cur.color === '#c00000')}`, run: go('Format Cell', { color: cur.color === '#c00000' ? undefined : '#c00000' }) },
    '-',
    { label: 'Clear Cell Formatting', disabled: !Object.keys(cur).length, run: go('Clear Cell Formatting', { bold: undefined, italic: undefined, align: undefined, fill: undefined, color: undefined }) },
    { label: 'Table Style...', run: () => app.commands.run('scheduleTableStyle') },
  ]);
}
