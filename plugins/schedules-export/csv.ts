// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A schedule as CSV: its columns, its rows with their groups, its totals.
import { app, actions } from '../../src/plugin.js';
import { saveFile } from '../../src/plugin/io.js';
import { scheduleRows } from '../schedules/scheduleView.js';
import { shell } from '../../src/plugin/ui.js';
import type { ActionDef, Doc, Regen } from '../../src/plugin-api/declared.js';
import type { ViewRec } from '../../src/plugin/model.js';

// A text that starts as a formula would (=, +, -, @, a tab or a return) is written with a ' before it, so a
// spreadsheet shows it rather than runs it; numbers are written as they are.
function csvCell(s: unknown, number = false) {
  const t = String(s ?? '');
  const shown = !number && /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  return /[",\n\r]/.test(shown) ? `"${shown.replace(/"/g, '""')}"` : shown;
}
const numeric = (c: { raw: unknown }) => typeof c.raw === 'number';

// The file: the CSV text after the UTF-8 mark, which spreadsheets need to read m² and other letters as they are.
const csvFile = (csv: string) => `﻿${csv}`;

export function scheduleCSV(doc: Doc, regen: Regen, view: ViewRec) {
  const S = scheduleRows(doc, regen, view);
  const lines = [S.columns.map((c) => csvCell(c.label)).join(',')];
  for (const r of S.rows) {
    if (r.type === 'group') lines.push([csvCell(r.label), ...S.columns.slice(1).map(() => '')].join(','));
    else lines.push(r.cells.map((c) => csvCell(c.text, numeric(c))).join(','));
  }
  if (S.totals) {
    const { cells, label } = S.totals;
    lines.push(cells.map((c, i) => (i === 0 && !c.text ? csvCell(label) : csvCell(c.text, numeric(c)))).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

const safe = (s: unknown) => String(s || 'Project').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Project';

/** Export Schedule (CSV): the schedule that is open, or the one picked (File > Export). */
export async function exportSchedule(id?: string) {
  const v = app.doc.view(id || shell().activeView?.id);
  if (v?.kind !== 'schedule') { shell().toast('Open or pick a schedule first.', 'warn'); return; }
  const { csv } = await actions.run('schedules.exportCSV', { schedule: v.id });
  saveFile(`${safe(v.name)}.csv`, csvFile(csv), 'text/csv;charset=utf-8');
}

/** The Export CSV button over a schedule. */
export async function exportOpenSchedule(v: ViewRec | undefined) {
  if (!v) return;
  const { csv } = await actions.run('schedules.exportCSV', { schedule: v.id });
  saveFile(`${safe(v.name || 'Schedule')}.csv`, csvFile(csv), 'text/csv;charset=utf-8');
}

/** The action (src/kernel/actions.js): a schedule as CSV. */
export const EXPORT_CSV: ActionDef<{ schedule: string }, { name: string; csv: string }> = {
  title: 'Export Schedule as CSV',
  description: 'A schedule\'s rows as CSV text, as the schedule shows them (its columns, sorting, grouping and totals), with a name for the file.',
  input: { type: 'object', additionalProperties: false, required: ['schedule'], properties: { schedule: { type: 'string' } } },
  example: ({ doc }) => ({ schedule: [...doc.c.views.values()].find((v) => v.kind === 'schedule')?.id || '' }),
  run: ({ schedule }, { doc, regen }) => {
    const v = doc.view(schedule);
    if (v?.kind !== 'schedule') throw new Error(`There is no schedule '${schedule}'.`);
    return { name: `${safe(v.name)}.csv`, csv: scheduleCSV(doc, regen, v) };
  },
};
