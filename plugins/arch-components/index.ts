// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Placed objects: furniture, fittings and anything else made as an object, placed at a point on a
// storey or a working plane. A few simple shapes are built in; the rest come from object definitions.
import { OBJECT_INSTANCE, objectTypeParams } from './params.js';
import { OBJECT_TYPES } from './catalog.js';
import { furnitureGeo, furnitureParts } from './geom.js';
import { planFurniture } from './plan.js';
import { ifcFurniture } from './ifc.js';
import { FurnitureTool } from './tool.js';
import { raiseField, turnOver } from '../../src/model/ops.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { shell } from '../../src/plugin/ui.js';
import type { Plugin } from '../../src/plugin-api/index.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface TypeFields {
    mirror?: boolean;
  }
}

export default {
  id: 'arch-components',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.categories.register('furniture', { tag: (_el, g, { type }) => ({ anchor: g?.p, lines: [type?.name || ''], shape: 'none' }), order: 210, typed: 150, label: 'Furniture', one: 'Furniture', group: 'model', ifc: 'IfcFurniture', ifcType: ['IFCFURNITURETYPE', 'NOTDEFINED'], icon: 'furniture', pickPriority: 2, moves: 'point' });
    api.ops.raise('furniture', raiseField('offset')); // (it stands at a point, and rises by its offset)
    api.ops.transform('furniture', turnOver); // (mirrored: turned over left to right, geom.js)
    api.params.register('furniture', { instance: OBJECT_INSTANCE, type: objectTypeParams });
    api.catalog.register({ order: 150, types: OBJECT_TYPES, defaults: { furniture: 'fu-table' } });
    api.schedules.register('furniture', { available: ['mark', 'type', 'family', 'level', 'comments', 'count'] });
    api.regen.register('furniture', { geometry: furnitureGeo });
    api.solids.register('furniture', (_el, g) => furnitureParts(g), { cut: true, meshPick: true });
    api.planDisplay.register('furniture', { order: 120, ...planFurniture });
    api.ifc.export.element('furniture', ifcFurniture);
    api.commands.register('component', { label: 'Place Object', icon: 'furniture', keys: ['CM'], path: 'Architecture > Objects', creates: 'furniture', run: () => shell().setTool(new FurnitureTool()) });
  },
} satisfies Plugin;
