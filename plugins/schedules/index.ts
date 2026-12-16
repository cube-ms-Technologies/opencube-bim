// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Schedules: tables of a class's elements (or of rows a plugin
// brings) as a kind of view. Rows come from the columns the classes register (params and
// schedules.register in src/kernel/api.js); editing a cell changes the model.
import { ScheduleView } from './scheduleView.js';
import { scheduleViewParams } from './params.js';
import { SCHEDULE_PAPER } from './paper.js';
import { newSchedule, scheduleSettings, tableStyle } from './ui.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { NEW_SCHEDULE, SET_SCHEDULE_SETTINGS, FORMAT_CELL } from './actions.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';
import type { SavedTableStyle } from './scheduleTable.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ViewFields {
    tableStyle?: SavedTableStyle;
  }
}

export default {
  id: 'schedules',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.views.registerKind('schedule', { controller: (id) => new ScheduleView(id), params: scheduleViewParams, paper: SCHEDULE_PAPER });
    api.actions.register('schedules.new', NEW_SCHEDULE);
    api.actions.register('schedules.setSettings', SET_SCHEDULE_SETTINGS);
    api.actions.register('schedules.formatCell', FORMAT_CELL);
    api.commands.register('schedule', { label: 'Schedule', icon: 'schedule', path: 'Views > New Views', run: newSchedule });
    api.commands.register('scheduleProps', { label: 'Schedule Settings', icon: 'schedule', run: scheduleSettings });
    api.commands.register('scheduleTableStyle', { label: 'Table Style', icon: 'tablestyle', path: 'Issue > Schedules', run: tableStyle });
  },
} satisfies Plugin;
