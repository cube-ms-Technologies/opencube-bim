// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Flip Side as an action (src/kernel/actions.js).
                                                                  

export const FLIP_HAND = {
  title: 'Flip Door Side',
  description: 'Each given door hinged on its other side (its hand flipped). Elements that are not doors are left as they are.',
  input: { type: 'object', additionalProperties: false, required: ['doors'], properties: { doors: { type: 'array', items: { type: 'string' } } } },
  example: () => ({ doors: [] }),
  run: ({ doors }, { doc }) => {
    const ids = doors.filter((id) => doc.el(id)?.cat === 'door');
    doc.run('Flip Side', () => { for (const id of ids) doc.setEl(id, { flipHand: !doc.el(id)?.flipHand }); });
    return { doors: ids.length };
  },
}                                         ;
