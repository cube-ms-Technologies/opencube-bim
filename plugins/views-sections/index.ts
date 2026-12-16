// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Sections and elevations as a kind of view: one cuts the model along a line, the other looks at it
// from outside. The cut comes from the solids of the classes that are cut, the model beyond from the
// 3D scene (hidden line by default), and storeys, grids and annotations from the classes' section
// passes (sectionDisplay.register).
import { app } from '../../src/plugin.js';
import { SectionView, forgetCaps } from './sectionView.js';
import { sectionViewParams } from './params.js';
import { SECTION_PAPER } from './paper.js';
import { sectionMarker } from './marker.js';
import { SectionTool, ElevationTool } from './tools.js';
import { elevationView } from '../../src/model/views.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { shell } from '../../src/plugin/ui.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { PluginTool } from '../../src/plugin-api/tools.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ViewFields {
    hideMarker?: boolean;
  }
}

const tool = (T: new () => PluginTool) => () => shell().setTool(new T());

export default {
  id: 'views-sections',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.views.registerKind('section', { controller: (id) => new SectionView(id), params: sectionViewParams, paper: SECTION_PAPER, marker: sectionMarker });
    api.onDeactivate(app.bus.on('docattach', forgetCaps));
    // a new project starts with its four elevations, after its plans and 3D view and before what else plugins give it
    api.catalog.register({ order: -10, views: (doc) => ['North', 'East', 'South', 'West'].map((d) => elevationView(doc, d)) });
    api.commands.register('section', { label: 'Section', icon: 'section', path: 'Views > New Views', run: tool(SectionTool) });
    api.commands.register('elevation', { label: 'Elevation', icon: 'elevation', path: 'Views > New Views', run: tool(ElevationTool) });
  },
} satisfies Plugin;
