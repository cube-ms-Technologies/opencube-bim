// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Ramps: sloped runs and landings between levels, drawn run by run and checked against the
// maximum slope and run length of their type.
import { app } from '../../src/plugin.js';
import * as G from '../../src/core/geom.js';
import { fmtLen } from '../../src/core/units.js';
import { raiseBaseTop, tLen, tMat, TYPE_IDENT } from '../../src/plugin/model.js';
import { RAMP_INSTANCE, rampTypeParams, RAMP_FIELDS } from './params.js';
import { RAMP_TYPES } from './catalog.js';
import { rampGeo, rampParts, rampZAt, rampRailPath, planRamp } from './geom.js';
import { ifcRamps } from './ifc.js';
import { rampWarnings, rampGrips } from './review.js';
import { RampTool } from './tool.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { shell } from '../../src/plugin/ui.js';
import type { PointLike } from '../../src/core/geom.js';
import type { DisplayItem } from '../../src/plugin/model.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { RampGeo } from './geom.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    textUp?: string;
    textDown?: string;
  }
  interface TypeFields {
    maxSlope?: number;
    maxRun?: number;
    thickness?: number;
    railings?: boolean;
  }
}

/** What a plan gives the classes it draws, as the ramps' plans read it (src/views/display.js, buildPlan). */
interface PlanCtx {
  /** The view range: the heights of its storey, its cut plane and its bottom. */
  R: { lv: number; cut: number; depth: number };
  paper(mm: number): number;
  push(item: DisplayItem): unknown;
  pt(p: PointLike, kind: string, id: string): unknown;
  seg(a: PointLike, b: PointLike, id: string): unknown;
}

// Ramps in plans, one at a time.
const planRamps = {
  elements: [{
    cats: ['ramp'],
    draw({ R, paper, push, pt, seg }: PlanCtx, el: ElementRecord, g: RampGeo) {
      if (g.z1 < R.depth - 1 || g.z0 > R.cut) return;
      planRamp(el, g, R, push, paper, { pt, seg });
    },
  }],
};

// The figures over a ramp's properties; its slope is marked when steeper than its type allows.
const metrics = (_el: ElementRecord, g: RampGeo) => ({
  tiles: [['Rise', fmtLen(g.z1 - g.z0)], ['Run', fmtLen(g.total)], ['Slope', `1 : ${Math.round(10 / g.slope) / 10}`]],
  warn: 1 / g.slope < g.x - 0.05 ? `Steeper than 1 : ${g.x}` : '',
  warnOn: 'Slope',
});

export default {
  id: 'arch-ramps',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: ['arch-railings'],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.categories.register('ramp', {
      order: 140, typed: 90, label: 'Ramps', one: 'Ramp', group: 'model', ifc: 'IfcRamp', ifcType: ['IFCRAMPTYPE', 'NOTDEFINED'], icon: 'ramp', pickPriority: 3,
      metrics, warnings: rampWarnings, grips: rampGrips,
      surfaceAt: (g, p) => rampZAt(g, p), // spot levels and slope arrows read the sloped surface
      volume: (_el, g) => g.volume,
    });
    api.ops.raise('ramp', raiseBaseTop); // (it rises by its base offset, and its top offset where its top is tied to a storey)
    api.params.register('ramp', { instance: RAMP_INSTANCE.ramp, type: (t) => rampTypeParams(t, { tLen, tMat, TYPE_IDENT }), fields: RAMP_FIELDS });
    api.catalog.register({ order: 130, types: RAMP_TYPES, defaults: { ramp: 'rp-c12' } });
    api.schedules.register('ramp', {
      fields: ['mark', 'type', 'baseLevel', 'topLevel', 'rampRise', 'length', 'width', 'rampSlope', 'count'],
      available: ['mark', 'type', 'family', 'baseLevel', 'topLevel', 'rampRise', 'length', 'width', 'rampSlope', 'area', 'volume', 'function', 'material', 'comments', 'count'],
    });
    api.regen.register('ramp', { geometry: rampGeo });
    api.regen.path('ramp', (_regen, g, { side }) => rampRailPath(g, side, G.hullRoute)); // what a railing follows up the ramp
    api.solids.register('ramp', (_el, g) => rampParts(g), { cut: true, meshPick: true });
    api.planDisplay.register('ramps', { order: 113, ...planRamps });
    api.ifc.export.register('ramps', { order: 70, run: ifcRamps });
    api.commands.register('ramp', { label: 'Ramp', icon: 'ramp', path: 'Architecture > Stairs & Ramps', creates: 'ramp', run: () => shell().setTool(new RampTool()) });
    api.commands.register('editRampSketch', {
      label: 'Edit Sketch', icon: 'editboundary', path: 'Selected: Ramps > Mode',
      run: () => {
        const el = app.doc.el([...(app.selection || [])][0]);
        if (el?.cat !== 'ramp') { shell().toast('Select a ramp to edit its sketch.', 'warn'); return; }
        shell().setTool(new RampTool(el.id));
      },
    });
    api.ribbon.addContextual({ kind: 'ramp', panels: [['Mode', ['editRampSketch']]] });
    // Edit (a double-click) in a plan or a 3D view: its sketch
    api.ops.onEdit('ramp', (el, { view }) => {
      if (view.kind !== 'plan' && view.kind !== '3d') return false;
      shell().setSelection([el.id]);
      app.commands.run('editRampSketch');
      return true;
    });
  },
} satisfies Plugin;
