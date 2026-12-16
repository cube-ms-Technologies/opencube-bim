// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// System assignment: the system types (Supply Air, Domestic Cold Water, ...) with their colours and
// materials, which system a run belongs to, and what systems are called.
import { tMat, tText } from '../../src/plugin/model.js';
import { mepContent } from '../mep-core/catalog.js';
import { systemAssigner } from '../mep-core/network.js';
import { SYSTEM_TYPES, SYSTEM_MATERIALS, SYSTEM_KIND } from './catalog.js';
import { assigner } from './assign.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';
import type { TypeRecord } from '../../src/plugin-api/declared.js';
import type { Param } from '../../src/plugin/model.js';

// A system type's Type Settings.
const systemTypeSettings = (): Param<TypeRecord>[] => [
  tText('abbr', 'Abbreviation', 'Identification'),
  { key: 'color', label: 'Line Color', group: 'Graphics', kind: 'text', get: (tt) => tt.color || '#000000', set: (v) => ({ color: v }) },
  tMat('mat', 'Material'),
  { key: 'cls', label: 'System Classification', group: 'Mechanical', kind: 'ro', readonly: true, get: (tt) => tt.cls },
];

export default {
  id: 'mep-system-assignment',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['mep-core'],
  optional: [],
  activate(api: PluginApi) {
    for (const kind of Object.values(SYSTEM_KIND)) api.params.register(kind, { type: systemTypeSettings });
    api.onDeactivate(mepContent.add({ types: SYSTEM_TYPES, materials: SYSTEM_MATERIALS }));
    api.onDeactivate(systemAssigner.use(assigner));
  },
} satisfies Plugin;
