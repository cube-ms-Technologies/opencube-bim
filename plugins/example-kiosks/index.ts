// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An example plugin for plugin authors: kiosks, a class of element with everything an element of a
// plugin usually has. It is in no edition, so the app does not load it; README.md says how to try
// it, and its test (tests/kiosks.mjs) starts it, uses each thing it brings and unloads it.
//
//   kiosk.ts     its geometry, 3D parts, plan drawing and IFC entity, worked out from the record
//   catalog.ts   the material and type a project needs before it can have kiosks
//   tool.ts      Place Kiosk, the tool its command starts
//   actions.ts   kiosks.add and kiosks.count, which run without the interface
//
// It imports from the plugin API only (src/plugin.ts, src/plugin/, the helpers of src/core/ that hold
// no state, and the types of src/plugin-api/: docs/PLUGIN-API.md), so it keeps working as the rest
// of the core changes.
import { app } from '../../src/plugin.js';
import { angleP, lenP, raiseField, tLen, TYPE_IDENT } from '../../src/plugin/model.js';
import { KIOSK_ACTIONS } from './actions.js';
import { KIOSK_DEFAULTS, KIOSK_MATERIALS, KIOSK_TYPES } from './catalog.js';
import { kioskGeometry, kioskIfc, kioskParts, kioskPlan, SIDE } from './kiosk.js';
import { KioskTool } from './tool.js';
import type { Plugin, declared } from '../../src/plugin-api/index.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface TypeFields {
    roofed?: boolean;
  }
}

type ElementRecord = declared.ElementRecord;
const text = (key: string, label: string) => ({ key, label, group: 'Identification', kind: 'text', get: (e: ElementRecord) => e[key] ?? '', set: (v: unknown) => ({ [key]: v }) });

export default {
  id: 'example-kiosks',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: ['schedules'],
  activate(api) {
    // the class: where Graphic Settings lists it, that its elements have types, how the core moves
    // them (by their point p, turned by rot) and that they rise by their offset
    api.categories.register('kiosk', { label: 'Kiosks', one: 'Kiosk', group: 'model', ifc: 'IfcBuildingElementProxy', typed: true, icon: 'furniture', moves: 'point' });
    api.ops.raise('kiosk', raiseField('offset'));

    // its Properties, its Type Settings and the column its schedules can have
    api.params.register('kiosk', {
      instance: [
        { key: 'levelId', label: 'Storey', group: 'Placement', kind: 'level', get: (e: ElementRecord) => e.levelId ?? null, set: (v: unknown) => (v ? { levelId: v } : null) },
        lenP('offset', 'Offset', 'Placement'),
        angleP('rot', 'Rotation', 'Placement'),
        { key: 'side', label: 'Side', group: 'Dimensions', kind: 'len', get: (e: ElementRecord) => e.side ?? SIDE, set: (v: unknown) => (Number.isFinite(Number(v)) && Number(v) >= 500 ? { side: Number(v) } : null) },
        text('mark', 'Mark'),
        text('comments', 'Comments'),
      ],
      type: () => [
        tLen('h', 'Height', 'Dimensions', { min: 1 }),
        { key: 'roofed', label: 'Canopy', group: 'Construction', kind: 'bool', get: (t: declared.TypeRecord) => !!t.roofed, set: (v: unknown) => ({ roofed: !!v }) },
        ...TYPE_IDENT,
      ],
      fields: { kioskSide: { label: 'Side', kind: 'len', get: (e: ElementRecord) => e.side ?? SIDE } },
    });

    // what a new project starts with
    api.catalog.register({ materials: KIOSK_MATERIALS, types: KIOSK_TYPES, defaults: KIOSK_DEFAULTS });

    // geometry, 3D, plans and IFC (kiosk.ts)
    api.regen.register('kiosk', { geometry: kioskGeometry });
    api.solids.register('kiosk', kioskParts, { cut: true, meshPick: true });
    api.planDisplay.register('kiosk', kioskPlan);
    api.ifc.export.element('kiosk', kioskIfc);

    // a schedule of kiosks, where schedules are loaded (an optional plugin: ask, then rely on it)
    if (api.has('schedules')) api.schedules.register('kiosk', { fields: ['mark', 'type', 'level', 'kioskSide', 'count'], available: ['mark', 'type', 'level', 'kioskSide', 'comments', 'count'] });

    // the tool, the command that starts it, and its button on the Architecture tab
    api.tools.register('kiosk', { create: () => new KioskTool(), creates: 'kiosk' });
    api.commands.register('kiosk', { label: 'Kiosk', icon: 'furniture', keys: ['KI'], creates: 'kiosk', run: () => app.ui?.startTool('kiosk') });
    api.ribbon.addPanel('architecture', ['Kiosks', ['kiosk']]);

    // what scripts, tests and other plugins can do with kiosks (actions.ts)
    for (const [id, def] of Object.entries(KIOSK_ACTIONS)) api.actions.register(id, def);
  },
} satisfies Plugin;
