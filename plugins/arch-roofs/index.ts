// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Roofs: by outline, with the edges that slope meeting in hips and valleys; by a profile line
// drawn in a section and extruded; on faces picked in 3D. Regen keeps the layers of a type and
// the top or underside of a roof at a point (walls connect to it).
import { app } from '../../src/plugin.js';
import { SketchTool } from '../../src/plugin/tools.js';
import { raiseField } from '../../src/plugin/model.js';
import { roofGeo } from './geom.js';
import { roofParts } from './parts.js';
import { planRoof } from './plan.js';
import { ifcRoofs } from './ifc.js';
import { ROOF_KIND } from './sketch.js';
import { ROOF_INSTANCE, roofTypeParams, ROOF_FIELDS } from './params.js';
import { ROOF_TYPES, ROOF_DEFAULT } from './types.js';
import { startRoofByProfile, startRoofOnFace, editRoofProfile, editRoofFaces } from './formTools.js';
import { roofFormXf, roofSlopesXf } from './move.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import * as C from '../../src/core/clip.js';
import { shell } from '../../src/plugin/ui.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { FaceRecord } from './forms.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    /** How a roof is made: by footprint, by extrusion, .... */
    form?: string;
    depth0?: number;
    depth1?: number;
    /** A roof on faces: the faces it is on. */
    faces?: FaceRecord[];
  }
}

export default {
  id: 'arch-roofs',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.categories.register('roof', { order: 50, label: 'Roofs', one: 'Roof', group: 'model', ifc: 'IfcRoof', typed: 60, icon: 'roof',
      // a roof by outline moves by it; roofs by profile and on faces know their volume (the rest: area by thickness)
      moves: 'outline', volume: (_el, g) => g.volume ?? (g.area || 0) * g.T,
      // roofs by profile and roofs on faces, selected, have tabs of their own
      contextTab: (els) => (els.every((e) => e.form === 'profile') ? { kind: 'roofProfile', title: 'Selected: Roofs by Profile' } : els.every((e) => e.form === 'face') ? { kind: 'roofFace', title: 'Selected: Roofs on Faces' } : null),
      // Model Checks: a roof by outline whose outline crosses itself, or whose holes cross it, lie outside it or overlap
      warnings: (el) => (el.form ? [] : C.outlineWarnings('Roof', el.boundary, el.holes)) });
    api.params.register('roof', { instance: ROOF_INSTANCE, type: roofTypeParams, fields: ROOF_FIELDS });
    api.schedules.register('roof', { fields: ['type', 'level', 'roofForm', 'area', 'slopeArea', 'thickness', 'volume', 'count'], available: ['type', 'family', 'level', 'area', 'thickness', 'volume', 'mark', 'comments', 'count'] });
    // a new project: the roof types, and the type a new roof starts with
    api.catalog.register({ order: 30, types: ROOF_TYPES, defaults: { roof: ROOF_DEFAULT } });
    api.regen.register('roof', { geometry: (regen, el) => roofGeo(regen, el) });
    // a roof made on faces (Roof on Face) follows the masses and objects it was made on
    api.regen.addRule(({ doc, ids, cats }) => { for (const r of doc.byCat('roof')) if (r.faces?.some((f: FaceRecord) => f.host && ids.has(f.host))) { ids.add(r.id); cats.add('roof'); } }, { order: 20 });
    api.solids.register('roof', (_el, g) => roofParts(g), { in3d: true, cut: true, meshPick: true });
    api.planDisplay.element('roof', planRoof);
    api.ifc.export.register('roofs', { order: 35, run: ifcRoofs });
    api.sketch.registerKind('roof', ROOF_KIND);
    // roofs made other ways (./formTools.js): a profile line extruded, or the build-up laid on picked faces
    api.commands.register('roofProfile', { label: 'Roof by Profile', icon: 'roofprofile', keys: ['RX'], path: 'Architecture > Elements', opens: 'section', run: () => startRoofByProfile() });
    api.commands.register('roofFace', { label: 'Roof on Face', icon: 'roofface', keys: ['RU'], path: 'Architecture > Elements', run: () => startRoofOnFace() });
    api.commands.register('editRoofProfile', { label: 'Edit Roof Profile', icon: 'editprofile', path: 'Selected: Roofs by Profile > Mode', opens: 'section', run: () => editRoofProfile() });
    api.commands.register('editRoofFaces', { label: 'Pick Faces Again', icon: 'roofface', path: 'Selected: Roofs on Faces > Mode', run: () => editRoofFaces() });
    // Edit on one of them reopens its own tool; a roof by outline is left to its sketch kind
    api.ops.onEdit('roof', (el) => {
      if (!el.form) return false;
      shell().setSelection([el.id]);
      app.commands.run(el.form === 'face' ? 'editRoofFaces' : 'editRoofProfile');
      return true;
    });
    // and it moves, turns and mirrors by its line or its faces (by outline, its slopes go with their edges); it rises
    // by its base offset
    api.ops.transform('roof', (el, map, opts) => ({ ...(el.form ? roofFormXf(el, map, opts) : {}), ...roofSlopesXf(el, map, opts) }));
    api.ops.raise('roof', raiseField('baseOffset'));
    api.commands.register('roof', { label: 'Roof', icon: 'roof', keys: ['RF'], path: 'Architecture > Elements', creates: 'roof', run: () => shell().setTool(new SketchTool('roof')) });
  },
} satisfies Plugin;
