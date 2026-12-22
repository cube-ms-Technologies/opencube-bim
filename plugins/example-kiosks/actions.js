// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The kiosks' actions: what a script, a test or another plugin can do with kiosks without the
// interface (docs/PLUGINS.md, Actions). Each input is checked against its schema before the action
// runs; each returns plain data, and the one that edits does so in one transaction, one undo step.
import { ensureKiosks } from './catalog.js';
                                                              

                                                                                             

const add                                               = {
  title: 'Add Kiosk',
  description: 'Adds a kiosk on a storey at a point (mm), of a side and turned by an angle (degrees).',
  input: {
    type: 'object', required: ['storey', 'x', 'y'], additionalProperties: false,
    properties: {
      storey: { type: 'string', minLength: 1 },
      x: { type: 'number' },
      y: { type: 'number' },
      side: { type: 'number', minimum: 500, maximum: 20000 },
      rotation: { type: 'number', minimum: -360, maximum: 360 },
    },
  },
  example: (ctx) => ({ storey: ctx.doc.levels()[0]?.id ?? '', x: 0, y: 0, side: 2400 }),
  run(input, { doc }) {
    if (doc.el(input.storey)?.cat !== 'level') throw new Error(`There is no storey '${input.storey}'.`);
    let id = '';
    doc.run('Add Kiosk', () => {
      ensureKiosks(doc);
      id = doc.addEl({
        cat: 'kiosk', typeId: doc.defaultType('kiosk')?.id ?? 'kt-std', levelId: input.storey, p: [input.x, input.y],
        rot: ((input.rotation || 0) * Math.PI) / 180, ...(input.side ? { side: input.side } : {}),
      }).id;
    });
    return { id };
  },
};

const count                                                         = {
  title: 'Count Kiosks',
  description: 'How many kiosks the project has, on one storey or on all of them.',
  input: { type: 'object', additionalProperties: false, properties: { storey: { type: 'string' } } },
  example: () => ({}),
  run: (input, { doc }) => ({ n: doc.byCat('kiosk').filter((k                        ) => !input.storey || k.levelId === input.storey).length }),
};

export const KIOSK_ACTIONS = { 'kiosks.add': add, 'kiosks.count': count };
