// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Rooms in IFC: an IfcSpace per enclosed room, extruded from its outline, in its storey.
import { E, bool, ident } from '../../src/plugin/io.js';
import type { ElementRecord, Regen } from '../../src/plugin-api/declared.js';
import type { PointLike } from '../../src/core/geom.js';
import type { RegionGeo } from '../../src/plugin/geometry.js';

/** An entity of the IFC file being written. */
interface IfcEntity { ref: number }
/** A storey of the IFC file: its entity, its placement, its elevation and what it contains. */
interface IfcStorey { ent: IfcEntity; pl: IfcEntity; elev: number; contained: IfcEntity[]; spaces: IfcEntity[] }
/** The IFC export (plugins/io-ifc-export, the `ifc` of ifc.export.register's run), as far as this pass uses it. */
interface IfcExport {
  regen: Regen;
  elements: ElementRecord[];
  S: { add(type: string, ...args: unknown[]): IfcEntity };
  oh: IfcEntity;
  zAxis: IfcEntity;
  ctxBody: IfcEntity;
  pgid(el: ElementRecord): string;
  pt3(x: number, y: number, z: number): IfcEntity;
  axis3(p?: IfcEntity | null, refDir?: IfcEntity | null): IfcEntity;
  storeyOf(levelId: string | undefined): IfcStorey;
  placeIn(st: IfcStorey): IfcEntity;
  profileOf(outer: PointLike[], holes?: PointLike[][]): IfcEntity | null;
  shapeRep(c: IfcEntity, id: string, type: string, items: IfcEntity[]): IfcEntity;
  pds(reps: IfcEntity[]): IfcEntity;
  pset(obj: IfcEntity, name: string, props: Record<string, unknown>): void;
  identity(obj: IfcEntity, el: ElementRecord, cat: string): void;
  qto(obj: IfcEntity, seed: string, name: string, list: [kind: string, name: string, value: number][]): void;
  count(cls: string): void;
  productOf: Map<string, { ent: IfcEntity; pl: IfcEntity; st: IfcStorey }>;
  m2(v: number): number;
  m3(v: number): number;
  /** The export's other helpers and state. */
  [member: string]: unknown;
}

export function ifcRooms(ifc: IfcExport) {
  const { regen, S, pgid, oh, pt3, zAxis, axis3, ctxBody, storeyOf, placeIn, pset, qto, identity, shapeRep, pds, profileOf, m2, m3, productOf, count, elements } = ifc;
  for (const el of elements) {
    if (el.cat !== 'room') continue;
    const g: RegionGeo | null = regen.get(el.id);
    if (!g?.shape || g.area <= 0) continue;
    const st = storeyOf(el.levelId);
    const pl = placeIn(st);
    const prof = profileOf(g.shape.outer, g.shape.holes);
    if (!prof) continue;
    const solid = S.add('IFCEXTRUDEDAREASOLID', prof, axis3(pt3(0, 0, g.z0 - st.elev)), zAxis, Math.max(g.height, 1));
    const sp = S.add('IFCSPACE', pgid(el), oh, el.number || el.name || 'Room', null, null, pl, pds([shapeRep(ctxBody, 'Body', 'SweptSolid', [solid])]), el.name || null, E('ELEMENT'), E('INTERNAL'), null);
    count('IfcSpace');
    st.spaces.push(sp);
    productOf.set(el.id, { ent: sp, pl, st });
    pset(sp, 'Pset_SpaceCommon', { Reference: ident(el.number || ''), IsExternal: bool(false) });
    identity(sp, el, 'Rooms');
    qto(sp, el.id, 'Qto_SpaceBaseQuantities', [['L', 'Height', g.height], ['A', 'NetFloorArea', m2(g.area)], ['L', 'NetPerimeter', g.perimeter], ['V', 'NetVolume', m3(g.volume ?? 0)]]);
  }
}
