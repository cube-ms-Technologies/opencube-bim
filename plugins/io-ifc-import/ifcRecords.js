// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An import in a worker (./ifcWorker.js) imports into a copy of the project's records that the import reads (docSnapshot: types,
// materials, views, settings, storeys and grids; no other elements and no blobs), keeps its edit open and
// sends back what the edit made (txRecords); the page adds those records in one undoable step
// (applyRecords), with the plan views of the storeys it made (made on the page, where the kinds of plan
// are registered).
import { planView } from '../../src/plugin/model.js';
                                                                            

/** The plans a storey the import makes gets (applyRecords, and ./ifcImport.js where it makes them itself). */
export const LEVEL_PLANS = ['floor', 'ceiling', 'structural'];

const SNAPSHOT_CATS = new Set(['level', 'grid']);
export function docSnapshot(doc     ) {
  const json = doc.toJSON({ blobs: false });
  const els                               = {};
  for (const [id, rec] of Object.entries(json.elements || {})) if (SNAPSHOT_CATS.has(rec.cat)) els[id] = rec;
  json.elements = els;
  json.files = {}; json.assets = {}; json.families = {}; // (not read by the import)
  delete json.shapes;
  return json;
}

/** The records an open transaction added or changed, the ones it removed, and the buffers of any typed
 *  arrays among them, to transfer with them. */
export function txRecords(doc     ) {
  const records                             = [], removed                               = [], transfer = new Set                 ();
  for (const ch of doc.tx?.changes.values() || []) {
    const rec = doc.c[ch.coll].get(ch.id);
    if (rec === undefined) { if (ch.before !== undefined) removed.push({ coll: ch.coll, id: ch.id }); continue; }
    records.push({ coll: ch.coll, rec });
    const pos = (rec              ).mesh?.pos;
    if (ArrayBuffer.isView(pos) && pos.byteOffset === 0 && pos.byteLength === pos.buffer.byteLength) transfer.add(pos.buffer);
  }
  return { records, removed, transfer: [...transfer] };
}

/** Add what an import made to the project, as one undoable step, with the plan views of the storeys it made. */
export function applyRecords(doc     , records                            , removed                               = [], name = 'Import IFC', newLevels           = []) {
  doc.run(name, () => {
    for (const { coll, rec } of records) doc.adopt(coll, rec);
    for (const { coll, id } of removed) doc.remove(coll, id);
    for (const id of newLevels) if (doc.level(id)) for (const sub of LEVEL_PLANS) doc.add('views', planView(doc, id, sub));
  });
}
