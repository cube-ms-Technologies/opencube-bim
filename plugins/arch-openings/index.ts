// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Doors, windows and wall openings: what is placed in a wall and cuts its hole there. A wall cuts
// its openings from what Regen says is hosted on it (hostedOf, openingSize).
import { app, actions } from '../../src/plugin.js';
import { scheduleView, raiseField } from '../../src/plugin/model.js';
import { hostedGeo } from './geom.js';
import { hostedParts } from './parts.js';
import { planHosted } from './plan.js';
import { ifcHosted } from './ifc.js';
import { HostedTool } from './tool.js';
import * as G from '../../src/core/geom.js';
import { TAG_OFF } from '../../src/views/annotations.js';
import { DOOR_INSTANCE, WINDOW_INSTANCE, OPENING_INSTANCE, doorTypeParams, windowTypeParams } from './params.js';
import { DOOR_TYPES, WINDOW_TYPES, DOOR_DEFAULT, WINDOW_DEFAULT } from './types.js';
import { readInserts } from './ifcRead.js';
import { FLIP_HAND } from './actions.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { shell } from '../../src/plugin/ui.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { Plugin } from '../../src/plugin-api/index.js';

const place = (cat: string) => () => shell().setTool(new HostedTool(cat));

export default {
  id: 'arch-openings',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    // the classes, in their places in the list; what a tag of a door or a window reads. Each is an insert in its wall
    // (insert), rises by its sill, and a door or a window flips to face the other side
    const flip = (el: ElementRecord) => ({ flipFacing: !el.flipFacing });
    api.categories.register('door', { order: 10, label: 'Doors', one: 'Door', group: 'model', ifc: 'IfcDoor', byHost: true, insert: true, flip, typed: 20, icon: 'door', pickPriority: 1, tag: (el, g) => ({ anchor: g?.c, lines: [el.mark || '?'], shape: 'box', off: (scale: number) => G.mul(g.n, -g.s * (g.T / 2 + TAG_OFF * scale / 100)), edit: { field: 'mark', name: 'Edit Mark' } }) });
    api.categories.register('window', { order: 20, label: 'Windows', one: 'Window', group: 'model', ifc: 'IfcWindow', byHost: true, insert: true, flip, typed: 30, icon: 'window', pickPriority: 1, tag: (el, g, { type: t }) => ({ anchor: g?.c, lines: [t?.typeMark || el.mark || '?'], shape: 'hex', off: (scale: number) => G.mul(g.n, g.s * (g.T * 0.5 + TAG_OFF * scale / 100)) }) });
    api.categories.register('opening', { order: 30, label: 'Wall Openings', one: 'Wall Opening', group: 'model', ifc: 'IfcOpeningElement', byHost: true, insert: true, icon: 'opening', pickPriority: 1 });
    for (const cat of ['door', 'window', 'opening']) api.ops.raise(cat, raiseField('sill'));
    api.params.register('door', { instance: DOOR_INSTANCE, type: doorTypeParams });
    api.params.register('window', { instance: WINDOW_INSTANCE, type: windowTypeParams });
    api.params.register('opening', { instance: OPENING_INSTANCE });
    api.schedules.register('door', { fields: ['mark', 'level', 'family', 'type', 'width', 'height', 'fireRating', 'comments', 'count'], available: ['mark', 'typeMark', 'level', 'family', 'type', 'width', 'height', 'fireRating', 'comments', 'count'] });
    api.schedules.register('window', { fields: ['typeMark', 'level', 'family', 'type', 'width', 'height', 'sill', 'comments', 'count'], available: ['typeMark', 'mark', 'level', 'family', 'type', 'width', 'height', 'sill', 'comments', 'count'] });
    // a new project: the first marks and the two schedules (after the elevations), then the types
    api.catalog.register({ marks: { door: 1, window: 1 }, views: (doc) => [scheduleView(doc, 'door', 'Door Schedule'), scheduleView(doc, 'window', 'Window Schedule')] });
    api.catalog.register({ order: 50, types: DOOR_TYPES, defaults: { door: DOOR_DEFAULT } });
    api.catalog.register({ order: 60, types: WINDOW_TYPES, defaults: { window: WINDOW_DEFAULT } });
    // a wall opening is only a hole: it has parts for sections and IFC, and does not show in 3D
    for (const cat of ['door', 'window', 'opening']) {
      api.regen.register(cat, { geometry: (regen, el) => hostedGeo(regen, el) });
      api.solids.register(cat, (el, g) => hostedParts(g, el.cat), { in3d: cat !== 'opening', cut: cat !== 'opening', meshPick: cat !== 'opening' });
    }
    api.planDisplay.register('hosted', { order: 80, ...planHosted });
    api.ifc.export.register('hosted', { order: 20, run: ifcHosted });
    // doors, windows and openings are read in once their walls are
    api.ifc.import.register('inserts', { order: 70, run: readInserts });
    api.actions.register('openings.flipHand', FLIP_HAND);
    api.commands.register('door', { label: 'Door', icon: 'door', keys: ['DR'], path: 'Architecture > Elements', creates: 'door', run: place('door') });
    api.commands.register('window', { label: 'Window', icon: 'window', keys: ['WN'], path: 'Architecture > Elements', creates: 'window', run: place('window') });
    api.commands.register('wallOpening', { label: 'Wall Opening', icon: 'opening', keys: ['WO'], path: 'Architecture > Openings', run: place('opening') });
    api.commands.register('flipHand', { label: 'Flip Side', icon: 'flip', run: () => actions.run('openings.flipHand', { doors: [...app.selection] }) });
  },
} satisfies Plugin;
