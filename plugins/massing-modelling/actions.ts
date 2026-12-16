// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Massing Settings, a mass's floor stack and the changes a review suggests as actions
// (src/kernel/actions.js); the dialogs (./ui.js, and other plugins') run them.
import { ensureMassing, massingSettings } from './catalog.js';
import { applyAction } from './assist.js';
import type { ActionDef } from '../../src/plugin-api/declared.js';
import type { MassAction } from './assist.js';
import type { StackGroup } from './geom.js';

export const SET_MASSING_SETTINGS: ActionDef<{ [field: string]: unknown }, { changed: string[] }> = {
  title: 'Massing Settings',
  description: 'The massing settings to change, by field (the location: lat, lon, tz, north, elevation, climate; the functions with their colours and efficiencies; the unit mix; and the fields other plugins keep there). A field given replaces the one there; the masses take the functions\' colours.',
  input: { type: 'object' },
  example: ({ doc }) => ({ north: massingSettings(doc).north }),
  run: (input, { doc }) => {
    doc.run('Massing Settings', () => {
      doc.patch('meta', 'settings', { massing: { ...structuredClone(doc.settings.massing || {}), ...structuredClone(input) } });
      ensureMassing(doc);
    });
    return { changed: Object.keys(input) };
  },
};

export const SET_STACK: ActionDef<{ mass: string; stack: StackGroup[] }, { mass: string; floors: number }> = {
  title: 'Floor Stack',
  description: 'A mass\'s floors as groups from the bottom up, each with its function (an id of the massing settings\' functions), how many floors, the floor height and an inset of its floor plates (mm); groups of no floors are left out. It takes the place of the mass\'s single floor count, height and function.',
  input: {
    type: 'object', additionalProperties: false, required: ['mass', 'stack'],
    properties: { mass: { type: 'string' }, stack: { type: 'array', minItems: 1, items: { type: 'object', required: ['fn', 'n', 'h'], properties: { fn: { type: 'string' }, n: { type: 'number', minimum: 0, maximum: 1000 }, h: { type: 'number', minimum: 0 }, inset: { type: 'number', minimum: 0 } } } } },
  },
  example: ({ doc }) => { const m = doc.byCat('mass')[0]; return { mass: m?.id || '', stack: [{ fn: 'residential', n: 6, h: 3000 }] }; },
  run: ({ mass, stack }, { doc }) => {
    const m = doc.el(mass);
    if (m?.cat !== 'mass') throw new Error(`There is no mass '${mass}'.`);
    const fns = new Set(massingSettings(doc).functions.map((f) => f.id));
    const bad = stack.find((g) => !fns.has(g.fn));
    if (bad) throw new Error(`There is no function '${bad.fn}' in the massing settings.`);
    const groups = stack.filter((g) => g.n > 0);
    if (!groups.length) throw new Error('A mass needs at least one floor.');
    doc.run('Floor Stack', () => doc.setEl(m.id, { stack: structuredClone(groups), floors: undefined, floorH: undefined, fn: undefined, floorFns: undefined }));
    return { mass: m.id, floors: groups.reduce((s, g) => s + g.n, 0) };
  },
};

export const APPLY_SUGGESTION: ActionDef<MassAction, { mass: string | null }> = {
  title: 'Apply a Massing Suggestion',
  description: 'A change a review suggests for a mass (by id or name): floors (number), floor_height (m), function (text: a function id), depth, length (m), rotate_deg, move_x_m, move_y_m, roof (text: flat, gable, hip or shed) or delete. One undo step, named by label. The result: the mass changed, or null when the change could not be made.',
  input: {
    type: 'object', additionalProperties: false, required: ['mass', 'param'],
    properties: { mass: { type: 'string' }, param: { enum: ['floors', 'floor_height', 'function', 'depth', 'length', 'rotate_deg', 'move_x_m', 'move_y_m', 'roof', 'delete'] }, number: { type: 'number' }, text: { type: 'string' }, label: { type: 'string' } },
  },
  example: ({ doc }) => ({ mass: doc.byCat('mass')[0]?.id || '', param: 'rotate_deg', number: 0, label: 'Turn by 0°' }),
  run: (input, { doc }) => ({ mass: applyAction(doc, input) }),
};
