// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Remove Beam Layout as an action (src/kernel/actions.js); the command asks whether to keep the beams.
import { removeLayout, layoutMembers } from './beamLayout.js';
                                                                  

export const REMOVE_BEAM_LAYOUT = {
  title: 'Remove Beam Layout',
  description: 'Removes the beam layouts given (by their own ids, or by one of their beams\'): their beams stay as ordinary beams (keepBeams, the default) or are deleted with them. The result: how many layouts and beams.',
  input: { type: 'object', additionalProperties: false, required: ['items'], properties: { items: { type: 'array', items: { type: 'string' } }, keepBeams: { type: 'boolean' } } },
  example: () => ({ items: [] }),
  run: ({ items, keepBeams = true }, { doc }) => {
    const ids = new Set        ();
    for (const id of items) {
      const e = doc.el(id);
      if (e?.cat === 'beamLayout') ids.add(e.id);
      else if (e?.cat === 'beam' && doc.el(e.hostId          )?.cat === 'beamLayout') ids.add(e.hostId          );
    }
    const beams = [...ids].reduce((s, id) => s + layoutMembers(doc, id).length, 0);
    if (ids.size) doc.run('Remove Beam Layout', () => { for (const id of ids) removeLayout(doc, id, keepBeams); });
    return { layouts: ids.size, beams };
  },
}                                                              ;
