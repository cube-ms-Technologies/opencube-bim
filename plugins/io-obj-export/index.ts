// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Export OBJ: the model as an OBJ file with its materials.
import { lazy } from '../../src/plugin.js';
import { EXPORT_OBJ } from './actions.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';

const ui = () => import('./ui.js');

export default {
  id: 'io-obj-export',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    api.actions.register('io.exportOBJ', EXPORT_OBJ);
    api.commands.register('exportOBJ', { label: 'Export OBJ', icon: 'export', path: 'Concept > Convert', run: lazy(ui, 'exportOBJCmd') });
  },
} satisfies Plugin;
