// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Permissions: what the current user may change, asked in one place.
//
// The document decides (src/model/doc.js): edit rules registered with doc.editRules answer
// canEdit(coll, id, field, user), and validators registered with doc.validators can refuse a whole
// change set before it is committed or applied. Out of the box there are no rules and everything
// is allowed. This file turns those answers into what the interface needs: is this property
// read-only, may this tool start, is this command available.
//
//   doc.editRules.register((coll, id, field, user, doc, draft) => 'reason' | undefined)
//       id: the record's id, or null for a record about to be made (then `draft` is what is
//       known of it, e.g. { cat: 'wall' }); field: the field, or undefined for the whole record
//   doc.validators.register((changeSet, user, { doc, remote }) => 'reason' | undefined)
import type { CollectionName } from '../plugin-api/model.js';
import type { ChangeSet } from './changes.js';
import type { Doc } from '../model/doc.js';

/** An edit rule (doc.editRules): why `user` may not edit this field of this record, or nothing (id null: a record about to be made, `draft` what is known of it; field undefined: the whole record). */
export type EditRule = (coll: CollectionName, id: string | null, field: string | undefined, user: string, doc: Doc, draft?: object) => string | false | null | undefined | void;
/** A validator (doc.validators): why a change set may not be committed or applied, or nothing. */
export type Validator = (changeSet: ChangeSet, user: string, ctx: { doc: Doc; remote: boolean }) => string | false | null | undefined | void;

/** Which collection holds this record? */
export function collOf(doc: Doc, rec: { readonly id: string }): CollectionName {
  for (const coll of ['elements', 'views', 'types', 'materials', 'families', 'meta', 'files', 'assets'] as const) if (doc.c[coll].get(rec?.id) === rec) return coll;
  return 'elements';
}

/** Why `field` of these records cannot be edited (the first reason found), or null. */
export function fieldReason(doc: Doc | null | undefined, recs: Iterable<{ readonly id: string }>, field?: string): string | null {
  if (!doc?.editRules.size) return null;
  for (const rec of recs) {
    const why = doc.whyNotEdit(collOf(doc, rec), rec.id, field);
    if (why) return why;
  }
  return null;
}

/** Why a record like `draft` ({ cat, ... }) cannot be made in `coll`, or null. */
export function createReason(doc: Doc | null | undefined, coll: CollectionName, draft: object): string | null {
  if (!doc?.editRules.size) return null;
  return doc.editRules.firstReason(coll, null, undefined, doc.user, doc, draft);
}

/** Why this tool cannot start (it makes elements of a class the user may not edit), or null. */
export function toolReason(doc: Doc | null | undefined, tool: { creates?: string; cat?: string } | null | undefined) {
  const cat = tool?.creates || tool?.cat;
  return cat ? createReason(doc, 'elements', { cat }) : null;
}

/** Why this command is not available to the user right now, or null. `c`: its definition ({ creates: cat }). */
export function commandReason(doc: Doc | null | undefined, c: { creates?: string } | null | undefined) {
  return c?.creates ? createReason(doc, 'elements', { cat: c.creates }) : null;
}
