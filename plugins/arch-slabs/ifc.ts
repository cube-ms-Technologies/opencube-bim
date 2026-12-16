// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Floors and ceilings to IFC: IfcSlab and IfcCovering, swept from their outline, or faceted where
// recesses are cut along a slab's edges, with the layers of their type. Edge profiles are written
// by a later pass, each as a proxy swept along its edges.
import { partsFor } from '../../src/plugin/geometry.js';
import { E, T, bool, label, ident, real, psetName } from '../../src/plugin/io.js';
import type { Doc, ElementRecord, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { PointLike } from '../../src/core/geom.js';
import type { Sweep } from '../../src/plugin/geometry.js';
import type { EdgeProfileGeo } from './edgeProfile.js';
import type { SlabGeo } from './geom.js';

/** An entity of the IFC file being written. */
interface IfcEntity { ref: number }
/** A storey of the IFC file: its entity, its placement, its elevation and what it contains. */
interface IfcStorey { ent: IfcEntity; pl: IfcEntity; elev: number; contained: IfcEntity[]; spaces: IfcEntity[] }
/** The IFC export (plugins/io-ifc-export, the `ifc` of ifc.export.register's run), as far as these passes use it. */
interface IfcExport {
  doc: Doc;
  regen: Regen;
  elements: ElementRecord[];
  S: { add(type: string, ...args: unknown[]): IfcEntity };
  oh: IfcEntity;
  pgid(el: ElementRecord): string;
  storeyOf(levelId: string | undefined): IfcStorey;
  placeIn(st: IfcStorey): IfcEntity;
  profileOf(outer: PointLike[], holes?: PointLike[][]): IfcEntity | null;
  extrudeZ(prof: IfcEntity | null, z0: number, depth: number, matId?: string): IfcEntity | null;
  sweptBody(items: (IfcEntity | null)[]): IfcEntity | null;
  tessBody(parts: readonly { mat?: string; pos?: ArrayLike<number> }[], st: IfcStorey): IfcEntity | null;
  sweepBody(list: { sw: Sweep; name: string; mat: string }[], st: IfcStorey): IfcEntity | null;
  pds(reps: IfcEntity[]): IfcEntity;
  typeName(el: ElementRecord): string;
  typeOf(typeId: string | undefined, kind: string, obj: IfcEntity): void;
  layerSet(t: Partial<TypeRecord>, kind: string | undefined): IfcEntity;
  matEnt(id: string): IfcEntity;
  associate(key: string, relating: () => IfcEntity, obj: IfcEntity): void;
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

export function ifcSlabs(ifc: IfcExport) {
  const { doc, regen, S, pgid, oh, storeyOf, placeIn, layerSet, associate, typeOf, pset, qto, identity, pds, profileOf, extrudeZ, tessBody, sweptBody,
    typeName, m2, productOf, count, elements, m3 } = ifc;
  for (const el of elements) {
    if (el.cat !== 'floor' && el.cat !== 'ceiling') continue;
    const g: SlabGeo | null = regen.get(el.id);
    if (!g) continue;
    const st = storeyOf(el.levelId);
    const t: Partial<TypeRecord> = doc.type(el.typeId) || {};
    const coreMat = (g.layers.find((l) => l.core) || g.layers[0])?.mat || 'm-default';
    // a slab with recesses cut along its edges (Edge Profiles that cut) is written as its faceted solid
    const body = g.cuts?.length ? tessBody(partsFor(el, g, 'medium') ?? [], st) : sweptBody(g.shapes.map((s) => extrudeZ(profileOf(s.outer, s.holes), g.z0 - st.elev, g.T, el.cat === 'ceiling' ? g.layers[0]?.mat : coreMat)));
    const pl = placeIn(st);
    const name = typeName(el);
    let ent: IfcEntity;
    if (el.cat === 'floor') {
      ent = S.add('IFCSLAB', pgid(el), oh, name, null, name, pl, body ? pds([body]) : null, el.mark || null, E('FLOOR'));
      count('IfcSlab');
      typeOf(el.typeId, 'floor', ent);
      pset(ent, 'Pset_SlabCommon', { Reference: ident(t.name), IsExternal: bool(false), LoadBearing: bool(!!(t.structural || el.structural)) });
      identity(ent, el, 'Slabs');
    } else {
      ent = S.add('IFCCOVERING', pgid(el), oh, name, null, name, pl, body ? pds([body]) : null, el.mark || null, E('CEILING'));
      count('IfcCovering');
      typeOf(el.typeId, 'ceiling', ent);
      pset(ent, 'Pset_CoveringCommon', { Reference: ident(t.name) });
      identity(ent, el, 'Ceilings');
    }
    if (t.layers?.length) {
      // (the layers run down from the top, a floor's and a ceiling's alike: ./parts.js)
      const off = g.z1 - st.elev;
      associate(`slab-usage|${el.typeId}|${real(off)}`, () => S.add('IFCMATERIALLAYERSETUSAGE', layerSet(t, t.family), E('AXIS3'), E('NEGATIVE'), off, null), ent);
    }
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    qto(ent, el.id, el.cat === 'floor' ? 'Qto_SlabBaseQuantities' : 'Qto_CoveringBaseQuantities', [['L', 'Width', g.T], ['A', 'NetArea', m2(g.area)], ['L', 'Perimeter', g.perimeter], ['V', 'NetVolume', m3(g.area * g.T)]]);
  }
}

export function ifcSlabEdges(ifc: IfcExport) {
  const { doc, regen, S, pgid, oh, storeyOf, placeIn, matEnt, associate, pset, identity, pds, sweepBody, typeName, m2, productOf, count, elements, m3 } = ifc;
  // A profile swept along slab edges (./edgeProfile.js): each segment extruded and cut at its
  // mitres, as a building element proxy typed 'Edge Profile'. One that cuts (a recess) is in its
  // slab's body instead.
  for (const el of elements) {
    if (el.cat !== 'slabEdge') continue;
    const g: EdgeProfileGeo | null = regen.get(el.id);
    if (!g || g.cut) continue;
    const host = doc.el(el.hostId as string);
    const st = storeyOf(host?.levelId);
    const pl = placeIn(st);
    const pname = g.shape.name || 'Edge Profile';
    const body = sweepBody(g.sweeps.map((sw) => ({ sw, name: pname, mat: g.mat })), st);
    const name = typeName(el);
    const ent = S.add('IFCBUILDINGELEMENTPROXY', pgid(el), oh, name, null, 'Edge Profile', pl, body ? pds([body]) : null, el.mark || null, E('USERDEFINED'));
    count('IfcBuildingElementProxy');
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    associate(`mat|${g.mat}`, () => matEnt(g.mat), ent);
    pset(ent, psetName('EdgeProfile'), { Profile: label(pname), Edge: label(g.at === 'bottom' ? 'Bottom' : 'Top'), Length: T('IFCLENGTHMEASURE', g.length), SectionArea: T('IFCAREAMEASURE', m2(g.area)), Volume: T('IFCVOLUMEMEASURE', m3(g.volume)) });
    identity(ent, el, 'Edge Profiles');
  }
}
