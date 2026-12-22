// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The IFC worker: reads an IFC file with web-ifc off the page's thread, so the page keeps drawing and
// answering (with a progress panel and Cancel) while a large model loads. One worker per file; it is
// closed when the file is done, which hands all of web-ifc's memory (its WebAssembly heap can only grow
// while it lives) back to the browser. It reads what needs none of the readers the classes register
// (they live on the page with their plugins): a reference import, and a linked model.
//
// Messages in:  { type: 'import', file, snapshot, clientId, user }     a reference import into a copy of the project (./ifcImport.js docSnapshot)
//               { type: 'bake', file, name, core }                     a linked model, baked by the module `core` names (the caller's)
// Messages out: { type: 'progress', phase, done, total }
//               { type: 'done', result, records, removed }            the records the import made (applyRecords adds them)
//               { type: 'done', model }                               the baked model
//               { type: 'error', message }
                                                                        
                                                             

/** A request: a reference import into a copy of the project, or a linked model baked by the caller's module (core: its URL). */
                           
                                                                                         
                                                             
/** What a reference import sends back: its result, and the records it added or changed and those it removed. */
                                                                                                                                              
/** What a bake sends back: the baked model (the caller's module says what it is). */
                                                          
/** What the worker sends: progress, what it made, or why it failed. */
                                                                                                                           
/** The worker's globals, as the app's type check (which knows the page's) does not: its postMessage takes the buffers to transfer. */
                                                                                                  

self.window = self;

let modules = null;
const load = () => (modules ||= Promise.all([import('../../src/model/doc.js'), import('./ifcImport.js')]).then(([doc, imp]) => ({ ...doc, ...imp })));

const post = (m               , transfer                 = []) => (self              ).postMessage(m, transfer);

self.onmessage = async (e) => {
  const msg = e.data || {};
  try {
    const M = await load();
    const onProgress = (p          ) => post({ type: 'progress', ...p });
    onProgress({ phase: 'read', done: 0, total: msg.file.size });
    // the File itself: web-ifc reads it a slice at a time (FileReaderSync), never all at once
    let src = typeof (globalThis                                                    ).FileReaderSync === 'function' ? msg.file : new Uint8Array(await msg.file.arrayBuffer());
    if (msg.type === 'import') {
      const doc = new M.Doc(msg.snapshot, { clientId: msg.clientId, user: msg.user });
      doc.begin('Import IFC'); // kept open: its changes are what goes back to the page
      const result = await M.importIFC(src, doc, { mode: 'reference', views: false, onProgress });
      src = null;
      onProgress({ phase: 'send', done: 0, total: 1 });
      const { records, removed, transfer } = M.txRecords(doc);
      post({ type: 'done', result, records, removed }, transfer);
    } else if (msg.type === 'bake') {
      const url = new URL(msg.core, self.location.href);
      if (url.origin !== self.location.origin) throw new Error('The linked model cannot be read here.');
      const core = await import(url.href);
      const doc = core.scratchDoc();
      await M.importIFC(src, doc, { mode: 'reference', views: false, onProgress });
      src = null;
      onProgress({ phase: 'bake', done: 0, total: 1 });
      const model = core.bakeMeshes(doc, { kind: 'ifc', name: msg.name });
      post({ type: 'done', model }, core.bakedBuffers?.(model) || []);
    } else throw new Error(`unknown request ${msg.type}`);
  } catch (err) {
    post({ type: 'error', message: (err         )?.message || String(err) });
  }
};
