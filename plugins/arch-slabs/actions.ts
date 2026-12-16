// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Reset Shape as an action (src/kernel/actions.js).
import type { ActionDef } from '../../src/plugin-api/declared.js';

export const RESET_SHAPE: ActionDef<{ slabs: string[] }, { reset: string[] }> = {
  title: 'Reset Slab Shape',
  description: 'The given slabs\' tops made flat again (their shape points taken off). The result: the slabs that had a shape.',
  input: { type: 'object', additionalProperties: false, required: ['slabs'], properties: { slabs: { type: 'array', items: { type: 'string' } } } },
  example: ({ doc }) => ({ slabs: doc.byCat('floor').slice(0, 1).map((s) => s.id) }),
  run: ({ slabs }, { doc }) => {
    const ids = slabs.filter((id) => doc.el(id)?.cat === 'floor' && doc.el(id)?.spts);
    if (ids.length) doc.run('Reset Shape', () => { for (const id of ids) doc.setEl(id, { spts: undefined }); });
    return { reset: ids };
  },
};
