// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A schedule's Table Style (view.tableStyle): the title, heading and row text (size, bold, italic),
// each column's heading text, width and alignment, the grid lines and outline, banded rows, the
// heading fill, and formatting on single cells. The same style draws the table on a sheet (and so
// in PDF and DXF, from these items) and, as CSS, in the schedule's own view (scheduleView.js).
// Sizes are paper millimetres. Colours and alignments come from the project file: each is checked as
// the style is read (tableStyleOf) and again where it is made CSS, so that it is a colour or an
// alignment and never more CSS.
import { cssColor, cssWord } from '../../src/core/css.js';
                                                         
                                                      

/** A text of the table: its size (paper mm), bold and italic. */
                                                                                                       
/** A column's own settings (each one not given: as the table says). */
                                                                                                                 
/** One cell's own formatting. */
                                                                                                                                          
/** A schedule's Table Style with every setting filled in (tableStyleOf). */
                             
                                                                    
                                                      
                  
                                                    
                                     
                                 
                      
                                            
                                       
                                       
 
/** A Table Style as a view keeps it: only what differs from the defaults (compactTableStyle). */
                                                             
/** A column of the table on paper: where it starts and how wide it is (mm), and how it aligns. */
                                                                                                                
/** A row as the table draws it: a schedule's row, or its grand totals ('totals'). */
                                                                                           

export const LINE_WEIGHTS                                   = [['none', 'None'], ['fine', 'Fine'], ['thin', 'Thin'], ['medium', 'Medium'], ['heavy', 'Heavy']];
export const ALIGNS                                   = [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']];
export const FILLS                                   = [['', 'None'], ['#f2f2f2', 'Light grey'], ['#d9d9d9', 'Grey'], ['#fff2cc', 'Yellow'], ['#ddebf7', 'Blue'], ['#e2efda', 'Green'], ['#fce4d6', 'Orange']];
const NUMERIC = new Set(['len', 'area', 'vol', 'count', 'qty', 'mass']);
const PX_PER_MM = 5.9; // screen pixels per paper mm in the schedule view (2.2 mm text shows at 13 px)
const CSS_WEIGHT                               = { none: 0, fine: 1, thin: 1, medium: 2, heavy: 3 };

export const DEFAULT_TABLE_STYLE             = {
  title: { show: true, text: '', size: 2.64, bold: true, italic: false, align: 'center' },
  header: { size: 2.2, bold: true, italic: false, align: 'left', fill: '' },
  body: { size: 2.2, bold: false, italic: false },
  grid: 'fine', outline: 'medium', headerLine: 'medium',
  banding: false, bandFill: '#f2f2f2',
  rowHeight: 5.5, pad: 1.5,
  columns: {}, // fieldKey -> { label, width, align, bold, italic }
  cells: {}, // "elementId|fieldKey" -> { bold, italic, align, fill, color }
};

const ALIGN_WORDS = ALIGNS.map(([v]) => v), WEIGHT_WORDS = LINE_WEIGHTS.map(([v]) => v);
const align = (v         , fallback        ) => cssWord(v, ALIGN_WORDS, fallback);
const fillOf = (v         , fallback        ) => (v === '' ? '' : cssColor(v, fallback)); // ('' is no fill)
// a column's or a cell's own settings, with an alignment or colour that is not one taken out
const own =                                    (o         , colours                   )    => {
  const out                                 = { ...(o && typeof o === 'object' ? o : {}) };
  if (out.align !== undefined && !align(out.align, '')) delete out.align;
  for (const k of colours) if (out[k] !== undefined && !fillOf(out[k], '')) delete out[k];
  return out     ;
};
const each =    (o         , fn                   )                       => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).map(([k, v]) => [k, fn(v)]));

/** The view's table style with every setting filled in; an alignment, line or colour that is not one is the default. */
export function tableStyleOf(view                                     )             {
  const s = view?.tableStyle || {};
  const D = DEFAULT_TABLE_STYLE;
  const st             = {
    ...D, ...s,
    title: { ...D.title, ...(s.title || {}) },
    header: { ...D.header, ...(s.header || {}) },
    body: { ...D.body, ...(s.body || {}) },
    columns: each(s.columns, (c) => own             (c, [])),
    cells: each(s.cells, (c) => own           (c, ['fill', 'color'])),
  };
  st.title.align = align(st.title.align, D.title.align);
  st.header.align = cssWord(st.header.align, [...ALIGN_WORDS, 'column'], D.header.align);
  st.header.fill = fillOf(st.header.fill, D.header.fill);
  st.bandFill = fillOf(st.bandFill, D.bandFill);
  for (const k of ['grid', 'outline', 'headerLine']         ) st[k] = cssWord(st[k], WEIGHT_WORDS, D[k]);
  return st;
}

/** Only what differs from the defaults (what is saved in the view). */
export function compactTableStyle(st            )                              {
  const D = DEFAULT_TABLE_STYLE;
  const out                  = {};
  for (const part of ['title', 'header', 'body']         ) {
    const diff                                 = {};
    for (const [k, v] of Object.entries(st[part] || {})) if (v !== D[part][k] && !(v === '' && D[part][k] === '')) diff[k] = v;
    if (Object.keys(diff).length) out[part] = diff;
  }
  for (const k of ['grid', 'outline', 'headerLine', 'banding', 'bandFill', 'rowHeight', 'pad']         ) if (st[k] !== undefined && st[k] !== D[k]) out[k] = st[k];
  const cols                                                      = {};
  for (const [key, c] of Object.entries(st.columns || {})) {
    const o                                 = {};
    for (const [k, v] of Object.entries(c || {})) if (v !== undefined && v !== '' && v !== null && v !== false) o[k] = v;
    if (Object.keys(o).length) cols[key] = o;
  }
  if (Object.keys(cols).length) out.columns = cols;
  const cells                                                     = {};
  for (const [key, c] of Object.entries(st.cells || {})) {
    const o                                 = {};
    for (const [k, v] of Object.entries(c || {})) if (v !== undefined && v !== '' && v !== null && v !== false) o[k] = v;
    if (Object.keys(o).length) cells[key] = o;
  }
  if (Object.keys(cells).length) out.cells = cells;
  return Object.keys(out).length ? out : undefined;
}

export const cellKey = (rowId        , colKey        ) => `${rowId}|${colKey}`;
const isNum = (col                  ) => NUMERIC.has(col?.kind);

/** A column's alignment: its own setting, else numbers to the right and words to the left. */
export function columnAlign(st            , col                               ) { return st.columns[col.key]?.align || (isNum(col) ? 'right' : 'left'); }
export function columnLabel(st            , col                                ) { const l = st.columns[col.key]?.label; return l != null && l !== '' ? l : col.label; }

/**
 * Size and places of a schedule table on paper from scheduleRows() output `S`:
 * { S, st, cols: [{ key, label, x0, w, align }], w, h, titleH, headH, rowH, pad, name, ... }.
 */
export function scheduleTableLayout(view                            , S              ) {
  const st = tableStyleOf(view);
  const pad = Number(st.pad) >= 0 ? Number(st.pad) : 1.5;
  const hs = Math.max(0.8, Number(st.header.size) || 2.2), bs = Math.max(0.8, Number(st.body.size) || 2.2), tsz = Math.max(0.8, Number(st.title.size) || 2.64);
  const charW = (size        , bold         ) => size * (bold ? 0.62 : 0.58);
  const cols = S.columns.map((c, i) => {
    const label = columnLabel(st, c);
    let n = 0;
    for (const r of S.rows) if (r.type !== 'group') n = Math.max(n, (r.cells[i]?.text || '').length);
    if (S.totals) n = Math.max(n, (S.totals.cells[i]?.text || (i === 0 ? S.totals.label : '') || '').length);
    const auto = Math.max(12, label.length * charW(hs, st.header.bold) + pad * 2, n * charW(bs, true) + pad * 2);
    const own = Number(st.columns[c.key]?.width);
    return { key: c.key, kind: c.kind, label, w: own > 0 ? own : auto, align: columnAlign(st, c) };
  })                  ; // (x0 is set just below)
  let x = 0;
  for (const c of cols) { c.x0 = x; x += c.w; }
  const w = Math.max(60, x);
  if (cols.length && x < w) cols[cols.length - 1].w += w - x; // a narrow table still spans the title
  const titleH = st.title.show === false ? 0 : Math.max(8, tsz * 3);
  const rowH = Math.max(Number(st.rowHeight) || 5.5, bs * 2.1);
  const headH = Math.max(Number(st.rowHeight) || 5.5, hs * 2.1);
  const nRows = S.rows.length + (S.totals ? 1 : 0);
  return { S, st, cols, w, h: titleH + headH + nRows * rowH, titleH, headH, rowH, pad, ts: bs, name: view?.name || 'Schedule' };
}
/** A schedule's table on paper (scheduleTableLayout). */
                                                                 

/** The table as display-list items on paper, inside frame `fr` ({ x0, x1, y0, y1 }, top at y1). */
export function scheduleTableItems(layout             , fr                                                    ) {
  const items           = [];
  const { S, st, cols, w, titleH, headH, rowH, pad } = layout;
  const x0 = fr.x0, x1 = fr.x0 + w, top = fr.y1;
  const line = (a          , b          , wt        ) => { if (wt && wt !== 'none') items.push({ id: null, cat: 'sheet', t: 'line', a, b, stroke: '#000', w: wt, z: 5, pick: 'none' }); };
  const fill = (xa        , ya        , xb        , yb        , color                    ) => { if (color) items.push({ id: null, cat: 'sheet', t: 'poly', pts: [[xa, ya], [xb, ya], [xb, yb], [xa, yb]], fill: color, z: 4, pick: 'none' }); };
  const text = (p          , s         , extra        ) => { if (s !== '' && s != null) items.push({ id: null, cat: 'sheet', t: 'text', p, text: String(s), align: 'left', base: 'middle', color: '#000', z: 6, pick: 'none', ...extra }); };
  const at = (c              , align        , yc        ) => [align === 'center' ? x0 + c.x0 + c.w / 2 : align === 'right' ? x0 + c.x0 + c.w - pad : x0 + c.x0 + pad, yc];
  const styleOf = (s           ) => ({ size: s.size, bold: !!s.bold, italic: !!s.italic });
  // title
  if (titleH > 0) {
    const ta = st.title.align || 'center';
    const tx = ta === 'left' ? x0 + pad : ta === 'right' ? x1 - pad : (x0 + x1) / 2;
    text([tx, top - titleH * 0.5], st.title.text || layout.name, { align: ta, ...styleOf(st.title) });
  }
  let y = top - titleH;
  const yTable = y;
  // heading row
  fill(x0, y, x1, y - headH, st.header.fill);
  cols.forEach((c) => {
    const al = st.header.align === 'column' ? c.align : st.header.align || 'left';
    text(at(c, al, y - headH / 2), c.label, { align: al, ...styleOf(st.header) });
  });
  y -= headH;
  line([x0, y], [x1, y], st.headerLine);
  // rows
  const rows             = [...S.rows, ...(S.totals ? [{ type: 'totals', cells: S.totals.cells, label: S.totals.label }] : [])];
  let band = 0;
  rows.forEach((r, ri) => {
    const yc = y - rowH / 2;
    if (r.type === 'item' && st.banding && band++ % 2 === 1) fill(x0, y, x1, y - rowH, st.bandFill || '#f2f2f2');
    if (r.type === 'group') text([x0 + pad, yc], r.label, { ...styleOf(st.body), bold: true });
    else {
      r.cells.forEach((cell, i) => {
        const c = cols[i];
        if (!c) return;
        const own              = st.columns[c.key] || {};
        const ov            = r.type === 'item' && r.id != null ? st.cells[cellKey(r.id, c.key)] || {} : {};
        if (ov.fill) fill(x0 + c.x0, y, x0 + c.x0 + c.w, y - rowH, ov.fill);
        const al = ov.align || c.align;
        const t = r.type === 'totals' && i === 0 && !cell.text ? r.label : r.type === 'subtotal' && i === 0 && !cell.text ? '' : cell.text;
        const bold = ov.bold ?? (r.type !== 'item' ? true : own.bold ?? st.body.bold);
        const italic = ov.italic ?? own.italic ?? st.body.italic;
        text(at(c, al, yc), t, { align: al, size: st.body.size, bold: !!bold, italic: !!italic, ...(ov.color ? { color: ov.color } : {}) });
      });
    }
    y -= rowH;
    const last = ri === rows.length - 1;
    if (!last) line([x0, y], [x1, y], r.type === 'subtotal' ? (st.headerLine !== 'none' ? st.headerLine : st.grid) : st.grid);
  });
  // outline and column lines
  line([x0, yTable], [x1, yTable], st.outline);
  line([x0, y], [x1, y], st.outline);
  cols.forEach((c, i) => { if (i > 0) line([x0 + c.x0, yTable], [x0 + c.x0, y], st.grid); });
  line([x0, yTable], [x0, y], st.outline);
  line([x1, yTable], [x1, y], st.outline);
  return items;
}

// ---------------------------------------------------------------- the schedule view (HTML)
const fontCSS = (s           , k = PX_PER_MM) => `font-size:${(s.size * k).toFixed(1)}px;font-weight:${s.bold ? 700 : 400};font-style:${s.italic ? 'italic' : 'normal'}`;
const border = (wt        , color = 'var(--sched-border, #999)') => (Object.hasOwn(CSS_WEIGHT, wt) && CSS_WEIGHT[wt] ? `${CSS_WEIGHT[wt]}px solid ${wt === 'fine' ? 'var(--border-2, #ccc)' : color}` : '0');

/** CSS for the schedule view's table, title, headings and cells, from the view's Table Style. */
export function scheduleTableCSS(view         , S              ) {
  const st = tableStyleOf(view);
  const L = scheduleTableLayout(view, S);
  const colW = (i        ) => ((st.columns[S.columns[i]?.key]?.width ?? 0) > 0 ? `min-width:${(L.cols[i].w * PX_PER_MM).toFixed(0)}px;width:${(L.cols[i].w * PX_PER_MM).toFixed(0)}px;` : '');
  return {
    st,
    title: st.title.show === false ? null : st.title.text || view.name,
    titleStyle: `${fontCSS(st.title)};text-align:${align(st.title.align, 'center')}`,
    table: `border:${border(st.outline, 'var(--ink, #000)')};font-size:${(st.body.size * PX_PER_MM).toFixed(1)}px`,
    th: (i        ) => {
      const al = align(st.header.align === 'column' ? L.cols[i]?.align : st.header.align, 'left');
      const fill = cssColor(st.header.fill);
      return `${fontCSS(st.header)};text-align:${al};${fill ? `background:${fill};color:#000;` : ''}border-bottom:${border(st.headerLine, 'var(--ink, #000)')};border-left:${border(st.grid)};border-right:${border(st.grid)};${colW(i)}`;
    },
    headLabel: (i        ) => L.cols[i]?.label ?? S.columns[i]?.label,
    // noFill: a selected row keeps the selection colour
    td: (r                               , _ri        , ci        , band        , noFill = false) => {
      const c = L.cols[ci];
      if (!c) return '';
      const own              = st.columns[c.key] || {};
      const ov            = r.type === 'item' && r.id != null ? st.cells[cellKey(r.id, c.key)] || {} : {};
      const bold = ov.bold ?? (r.type !== 'item' ? true : own.bold ?? st.body.bold);
      const italic = ov.italic ?? own.italic ?? st.body.italic;
      const bg = cssColor(noFill ? '' : ov.fill || (r.type === 'item' && st.banding && band % 2 === 1 ? st.bandFill : ''));
      const color = cssColor(ov.color);
      return `text-align:${align(ov.align || c.align, 'left')};font-weight:${bold ? 700 : 400};font-style:${italic ? 'italic' : 'normal'};${bg ? `background:${bg};color:#000;` : ''}${color ? `color:${color};` : ''}border:${border(st.grid)};${colW(ci)}`;
    },
  };
}
