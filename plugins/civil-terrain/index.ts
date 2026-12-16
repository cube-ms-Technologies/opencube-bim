// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Terrain: the ground as a surface through survey points, with contours and a solid body; drawn
// from a sketch, placed point by point or imported; and what says where the ground is. The other
// civil plugins bring their classes through this one (civilClass in classes.js), and a site plan
// through its sitePlanner (tools.js).
import { app, lazy, lazyTool } from '../../src/plugin.js';
import { civilContent, CIVIL_MATERIALS, CIVIL_TYPES, CIVIL_DEFAULT_TYPES } from './catalog.js';
import { topoGeo, topoParts, ground, drawTopo, forgetGround } from './terrain.js';
import { CIVIL_INSTANCE, civilTypeParams, CIVIL_FIELDS } from './params.js';
import { civilClass, civilSketch, planCivil, ifcCivil, groundFollows } from './classes.js';
import { ifcTopo } from './ifc.js';
import { CIVIL_SKETCH_KINDS } from './sketchKinds.js';
import { IMPORT_POINTS } from './actions.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { shell } from '../../src/plugin/ui.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { PlanContext } from '../../src/plugin/views.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    /** A toposurface's points, each [x, y, z]. */
    points?: number[][];
    noGrading?: boolean;
    length?: number;
  }
  interface TypeFields {
    topMat?: string;
    contour?: number;
    majorEvery?: number;
  }
}

const topoTools = () => import('./topoTools.js');
async function editPoints() {
  const id = [...app.selection].find((x) => app.doc.el(x)?.cat === 'topo') || app.doc.byCat('topo')[0]?.id;
  if (!id) { shell().toast('Create a terrain first.', 'warn'); return; }
  const m = await topoTools();
  shell().setTool(new m.TopoPointsTool(id));
}

export default {
  id: 'civil-terrain',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    const half = (c: PlanContext, el: ElementRecord) => ({ halftone: c.halftone(el) });
    civilClass(api, 'topo', { order: 330, typed: 280, label: 'Terrain', one: 'Terrain', ifc: 'IfcGeographicElement', shapesGround: true, followsGround: true,
      geometry: topoGeo, parts: topoParts, instance: CIVIL_INSTANCE.topo, type: civilTypeParams, fields: CIVIL_FIELDS,
      plan: (el, g, c) => drawTopo(el, g, c.push, c.pt, c.seg, c.paper, c.R, { site: c.view.sub === 'site', ...half(c, el) }), ifcSite: true, ifcWrite: ifcTopo });
    api.onDeactivate(civilContent.add({ order: 10, materials: CIVIL_MATERIALS, types: CIVIL_TYPES, defaults: CIVIL_DEFAULT_TYPES }));
    api.regen.ground(ground); // the terrain says where the ground is
    api.onDeactivate(app.bus.on('docattach', () => forgetGround(app.regen))); // (the surfaces kept on the app's regen: terrain.js)
    api.regen.addRule(groundFollows, { order: 110 });
    api.planDisplay.register('civil', { order: 140, ...planCivil });
    api.ifc.export.register('civil', { order: 140, run: ifcCivil });
    for (const [kind, def] of Object.entries(CIVIL_SKETCH_KINDS)) api.sketch.registerKind(kind, def);
    // Edit on a terrain in a plan: its points
    api.ops.onEdit('topo', (el, { view }) => {
      if (view.kind !== 'plan') return false;
      topoTools().then((m) => shell().setTool(new m.TopoPointsTool(el.id)));
      return true;
    });

    api.commands.register('flatSite', { label: 'Terrain from Sketch', icon: 'flatsite', path: 'Site & Civil > Terrain', run: civilSketch('topo', 'Sketch terrain', { sitePlan: true }) });
    api.commands.register('toposolid', { label: 'Terrain', icon: 'toposolid', keys: ['TS'], path: 'Site & Civil > Terrain', run: lazyTool(topoTools, 'ToposolidTool') });
    api.commands.register('topoPoints', { label: 'Edit Points', icon: 'topopoints', path: 'Site & Civil > Terrain', run: editPoints });
    api.actions.register('civil.importPoints', IMPORT_POINTS);
    api.commands.register('importPoints', { label: 'Import Survey Points', icon: 'importpoints', path: 'Site & Civil > Terrain', run: lazy(topoTools, 'importPointsDialog') });
  },
} satisfies Plugin;
