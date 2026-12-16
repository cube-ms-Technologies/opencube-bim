// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Datums: what a model is set out from. Grids, reference lines and 3D lines with their properties,
// tools, plan and section graphics and IFC; the Storey tool and storeys in sections and elevations;
// and the working plane each view places and models on. Storeys themselves (the class, its
// properties, Add Storey Above) belong to the core.
import { app } from '../../src/plugin.js';
import { SimpleLineTool } from '../../src/tools/draw.js';
import { planeFrame, workPlaneParams } from './workPlane.js';
import { placeOnWorkPlane, workPlaneZ, PlaneLineTool, WorkPlanePickTool } from './workPlaneTools.js';
import { drawWorkPlane2d, drawWorkPlane3d, workPlaneDialog, toggleWorkPlaneShow } from './workPlaneUI.js';
import { GridTool, LevelTool } from './tools.js';
import { modelLineGeo } from './geom.js';
import { planDatums } from './plan.js';
import { sectionLevels, sectionGrids } from './sections.js';
import { ifcGrids } from './ifc.js';
import { GRID_INSTANCE, REFPLANE_INSTANCE, MODEL_LINE_INSTANCE } from './params.js';
import { shell } from '../../src/plugin/ui.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { WorkPlane } from './workPlane.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ViewFields {
    /** A view's work plane. */
    wp?: WorkPlane;
    wpShow?: boolean;
  }
}

export default {
  id: 'datums',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    // the working plane of views: tools ask it where things go, views for its rows and to draw it
    // (the views call draw2d and draw3d with their controller)
    api.views.workPlane({ frame: (v) => planeFrame(app.doc, app.regen, v.view), place: placeOnWorkPlane, z: workPlaneZ, params: workPlaneParams, draw2d: drawWorkPlane2d, draw3d: drawWorkPlane3d });
    api.commands.register('workPlane', { label: 'Set Working Plane', icon: 'workplane', keys: ['WP'], path: 'Architecture > Working Plane', run: () => workPlaneDialog() });
    api.commands.register('pickWorkPlane', { label: 'Pick Working Plane', icon: 'workplane', path: 'Architecture > Working Plane', run: () => shell().setTool(new WorkPlanePickTool()) });
    api.commands.register('showWorkPlane', { label: 'Show Working Plane', icon: 'workplaneshow', path: 'Architecture > Working Plane', run: () => toggleWorkPlaneShow() });
    api.categories.register('modelLine', { order: 240, label: '3D Lines', one: '3D Line', group: 'model', icon: 'modelline', pickPriority: 3, pickLines: true, moves: 'line' });
    api.categories.register('grid', { order: 570, label: 'Grids', one: 'Grid', group: 'annotation', datum: true, ifc: 'IfcGrid', icon: 'grid', pickPriority: 2, groupable: false, pickLines: true, moves: 'line', undimmed: true });
    api.categories.register('refplane', { order: 590, label: 'Reference Lines', one: 'Reference Line', group: 'annotation', datum: true, icon: 'refplane', pickPriority: 2, pickLines: true, moves: 'line', undimmed: true });
    api.params.register('grid', { instance: GRID_INSTANCE });
    api.params.register('refplane', { instance: REFPLANE_INSTANCE });
    api.params.register('modelLine', { instance: MODEL_LINE_INSTANCE });
    api.regen.register('modelLine', { geometry: modelLineGeo });
    api.solids.register('modelLine', () => []); // a 3D Line shows in 3D as a bar over the scene, not as parts
    api.planDisplay.register('datums', { order: 200, ...planDatums });
    api.sectionDisplay.register('levels', { order: 10, draw: sectionLevels });
    api.sectionDisplay.register('grids', { order: 20, draw: sectionGrids });
    api.ifc.export.register('grids', { order: 190, run: ifcGrids });
    api.commands.register('level', { label: 'Storey', icon: 'level', keys: ['LL'], path: 'Grids > Storeys & Grids', creates: 'level', run: () => shell().setTool(new LevelTool()) });
    api.commands.register('grid', { label: 'Grid', icon: 'grid', keys: ['GR'], path: 'Grids > Storeys & Grids', creates: 'grid', run: () => shell().setTool(new GridTool()) });
    api.commands.register('refplane', { label: 'Reference Line', icon: 'refplane', keys: ['RP'], path: 'Grids > Guides', run: () => shell().setTool(new SimpleLineTool('refplane', 'Reference Line')) });
    // 3D Lines go on the view's working plane, in plans, sections, elevations and 3D views; a plan
    // without a working plane of its own keeps the line tool's Rectangle and Pick Lines
    api.commands.register('modelLine', {
      label: '3D Line', icon: 'modelline', keys: ['LI'], path: 'Grids > Lines & Text',
      run: () => {
        const v = shell().activeView;
        shell().setTool(v?.kind === 'plan' && !v.view?.wp ? new SimpleLineTool('modelLine', '3D Line', { chain: true }) : new PlaneLineTool());
      },
    });
  },
} satisfies Plugin;
