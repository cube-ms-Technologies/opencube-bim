// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// web-ifc for the IFC importer (./ifcImport.js, which gives these on): loaded once, the page's own or,
// under Node (a script, a test, the actions run headless), Node's build; given back when a file is done
// with; and what reading a file with it threw, as an Error a user reads.
import type * as WebIFC from '../../vendor/web-ifc/web-ifc-api.js';

/** web-ifc's IfcAPI (vendor/web-ifc). */
export type WebIfcApi = WebIFC.IfcAPI;
/**
 * The web-ifc module: IfcAPI, its log levels, and the type code of each IFC class by its name in
 * capitals (W.IFCWALL; looked up by a name given, undefined for a class it does not have).
 */
export type WebIfc = typeof WebIFC & { readonly [ifcClass: string]: number | undefined };

let apiPromise: Promise<{ api: WebIfcApi; W: WebIfc }> | null = null;

// Browser: vendor/web-ifc relative to this module. Node tests pass { api, W } in opts.
export async function loadWebIFC(opts: { api?: WebIfcApi; W?: WebIfc } = {}) {
  if (opts.api && opts.W) return { api: opts.api, W: opts.W };
  if (!apiPromise) {
    apiPromise = (async () => {
      // under Node (a script, a test, the actions run headless) its own build of the parser
      if ((globalThis as typeof globalThis & { process?: { versions?: { node?: string } } }).process?.versions?.node) {
        const { createRequire } = await import('node:module' as string); // (Node's own module: not one of the app's, whose types are checked)
        const W: WebIfc = createRequire(import.meta.url)('../../vendor/web-ifc/node/web-ifc-api-node.js');
        const api = new W.IfcAPI();
        api.SetWasmPath(decodeURIComponent(new URL('../../vendor/web-ifc/node/', import.meta.url).pathname), true);
        await api.Init();
        return { api, W };
      }
      const base = new URL('../../vendor/web-ifc/', import.meta.url).href;
      const W: WebIfc = await import(`${base}web-ifc-api.js`);
      const api = new W.IfcAPI();
      api.SetWasmPath(base, true);
      await api.Init(undefined, true); // single-threaded build (no cross-origin isolation needed)
      return { api, W };
    })();
    apiPromise.catch(() => { apiPromise = null; });
  }
  return apiPromise;
}

/** Drop the page's own web-ifc, so its WebAssembly memory (which grows to the largest file read and
 *  never shrinks) can be given back: after a file is read on the page. The next read loads it again. */
export function releaseWebIFC() { apiPromise = null; }

/**
 * What reading a file threw, as an Error a user reads. web-ifc throws a C++ exception, which is not an
 * Error, on a part of a file it cannot work out; a fault in its WebAssembly (memory out of bounds) or a
 * stack that ran out in it (a file whose parts refer to one another in a loop) can leave it broken, and
 * every file read after with it would fail. So after any failure the next file is read with a web-ifc
 * of its own.
 */
export function readFailure(e: unknown, opening = false): Error {
  releaseWebIFC();
  if (e instanceof RangeError && /call stack/i.test(e.message)) {
    return new Error('The file could not be read as IFC: its parts refer to one another more deeply than web-ifc can follow (in a loop, it may be).');
  }
  if (e instanceof Error && (opening || e instanceof WebAssembly.RuntimeError)) return new Error(`The file could not be read as IFC (${e.message}).`);
  return e instanceof Error ? e : new Error('The file could not be read as IFC: web-ifc stopped on a part of it that it could not work out.');
}

/** How many bytes a file has. */
export const sizeOf = (file: Uint8Array | Blob) => (file instanceof Uint8Array ? file.byteLength : file.size);
/**
 * A value web-ifc read, as it is. On a damaged entity web-ifc can take a text's length from the wrong place and
 * give all its memory from there on as the text (140 MB for a system's name): a text longer than the whole file
 * (size, in bytes) is not in the file, and the file is refused rather than imported with it.
 */
export function textOf<T>(value: T, size: number | undefined): T {
  if (typeof value !== 'string' || size === undefined || value.length <= size) return value;
  throw new Error('The file could not be read as IFC: a text in it is damaged, so that web-ifc reads on past its end.');
}
