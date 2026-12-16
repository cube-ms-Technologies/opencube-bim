// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC files read in the background (the page's side of ./ifcWorker.js): one worker per file, with
// progress, Cancel (the worker is stopped at once), and the worker closed when the file is done so
// web-ifc's memory goes back to the browser. Where a worker cannot start, the work runs on the page as
// it used to (slower to show, the same result).
//
// A worker reads what needs none of the readers the classes register, which live on the page with their
// plugins: a reference import (everything as imported geometry, with the storeys and grids) and a linked
// model. A native import, made into walls, slabs and the rest by those readers, runs on the page.
import { docSnapshot, applyRecords, importIFC, releaseWebIFC } from './ifcImport.js';
import type { Doc } from '../../src/plugin/model.js';
import type { ImportResult, Progress } from './ifcImport.js';
import type { BakeDone, ImportDone, WorkerRequest } from './ifcWorker.js';

/** What a read in the background is told: how far it has got, and when it is cancelled. */
interface BackgroundOptions { onProgress?: (p: Progress) => void; signal?: AbortSignal }

const PHASES: { [phase: string]: string } = {
  read: 'Reading the file', parse: 'Parsing the IFC file', relations: 'Reading storeys, types and properties',
  walls: 'Converting walls', slabs: 'Converting slabs', columns: 'Converting columns', beams: 'Converting beams',
  footings: 'Converting footings', spaces: 'Converting spaces', inserts: 'Placing doors and windows', mep: 'Converting MEP runs and fittings',
  geometry: 'Reading geometry', send: 'Handing the model to the page', bake: 'Preparing the linked model', apply: 'Adding to the project',
  convert: 'Converting (the page waits until this file is done)',
};
/** What a phase of an import is, in words (a reader's own phase is called by its key). */
export const phaseLabel = (p: string) => PHASES[p] || `Converting ${p}`;

let workerBroken = false;
/** Whether files can be read in a worker here. */
export const canWorker = () => !workerBroken && typeof Worker !== 'undefined';

/** Run one request in a fresh worker. -> the worker's 'done' message. Rejects with an AbortError on
 *  Cancel, or { fallback: true } when no worker could start. */
function inWorker<T>(msg: WorkerRequest, { onProgress, signal }: BackgroundOptions = {}) {
  return new Promise<T>((resolve, reject) => {
    if (!canWorker()) { reject({ fallback: true }); return; }
    let w: Worker;
    try { w = new Worker(new URL('./ifcWorker.js', import.meta.url), { type: 'module' }); } catch { workerBroken = true; reject({ fallback: true }); return; }
    let heard = false;
    const end = () => { try { w.terminate(); } catch { /* gone */ } signal?.removeEventListener('abort', abort); };
    const abort = () => { end(); reject(new DOMException('Cancelled', 'AbortError')); };
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener('abort', abort);
    w.onmessage = (e) => {
      heard = true;
      const m = e.data || {};
      if (m.type === 'progress') onProgress?.(m);
      else if (m.type === 'done') { end(); resolve(m); }
      else if (m.type === 'error') { end(); reject(new Error(m.message)); }
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      end();
      // a module that cannot load in a worker: never heard from it, so run on the page instead
      if (!heard) { workerBroken = true; reject({ fallback: true }); } else reject(new Error(e.message || 'The import stopped unexpectedly (the browser may have run out of memory for it).'));
    };
    // the worker reads the file itself: the page never holds its bytes
    w.postMessage(msg);
  });
}

// Ids the worker gives new records: the project's client tag with another first letter, so they can
// never meet ids made on the page while the import runs.
function workerClient(doc: Doc) {
  const c = String(doc.clientId || 'local');
  return `${c[0] === 'w' ? 'x' : 'w'}${c.slice(1)}`;
}

/**
 * A reference import of an IFC file (everything as imported geometry, with storeys and grids) into a
 * project, in the background. One undoable step. opts: { onProgress({ phase, done, total }), signal, name }
 * -> the import's result
 */
export async function importInBackground(file: File, doc: Doc, { onProgress, signal, name = `Import IFC: ${file.name}` }: BackgroundOptions & { name?: string } = {}): Promise<ImportResult> {
  try {
    const m = await inWorker<ImportDone>({ type: 'import', file, snapshot: docSnapshot(doc), clientId: workerClient(doc), user: doc.user }, { onProgress, signal });
    onProgress?.({ phase: 'apply', done: 0, total: 1 });
    await new Promise((r) => setTimeout(r, 30)); // (let the panel say so before the page adds the records)
    applyRecords(doc, m.records, m.removed, name, m.result.newLevels || []);
    return m.result;
  } catch (e) {
    if (!(e as { fallback?: boolean })?.fallback) throw e;
  }
  // no worker: on the page
  onProgress?.({ phase: 'read', done: 0, total: 1 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  try { return await importIFC(bytes, doc, { mode: 'reference', onProgress }); } finally { releaseWebIFC(); }
}

/**
 * A linked IFC model read and baked in the background: the `.ifc` opener's bake (files.opener). core: the
 * URL of the caller's module (on this site) that bakes it, exporting scratchDoc(), bakeMeshes(doc, meta)
 * and bakedBuffers(model); it must load in a worker. opts: { core, onProgress, signal } -> the baked model
 */
export async function bakeInBackground(file: File, name: string, { core, onProgress, signal }: BackgroundOptions & { core?: string | URL } = {}): Promise<unknown> {
  if (!core) throw new Error('bakeInBackground: the module that bakes the model is needed');
  try {
    const m = await inWorker<BakeDone>({ type: 'bake', file, name, core: String(core) }, { onProgress, signal });
    return m.model;
  } catch (e) {
    if (!(e as { fallback?: boolean })?.fallback) throw e;
  }
  // no worker: on the page, with the same module
  const baker = await import(String(core));
  const doc = baker.scratchDoc();
  try { await importIFC(new Uint8Array(await file.arrayBuffer()), doc, { mode: 'reference', views: false, onProgress }); } finally { releaseWebIFC(); }
  return baker.bakeMeshes(doc, { kind: 'ifc', name });
}
