// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 3D Text in IFC: a pass of the export (ifc.export.register in src/kernel/api.js).
import { E, T, label, psetName } from '../../src/plugin/io.js';
import { partsFor } from '../../src/plugin/geometry.js';
import type { IfcWriter } from '../io-ifc-export/ifc.js';
import type { ModelTextType } from './catalog.js';
import type { ModelTextGeo } from './geom.js';

/** What the IFC export gives its passes (plugins/io-ifc-export/ifc.js). */
export type IfcExport = IfcWriter;

export function ifcModelText(ifc: IfcExport) {
  const { doc, regen, S, pgid, oh, storeyOf, placeIn, matEnt, associate, pset, identity, pds, tessBody, productOf, count, elements } = ifc;
  // 3D letters as a building element proxy named by its words, with its type's ObjectType.
  for (const el of elements) {
    if (el.cat !== 'modeltext') continue;
    const g: ModelTextGeo | null = regen.get(el.id);
    if (!g) continue;
    const st = storeyOf(el.levelId);
    const pl = placeIn(st);
    const body = tessBody(partsFor(el, g), st);
    const words = String(el.text || '').replace(/\s+/g, ' ').trim().slice(0, 255);
    const ent = S.add('IFCBUILDINGELEMENTPROXY', pgid(el), oh, words || '3D Text', null, '3D Text', pl, body ? pds([body]) : null, el.mark || null, E('NOTDEFINED'));
    count('IfcBuildingElementProxy');
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    associate(`mat|${g.mat}`, () => matEnt(g.mat), ent);
    const t: Partial<ModelTextType> = doc.type(el.typeId) || {};
    pset(ent, psetName('3DText'), { Text: label(String(el.text || '').slice(0, 255)), Font: label(t.font || 'Arial'), TextSize: T('IFCPOSITIVELENGTHMEASURE', t.size || 300), Depth: T('IFCPOSITIVELENGTHMEASURE', g.depth) });
    identity(ent, el, '3D Text');
  }
}
