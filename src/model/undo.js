// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Undo and redo (Doc.undo, Doc.redo in src/model/doc.js): what undoes a list of changes, given the records
// as they are now.
import { clone, same, writesOf, withField } from '../kernel/changes.js';
                                                                

/**
 * What undoes `list` now: only the fields it wrote, and only where nobody has written since (`now` gives a
 * record as it is). Returns { changes, skipped: [{ coll, id, field?, why }] }.
 */
export function invertChanges(list          , now                                             )                                            {
  const changes           = [], skipped            = [];
  for (const ch of [...list].reverse()) {
    const { coll, id } = ch;
    if (ch.dropped) { skipped.push({ coll, id, why: 'deleted' }); continue; }
    const cur = now(coll, id);
    if (ch.before === undefined) {
      // we made the record: take it out, unless someone has changed it since
      if (cur === undefined) skipped.push({ coll, id, why: 'deleted' });
      else if (!same(cur, ch.after)) skipped.push({ coll, id, why: 'changed' });
      else changes.push({ coll, id, before: cur, after: undefined });
    } else if (ch.after === undefined) {
      // we removed it: put it back, unless it is there again
      if (cur !== undefined) skipped.push({ coll, id, why: 'changed' });
      else changes.push({ coll, id, before: undefined, after: clone(ch.before) });
    } else if (cur === undefined) {
      skipped.push({ coll, id, why: 'deleted' });
    } else {
      let next      = cur;
      for (const w of writesOf(ch)) {
        const mine = w.has ? w.field in cur && same(cur[w.field], w.value) : !(w.field in cur);
        if (!mine) { skipped.push({ coll, id, field: w.field, why: 'changed' }); continue; }
        next = withField(next, w.field, w.had, clone(w.prev));
      }
      if (next !== cur) changes.push({ coll, id, before: cur, after: next });
    }
  }
  return { changes, skipped };
}
