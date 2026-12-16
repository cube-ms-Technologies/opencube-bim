// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The IFC export: the IFC4 Reference View writer, the Export IFC command and its File menu entry, and
// the IFC project file (./project.js) Save writes where the edition's "projectFile" setting is "ifc".
// What each class writes is its own pass (ifc.export.register in src/kernel/api.js), registered by
// the class's plugin whether or not this one is loaded.
import { exportIFCFile } from './ui.js';
import { EXPORT_IFC } from './actions.js';
import { exportIFC } from './ifc.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';

export default {
  id: 'io-ifc-export',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    api.actions.register('io.exportIFC', EXPORT_IFC);
    api.commands.register('exportIFC', { label: 'Export IFC', icon: 'ifc', path: 'File > Export', run: () => exportIFCFile() });
    api.fileMenu.add({ order: 100, label: 'IFC (IFC4 Reference View)', command: 'exportIFC' });
    api.files.projectFormat('ifc', {
      ext: '.ifc', label: 'IFC project', mime: 'application/x-step',
      write: (doc, regen, project) => exportIFC(doc, regen, { project, ports: true }),
    });
  },
} satisfies Plugin;
