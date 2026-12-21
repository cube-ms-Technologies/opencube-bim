// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What another program added to an IFC project file (docs/IFC-PROJECT-FILE.md, rules 4 and 6): the products
// that neither carry a set of the app's nor are part of one that does. readProjectFile (./ifcImport.js) gives
// them with the project, to be read from their geometry; where the geometry cannot be read they are given all
// the same, with why, so that the project can be opened without them once the user has said so.
import type { Id } from './ifcTypes.js';
import type { Importer } from './ifcImport.js';

/** The products another program added, how many elements they are to a user, and why their geometry cannot be read, or null. */
export interface Additions { foreign: Set<Id>; added: number; refused: Error | null }

/**
 * What another program added to the file `imp` reads. ours: the products carrying a set of the app's.
 * refused: why the file's shapes may not be built (checkShapes), or null: then none is built here either, and
 * every product added that says it has a shape is taken to have one.
 */
export function additionsOf(imp: Importer, ours: ReadonlySet<Id>, refused: Error | null): Additions {
  const { api, W, m } = imp;
  const isOurs = (id: Id) => {
    for (let x = id, n = 0; x != null && n < 50; x = imp.parentOf.get(x), n++) if (ours.has(x)) return true;
    return false;
  };
  const foreign = new Set<Id>();
  const uncounted = new Set<Id>(); // (what is no element of its own to a user: a door's opening, a site)
  // (openings and grids are seen to first: web-ifc streams no meshes of openings or spaces, nor of a product with no shape)
  for (const id of imp.ids(W.IFCGRID)) if (!isOurs(id)) foreign.add(id);
  // an opening is another program's where neither it nor what fills it is the app's (with nothing in it: where its host is not)
  for (const [host, ops] of imp.voids) {
    for (const o of ops) {
      const f = imp.fills.get(o);
      if (isOurs(o) || (f != null ? isOurs(f) : isOurs(host))) continue;
      foreign.add(o);
      if (f != null) uncounted.add(o);
    }
  }
  const SEEN_ABOVE = new Set([W.IFCOPENINGELEMENT, W.IFCOPENINGSTANDARDCASE, W.IFCGRID, W.IFCSPACE].filter((t) => t != null));
  const NO_ELEMENT = new Set([W.IFCSITE, W.IFCBUILDING, W.IFCBUILDINGSTOREY, W.IFCANNOTATION, W.IFCVIRTUALELEMENT, W.IFCDISTRIBUTIONPORT]
    .filter((t) => t != null));
  const shaped = [...api.GetLineIDsWithType(m, W.IFCPRODUCT, true)]
    .filter((id) => !isOurs(id) && !SEEN_ABOVE.has(api.GetLineType(m, id)) && imp.L(id)?.Representation);
  for (const id of shaped) if (NO_ELEMENT.has(api.GetLineType(m, id))) uncounted.add(id);
  // (the geometry of the whole model is worked out only where some product with a shape is not the app's:
  // a file the app wrote and nobody changed has none, and opens without it)
  if (shaped.length && !refused) {
    try { api.StreamAllMeshes(m, (mesh) => { if (!isOurs(mesh.expressID)) foreign.add(mesh.expressID); }); } catch (e) { refused = e as Error; }
  }
  if (refused) for (const id of shaped) foreign.add(id);
  return { foreign, added: [...foreign].filter((id) => !uncounted.has(id)).length, refused };
}
