// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Printing a view: Print (through the browser's print dialog, where Save as PDF works) and Export
// PDF (a page of lines and text, not pixels) of the view that is open; a schedule prints as a table.
import { lazy } from '../../src/plugin.js';
import { viewKinds } from '../../src/plugin/views.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';

/** The File menu's PDF entry: 'PDF (Current Sheet or View)' where a plugin brings a kind of view that views are placed on. */
function pdfLabel(): string {
  const ex = viewKinds.values().find((d) => d.holds && d.explorer)?.explorer;
  return ex ? `PDF (Current ${ex.one} or View)` : 'PDF (Current View)';
}

export default {
  id: 'print-view',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: ['schedules'],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.commands.register('print', { label: 'Print...', icon: 'print', path: 'File', exports: 'PDF (via print)', run: lazy(() => import('./print.js'), 'print') });
    api.commands.register('exportPDF', { label: 'Export PDF', icon: 'pdf', path: 'File > Export', run: async (id) => (await import('./ui.js')).exportPDF(typeof id === 'string' ? id : null) });
    api.fileMenu.add({ order: 120, label: pdfLabel, command: 'exportPDF' });
    api.fileMenu.add({ order: 150, label: 'Print...', key: 'Ctrl+P', command: 'print' });
    // a schedule prints as a table, with its Table Style
    if (api.has('schedules')) api.views.output('schedule', { print: async (view) => (await import('./schedule.js')).printSchedule(view) });
  },
} satisfies Plugin;
