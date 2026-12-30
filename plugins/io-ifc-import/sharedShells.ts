// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Breps and surface models that share their shells, made one item before web-ifc works out any geometry. A file
// can write one closed shell and many thousands of breps of it, each an item of its own, and web-ifc triangulates
// the shell again for each. Items of the same kind with the same shells and the same style are the same solid, so
// the shapes that list them are made to list the first of them instead: listed more than once in one shape it is
// built once, and the import says so (./ifcShapes.ts).
// No imports but types: the worker that reads a file in the background (./probe-worker.ts) uses it too.
import type { WebIfc, WebIfcApi } from './ifcImport.js';

const REF = 5; // (a raw line's argument that is a reference to another line)
interface RawArg { type?: number; value?: unknown }
const isRef = (a: unknown): a is RawArg => (a as RawArg | null)?.type === REF;

/**
 * Makes each shape of the open model that lists a brep or a surface model whose shells (and style) are those of
 * one met before list that one instead. Returns how many items were taken for another.
 */
export function shareShells(api: WebIfcApi, W: WebIfc, model: number) {
  const each = (code: number | undefined, fn: (id: number, args: unknown[], raw: ReturnType<WebIfcApi['GetRawLineData']>) => void) => {
    if (code === undefined) return;
    const ids = api.GetLineIDsWithType(model, code);
    for (let i = 0; i < ids.size(); i++) {
      const id = ids.get(i);
      let raw: ReturnType<WebIfcApi['GetRawLineData']>;
      try { raw = api.GetRawLineData(model, id); } catch { continue; }
      if (Array.isArray(raw?.arguments)) fn(id, raw.arguments, raw);
    }
  };
  // the items by what they are made of
  const alike = new Map<string, number[]>();
  const kinds = [W.IFCFACETEDBREP, W.IFCFACETEDBREPWITHVOIDS, W.IFCADVANCEDBREP, W.IFCADVANCEDBREPWITHVOIDS,
    W.IFCSHELLBASEDSURFACEMODEL, W.IFCFACEBASEDSURFACEMODEL];
  for (const code of kinds) {
    each(code, (id, args) => {
      const key = `${code}|${JSON.stringify(args)}`;
      const had = alike.get(key);
      if (had) had.push(id); else alike.set(key, [id]);
    });
  }
  const groups = [...alike.values()].filter((g) => g.length > 1);
  if (!groups.length) return 0;
  // (of those, the ones styled alike: a style is given to an item by a line that names it)
  const styles = new Map<number, string>();
  each(W.IFCSTYLEDITEM, (_id, [item, style]) => {
    if (isRef(item)) styles.set(Number(item.value), `${styles.get(Number(item.value)) ?? ''}${JSON.stringify(style)}`);
  });
  const same = new Map<number, number>(); // item -> the first like it
  for (const group of groups) {
    const first = new Map<string, number>();
    for (const id of group) {
      const style = styles.get(id) ?? '';
      const f = first.get(style);
      if (f === undefined) first.set(style, id); else same.set(id, f);
    }
  }
  if (!same.size) return 0;
  each(W.IFCSHAPEREPRESENTATION, (_id, args, raw) => {
    const items = args[3];
    if (!Array.isArray(items)) return;
    let changed = false;
    for (const it of items as RawArg[]) {
      const to = isRef(it) ? same.get(Number(it.value)) : undefined;
      if (to !== undefined) { it.value = to; changed = true; }
    }
    if (changed) api.WriteRawLineData(model, raw);
  });
  return same.size;
}
