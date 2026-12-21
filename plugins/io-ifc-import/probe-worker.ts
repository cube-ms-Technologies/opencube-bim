// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Reads an IFC file away from the page (./probe.js): web-ifc opens it and works out its geometry, and the
// page is told it is done, or why not. A file web-ifc never finishes is stopped by the page, which ends
// this worker.
import { shareShells, tameTrims } from './trims.js';
import type { WebIfc } from './ifcImport.js';

self.onmessage = async ({ data }) => {
  try {
    const base = new URL('../../vendor/web-ifc/', import.meta.url).href;
    const W: WebIfc = await import(`${base}web-ifc-api.js`);
    const api = new W.IfcAPI();
    api.SetWasmPath(base, true);
    await api.Init(undefined, true); // single-threaded build (no cross-origin isolation needed)
    try { api.SetLogLevel?.(W.LogLevel?.LOG_LEVEL_OFF ?? 6); } catch { /* older builds */ }
    const model = api.OpenModel(data.bytes, { COORDINATE_TO_ORIGIN: false });
    if (model < 0) throw new Error('The file could not be read as IFC.');
    tameTrims(api, W, model); shareShells(api, W, model); // (as the import does)
    let meshes = 0;
    api.StreamAllMeshes(model, () => { meshes++; });
    try { api.CloseModel(model); } catch { /* already closed */ }
    self.postMessage({ ok: true, meshes });
  } catch (e) {
    // (web-ifc throws a C++ exception, which is not an Error, on a part of a file it cannot work out)
    self.postMessage({ ok: false, error: e instanceof Error ? e.message : 'web-ifc stopped on a part of the file that it could not work out' });
  }
};
