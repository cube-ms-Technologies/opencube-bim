// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How much geometry an IFC file asks the import to build, and what of it is built once. A shape lists
// its items (solids, face sets, mapped items that place another shape's items); a file can list the
// same item many thousands of times in one shape, and each listing would be built and kept again,
// stacked on itself. An item listed more than once at the same place is built once (the import says
// so), and a file whose shapes list more items, or make more triangles, than the import can build,
// or than a file of its size may ask for, is refused, with the element and the limit named, before
// the project is changed.
import type { FlatMesh, Id, IfcEntity } from './ifcTypes.js';
import type { Importer } from './ifcImport.js';

/**
 * What a file may ask the import to build. items: the most items one shape may list, a mapped item counted as
 * the items of the shape it places, however deep (web-ifc builds each placement); the largest shapes of models
 * from other programs list a few thousand. modelItems: the most the shapes of all a file's elements may list
 * together. triangles: the most triangles one element's geometry may have once built (a terrain of a square
 * kilometre surveyed every half metre has eight million). modelTriangles: the most the geometry kept for a
 * whole file may have, more than a browser tab can hold.
 * And, so that a file of a few kilobytes cannot ask for as much as one of many megabytes, what a file may ask for
 * each kilobyte of it: itemsPerKB, trianglesPerKB. The densest of fifty public sample files and models of other
 * programs has 0.75 items and 55 triangles a kilobyte; one that is little but placements of a chair of a hundred parts
 * and five thousand triangles has some 200 and 10,000. fewItems, fewTriangles: what a file of any size may have.
 * (The tests lower them to reach them with small files.)
 */
export const LIMITS = {
  items: 100000, modelItems: 5000000, triangles: 10000000, modelTriangles: 30000000,
  itemsPerKB: 10000, trianglesPerKB: 20000, fewItems: 100000, fewTriangles: 400000,
};
/** What the shapes of a file of this size (bytes) may list and have built, all together. */
export function budgets(size = Infinity) {
  const kb = size / 1024;
  const items = Math.min(LIMITS.modelItems, Math.max(LIMITS.fewItems, Math.ceil(kb * LIMITS.itemsPerKB)));
  const triangles = Math.min(LIMITS.modelTriangles, Math.max(LIMITS.fewTriangles, Math.ceil(kb * LIMITS.trianglesPerKB)));
  return { items, triangles };
}
// whose limit it is, for the message: any file's, or that of a file of this size
const whose = (most: number, all: number, size = 0) => (most < all ? `a file of its size (${n(Math.ceil(size / 1024))} KB)` : 'a file');
// what is read of the lines of shapes (a reference, as web-ifc reads one, or a list of them)
type Ref = IfcEntity | number | null | undefined;
interface ProductLine { Name?: unknown; Representation?: Ref }
interface ShapesLine { Representations?: Ref | Ref[] }
interface ShapeLine { Items?: Ref | Ref[] }
interface MappedLine { MappingSource?: Ref }
interface MapLine { MappedRepresentation?: Ref }
/** A frame an item is placed in (Importer.bodyItems): its origin and axes. */
interface Frame { o: readonly number[]; x: readonly number[]; y: readonly number[]; z: readonly number[] }

const n = (x: number) => x.toLocaleString('en-US');
const refused = (why: string) => new Error(`The IFC file cannot be read: ${why}.`);
const named = (imp: Importer, p: IfcEntity, id: number) => `${imp.cls(p)} '${imp.S((p as ProductLine).Name) || id}' (#${id})`;
const itemsOf = (imp: Importer, rep: Id) => imp.list((imp.L(rep) as ShapeLine | null)?.Items);

/**
 * Counts the items each element's shapes list (mapped items followed), and refuses the file (an Error)
 * when a shape lists more than LIMITS.items or all of them together more than a file of its size may (budgets).
 * Warns of each element a shape of which lists one item more than once, and has web-ifc build it once.
 */
export function checkShapes(imp: Importer) {
  const { api, W, m } = imp;
  const most = LIMITS.items, may = budgets(imp.opts.size);
  const repeats = new Map<number, { listed: number; once: number }>(); // shape -> what it listed, where one item more than once
  const items = new Map<number, number>(); // shape -> the items it lists, mapped items followed (at most most + 1)
  const counting = new Set<number>(); // (the shapes being counted: a shape that places itself, or one placing it, is one item there)
  const count = (rep: Id): number => {
    if (rep == null) return 0;
    const had = items.get(rep);
    if (had !== undefined) return had;
    if (counting.has(rep)) return 1;
    counting.add(rep);
    let k = 0;
    for (const it of itemsOf(imp, rep)) {
      const id = imp.R(it);
      let type: number | null = null;
      try { type = id == null ? null : api.GetLineType(m, id); } catch { type = null; }
      if (type !== W.IFCMAPPEDITEM) k += 1;
      else k += Math.max(1, count(imp.R((imp.LR((imp.L(id) as MappedLine | null)?.MappingSource) as MapLine | null)?.MappedRepresentation)));
      if (k > most) { k = most + 1; break; }
    }
    counting.delete(rep);
    items.set(rep, k);
    if (k <= most) { const rs = listOnce(imp, rep); if (rs) repeats.set(rep, rs); }
    return k;
  };
  let total = 0;
  let products: number[] = [];
  try { products = [...api.GetLineIDsWithType(m, W.IFCPRODUCT, true)]; } catch { products = []; }
  for (const id of products) {
    const p = imp.L(id);
    const shape = (p as ProductLine | null)?.Representation;
    if (!p || !shape) continue;
    for (const rr of imp.list((imp.LR(shape) as ShapesLine | null)?.Representations)) {
      const rep = imp.R(rr);
      const k = count(rep);
      if (k > most) throw refused(`a shape of ${named(imp, p, id)} lists more than ${n(most)} items, the most a shape may list`);
      total += k;
      if (total > may.items) {
        const whom = whose(may.items, LIMITS.modelItems, imp.opts.size);
        throw refused(`with ${named(imp, p, id)}, the file's shapes list more than ${n(may.items)} items, the most ${whom} may list`);
      }
      const rs = rep == null ? undefined : repeats.get(rep);
      if (rs) {
        imp.warn(`${named(imp, p, id)}: a shape lists the same item more than once`
          + ` (${n(rs.listed)} items, ${n(rs.once)} different); each is built once.`);
      }
    }
  }
}

// A shape that lists an item more than once made to list it once, before web-ifc builds each listing: how many it
// listed and how many different, or null for a shape that lists each once.
function listOnce(imp: Importer, rep: number) {
  const listed = itemsOf(imp, rep).map((it) => imp.R(it)), once = new Set(listed).size;
  if (once === listed.length) return null;
  const { api, m } = imp;
  try {
    const raw = api.GetRawLineData(m, rep), met = new Set<unknown>();
    const args = raw.arguments as { value?: unknown }[][];
    args[3] = args[3].filter((it) => !met.has(it?.value) && met.add(it?.value));
    api.WriteRawLineData(m, raw);
    imp.lines.delete(rep); // (read again as it now is)
  } catch { /* left as it is: a geometry placed twice at one place is still kept once (placedBefore) */ }
  return { listed: listed.length, once };
}

/** Whether an item at a frame (Importer.bodyItems) was met before: `seen` keeps those met. */
export function metBefore(seen: Set<string>, item: number | null, frame: Frame) {
  if (item == null) return false;
  const key = `${item}|${frame.o}|${frame.x}|${frame.y}|${frame.z}`;
  if (seen.has(key)) return true;
  seen.add(key);
  return false;
}

/** Whether a geometry web-ifc placed in a flat mesh is one already placed there, at the same place. */
export function placedBefore(seen: Set<string>, pg: ReturnType<FlatMesh['geometries']['get']>) {
  const key = `${pg.geometryExpressID}|${pg.flatTransformation.join(',')}`;
  if (seen.has(key)) return true;
  seen.add(key);
  return false;
}

// the triangles kept so far for each import: in all, and for each element (an element whose geometry is built
// twice, by a reader and then as an object, is counted once)
const built = new WeakMap<Importer, { total: number; of: Map<number, number> }>();
/**
 * Counts the triangles built for an element (id), `element` of them so far: an Error when it has more than
 * LIMITS.triangles, or the file more than one of its size may (budgets).
 */
export function countTriangles(imp: Importer, id: number, element: number) {
  const p = imp.L(id) || { type: 0 };
  if (element > LIMITS.triangles) {
    throw refused(`the geometry of ${named(imp, p, id)} has more than ${n(LIMITS.triangles)} triangles, the most an element may have`);
  }
  const b = built.get(imp) || { total: 0, of: new Map<number, number>() };
  built.set(imp, b);
  const had = b.of.get(id) || 0;
  if (element <= had) return;
  b.of.set(id, element);
  b.total += element - had;
  const most = budgets(imp.opts?.size).triangles;
  if (b.total > most) {
    const whom = whose(most, LIMITS.modelTriangles, imp.opts?.size);
    throw refused(`with ${named(imp, p, id)}, the file's geometry has more than ${n(most)} triangles, the most ${whom} may have`);
  }
}
