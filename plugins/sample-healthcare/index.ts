// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The sample clinic and the sample hospital: projects to start from that are dense with building services, one
// quick to open and one large. Neither is kept as a file: buildings.ts makes them, and is loaded only when one
// is opened.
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
    // (the pictures are of each one's 3D view of its services)
    const opened = (what: string) => `${what} opened, in its 3D view of the services. The Project Explorer lists its plans, sections and schedules.`;
    api.starters.register('clinic', {
      label: 'Clinic', about: 'Two storeys, dense with building services', tag: 'Good first look', elements: 3586,
      picture: new URL('./clinic.png', import.meta.url).href, order: 20,
      build: async (identity) => (await import('./buildings.js')).buildClinic(identity), opened: opened('Sample clinic'),
    });
    api.starters.register('hospital', {
      label: 'Hospital', about: 'Seven levels, with a full plant basement', elements: 17209,
      picture: new URL('./hospital.png', import.meta.url).href, order: 30,
      build: async (identity) => (await import('./buildings.js')).buildHospital(identity), opened: opened('Sample hospital'),
    });
  },
} satisfies Plugin;
