// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The types an import finds and makes (Importer.getType). A class's types, and the family and name of
// each (a type it makes is named apart from them), are read from the document once and then kept as the
// import adds types, instead of being asked of the document, and sorted, for each type it makes. They are
// read again when anything else has changed the document's types (doc._typesRev counts the writes to them).
                                                              

/** A class's types in the document's order, and `${family}|${name}` of each. */
                                                      

// for each document: the revision of its types that what is known of them is good for, and each class's
const kept = new WeakMap                                              ();

/** A class's types in the document's order, and the family and name of each, as the document has them now. */
export function knownTypes(doc     , cat        )        {
  let k = kept.get(doc);
  if (!k || k.rev !== doc._typesRev) { k = { rev: doc._typesRev, of: new Map() }; kept.set(doc, k); }
  let known = k.of.get(cat);
  if (!known) {
    const list = [...doc.typesOfShared(cat)];
    known = { list, used: new Set(list.map((x) => `${x.family}|${x.name}`)) };
    k.of.set(cat, known);
  }
  return known;
}

/** The first of a class's types that `match` takes, in the order of doc.typesOf. */
export function findType(doc     , cat        , match                         )                      {
  const found = knownTypes(doc, cat).list.filter(match);
  return found.length > 1 ? doc.typesOf(cat).find(match) : found[0]; // (of several, the one typesOf puts first)
}

/** Adds a type to the document, and to what is known of its class. */
export function addType(doc     , draft         )          {
  const k = kept.get(doc), rev = doc._typesRev, fresh = k?.rev === rev && !doc.c.types.has(draft.id);
  const t = doc.add('types', draft);
  // a new type is one write, and goes last in the document's order: what is known is all there is again
  if (k && fresh && doc._typesRev === rev + 1) {
    const known = k.of.get(t.cat);
    if (known) { known.list.push(t); known.used.add(`${t.family}|${t.name}`); }
    k.rev = doc._typesRev;
  }
  return t;
}
