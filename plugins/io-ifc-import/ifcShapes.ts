// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How much geometry an IFC file asks the import to build, and what of it is built once. A shape lists
// its items (solids, face sets, mapped items that place another shape's items); a file can list the
// same item many thousands of times in one shape, and each listing would be built and kept again,
// stacked on itself. An item listed more than once at the same place is built once (the import says
// so), and a file whose shapes list more items, or make more triangles, than the import can build
// is refused, with the element and the limit named, before the project is changed.
import type { FlatMesh, Id, IfcEntity } from './ifcTypes.js';
import type { Importer } from './ifcImport.js';

/**
 * What a file may ask the import to build. items: the most items one shape may list, a mapped item counted as
 * the items of the shape it places, however deep (web-ifc builds each placement); the largest shapes of models
 * from other programs list a few thousand. modelItems: the most the shapes of all a file's elements may list
 * together. triangles: the most triangles one element's geometry may have once built (a terrain of a square
 * kilometre surveyed every half metre has eight million). modelTriangles: the most the geometry kept for a
 * whole file may have, more than a browser tab can hold. (The tests lower them to reach them with small files.)
 */
export const LIMITS = { items: 100000, modelItems: 5000000, triangles: 10000000, modelTriangles: 30000000 };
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
 * when a shape lists more than LIMITS.items or all of them together more than LIMITS.modelItems. Warns of
 * each element a shape of which lists one item more than once: it is built once.
 */
export function checkShapes(imp: Importer) {
  const { api, W, m } = imp;
  const most = LIMITS.items;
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
      if (total > LIMITS.modelItems) {
        throw refused(`with ${named(imp, p, id)}, the file's shapes list more than ${n(LIMITS.modelItems)} items, the most a file may list`);
      }
      const listed = itemsOf(imp, rep).map((it) => imp.R(it));
      const once = new Set(listed).size;
      if (once < listed.length) {
        imp.warn(`${named(imp, p, id)}: a shape lists the same item more than once (${n(listed.length)} items, ${n(once)} different); each is built once.`);
      }
    }
  }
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
 * LIMITS.triangles, or the file more than LIMITS.modelTriangles.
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
  if (b.total > LIMITS.modelTriangles) {
    throw refused(`with ${named(imp, p, id)}, the file's geometry has more than ${n(LIMITS.modelTriangles)} triangles, the most a file may have`);
  }
}
