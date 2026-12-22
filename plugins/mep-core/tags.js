// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a tag says of the elements of the disciplines (the `tag` of a class's definition:
// categories.register in src/kernel/api.js). A discipline names the one that suits each class.
import { sizeLabel } from './network.js';
                                                                                       
                                                         
                                                  

/** What a tag says: where it goes, its lines, and the shape around them. */
                                                                                           

/** A run: its size, with the abbreviation of its system where it has one. */
export function runTag(_el               , g               , { doc }              )         {
  const anchor = g ? [(g.A[0] + g.B[0]) / 2, (g.A[1] + g.B[1]) / 2] : null;
  const size = g ? sizeLabel(g) : '';
  const abbr = g?.sysId ? doc.type(g.sysId)?.abbr : '';
  return { anchor, lines: [abbr ? `${abbr} ${size}` : size], shape: 'none' };
}

/** A piece of equipment or a fixture: its mark, or its family. */
export const markTag = (el               , g                , { type }                                         )         => ({ anchor: g?.p, lines: [el.mark || type?.family || ''], shape: 'box' });
