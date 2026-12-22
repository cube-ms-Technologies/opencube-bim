// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Schedules: rows computed from FIELD_DEFS, shown as an editable HTML table. Editing a
// cell changes the model; header clicks change the sort. Rows that are not elements (steel
// parts) come from SCHEDULE_SOURCES, and SCHEDULE_ROW_UI says what clicking them does;
// both hold what is registered.
import { app, mirror } from '../../src/plugin.js';
import { entryIn, hostOf } from '../../src/plugin/model.js';
import { schedules, scheduleFilters, scheduleActions } from '../../src/kernel/api.js';
import { FIELD_DEFS } from '../../src/model/params.js';
import { fmtLen, fmtArea, fmtVolume, parseLen, isImperial } from '../../src/core/units.js';
import { openScheduleProperties } from './scheduleDialog.js';
import { scheduleTableCSS } from './scheduleTable.js';
import { esc, shell } from '../../src/plugin/ui.js';
                                                                   
                                                                                         

/** A column of a schedule: its field, its heading and the kind of its values. */
                                                                            
/** A cell: its text, its value, the field an edit of it writes, and CSS of its own. */
                                                                                              
/** A row: an element's, or alike elements' where the schedule does not list every one (item), a group's heading (group), or its subtotals (subtotal). */
                                                                                                                                       
/** A schedule's rows as scheduleRows works them out: its columns, its rows, its grand totals where it has them, and how many it lists. */
                                                                                                                                                        
/** A filter of a schedule (view.filters): a field, how it compares, and the value, in project units. */
                                                                     
/** A field as a schedule reads it: besides FieldDef, the CSS a value gives its cell, the values it is chosen from, and how a row that is no element is written. */
                                                                                                                                                    
/** An element (or a row a plugin brings) and the values of its fields, read once. */
                                                                         
/** A button over the table: the schedule's own, or one a plugin adds (schedules.action). */
                                                                                                                               

// Schedules of rows that aren't elements (the steel parts list, say): cat → (doc, regen) => rows,
// from schedules.register(cat, { rows }).
export const SCHEDULE_SOURCES = mirror(schedules, {}, (d) => d.rows);

// What rows of such a schedule do: what they are called, what an empty one says, whether a row is
// the selected one, and what a click and a double-click do instead of selecting elements:
// { noun: [one, many], empty, selected(id), click(id), open(id) } (schedules.register(cat, { rowUI })).
export const SCHEDULE_ROW_UI = mirror(schedules, {}, (d) => d.rowUI);

// Columns that add up in totals and in non-itemized rows.
const SUMMABLE_KINDS = new Set(['count', 'area', 'vol', 'qty', 'mass']);
const SUMMABLE_KEYS = new Set(['length', 'perimeter', 'totalLength']);
const isSummable = (key        , kind        ) => { return SUMMABLE_KINDS.has(kind) || SUMMABLE_KEYS.has(key); };

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function fmtCell(kind        , v         ) {
  if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return '';
  switch (kind) {
    case 'len': return fmtLen(v          );
    case 'area': return fmtArea(v          );
    case 'vol': return fmtVolume(v          );
    case 'count': case 'qty': return String(Math.round(v          ));
    case 'mass': return `${(v          ).toFixed(2)} kg`;
    default: return String(v);
  }
}

function compare(a         , b         ) {
  const na = typeof a === 'number' && Number.isFinite(a), nb = typeof b === 'number' && Number.isFinite(b);
  if (na && nb) return a - b;
  return collator.compare(String(a ?? ''), String(b ?? ''));
}

function safeGet(def          , el            , ctx          ) {
  try { return def.get(el, ctx); } catch { return ''; }
}

// Filter values are typed in project units.
function filterValue(kind        , value         ) {
  if (kind === 'len') return parseLen(value);
  if (kind === 'area') return Number(value) * (isImperial() ? 92903.04 : 1e6);
  if (kind === 'vol') return Number(value) * (isImperial() ? 28316846.6 : 1e9);
  return value;
}

function passFilter(raw         , f                , kind        ) {
  const val = filterValue(kind, f.value);
  const numeric = typeof raw === 'number' && Number.isFinite(Number(val));
  switch (f.op) {
    case 'eq': return numeric ? Math.abs(raw - Number(val)) < 0.5 : String(raw ?? '').toLowerCase() === String(f.value ?? '').toLowerCase();
    case 'neq': return numeric ? Math.abs(raw - Number(val)) >= 0.5 : String(raw ?? '').toLowerCase() !== String(f.value ?? '').toLowerCase();
    case 'contains': return String(raw ?? '').toLowerCase().includes(String(f.value ?? '').toLowerCase());
    case 'gt': return Number(raw) > Number(val);
    case 'lt': return Number(raw) < Number(val);
    default: return true;
  }
}

// Rows of a schedule view.
// Returns { columns, rows, totals, count }. rows entries: { type: 'item'|'group'|'subtotal',
// id, ids, label, cells: [{ text, raw, editKey }] }.
export function scheduleRows(doc     , regen       , view         )               {
  const ctx = { doc, regen }            ; // (the plugin API's project, as the model types it)
  const keys           = (view.fields || []).filter((k        ) => FIELD_DEFS[k]);
  const columns = keys.map((k) => ({ key: k, label: FIELD_DEFS[k].label, kind: FIELD_DEFS[k].kind || 'text' }));
  // custom objects are scheduled with the class they were made in
  const cat = view.cat ?? '', source = SCHEDULE_SOURCES[cat];
  const recs = (source ? source(doc, regen) : [...doc.byCat(cat), ...doc.byCat('inplace').filter((e) => e.category === view.cat)]).map((el) => {
    const raw                             = {};
    for (const k of keys) raw[k] = safeGet(FIELD_DEFS[k], el, ctx);
    return { el, raw };
  });
  const valueFor = (rec             , key        ) => {
    if (key in rec.raw) return rec.raw[key];
    const def = FIELD_DEFS[key];
    const v = def ? safeGet(def, rec.el, ctx) : '';
    rec.raw[key] = v;
    return v;
  };
  const filters                   = (view.filters || []).filter((f                ) => f?.key && FIELD_DEFS[f.key]);
  let list = recs.filter((r) => filters.every((f) => { return passFilter(valueFor(r, f.key), f, FIELD_DEFS[f.key].kind || 'text'); }));
  // which of its elements it lists (schedules.filter: the rows its Phase Display lists, say)
  if (!source) for (const keep of scheduleFilters.all()) list = list.filter((r) => keep(doc, view, r.el));
  const groupBy                = view.groupBy && FIELD_DEFS[view.groupBy] ? view.groupBy : null;
  const sortKeys                                    = [...(groupBy ? [{ key: groupBy, desc: false }] : []), ...(view.sort || []).filter((s                 ) => s && FIELD_DEFS[s.key])];
  list.sort((a, b) => {
    for (const s of sortKeys) {
      const c = compare(valueFor(a, s.key), valueFor(b, s.key));
      if (c) return s.desc ? -c : c;
    }
    return compare(a.el.id, b.el.id);
  });

  const itemize = view.itemize !== false;
  const sumCols = columns.map((c) => isSummable(c.key, c.kind));
  const makeCells = (raws           , editable         )                 => columns.map((c, i) => {
    const raw = raws[i];
    const def = FIELD_DEFS[c.key]                 ;
    return { text: fmtCell(c.kind, raw), raw, editKey: editable && def.edit ? def.edit : undefined, style: def.style?.(raw) || '' };
  });

  // Collapse identical rows when not itemizing.
  const toRows = (recsIn               )                => {
    if (itemize) {
      return recsIn.map((r) => ({ type: 'item', id: r.el.id, ids: [r.el.id], cells: makeCells(columns.map((c) => r.raw[c.key]), true) }));
    }
    const buckets = new Map                                                 ();
    for (const r of recsIn) {
      const ident = columns.map((c, i) => (sumCols[i] ? '' : fmtCell(c.kind, r.raw[c.key]))).join('\u0001') + (groupBy ? `\u0002${valueFor(r, groupBy)}` : '');
      const b = entryIn(buckets, ident, () => ({ recs: []                 , sums: columns.map(() => 0) }));
      b.recs.push(r);
      columns.forEach((c, i) => { if (sumCols[i]) b.sums[i] += Number(r.raw[c.key]) || 0; });
    }
    return [...buckets.values()].map((b) => ({
      type: 'item', id: b.recs[0].el.id, ids: b.recs.map((r) => r.el.id),
      cells: makeCells(columns.map((c, i) => (sumCols[i] ? b.sums[i] : b.recs[0].raw[c.key])), false),
    }));
  };

  const sumOf = (recsIn               ) => columns.map((c, i) => (sumCols[i] ? recsIn.reduce((s, r) => s + (Number(r.raw[c.key]) || 0), 0) : null));
  const subtotalCells = (sums                   , label        )                 => columns.map((c, i) => {
    if (i === 0 && sums[0] == null) return { text: label, raw: null };
    return { text: sums[i] == null ? '' : fmtCell(c.kind, sums[i]), raw: sums[i] };
  });

  const rows                = [];
  if (groupBy) {
    const gKind = FIELD_DEFS[groupBy].kind || 'text';
    let i = 0;
    while (i < list.length) {
      const gv = valueFor(list[i], groupBy);
      const grp                = [];
      while (i < list.length && compare(valueFor(list[i], groupBy), gv) === 0) grp.push(list[i++]);
      const label = `${FIELD_DEFS[groupBy].label}: ${fmtCell(gKind, gv) || '(none)'}`;
      rows.push({ type: 'group', label, ids: grp.map((r) => r.el.id), cells: [] });
      rows.push(...toRows(grp));
      if (sumCols.some(Boolean)) rows.push({ type: 'subtotal', ids: grp.map((r) => r.el.id), cells: subtotalCells(sumOf(grp), `${grp.length} items`) });
    }
  } else rows.push(...toRows(list));

  let totals                         = null;
  if (view.totals) {
    totals = { cells: subtotalCells(sumOf(list), `Grand total: ${list.length}`), label: `Grand total: ${list.length}` };
  }
  return { columns, rows, totals, count: list.length };
}

export class ScheduleView {
  /** The rows last shown (undefined before the first render). */
                                         
  /** Whether a cell is being edited (the table is not drawn again meanwhile). */
                           
                             
  /** The animation frame a render is waiting for, or 0. */
                        
  /** The schedule's view id. */
                     
                       
                               
  /** Whether a render was asked for while a cell was being edited. */
                           
  constructor(id        ) {
    this.id = id;
    this.kind = 'schedule';
    this.el = document.createElement('div');
    this.el.className = 'view-pane';
    this.pane = document.createElement('div');
    this.pane.className = 'schedule-pane';
    this.el.appendChild(this.pane);
    this.frame = 0;
    this.editing = false;
    this.pending = false;
    this.pane.addEventListener('click', (e) => this.onClick(e));
    this.pane.addEventListener('dblclick', (e) => this.onDbl(e));
    // right-click a cell: bold, italic, alignment and fill for that cell (tableStyleUI.js)
    this.pane.addEventListener('contextmenu', (e) => {
      if (!(e.target           ).closest('td[data-col]')) return;
      e.preventDefault();
      import('./tableStyleUI.js').then((m) => m.cellMenu(this, e));
    });
  }

  get view()                      { return app.doc.view(this.id); }

  activate() { this.render(); }
  resize() {}
  rehost() { this.frame = 0; this.render(); }
  invalidate() { this.schedule(); }
  schedule() {
    if (this.frame) return;
    this.frame = (this.el.ownerDocument.defaultView || window).requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }
  destroy() { if (this.frame) cancelAnimationFrame(this.frame); this.frame = 0; this.el.remove(); }

  render() {
    const v = this.view;
    if (!v || !this.el.isConnected) return;
    if (this.editing) { this.pending = true; return; }
    const S = scheduleRows(app.doc, app.regen, v);
    this.data = S;
    const scroll = this.pane.scrollTop;
    const sort0 = (v.sort || [])[0];
    const sel = app.selection;
    const rowUI = SCHEDULE_ROW_UI[v.cat ?? ''];
    const css = scheduleTableCSS(v, S); // Table Style (scheduleTable.js)
    let band = 0;
    const head = S.columns.map((c, i) => {
      const arrow = sort0 && sort0.key === c.key ? (sort0.desc ? ' ▼' : ' ▲') : '';
      return `<th data-col="${i}" style="cursor:pointer;${esc(css.th(i))}" title="Click to sort">${esc(css.headLabel(i))}${arrow}</th>`;
    }).join('');
    const numeric = (c                ) => ['len', 'area', 'vol', 'count', 'qty', 'mass'].includes(c.kind);
    const body = [];
    if (!S.rows.length) {
      const empty = rowUI?.empty || `No ${v.name.replace(/ schedule$/i, '').toLowerCase()} items in the project yet.`;
      body.push(`<tr><td colspan="${Math.max(1, S.columns.length)}" style="color:var(--muted);text-align:center;padding:10px">${esc(empty)}</td></tr>`);
    }
    S.rows.forEach((r, ri) => {
      if (r.type === 'group') {
        body.push(`<tr class="group"><td colspan="${S.columns.length}">${esc(r.label)}</td></tr>`);
        return;
      }
      const isSel = r.type === 'item' && (rowUI?.selected ? r.ids.some((id) => rowUI.selected(id)) : r.ids.some((id) => sel.has(id)));
      const cls = r.type === 'subtotal' ? 'total' : isSel ? 'sel' : '';
      const b = r.type === 'item' ? band++ : 0;
      const cells = r.cells.map((c, ci) => {
        const col = S.columns[ci];
        const classes = [numeric(col) ? 'num' : '', c.editKey ? 'edit' : ''].filter(Boolean).join(' ');
        const style = `${css.td(r, ri, ci, b, isSel)}${c.style || ''}`;
        return `<td${classes ? ` class="${classes}"` : ''}${style ? ` style="${esc(style)}"` : ''} data-row="${ri}" data-col="${ci}">${esc(c.text)}</td>`;
      }).join('');
      body.push(`<tr class="${cls}" data-row="${ri}">${cells}</tr>`);
    });
    const tot = S.totals;
    if (tot) {
      const cells = tot.cells.map((c, ci) => `<td${numeric(S.columns[ci]) ? ' class="num"' : ''} style="${esc(css.td({ type: 'totals' }, -1, ci, 0, false))}">${esc(ci === 0 && !c.text ? tot.label : c.text)}</td>`).join('');
      body.push(`<tr class="total">${cells}</tr>`);
    }
    this.pane.innerHTML = `
      <div style="display:flex;gap:6px;justify-content:center;margin-bottom:10px">
        ${this.buttons().map((b) => `<button class="btn" data-act="${esc(b.id)}"${b.title ? ` title="${esc(b.title)}"` : ''}>${esc(b.label)}</button>`).join('\n        ')}
      </div>
      ${css.title != null ? `<h2 style="${esc(css.titleStyle)}">${esc(css.title)}</h2>` : ''}
      <table class="sched" style="${esc(css.table)}"><thead><tr>${head}</tr></thead><tbody>${body.join('')}</tbody></table>
      <div style="text-align:center;color:var(--muted);margin-top:8px;font-size:11px">${S.count} ${rowUI?.noun ? rowUI.noun[S.count === 1 ? 0 : 1] : `element${S.count === 1 ? '' : 's'}`}. ${rowUI?.open ? 'Click a row to review it, double-click to zoom to it. ' : ''}Double-click a highlighted cell to edit it.</div>`;
    this.pane.scrollTop = scroll;
  }

  // The buttons over the table: its own, and what plugins add (schedules.action), lowest order first.
  buttons()                   {
    const own = [
      { id: 'fields', label: 'Fields…', order: 10, run: () => openScheduleProperties(this.id) },
      { id: 'tableStyle', label: 'Table Style…', title: 'Text, columns, lines and fills of the table, on screen and on paper', order: 20, run: () => openScheduleProperties(this.id, 'style') },
      { id: 'highlight', label: 'Highlight in Model', title: "Show the selected row's element in a plan view", order: 40, run: () => this.highlight() },
    ];
    return [...own, ...scheduleActions.all()].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  }

  onClick(e            ) {
    const btn = (e.target           ).closest             ('button[data-act]');
    if (btn) {
      const act = btn.dataset.act;
      this.buttons().find((b) => b.id === act)?.run(this.view);
      return;
    }
    const th = (e.target           ).closest             ('th[data-col]');
    if (th) { this.sortBy(Number(th.dataset.col)); return; }
    const tr = (e.target           ).closest             ('tr[data-row]');
    if (!tr || !this.data) return;
    const r = this.data.rows[Number(tr.dataset.row)];
    if (!r?.ids?.length) return;
    const rowUI = SCHEDULE_ROW_UI[this.view?.cat          ];
    if (rowUI?.click) { if (r.type === 'item') { rowUI.click(r.id); this.schedule(); } return; }
    if (e.ctrlKey || e.metaKey) shell().addToSelection(r.ids);
    else shell().setSelection(r.ids);
  }

  sortBy(ci        ) {
    const v = this.view;
    const col = this.data?.columns[ci];
    if (!v || !col) return;
    const cur = (v.sort || [])[0];
    const first = cur && cur.key === col.key ? { key: col.key, desc: !cur.desc } : { key: col.key, desc: false };
    const rest = (v.sort || []).filter((s                 ) => s.key !== col.key).slice(0, 1);
    app.doc.run('Sort Schedule', () => app.doc.patch('views', this.id, { sort: [first, ...rest] }));
  }

  onDbl(e            ) {
    const td = (e.target           ).closest             ('td.edit');
    if (!td || !this.data) {
      // a row a plugin brings: double-click opens it (zooms to what it is about)
      const tr = (e.target           ).closest             ('tr[data-row]'), rowUI = SCHEDULE_ROW_UI[this.view?.cat          ];
      const row = tr && this.data?.rows[Number(tr.dataset.row)];
      if (rowUI?.open && row?.type === 'item') rowUI.open(row.id);
      return;
    }
    const r = this.data.rows[Number(td.dataset.row)];
    const cell = r?.cells[Number(td.dataset.col)];
    if (r?.type !== 'item' || !cell?.editKey || !r.id) return;
    const id = r.id, key = cell.editKey;
    const def = FIELD_DEFS[this.data.columns[Number(td.dataset.col)]?.key]                             ;
    // a column with a fixed list of values (a status) is chosen from it
    const input                                  = document.createElement(def?.options ? 'select' : 'input');
    if (def?.options) for (const o of def.options) input.append(new Option(o, o));
    input.value = (cell.raw ?? '')          ;
    td.textContent = '';
    td.appendChild(input);
    input.focus();
    if (!def?.options) (input                    ).select(); // a list has nothing to select
    this.editing = true;
    let done = false;
    const finish = (commit         ) => {
      if (done) return;
      done = true;
      this.editing = false;
      const val = input.value;
      if (commit && val !== String(cell.raw ?? '')) {
        app.doc.run('Edit Schedule', () => (def?.setRow ? def.setRow(app.doc, id, val) : app.doc.setEl(id, { [key]: val })));
      }
      this.pending = false;
      this.render();
    };
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
    if (def?.options) input.addEventListener('change', () => finish(true));
  }

  highlight() {
    const doc = app.doc;
    const v = this.view;
    const rowUI = SCHEDULE_ROW_UI[v?.cat          ];
    if (rowUI?.open) {
      const row = this.data?.rows.find((r) => r.type === 'item' && rowUI.selected?.(r.id));
      if (row) rowUI.open(row.id); else shell().toast?.('Click a row first.', 'warn');
      return;
    }
    const el = [...app.selection].map((id) => doc.el(id)).find((e) => e !== undefined && e.cat === v?.cat);
    if (!el) { shell().toast?.('Select a row first.', 'warn'); return; }
    const elId = el.id;
    const levelId = el.levelId || el.baseLevel || hostOf(doc, el)?.baseLevel;
    const pv = [...doc.c.views.values()].find((x) => x.kind === 'plan' && x.sub === 'floor' && x.levelId === levelId)
      || [...doc.c.views.values()].find((x) => x.kind === 'plan' && x.levelId === levelId);
    if (!pv) { shell().toast?.('No plan view shows this element\'s storey.', 'warn'); return; }
    shell().openView(pv.id);
    shell().setSelection([elId]);
    const bb = app.regen.get(elId)?.bbox;
    if (bb) {
      const m = 3000;
      requestAnimationFrame(() => shell().activeView?.zoomToBounds?.({ minX: bb.minX - m, minY: bb.minY - m, maxX: bb.maxX + m, maxY: bb.maxY + m }));
    }
  }
}
