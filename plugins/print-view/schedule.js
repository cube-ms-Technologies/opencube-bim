// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A schedule printed as a table, with its Table Style, through the browser's print dialog: what
// Print does with a schedule (views.output), registered while the schedules plugin is loaded.
import { app } from '../../src/plugin.js';
import { scheduleRows } from '../schedules/scheduleView.js';
import { scheduleTableCSS } from '../schedules/scheduleTable.js';
import { printHTML } from './print.js';
import { esc } from '../../src/plugin/ui.js';
                                                         
                                                                   

export function printSchedule(v         ) {
  const S = scheduleRows(app.doc, app.regen, v);
  const num = (c                ) => ['len', 'area', 'vol', 'count'].includes(c.kind);
  const st = scheduleTableCSS(v, S); // the schedule's Table Style
  let band = 0;
  const head = S.columns.map((_c, i) => `<th style="${esc(st.th(i))}">${esc(st.headLabel(i))}</th>`).join('');
  const rows = S.rows.map((r, ri) => {
    if (r.type === 'group') return `<tr class="g"><td colspan="${S.columns.length}">${esc(r.label)}</td></tr>`;
    const b = r.type === 'item' ? band++ : 0;
    return `<tr class="${r.type === 'subtotal' ? 't' : ''}">${r.cells.map((c, i) => `<td class="${num(S.columns[i]) ? 'n' : ''}" style="${esc(st.td(r, ri, i, b))}">${esc(c.text)}</td>`).join('')}</tr>`;
  }).join('');
  const totals = S.totals;
  const tot = totals ? `<tr class="t">${totals.cells.map((c, i) => `<td class="${num(S.columns[i]) ? 'n' : ''}" style="${esc(st.td({ type: 'totals' }, -1, i, 0))}">${esc(i === 0 && !c.text ? totals.label : c.text)}</td>`).join('')}</tr>` : '';
  const info = app.doc.info || {};
  const css = `@page{size:A3 landscape;margin:12mm}body{font:10pt Arial,Helvetica,sans-serif;color:#000}
    h1{font-size:13pt;text-align:center;margin:0 0 2mm}p{text-align:center;margin:0 0 5mm;color:#555;font-size:9pt}
    table{border-collapse:collapse;margin:0 auto}th,td{border:0.25mm solid #777;padding:1mm 2.5mm;white-space:nowrap}
    th{background:#eee}td.n{text-align:right}tr.g td{font-weight:bold;background:#f6f6f6}tr.t td{font-weight:bold;border-top:0.5mm solid #000}`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(v.name)}</title><style>${css}</style></head><body>
    ${st.title != null ? `<h1 style="${esc(st.titleStyle)}">${esc(st.title)}</h1>` : ''}<p>${esc(info.name || '')}${info.number ? ` — ${esc(info.number)}` : ''}</p>
    <table style="${esc(st.table)}"><thead><tr>${head}</tr></thead><tbody>${rows}${tot}</tbody></table></body></html>`;
  return printHTML(html);
}
