// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Dimensions, spot heights, Slope Indicators and Coordinate Labels: their classes, properties,
// drawing and tools. Locked lengths and equal spacing come from a plugin that fills in ./constraints.js.
import { drawDimension, dimensionReads, drawSpot, drawSlopeIndicator, drawCoordLabel } from './draw.js';
import { DIM_INSTANCE, SPOT_INSTANCE, SLOPE_INSTANCE, COORD_INSTANCE } from './params.js';
import { dimGrips, dimViewGrips } from './grips.js';
import { SlopeTool, CoordTool } from './slopeCoord.js';
import { DimTool, SpotTool } from './tools.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { shell } from '../../src/plugin/ui.js';
import type { Plugin } from '../../src/plugin-api/index.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    dir?: number[];
    /** Its segments shown equal (EQ). */
    eq?: boolean;
    len?: number;
    mode?: string;
    prefix?: string;
  }
}

export default {
  id: 'annotate-dimensions',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.categories.register('dim', { order: 610, label: 'Dimensions', one: 'Dimension', group: 'annotation', viewSpecific: true, grips: dimGrips, viewGrips: dimViewGrips, icon: 'dimaligned', pickPriority: 0, groupable: false, partShared: true, undimmed: true });
    api.categories.register('spot', { order: 660, label: 'Spot Heights', one: 'Spot Height', group: 'annotation', viewSpecific: true, icon: 'spot', pickPriority: 0, groupable: false, partShared: true, undimmed: true });
    api.categories.register('slope', { order: 710, label: 'Slope Indicators', one: 'Slope Indicator', group: 'annotation', viewSpecific: true, icon: 'slope', partShared: true });
    api.categories.register('coord', { order: 720, label: 'Coordinate Labels', one: 'Coordinate Label', group: 'annotation', viewSpecific: true, icon: 'coord', partShared: true });
    api.params.register('dim', { instance: DIM_INSTANCE });
    api.params.register('spot', { instance: SPOT_INSTANCE });
    api.params.register('slope', { instance: SLOPE_INSTANCE });
    api.params.register('coord', { instance: COORD_INSTANCE });
    api.annotations.register('dim', drawDimension, { reads: dimensionReads });
    api.annotations.register('spot', drawSpot);
    api.annotations.register('slope', drawSlopeIndicator);
    api.annotations.register('coord', drawCoordLabel);
    api.commands.register('dim', { label: 'Dimension', icon: 'dimaligned', keys: ['DI'], path: 'Document > Dimensions', creates: 'dim', run: () => shell().setTool(new DimTool()) });
    api.commands.register('spot', { label: 'Spot Height', icon: 'spot', keys: ['EL'], path: 'Document > Dimensions', run: () => shell().setTool(new SpotTool()) });
    api.commands.register('spotSlope', { label: 'Slope Indicator', icon: 'slope', keys: ['SP'], path: 'Document > Dimensions', run: () => shell().setTool(new SlopeTool()) });
    api.commands.register('spotCoord', { label: 'Coordinate Label', icon: 'coord', keys: ['CD'], path: 'Document > Dimensions', run: () => shell().setTool(new CoordTool()) });
  },
} satisfies Plugin;
