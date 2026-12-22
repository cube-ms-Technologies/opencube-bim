// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Lists of things people edit one at a time (revisions, issues, proposals...), kept as one meta
// record per item rather than one record holding the list, so that two people changing different
// items never write over each other (an array field is merged as a whole: contract rule 8).
//   meta '<kind>:<item id>'   { ...the item, item: <item id>, order }
// `order` is the item's place: where it was made, unless the list is reordered.
// Each function takes the document as the plugin API declares it: the project's document is one, and
// so is what an action or an annotation is handed.
                                                                    
                                                     

/** An item of such a list: its own id, and its fields. */
                                          
             
 

export const itemRecordId = (kind        , id        )         => `${kind}:${id}`;
// (an item record with no item id: the id its record's id holds, `${kind}:${id}`)
const fromRecord = ({ id, item, order, ...rest }               )       => ({ ...rest, id: item ?? id.slice(id.indexOf(':') + 1) });

/**
 * The items of a kind, in their order.
 */
export function items(doc                        , kind        )         {
  const pre = `${kind}:`, out                  = [];
  for (const [rid, r] of doc?.c.meta || []) if (rid.startsWith(pre)) out.push(r);
  const byItem = (a               , b               ) => { const x = a.item ?? '', y = b.item ?? ''; return x < y ? -1 : x > y ? 1 : 0; };
  return out.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || byItem(a, b)).map(fromRecord);
}
export const itemById = (doc                        , kind        , id        )              => { const r = doc?.c.meta.get(itemRecordId(kind, id)); return r ? fromRecord(r) : null; };

/**
 * Make an item's record these fields (inside a transaction), writing only what changed. A new item
 * goes after the others unless order says where; an existing one keeps its place.
 */
export function putItem(doc     , kind        , item      , order         )       {
  const rid = itemRecordId(kind, item.id);
  const cur = doc.c.meta.get(rid);
  const { id, ...fields } = item;
  if (!cur) {
    const last = Math.max(-1, ...[...doc.c.meta.values()].filter((r) => r.id.startsWith(`${kind}:`)).map((r) => r.order ?? 0));
    doc.add('meta', { id: rid, ...fields, item: id, order: order ?? last + 1 });
    return;
  }
  const want             = { ...fields, item: id, order: order ?? cur.order };
  const patch             = {};
  for (const [k, v] of Object.entries(want)) if (JSON.stringify(cur[k]) !== JSON.stringify(v)) patch[k] = v;
  for (const k of Object.keys(cur)) if (k !== 'id' && !(k in want)) patch[k] = undefined;
  if (Object.keys(patch).length) doc.patch('meta', rid, patch);
}
/** Change some fields of an item (inside a transaction). */
export function patchItem(doc     , kind        , id        , patch            )       {
  const rid = itemRecordId(kind, id);
  if (doc.c.meta.has(rid)) doc.patch('meta', rid, patch);
}
/** Take an item out (inside a transaction). */
export function removeItem(doc     , kind        , id        )       {
  const rid = itemRecordId(kind, id);
  if (doc.c.meta.has(rid)) doc.remove('meta', rid);
}

/**
 * Make the items of a kind these, in this order (inside a transaction): new ones added, missing
 * ones removed, the rest changed only where they differ.
 */
export function setItems(doc     , kind        , list        )       {
  const keep = new Set(list.map((it) => it.id));
  for (const it of items(doc, kind)) if (!keep.has(it.id)) removeItem(doc, kind, it.id);
  list.forEach((it, order) => { putItem(doc, kind, structuredClone(it), order); });
}

/** The same as listToItems, on the meta collection itself (a Map), for the core's own lists as a project loads. */
export function listToItemsIn(meta                  , oldId        , kind        , field = 'list')          {
  const old = meta.get(oldId);
  if (!old || !Array.isArray(old[field])) return false;
  old[field].forEach((it      , order        ) => { const rid = itemRecordId(kind, it.id); const { id, ...rest } = it; if (!meta.has(rid)) meta.set(rid, { id: rid, ...rest, item: id, order }); });
  const { [field]: gone, ...keep } = old;
  if (Object.keys(keep).some((k) => k !== 'id')) meta.set(oldId, keep       ); else meta.delete(oldId);
  return true;
}

/**
 * For a plugin's migrate: the list in meta record `oldId` (field `field`) as records of its items,
 * in its order. The old record goes, or keeps its other fields where it has any.
 */
export function listToItems(json             , oldId        , kind        , field = 'list')       {
  const meta = json.meta, old = meta?.[oldId];
  if (!meta || !old || !Array.isArray(old[field])) return;
  old[field].forEach((it      , order        ) => { const rid = itemRecordId(kind, it.id); const { id, ...rest } = it; meta[rid] = { id: rid, ...rest, item: id, order }; });
  const { [field]: gone, ...keep } = old;
  if (Object.keys(keep).some((k) => k !== 'id')) meta[oldId] = keep       ; else delete meta[oldId];
}
