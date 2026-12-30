// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Stairs: flights and landings between storeys, drawn run by run.
import { fmtLen } from '../../src/core/units.js';
import { STAIR_INSTANCE, stairTypeParams } from './params.js';
import { STAIR_TYPES } from './catalog.js';
import { stairFoot, stairGeo, stairParts, stairRailPath } from './geom.js';
import { readStairs } from './ifcRead.js';
import { planStairs } from './plan.js';
import { ifcStairs } from './ifc.js';
import { StairTool } from './tool.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { raiseBaseTop } from '../../src/plugin/model.js';
import { shell } from '../../src/plugin/ui.js';
import type { Plugin } from '../../src/plugin-api/index.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface TypeFields {
    tread?: number;
    maxRiser?: number;
    waist?: number;
    landingThk?: number;
    nosing?: number;
    treadMat?: string;
  }
}

export default {
  id: 'arch-stairs',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: ['arch-railings'],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    api.categories.register('stair', {
      order: 130, typed: 80, label: 'Stairs', one: 'Stair', group: 'model', ifc: 'IfcStair', ifcType: ['IFCSTAIRTYPE', 'NOTDEFINED'], icon: 'stair', pickPriority: 3,
      // the figures over a stair's properties, and what Review Warnings says of one
      metrics: (_el, g) => [['Risers', String(g.actualRisers)], ['Riser', fmtLen(g.R)], ['Going', fmtLen(g.tread)]],
      warnings: (_el, g) => (g && g.actualRisers < g.N ? [`Stair: ${g.N - g.actualRisers} risers are missing to reach the top storey.`] : []),
    });
    api.params.register('stair', { instance: STAIR_INSTANCE, type: stairTypeParams });
    api.ops.raise('stair', raiseBaseTop); // (it rises by its base offset, and its top offset where its top is tied to a storey)
    api.catalog.register({ order: 120, types: STAIR_TYPES, defaults: { stair: 'st-rcc' } });
    api.schedules.register('stair', { available: ['mark', 'type', 'family', 'baseLevel', 'topLevel', 'comments', 'count'] });
    api.regen.register('stair', { geometry: stairGeo });
    // what a railing follows up the stair, and what its balusters stand on
    api.regen.path('stair', (_regen, g, { side }) => stairRailPath(g, side), { foot: (_regen, g, p) => stairFoot(g, p) });
    api.solids.register('stair', (_el, g) => stairParts(g), { cut: true, meshPick: true });
    api.planDisplay.register('stairs', { order: 110, ...planStairs });
    api.ifc.export.register('stairs', { order: 60, run: ifcStairs });
    api.ifc.import.register('stairs', { order: 65, run: readStairs }); // (after the slabs, which leave a stair's landings to it)
    api.commands.register('stair', { label: 'Stair', icon: 'stair', keys: ['ST'], path: 'Architecture > Stairs & Ramps', creates: 'stair', run: () => shell().setTool(new StairTool()) });
  },
} satisfies Plugin;
