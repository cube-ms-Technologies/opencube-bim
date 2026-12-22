// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What drags on a selected dimension: its line and, in a plan or a 2D view, what constraints
// add where a plugin brings them (a padlock under each segment, EQ past the end: ./constraints.js). In a section or
// elevation (where the selection tool asks a class for its viewGrips only) the padlocks and EQ.
import { app } from '../../src/plugin.js';
import { constraints } from './constraints.js';
                                                                      
                                                      
                                                 

export function dimGrips(el               , v                             ) {
  const id = el.id;
  const off = el.off;
  const out         = !off ? [] : [{ id, p: off, drag: () => {}, overlay: (g, cur) => { if (cur) g.circle(cur, 0, { px: 5 }); }, drop: (cur) => app.doc.run('Move Dimension Line', () => app.doc.setEl(id, { off: cur })) }];
  if (v?.kind === 'plan' || v?.kind === 'drafting') out.push(...(constraints.grips?.(el, v) || []));
  return out;
}

export const dimViewGrips = (el               , v                             ) => (v?.kind === 'section' ? constraints.grips?.(el, v) || [] : []);
