// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A plugin in an overlay (tests/fixtures/overlay): it imports this repository's modules by the paths
// it would in one folder, and a file next to it by its own address.
import { lazy } from '../../src/kernel/commands.js';
import { EXPORT_OBJ } from '../io-obj-export/actions.js';

export const DATA = new URL('./data.json', import.meta.url);
export { lazy, EXPORT_OBJ }; // (for the test: the very modules this repository's code has)

export default {
  id: 'overlay-demo',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['io-obj-export'],
  optional: [],
  activate(api) {
    api.commands.register('overlayDemo', { label: 'Overlay demo', icon: 'export', path: 'Concept > Convert', run: () => {} });
  },
};
