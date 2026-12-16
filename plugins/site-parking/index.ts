// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Parking bays: four corners on a storey, drawn as painted lines with the bay's number (bay.ts).
// The class itself, Parking, is the core's (src/model/categories.ts), as the other classes a
// library object can be in are; this plugin says how a bay is made, drawn, moved and written to IFC.
// It imports from the plugin API only (docs/PLUGIN-API.md).
import { raiseField } from '../../src/plugin/model.js';
import { bayGeometry, bayParts, bayPlan, cornersOf, ifcBays } from './bay.js';
import type { Vec2 } from '../../src/core/geom.js';
import type { Plugin } from '../../src/plugin-api/index.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    /** A parking bay's corners: A and B on the aisle, C and D at the back. */
    corners?: Vec2[];
  }
}

export default {
  id: 'site-parking',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    // geometry, 3D (picked by its mesh, not cut by sections), plans and IFC (bay.ts)
    api.regen.register('parking', { geometry: bayGeometry });
    api.solids.register('parking', bayParts, { meshPick: true });
    api.planDisplay.register('parking', bayPlan);
    api.ifc.export.register('parking', { order: 101, run: ifcBays });

    // a bay moves, turns and mirrors corner by corner, and rises by its offset
    api.ops.transform('parking', (el, map) => {
      const c = cornersOf(el);
      return c ? { corners: c.map((p) => map(p)) } : {};
    });
    api.ops.raise('parking', raiseField('offset'));
  },
} satisfies Plugin;
