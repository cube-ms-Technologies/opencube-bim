// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Tag All as an action (src/kernel/actions.js): a tag for each element of the classes given that a
// plan shows and has no tag in it. The command passes the elements the plan on screen shows (it
// knows what is hidden there for the moment); without them, the action works out what the plan shows.
import { keptPlans } from '../../src/plugin/views.js';
                                                                        
                                                                 
import { newTagOff } from './draw.js';
                                                                              

// the plans it looks at, kept between runs so that a run after an edit draws again only what it reaches
const planOf = keptPlans();

export const TAG_ALL                                                                                    = {
  title: 'Tag All',
  description: 'A tag for each element of the classes given (else doors, windows and rooms) that the plan view shows on its own storey'
    + ' and has no tag in it yet (hosts: the elements to consider, else every one the plan shows). The result: the tags made.',
  input: {
    type: 'object', additionalProperties: false, required: ['view'],
    properties: { view: { type: 'string' }, cats: { type: 'array', items: { type: 'string' } }, hosts: { type: 'array', items: { type: 'string' } } },
  },
  example: ({ doc }) => ({ view: [...doc.c.views.values()                        ].find((v) => v.kind === 'plan')?.id || '' }),
  run: ({ view, cats = ['door', 'window', 'room'], hosts }, { doc, regen }) => {
    const v = doc.view(view);
    if (v?.kind !== 'plan') throw new Error(`There is no plan view '${view}'.`);
    if (!hosts) {
      // what the plan shows on its own storey (not the background storey's elements)
      const seen = new Set        ();
      for (const it of planOf(doc            , regen              , v).items || []) if (it.id && !it.under) seen.add(it.id);
      hosts = [...seen];
    }
    const tagged = new Set(doc.byCat('tag').filter((t) => t.viewId === view).map((t) => t.hostId));
    const els = hosts.map((id) => doc.el(id)).filter((e) => e !== undefined).filter((e) => cats.includes(e.cat) && !tagged.has(e.id));
    const made           = [];
    const add = (e                      ) => (doc            ).addEl({ cat: 'tag', viewId: view, hostId: e.id, off: newTagOff(doc, regen, e, v.scale) }).id;
    if (els.length) doc.run('Tag All', () => { for (const e of els) made.push(add(e)); });
    return { ids: made };
  },
};
