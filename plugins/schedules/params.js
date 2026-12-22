// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The properties of a schedule, in the order Properties shows them (views.registerKind(kind, { params })):
// its name and whether the project opens on it, its fields and its Table Style (both open Schedule
// Settings), and the two settings of its rows.
                                                                

export const scheduleViewParams = (_view         , { name, opening }                                                   )                   => [
  name, opening,
  { key: 'fields', label: 'Fields', group: 'Other', kind: 'button', button: 'Edit...', action: 'cmd:scheduleProps' },
  { key: 'tableStyle', label: 'Table Style', group: 'Other', kind: 'button', button: 'Edit...', action: 'cmd:scheduleTableStyle' },
  { key: 'itemize', label: 'List Every Element', group: 'Other', kind: 'bool', get: (x) => x.itemize !== false, set: (val) => ({ itemize: val }) },
  { key: 'totals', label: 'Grand Totals', group: 'Other', kind: 'bool', get: (x) => !!x.totals, set: (val) => ({ totals: val }) },
];
