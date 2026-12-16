// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Reset Facade Grid as an action (src/kernel/actions.js).
import { isFacade, resetFacadeGrid } from './facadeEdit.js';
import type { ActionDef } from '../../src/plugin-api/declared.js';

export const RESET_GRID: ActionDef<{ walls: string[] }, { reset: string[] }> = {
  title: 'Reset Facade Grid',
  description: 'The given curtain walls\' grids follow their type\'s layout again (the lines, segments, panels and bars edited on each are let go). The result: the walls that had an edited grid.',
  input: { type: 'object', additionalProperties: false, required: ['walls'], properties: { walls: { type: 'array', items: { type: 'string' } } } },
  example: ({ doc }) => ({ walls: doc.byCat('wall').filter((w) => isFacade(doc, w)).slice(0, 1).map((w) => w.id) }),
  run: ({ walls }, { doc }) => {
    const ids = walls.filter((id) => { const el = doc.el(id); return isFacade(doc, el) && !!el?.facade; });
    if (ids.length) doc.run('Reset Facade Grid', () => { for (const id of ids) resetFacadeGrid(doc, id); });
    return { reset: ids };
  },
};
