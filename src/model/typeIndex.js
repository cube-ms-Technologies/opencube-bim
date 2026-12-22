// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A document's types by class (Doc.typesOfShared, Doc.typesOf), read from its records once and kept
// until its types next change (doc._typesRev counts the writes to them): code that asks for a class's
// types again and again, as an import or a list of types drawn again does, neither walks every type nor
// sorts them each time. A class's types are sorted the first time they are asked for in order.
                                             

/** The types of each class at one revision of the document's types: in its order, and sorted once asked for. */
                                                                                                           

const kept = new WeakMap                ();
const EMPTY                     = Object.freeze([]);

// typesOf's order: by the object a type is listed under, then by its name, a number in them by its
// value ("Wall 2" before "Wall 10"). (One collator for every comparison: localeCompare with options makes
// one for each, with the same result.)
const collator = new Intl.Collator(undefined, { numeric: true });
const byName = (a         , b         )         => collator.compare((a.family ?? '') + a.name, (b.family ?? '') + b.name);

function indexOf(doc     )            {
  let idx = kept.get(doc);
  if (!idx || idx.rev !== doc._typesRev) {
    const lists = new Map                   ();
    for (const t of doc.c.types.values()) {
      const list = lists.get(t.cat);
      if (list) list.push(t); else lists.set(t.cat, [t]);
    }
    idx = { rev: doc._typesRev, lists, sorted: new Map() };
    kept.set(doc, idx);
  }
  return idx;
}

/** A class's types in the document's order: one list, kept until the types change, not to be changed by whoever reads it. */
export const typesIn = (doc     , cat        )                     => indexOf(doc).lists.get(cat) || EMPTY;

/** A class's types in typesOf's order: one list, kept until the types change, not to be changed by whoever reads it. */
export function typesSorted(doc     , cat        )                     {
  const idx = indexOf(doc);
  let sorted = idx.sorted.get(cat);
  if (!sorted) { sorted = [...(idx.lists.get(cat) || EMPTY)].sort(byName); idx.sorted.set(cat, sorted); }
  return sorted;
}
