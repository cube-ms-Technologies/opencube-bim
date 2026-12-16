// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a tag reads of its element (the class says it), and where a new tag of a door or window sits.
import { categories } from '../kernel/api.js';
import type { PointLike } from '../core/geom.js';
import type { Doc, TypeRec } from '../model/doc.js';
import type { Geo, Regen } from '../geometry/regen.js';
import type { ElementRecord } from '../plugin-api/declared.js';

/** What the class of an element says a tag of it reads and where it sits (`tag` in categories.register, src/kernel/api.js). */
export interface TagSays {
  /** Where the tag points (null: nowhere, there is nothing to tag). */
  anchor: PointLike | null | undefined;
  lines: string[];
  shape?: 'box' | 'hex' | 'none';
  rot?: number;
  bold?: boolean;
  /** Where a new tag goes from the anchor, at a scale. */
  off?(scale: number): PointLike;
  /** The field a double-click on the tag edits. */
  edit?: { field: string; name: string };
}

/** A tag's content: what its element's class says, its blank lines after the first left out. */
export interface TagContent extends TagSays {
  anchor: PointLike;
  shape: 'box' | 'hex' | 'none';
  cat: string;
  rot: number;
}

// The class's `tag`, as it is called here (type: null for an element without one).
type TagFn = (el: ElementRecord, geo: Geo | null, ctx: { doc: Doc; type: TypeRec | null | undefined }) => TagSays | null | undefined;

/** How far a new tag of a door or window sits from the wall's face, in mm at 1:100. */
export const TAG_OFF = 600;

/**
 * A tag's anchor, label lines and shape, as the class of its element says them (`tag` in its
 * definition), or null when the element is gone or its class says nothing.
 */
export function tagContent(doc: Doc, regen: Regen, tag: ElementRecord): TagContent | null {
  const el = doc.el(tag.hostId as string);
  const says = el && categories.get(el.cat)?.tag as TagFn | undefined;
  if (!says) return null;
  const g = regen.get(el.id);
  const c = says(el, g, { doc, type: el.typeId ? doc.type(el.typeId) : null });
  if (!c?.anchor) return null;
  return { ...c, lines: c.lines.filter((l, i) => l !== '' || i === 0), shape: c.shape || 'box', cat: el.cat, rot: c.rot || 0 } as TagContent;
}
