// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Massing in IFC: a pass of the export (ifc.export.register in src/kernel/api.js). It goes through
// the elements in the document's order and asks the class of each how it is written, so elements of
// different classes come out in the order they were made. Masses are proxies (ObjectType Mass) on
// their level's storey with their floor areas by function; site limits and zones, context
// buildings, roads, railways and trees sit in the site.
import { E, T, label, psetName } from '../../src/plugin/io.js';
import { partsFor } from '../../src/plugin/geometry.js';
import { massingSettings, fnMatId } from './catalog.js';
import type { Geo } from '../../src/plugin/geometry.js';
import type { ElementRecord, Part } from '../../src/plugin-api/declared.js';
import type { IfcStorey, IfcWriter, StepRef } from '../io-ifc-export/ifc.js';
import type { MassingSettings } from './catalog.js';
import type { MassGeo } from './geom.js';

/** What a class's writer is given: the export, the element and its geometry, its placement and body, and the massing settings. */
export interface MassingIfcArgs<G = Geo> { ifc: IfcWriter; el: ElementRecord; g: G; pl: StepRef; rep: StepRef | null; MS: MassingSettings }
/** How a class is written (massingIfc.add). */
export interface MassingIfcWriter {
  site?: boolean;
  parts?(el: ElementRecord, g: Geo): Part[] | null;
  write(args: MassingIfcArgs): { ent: StepRef; catName: string };
}

// How a class is written: massingIfc.add(cat, { site, parts, write }).
//   site    true when it is placed in the site and not on a storey
//   parts(el, g)   its 3D parts for the file, when they are not what it shows in 3D
//   write({ ifc, el, g, pl, rep, MS }) -> { ent, catName }   (MS: Massing Settings)
const WRITERS = new Map<string, MassingIfcWriter>();
export const massingIfc = { add(cat: string, def: MassingIfcWriter) { WRITERS.set(cat, def); return () => WRITERS.delete(cat); } };

export function ifcMassing(ifc: IfcWriter) {
  const { doc, regen, S, elements, siteSt, storeyOf, sitePl, identityAxis, placeIn, tessBody, pds, productOf, siteContained, identity } = ifc;
  const MS = massingSettings(doc);
  for (const el of elements) {
    const cls = WRITERS.get(el.cat);
    if (!cls) continue;
    const g = regen.get(el.id);
    if (!g) continue;
    const st = cls.site ? siteSt : storeyOf(el.levelId);
    const pl = cls.site ? S.add('IFCLOCALPLACEMENT', sitePl, identityAxis) : placeIn(st as IfcStorey);
    const body = tessBody(cls.parts ? cls.parts(el, g) : partsFor(el, g, 'medium'), st);
    const rep = body ? pds([body]) : null;
    const { ent, catName } = cls.write({ ifc, el, g, pl, rep, MS });
    productOf.set(el.id, { ent, pl, st });
    (cls.site ? siteContained : (st as IfcStorey).contained).push(ent);
    identity(ent, el, catName);
  }
}

// A mass.
export function ifcMass({ ifc, el, g, pl, rep, MS }: MassingIfcArgs<MassGeo>) {
  const { S, pgid, oh, count, pset, m2, associate, matEnt } = ifc;
  const name = el.name || el.mark || 'Mass';
  const ent = S.add('IFCBUILDINGELEMENTPROXY', pgid(el), oh, name, null, 'Mass', pl, rep, el.mark || null, E('USERDEFINED'));
  count('IfcBuildingElementProxy');
  const catName = 'Masses';
  const byFn = Object.fromEntries(Object.entries(g.byFn).map(([fn, a]) => [`GFA_${MS.fn(fn).name.replace(/\W+/g, '')}`, T('IFCAREAMEASURE', m2(a))]));
  pset(ent, psetName('Massing'), {
    Typology: label(el.gen?.type || 'sketched'), NumberOfFloors: T('IFCCOUNTMEASURE', g.floors.length), Height: T('IFCLENGTHMEASURE', g.height + g.rise),
    GrossFloorArea: T('IFCAREAMEASURE', m2(g.gfa)), Footprint: T('IFCAREAMEASURE', m2(g.footArea)), Functions: label(Object.keys(g.byFn).map((fn) => MS.fn(fn).name).join(', ')), ...byFn,
  });
  associate(`mat|${fnMatId(g.fn)}`, () => matEnt(fnMatId(g.fn)), ent);
  return { ent, catName };
}
