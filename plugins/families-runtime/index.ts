// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The objects' runtime: what turns an object definition (doc.c.families) into geometry and
// properties, plus Custom Objects (inplace.js). Classes whose types can be made from objects ask
// Regen.familyOf and need no more; the Object Editor and its tools require this plugin.
import { familyGeometry, familyTypeParams, familyInstanceParams } from './eval.js';
import { raiseField, turnOver } from '../../src/model/ops.js';
import { inPlaceGeo, dropInPlaceFamily, copyInPlaceFamily, clipFamily, INPLACE_INSTANCE, INPLACE_CATS, familyField, familyFieldKeys, planInPlaceObjects, ifcInPlace } from './inplace.js';
import { sampleGarden } from './sample.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { Values } from './build.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    /** An object's own values of its parameters. */
    values?: Values;
  }
  interface TypeFields {
    /** A type's values of its object's parameters. */
    values?: Values;
    frameW?: number;
    frameD?: number;
    leafThk?: number;
    glassMat?: string;
  }
}

export default {
  id: 'families-runtime',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    // geometry and properties from object definitions: Regen.familyOf, Type Settings, Properties and schedules ask it
    api.objects.runtime({ geometry: familyGeometry, typeParams: familyTypeParams, instanceParams: familyInstanceParams, field: familyField, fieldKeys: familyFieldKeys, classes: () => INPLACE_CATS });
    // Custom Object elements: each shows as its own `category` (catOf in src/model/categories.js)
    // (placed at a point, they rise by their offset; their volume is their object's)
    api.categories.register('inplace', { order: 320, label: 'Custom Objects', one: 'Custom Object', group: 'inplace', icon: 'inplace', moves: 'point', faceHost: true, volume: (_el, g) => g.volume || 0 });
    api.ops.raise('inplace', raiseField('offset'));
    api.ops.transform('inplace', turnOver); // (mirrored: its frame turned over, inplace.js)
    api.params.register('inplace', { instance: INPLACE_INSTANCE }); // (their object's properties are added by Properties)
    api.regen.register('inplace', { geometry: inPlaceGeo });
    api.solids.register('inplace', (_el, g) => g.parts, { in3d: true, cut: true }); // made and placed by regen; each part keeps its triangle owners
    api.planDisplay.register('inplace', { order: 160, ...planInPlaceObjects });
    api.ifc.export.register('inplace', { order: 120, run: ifcInPlace });
    // what goes with one: its definition and type are deleted with it, a copy gets a definition of its own,
    // and so does one pasted, from the definition it carried to the clipboard
    api.sample.contribute(sampleGarden, { order: 410 }); // the sample office's trees, hedges and solar panels
    api.ops.onDelete('inplace', (e, { doc }) => { return dropInPlaceFamily(doc, e); });
    api.ops.onCopy('inplace', (c, _e, { doc }) => copyInPlaceFamily(doc, c));
    api.ops.clip('inplace', { carry: (el, { doc }) => clipFamily(doc, el), paste: (c, carried, { doc }) => copyInPlaceFamily(doc, c, carried) });
  },
} satisfies Plugin;
