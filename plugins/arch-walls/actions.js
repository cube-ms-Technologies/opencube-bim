// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The walls' commands that act on the selection, as actions (src/kernel/actions.js).
                                                                                                  

// What each action is given: the walls, by id.
                                   

const IDS             = { type: 'array', items: { type: 'string' } };
const wallsOf = (doc     , ids          ) => ids.filter((id) => doc.el(id)?.cat === 'wall');
const firstWall = ({ doc }               ) => ({ walls: doc.byCat('wall').slice(0, 1).map((w) => w.id) });

export const RESET_OUTLINE                                        = {
  title: 'Reset Wall Outline',
  description: 'The given walls\' edited outlines (elevation profiles) taken off: each is a plain wall again. The result: the walls that had one.',
  input: { type: 'object', additionalProperties: false, required: ['walls'], properties: { walls: IDS } },
  example: firstWall,
  run: ({ walls }, { doc }) => {
    const edited = wallsOf(doc, walls).filter((id) => doc.el(id)?.profile);
    if (edited.length) doc.run('Reset Wall Outline', () => { for (const id of edited) doc.setEl(id, { profile: undefined }); });
    return { reset: edited };
  },
};

export const DISCONNECT                                      = {
  title: 'Disconnect Top/Bottom',
  description: 'The given walls\' tops and bottoms no longer run under or stand on the roof, slab or ceiling they were connected to.',
  input: { type: 'object', additionalProperties: false, required: ['walls'], properties: { walls: IDS } },
  example: firstWall,
  run: ({ walls }, { doc }) => {
    const ids = wallsOf(doc, walls);
    doc.run('Disconnect', () => { for (const id of ids) doc.setEl(id, { attachTop: undefined, attachBase: undefined }); });
    return { walls: ids.length };
  },
};

export const TOGGLE_JOIN                                      = {
  title: 'Don\'t Join Ends',
  description: 'Each given wall\'s ends: where they join other walls they no longer do, and where they did not they join again.',
  input: { type: 'object', additionalProperties: false, required: ['walls'], properties: { walls: IDS } },
  example: () => ({ walls: [] }),
  run: ({ walls }, { doc }) => {
    const ids = wallsOf(doc, walls);
    doc.run('Don\'t Join Ends', () => {
      for (const id of ids) {
        const e = doc.el(id);
        if (e) doc.setEl(id, { noJoinA: !e.noJoinA, noJoinB: !e.noJoinB });
      }
    });
    return { walls: ids.length };
  },
};
