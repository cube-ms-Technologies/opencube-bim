// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The facade of a curtain wall (a wall whose type has `curtain`): its grid, panels and profile bars,
// and editing the grid. Fills in what walls ask of a facade (plugins/arch-walls/facade.js).
import { app, lazy } from '../../src/plugin.js';
import { facade } from '../arch-walls/facade.js';
import { facadeOf, facadeParts, drawFacadePlan, facadePieces } from './facade.js';
import { FACADE_INSTANCE, FACADE_FIELDS, facadeTypeParams } from './params.js';
import { ensureEnvelopeKit, profileContent } from '../profiles/profiles.js';
import { BAR_PROFILES, FACADE_TYPES } from './kit.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { RESET_GRID } from './actions.js';
import { shell } from '../../src/plugin/ui.js';
import type { ElementRec } from '../../src/plugin/model.js';
import type { Doc } from '../../src/plugin-api/declared.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { FacadeHooks } from '../arch-walls/facade.js';
import type { FacadeEdits } from './facade.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    /** A curtain wall's own grid lines, edges and panels. */
    facade?: FacadeEdits;
  }
}

const grid = () => import('./facadeGrid.js');
const FACADE = {
  of: facadeOf, parts: facadeParts, plan: drawFacadePlan, pieces: facadePieces, typeParams: facadeTypeParams,
  // a double-click on a curtain wall in a section or in 3D: Edit Facade Grid
  edit: (el: ElementRec) => { shell().setSelection([el.id]); app.commands.run('facadeGrid'); },
  // the profile bars a facade type picks from
  kit: (doc: Doc) => ensureEnvelopeKit(doc),
};

export default {
  id: 'arch-curtain-walls',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['arch-walls', 'profiles'],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    Object.assign(facade, FACADE);
    // what facades add to the kit of profile bars and edge sections: the bars first, the facade type last
    api.onDeactivate(profileContent.add({ kit: 'envelope', order: 10, types: BAR_PROFILES }));
    api.onDeactivate(profileContent.add({ kit: 'envelope', order: 30, types: FACADE_TYPES }));
    // its rows, directly after a wall's own (below every other plugin's rows for all classes)
    api.params.forAll({ order: -100, instance: (cat) => (cat === 'wall' ? FACADE_INSTANCE : []) });
    // the columns a schedule can show of a facade, after Grid Location
    api.params.forAll({ fields: FACADE_FIELDS, fieldsAfter: 'locMark' });
    // a facade's grid: lines, segments, panels and profile bars
    const path = 'Selected: Glazed Facades > Facade Grid';
    api.actions.register('facade.resetGrid', RESET_GRID);
    api.commands.register('facadeGrid', { label: 'Edit Facade Grid', icon: 'facadegrid', keys: ['FG'], path, run: lazy(grid, 'startFacadeGrid', 'select') });
    api.commands.register('facadeLineV', { label: 'Vertical Grid Line', icon: 'gridlinev', path, run: lazy(grid, 'startFacadeGrid', 'addV') });
    api.commands.register('facadeLineH', { label: 'Horizontal Grid Line', icon: 'gridlineh', path, run: lazy(grid, 'startFacadeGrid', 'addH') });
    api.commands.register('facadeSegments', { label: 'Segments On/Off', icon: 'segments', keys: ['AS'], path, run: lazy(grid, 'startFacadeGrid', 'segments') });
    api.commands.register('facadePanels', { label: 'Facade Panels', icon: 'facadepanel', path, run: lazy(grid, 'startFacadeGrid', 'panels') });
    api.commands.register('facadeBars', { label: 'Profile Bars On/Off', icon: 'profilebar', path, run: lazy(grid, 'startFacadeGrid', 'bars') });
    api.commands.register('facadeReset', { label: 'Reset Facade Grid', icon: 'facadereset', path, run: lazy(grid, 'resetFacadeGrid') });
  },
  deactivate() { for (const k of Object.keys(FACADE)) facade[k as keyof FacadeHooks] = null; },
} satisfies Plugin;
