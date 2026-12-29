// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The sample clinic and the sample hospital: projects to start from that are dense with building services, one
// quick to open and one large. Neither is kept as a file: buildings.ts makes them, and is loaded only when one
// is opened.
import { app } from '../../src/plugin.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';

export default {
  id: 'sample-healthcare',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['sample-project', 'arch-curtain-walls', 'mep-core', 'mep-system-assignment', 'mep-hvac', 'mep-plumbing', 'mep-electrical'],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    const opened = (what: string) => `${what} opened, in its 3D view of the services. The Project Explorer lists its plans, sections and schedules.`;
    api.starters.register('clinic', {
      label: 'Sample clinic', about: 'Two storeys, dense with building services', order: 10,
      build: async (identity) => (await import('./buildings.js')).buildClinic(identity), opened: opened('Sample clinic'),
    });
    api.starters.register('hospital', {
      label: 'Sample hospital', about: 'Seven levels: a large project, slower to open', order: 11,
      build: async (identity) => (await import('./buildings.js')).buildHospital(identity), opened: opened('Sample hospital'),
    });
    for (const [id, name, order] of [['clinic', 'Clinic', 48], ['hospital', 'Hospital', 49]] as const) {
      api.commands.register(`open${name}`, { label: `Open Sample ${name}`, icon: 'open', path: 'File', run: () => app.files.openStarter(id) });
      api.fileMenu.add({ order, label: `Open Sample ${name}`, command: `open${name}` });
    }
  },
} satisfies Plugin;
