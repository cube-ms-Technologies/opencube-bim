// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Massing: masses with their typologies, floor stacks and roofs, and Massing Settings. It is the base
// of the massing plugins: sites and zoning, context, Explore Options, proposals, Building from Mass
// and weather files each bring their part (plans, IFC, materials, tabs and rows of the settings).
import { lazy } from '../../src/plugin.js';
import { registerSettingsRecord } from '../../src/plugin/model.js';
import { massGeo } from './geom.js';
import { massParts } from './solids.js';
import { massingDrawn } from './drawn.js';
import { planMasses } from './display.js';
import { MASSING_INSTANCE, MASSING_FIELDS } from './params.js';
import { MASSING_SKETCH_KINDS } from './sketchKinds.js';
import { massingSettings, massingMaterials, MASSING_MATERIALS, siteSet } from './catalog.js';
import { settingsTabs, settingsRows, locationRows, functionRows } from './settings.js';
import { ifcMassing, massingIfc, ifcMass } from './ifc.js';
import { readLocation } from './ifcRead.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { SET_MASSING_SETTINGS, SET_STACK, APPLY_SUGGESTION } from './actions.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { PlanContext } from '../../src/plugin/views.js';

const ui = () => import('./ui.js');

// The project's massing settings are a record of their own. (Named as the module loads, not in activate: a project's
// record keeps its name while the plugin is unloaded, and is named once.)
registerSettingsRecord('massing', 'massing.settings');

export default {
  id: 'massing-modelling',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    api.categories.register('mass', { order: 430, label: 'Masses', one: 'Mass', group: 'model', ifc: 'IfcBuildingElementProxy', massing: true, followsGround: true, faceHost: true });
    api.params.register('mass', { instance: MASSING_INSTANCE.mass, fields: MASSING_FIELDS });
    api.regen.register('mass', { geometry: massGeo });
    api.solids.register('mass', (_el, g) => massParts(g));
    api.views.drawnFrom(massingDrawn); // the views draw the massing again when it is (ui.js, redraw)
    api.onDeactivate(massingMaterials.add({ order: 30, materials: MASSING_MATERIALS }));
    // Massing Settings: the tabs and rows that are this plugin's
    api.onDeactivate(settingsTabs.add({ id: 'location', label: 'Location & Climate', order: 10 }));
    api.onDeactivate(settingsRows.add({ tab: 'location', order: 20, build: locationRows }));
    api.onDeactivate(settingsTabs.add({ id: 'functions', label: 'Functions', order: 30 }));
    api.onDeactivate(settingsRows.add({ tab: 'functions', order: 10, build: functionRows }));
    // plans: masses over the sites and the context, each class a pass of its own
    const pass = (draw: typeof planMasses) => (c: PlanContext) => { if (!c.rcp) draw(c.doc, c.regen, c.view, c.R, c.push, c.temp, c.paper, c.pt, c.seg); };
    api.planDisplay.register('massing', { order: 340.6, draw: pass(planMasses) });
    // IFC: one pass, in the document's order, asking each class
    api.ifc.export.register('massing', { order: 150, run: ifcMassing });
    api.onDeactivate(massingIfc.add('mass', { write: ifcMass }));
    for (const [kind, def] of Object.entries(MASSING_SKETCH_KINDS)) api.sketch.registerKind(kind, def);
    // (at their places, so that a plugin can add to the Massing panel: { at: 1, panels: [['Massing', [null, ['itsCommand']]]] })
    api.ribbon.addContextual({ kind: 'mass', at: 0, panels: [['Mode', ['editBoundary']], ['Massing', ['editStack']]] });
    // where the project is, once its site is set (its latitude and longitude both), and its north, once that is (the
    // analyses and Sun & Shadows are plugins of their own), and where an IFC file says it is
    api.project.location((doc) => { const s = doc.settings?.massing; return siteSet(doc) ? massingSettings(doc) : s?.north ? { north: s.north } : null; });
    api.ifc.import.register('location', { order: 5, run: readLocation });

    api.actions.register('massing.setSettings', SET_MASSING_SETTINGS);
    api.actions.register('massing.setStack', SET_STACK);
    api.actions.register('massing.applySuggestion', APPLY_SUGGESTION);
    api.commands.register('massSettings', { label: 'Massing Settings', icon: 'location', path: 'Concept > Site', run: lazy(ui, 'settingsDialog') });
    api.commands.register('building', { label: 'Building', icon: 'building', keys: ['BG'], path: 'Concept > Massing', run: lazy(ui, 'buildingTool') });
    api.commands.register('mass', { label: 'Mass', icon: 'mass', keys: ['MZ'], path: 'Concept > Massing', run: lazy(ui, 'sketch', 'mass') });
    api.commands.register('lineBuilding', { label: 'Line Building', icon: 'linebuilding', path: 'Concept > Massing', run: lazy(ui, 'sketch', 'lineMass') });
    api.commands.register('editStack', { label: 'Floor Stack', icon: 'stack', path: 'Concept > Massing', run: lazy(ui, 'editStackDialog') });
  },
} satisfies Plugin;
