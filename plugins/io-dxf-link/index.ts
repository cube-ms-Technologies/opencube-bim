// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Link DXF: a DXF drawing under the plans of a storey (or of one view), to trace and to snap to.
import { lazy } from '../../src/plugin.js';
import { ro, angleP } from '../../src/plugin/model.js';
import { planCadLinks } from './plan.js';
import type { CadLink } from './plan.js';
import { LINK_DXF } from './actions.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import type { Param } from '../../src/plugin/model.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';

// A linked drawing: where it sits, how big, in what colour.
const offsetOf = (e: unknown, i: 0 | 1): number => (e as CadLink).offset?.[i] || 0;
const INSTANCE: Param[] = [
  ro('name', 'Name', 'Identification', (e) => e.name),
  { key: 'scale', label: 'Scale Factor', group: 'Other', kind: 'num', get: (e) => e.scale || 1, set: (v) => ({ scale: v }) },
  angleP('rot', 'Rotation', 'Other'),
  { key: 'ox', label: 'Offset X', group: 'Other', kind: 'len', get: (e) => offsetOf(e, 0), set: (v, e) => ({ offset: [v, offsetOf(e, 1)] }) },
  { key: 'oy', label: 'Offset Y', group: 'Other', kind: 'len', get: (e) => offsetOf(e, 1), set: (v, e) => ({ offset: [offsetOf(e, 0), v] }) },
  { key: 'color', label: 'Line Color', group: 'Graphics', kind: 'text', get: (e) => e.color || '#7d8a99', set: (v) => ({ color: v }) },
];

export default {
  id: 'io-dxf-link',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    // a linked drawing: under what is drawn over it, out of groups, held by the Linked models switch, its lines picked by
    // the tools that pick a line, and shared by the parts of its plan
    api.categories.register('cadLink', { order: 760, label: 'Imported CAD', one: 'CAD Link', group: 'imported', viewSpecific: true, icon: 'linkcad', pickPriority: 8, groupable: false, selectSwitch: 'selLinks', pickLines: true, partShared: true });
    api.params.register('cadLink', { instance: INSTANCE });
    api.planDisplay.register('cadLink', { order: 10, draw: planCadLinks }); // under everything
    // it moves by its offset and turns by its rotation; a mirror turns it over (mirrored, plan.js)
    api.ops.transform('cadLink', (e, fn, opts) => ({
      offset: fn((e as CadLink).offset || [0, 0]),
      ...(opts.rot ? { rot: (e.rot || 0) + opts.rot } : {}),
      ...(opts.mirror != null ? { rot: 2 * opts.mirror - (e.rot || 0), mirrored: !e.mirrored || undefined } : {}),
    }));

    api.actions.register('io.linkDXF', LINK_DXF);
    api.commands.register('linkCAD', { label: 'Link DXF', icon: 'linkcad', path: 'Link & Import > Links', run: lazy(() => import('./ui.js'), 'linkDXF') });
    api.fileMenu.add({ order: 190, label: 'Link DXF...', command: 'linkCAD' });
  },
} satisfies Plugin;
