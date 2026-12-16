// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a tag says of the elements of the disciplines (the `tag` of a class's definition:
// categories.register in src/kernel/api.js). A discipline names the one that suits each class.
import { sizeLabel } from './network.js';
import type { Doc, ElementRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { Vec2 } from '../../src/plugin/geometry.js';
import type { CompGeo, RunGeo } from './regen.js';

/** What a tag says: where it goes, its lines, and the shape around them. */
export interface MEPTag { anchor: Vec2 | null | undefined; lines: string[]; shape: string }

/** A run: its size, with the abbreviation of its system where it has one. */
export function runTag(_el: ElementRecord, g: RunGeo | null, { doc }: { doc: Doc }): MEPTag {
  const anchor = g ? [(g.A[0] + g.B[0]) / 2, (g.A[1] + g.B[1]) / 2] : null;
  const size = g ? sizeLabel(g) : '';
  const abbr = g?.sysId ? doc.type(g.sysId)?.abbr : '';
  return { anchor, lines: [abbr ? `${abbr} ${size}` : size], shape: 'none' };
}

/** A piece of equipment or a fixture: its mark, or its family. */
export const markTag = (el: ElementRecord, g: CompGeo | null, { type }: { type: TypeRecord | null | undefined }): MEPTag => ({ anchor: g?.p, lines: [el.mark || type?.family || ''], shape: 'box' });
