// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Foundations: pad footings (at a point, or under columns), strip footings under walls, and rafts
// sketched as an outline.
import { app } from '../../src/plugin.js';
import { SketchTool, outerLoops } from '../../src/plugin/tools.js';
import { raiseField } from '../../src/plugin/model.js';
import { FOOTING_INSTANCE, footingTypeParams } from './params.js';
import { FOOTING_TYPES } from './catalog.js';
import { footingGeo, footingParts } from './geom.js';
import { planFootings } from './plan.js';
import { ifcFootings } from './ifc.js';
import { FootingTool, WallFootingTool } from './tools.js';
import { readFooting } from './ifcRead.js';
import * as C from '../../src/core/clip.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { shell } from '../../src/plugin/ui.js';
import type { Vec2 } from '../../src/core/geom.js';
import type { TypeRecord } from '../../src/plugin-api/declared.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { FootingGeo } from './geom.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    l?: number;
    thk?: number;
  }
  interface TypeFields {
    l?: number;
  }
}

const formOf = (el: { typeId?: string }) => app.doc.type(el.typeId)?.form;

export default {
  id: 'struct-foundations',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: ['struct-framing'],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    api.categories.register('footing', {
      order: 200, typed: 140, label: 'Footings', one: 'Footing', group: 'model', byHost: true, ifc: 'IfcFooting', structural: true, icon: 'isofooting',
      volume: (_el, g: FootingGeo) => (g.area ?? 0) * g.thk,
      // Model Checks: a raft whose outline crosses itself or encloses nothing
      warnings: (el, _g, { doc }) => (doc.type(el.typeId)?.form === 'slab' ? C.outlineWarnings('Raft', el.boundary, el.holes) : []),
      // what a tag of a footing reads: its mark, or its type
      tag: (el, g: FootingGeo | null | undefined, { type }) => {
        const bb = g?.bbox;
        return { anchor: g?.p || (bb ? [(bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2] : null), lines: [el.mark || type?.name || ''], shape: 'box' };
      },
      ifcTypes: { pad: ['IFCFOOTINGTYPE', 'PAD_FOOTING'], strip: ['IFCFOOTINGTYPE', 'STRIP_FOOTING'], pilecap: ['IFCFOOTINGTYPE', 'PILE_CAP'], baseslab: ['IFCSLABTYPE', 'BASESLAB'] },
    });
    api.params.register('footing', { instance: FOOTING_INSTANCE, type: footingTypeParams });
    api.ops.raise('footing', raiseField('offset'));
    api.catalog.register({ order: 110, types: FOOTING_TYPES, defaults: { footing: 'fd-1500' }, marks: { footing: 1 } });
    api.schedules.register('footing', {
      fields: ['mark', 'type', 'level', 'volume', 'count'],
      available: ['mark', 'type', 'family', 'level', 'volume', 'comments', 'count'],
    });
    api.regen.register('footing', { geometry: footingGeo });
    api.solids.register('footing', (_el, g) => footingParts(g), { cut: true, meshPick: true });
    api.planDisplay.register('footings', { order: 60, ...planFootings });
    api.ifc.export.register('footings', { order: 50, run: ifcFootings });
    // IFC footings are read in as footings (its reader: ./ifcRead.js)
    api.ifc.import.register('footings', { order: 50, classes: ['IFCFOOTING'], read: readFooting });
    // a raft: its outline, sketched
    api.sketch.registerKind('slabFooting', {
      label: 'Raft', typeCat: 'footing', closed: true, pick: 'walls', in3d: true, ghost: true,
      elements: (tool, r) => {
        const doc = app.doc;
        const tId = (doc.type(shell().toolType('footing')) || doc.defaultType('footing'))?.id;
        const ft = doc.type(tId)?.form === 'slab' ? tId : doc.typesOf('footing').find((t: TypeRecord) => t.form === 'slab')?.id;
        return outerLoops(r.loops ?? []).map((o: { pts: Vec2[]; holes: Vec2[][] }) => ({ cat: 'footing', typeId: ft, levelId: tool.levelId, offset: 0, boundary: o.pts, holes: o.holes }));
      },
    });
    // Create Same Type starts the command that makes the selected footing's form (makes)
    api.commands.register('isoFooting', { label: 'Pad Footing', icon: 'isofooting', keys: ['IF'], path: 'Structure > Footings', creates: 'footing', run: () => shell().setTool(new FootingTool()) });
    api.commands.register('wallFooting', { label: 'Strip Footing', icon: 'wallfooting', keys: ['FT'], path: 'Structure > Footings', creates: 'footing', makes: (el) => formOf(el) === 'wall', run: () => shell().setTool(new WallFootingTool()) });
    api.commands.register('slabFooting', { label: 'Raft', icon: 'slabfooting', keys: ['FS'], path: 'Structure > Footings', creates: 'footing', makes: (el) => formOf(el) === 'slab', run: () => shell().setTool(new SketchTool('slabFooting')) });
    // Edit (a double-click) on a raft in a plan: its outline
    api.ops.onEdit('footing', (el, { view }) => {
      if (!el.boundary || view.kind !== 'plan') return false;
      shell().setTool(new SketchTool('slabFooting', el.id));
      return true;
    });
  },
} satisfies Plugin;
