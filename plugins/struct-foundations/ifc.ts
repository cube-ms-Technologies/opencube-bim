// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Footings in IFC: an IfcFooting (pad, strip or pile cap), or an IfcSlab BASESLAB for a raft.
import { E, bool, ident } from '../../src/plugin/io.js';
import type { PointLike } from '../../src/core/geom.js';
import type { Doc, ElementRecord, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { FootingGeo } from './geom.js';

/** An entity of the IFC file being written: its number in the file (what S.add returns). */
interface Ent { ref: number }
/** A storey as the IFC export keeps it: its entity, its placement, its height and the products it contains. */
interface IfcStorey { ent: Ent; pl: Ent; elev: number; contained: Ent[] }
/**
 * What the IFC pass of footings uses of the export (plugins/io-ifc-export/ifc.js): the project, the file
 * writer S and the helpers the passes share; it holds more, which it does not use.
 */
interface IfcWriter {
  doc: Doc;
  regen: Regen;
  elements: ElementRecord[];
  S: { add(type: string, ...args: unknown[]): Ent };
  pgid(el: ElementRecord): string;
  oh: Ent;
  storeyOf(levelId: string | undefined): IfcStorey;
  placeIn(st: IfcStorey): Ent;
  profileOf(outer: PointLike[], holes?: PointLike[][], name?: string | null): Ent | null;
  extrudeZ(prof: Ent | null, z0: number, depth: number, matId: string): Ent | null;
  sweptBody(items: (Ent | null)[]): Ent | null;
  pds(reps: Ent[]): Ent;
  matEnt(id: string): Ent;
  associate(key: string, relating: () => Ent, obj: Ent): void;
  typeOf(typeId: string | undefined, kind: string, obj?: Ent): void;
  pset(obj: Ent, name: string, props: { [property: string]: unknown }): void;
  qto(obj: Ent, seed: string, name: string, list: [kind: 'L' | 'A' | 'V', name: string, value: number][]): void;
  identity(obj: Ent, el: ElementRecord, cat: string): void;
  typeName(el: ElementRecord): string;
  m2(v: number): number;
  m3(v: number): number;
  count(cls: string): void;
  productOf: Map<string, { ent: Ent; pl: Ent; st: IfcStorey }>;
  [helper: string]: unknown;
}

export function ifcFootings(ifc: IfcWriter) {
  const { doc, regen, S, pgid, oh, storeyOf, placeIn, matEnt, associate, typeOf, pset, qto, identity, pds, profileOf, extrudeZ, sweptBody, typeName, m2,
    productOf, count, elements, m3 } = ifc;
  for (const el of elements) {
    if (el.cat !== 'footing') continue;
    const g: FootingGeo | null = regen.get(el.id);
    if (!g) continue;
    const host = el.hostId ? doc.el(el.hostId as string) : null;
    const st = storeyOf(host ? host.baseLevel : el.levelId);
    const t: Partial<TypeRecord> = doc.type(el.typeId) || {};
    const pl = placeIn(st);
    const body = sweptBody(g.shapes.map((s) => extrudeZ(profileOf(s.outer, s.holes), g.z0 - st.elev, g.thk, g.mat)));
    const name = typeName(el);
    let ent: Ent;
    if (g.form === 'slab') {
      ent = S.add('IFCSLAB', pgid(el), oh, name, null, name, pl, body ? pds([body]) : null, el.mark || null, E('BASESLAB'));
      count('IfcSlab');
      typeOf(el.typeId, 'baseslab', ent);
      pset(ent, 'Pset_SlabCommon', { Reference: ident(t.name), IsExternal: bool(false), LoadBearing: bool(true) });
    } else {
      const pileCap = t.family === 'Pile Cap';
      const kind = g.form === 'wall' ? 'STRIP_FOOTING' : pileCap ? 'PILE_CAP' : 'PAD_FOOTING';
      ent = S.add('IFCFOOTING', pgid(el), oh, name, null, name, pl, body ? pds([body]) : null, el.mark || null, E(kind));
      count('IfcFooting');
      typeOf(el.typeId, g.form === 'wall' ? 'strip' : pileCap ? 'pilecap' : 'pad', ent);
      pset(ent, 'Pset_FootingCommon', { Reference: ident(t.name), LoadBearing: bool(true) });
    }
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    associate(`mat|${g.mat}`, () => matEnt(g.mat), ent);
    identity(ent, el, 'Footings');
    qto(ent, el.id, g.form === 'slab' ? 'Qto_SlabBaseQuantities' : 'Qto_FootingBaseQuantities', [['A', g.form === 'slab' ? 'NetArea' : 'GrossArea', m2(g.area ?? 0)], ['L', g.form === 'slab' ? 'Width' : 'Height', g.thk], ['V', 'NetVolume', m3((g.area ?? 0) * g.thk)]]);
  }
}
