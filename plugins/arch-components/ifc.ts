// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Placed objects in IFC.
import { partsFor } from '../../src/plugin/geometry.js';
import type { ElementRec } from '../../src/plugin/model.js';
import type { Part } from '../../src/plugin-api/declared.js';
import type { FurnitureGeo } from './geom.js';

// An entity the IFC writer has added: its number in the file.
interface IfcRef { ref: number }
// A storey as the writer keeps it: its entity and placement, its height, and the products it contains.
interface IfcStorey { ent: IfcRef; pl: IfcRef; elev: number; contained: IfcRef[] }
// What the IFC writer hands each element's writer (plugins/io-ifc-export, not type-checked yet): the entity writer and the helpers
// placed objects use; the writer's other helpers are not read here.
interface IfcExport {
  S: { add(type: string, ...args: unknown[]): IfcRef };
  oh: IfcRef;
  pgid(el: ElementRec): string;
  pds(reps: IfcRef[]): IfcRef;
  tessBody(parts: readonly Part[] | null, st: IfcStorey): IfcRef | null;
  count(cls: string): void;
  typeOf(typeId: string | undefined, kind: string, obj: IfcRef): void;
  identity(obj: IfcRef, el: ElementRec, cat: string): void;
  [helper: string]: unknown;
}

// One placed object (ifc.export.element in src/kernel/api.js): an IfcFurniture, tessellated.
export function ifcFurniture(ifc: IfcExport, el: ElementRec, g: FurnitureGeo, { st, pl, name }: { st: IfcStorey; pl: IfcRef; name: string }): IfcRef {
  const { S, pgid, oh, pds, tessBody, count, typeOf, identity } = ifc;
  const body = tessBody(partsFor(el, g, 'medium'), st);
  const ent = S.add('IFCFURNITURE', pgid(el), oh, name, null, name, pl, body ? pds([body]) : null, el.mark || null, null);
  count('IfcFurniture');
  typeOf(el.typeId, 'furniture', ent);
  identity(ent, el, 'Furniture');
  return ent;
}
