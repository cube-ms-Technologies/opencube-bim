// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Hosts. An element says its host in `hostId`: one id, or a list where it has several. What
// follows in the core, for every class:
//  - a host that is deleted takes what it hosts with it (deleteElements in ./ops.js)
//  - a host that is moved, turned or mirrored carries what it hosts: those elements get the same
//    transform. Not the ones whose class says they are placed by their host (`byHost` in
//    categories.register: a door on its wall, an edge profile on its slab, a layout's beam): their
//    place follows from the host anyway
//  - an element placed by its host is not turned on its own
// An annotation (an element of one view) that has a host is carried where its view is drawn in the
// model's own coordinates: a plan. In a section its point is in the section's coordinates, where a
// move or a turn in plan has no like: there it stays. So does an annotation whose class is not
// loaded: nothing says whether it is placed by its host.
import { categories } from '../kernel/api.js';
import { app } from '../ctx.js';
import { classTrait } from './foreign.js';
import type { Doc, ElementRec } from './doc.js';

/** The hosts of an element: the ids in its hostId. */
export const hostsOf = (e: ElementRec | null | undefined): string[] =>
  (e?.hostId == null ? [] : Array.isArray(e.hostId) ? e.hostId.filter(Boolean) : [e.hostId]);
/** The element's host: the first of its hosts where it has several (whose storey is the element's where it has none of its own). */
export const hostOf = (doc: Doc | null | undefined, e: ElementRec | null | undefined): ElementRec | undefined => doc?.el(hostsOf(e)[0]);
/** Is this element placed by its host (it has one, and its class says so)? */
export const placedByHost = (e: ElementRec | null | undefined): boolean => e?.hostId != null && !!categories.get(e.cat)?.byHost;
/** The field of an element's offset from its host, where its class says it has one (hostOffset, a tag's 'off'), else null. */
export const hostOffset = (e: ElementRec | null | undefined): string | null => categories.get(e?.cat)?.hostOffset || null;
// (what the project saved of a class whose plugin is not loaded, for an annotation that goes with its host)
const savedHostOffset = (e: ElementRec | null | undefined): boolean => !!e && !categories.has(e.cat) && !!classTrait(app.doc, e.cat, 'hostOffset');
/** Is this element an insert in its host, as its class says (insert: a door, a window, an opening in a wall)? */
export const isInsert = (e: ElementRec | null | undefined): boolean => !!categories.get(e?.cat)?.insert;
/**
 * Does this annotation go to the clipboard with its host, and is it pasted only with it: one placed by its host
 * at an offset of its own (hostOffset: a tag). Where its plugin is not loaded, what the project saved of its class
 * says it (classTrait in ./foreign.js).
 */
export const withHostOnly = (e: ElementRec | null | undefined): boolean => !!hostOffset(e) || savedHostOffset(e);

/**
 * `ids` with what their elements carry, after them: the elements hosted by one of them that are
 * not placed by their host, and what those carry in turn (in the order of the document).
 */
export function withCarried(doc: Doc, ids: Iterable<string>): string[] {
  const set = new Set(ids);
  const out = [...ids];
  for (let grew = true; grew;) {
    grew = false;
    for (const e of doc.elements()) {
      if (e.hostId == null || set.has(e.id) || placedByHost(e)) continue;
      // (an annotation outside a plan stays; so does one of a class that is not loaded: nothing says how it is placed)
      if (e.viewId && (!categories.get(e.cat) || doc.view(e.viewId)?.kind !== 'plan')) continue;
      if (hostsOf(e).some((h) => set.has(h))) { set.add(e.id); out.push(e.id); grew = true; }
    }
  }
  return out;
}
