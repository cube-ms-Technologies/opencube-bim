// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Schedules as CSV: Export Schedule (CSV) in File > Export, and the Export CSV button of a schedule.
import { exportSchedule, exportOpenSchedule, EXPORT_CSV } from './csv.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';

export default {
  id: 'schedules-export',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['schedules'],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.actions.register('schedules.exportCSV', EXPORT_CSV);
    api.commands.register('exportSchedule', { label: 'Export Schedule (CSV)', icon: 'schedule', path: 'File > Export', typed: false, exports: 'CSV', run: (id?: string) => exportSchedule(id) });
    api.fileMenu.add({ order: 140, label: 'Schedule to CSV', command: 'exportSchedule' });
    api.schedules.action({ id: 'csv', label: 'Export CSV', order: 30, run: exportOpenSchedule });
  },
} satisfies Plugin;
