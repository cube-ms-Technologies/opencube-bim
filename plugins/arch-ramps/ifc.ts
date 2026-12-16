// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Ramps in IFC.
import * as G from '../../src/core/geom.js';
import { E, T, bool, ident } from '../../src/plugin/io.js';
import { rampRunPart } from './geom.js';
import type { PointLike } from '../../src/core/geom.js';
import type { Part } from '../../src/geometry/solids.js';
import type { Doc, ElementRecord, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { RampGeo } from './geom.js';

/** An entity of the IFC file being written: its number in the file (what S.add returns). */
interface Ent { ref: number }
/** A storey as the IFC export keeps it: its entity, its placement, its height and the products it contains. */
interface IfcStorey { ent: Ent; pl: Ent; elev: number; contained: Ent[] }
/**
 * What the IFC pass of ramps uses of the export (plugins/io-ifc-export/ifc.js): the project, the file
 * writer S and the helpers the passes share; it holds more, which it does not use.
 */
interface IfcWriter {
  doc: Doc;
  regen: Regen;
  elements: ElementRecord[];
  S: { add(type: string, ...args: unknown[]): Ent };
  gid(seed: string): string;
  pgid(el: ElementRecord): string;
  oh: Ent;
  identityAxis: Ent;
  storeyOf(levelId: string | undefined): IfcStorey;
  placeIn(st: IfcStorey): Ent;
  profileOf(outer: PointLike[], holes?: PointLike[][], name?: string | null): Ent | null;
  extrudeZ(prof: Ent | null, z0: number, depth: number, matId: string): Ent | null;
  sweptBody(items: (Ent | null)[]): Ent | null;
  tessBody(parts: Part[], st: IfcStorey): Ent | null;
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

export function ifcRamps(ifc: IfcWriter) {
  const { doc, regen, S, gid, pgid, identityAxis, oh, storeyOf, placeIn, matEnt, associate, typeOf, pset, qto, identity, pds, profileOf, extrudeZ,
    tessBody, sweptBody, typeName, m2, productOf, count, elements, m3 } = ifc;
  // IfcRamp aggregating an IfcRampFlight per run (its sloped solid, tessellated) and an IfcSlab
  // LANDING per landing; railings on the ramp go out with the other railings (plugins/arch-railings).
  for (const el of elements) {
    if (el.cat !== 'ramp') continue;
    const g: RampGeo | null = regen.get(el.id);
    if (!g?.runs.length) continue;
    const st = storeyOf(el.baseLevel);
    const t: Partial<TypeRecord> = doc.type(el.typeId) || {};
    const pl = placeIn(st);
    const turns = g.runs.slice(1).map((r, i) => G.dot(g.runs[i].d, r.d));
    let kind = 'NOTDEFINED';
    if (turns.length === 0) kind = 'STRAIGHT_RUN_RAMP';
    else if (turns.length === 1) kind = turns[0] < -0.9 ? 'HALF_TURN_RAMP' : turns[0] > 0.9 ? 'TWO_STRAIGHT_RUN_RAMP' : Math.abs(turns[0]) < 0.1 ? 'QUARTER_TURN_RAMP' : 'NOTDEFINED';
    else if (turns.length === 2 && turns.every((d) => Math.abs(d) < 0.1)) kind = 'TWO_QUARTER_TURN_RAMP';
    const name = typeName(el);
    const ramp = S.add('IFCRAMP', pgid(el), oh, name, null, name, pl, null, el.mark || null, E(kind));
    count('IfcRamp');
    const parts: Ent[] = [];
    const slope = T('IFCPLANEANGLEMEASURE', Math.atan(g.slope));
    g.runs.forEach((r, i) => {
      const part = rampRunPart(g, i);
      const fpl = S.add('IFCLOCALPLACEMENT', pl, identityAxis);
      const rep = part ? tessBody([part], st) : null;
      const flight = S.add('IFCRAMPFLIGHT', gid(`${el.id}|run${i}`), oh, `${name}:Run ${i + 1}`, null, null, fpl, rep ? pds([rep]) : null, null, E('STRAIGHT'));
      count('IfcRampFlight');
      pset(flight, 'Pset_RampFlightCommon', { ClearWidth: T('IFCPOSITIVELENGTHMEASURE', g.width), Slope: slope });
      qto(flight, `${el.id}|run${i}`, 'Qto_RampFlightBaseQuantities', [['L', 'Length', r.len], ['L', 'Width', g.width], ['A', 'GrossArea', m2(r.len * g.width)], ['V', 'NetVolume', m3(Math.abs(G.polyArea(r.prof ?? [])) * g.width)]]);
      parts.push(flight);
    });
    g.landings.forEach((l, i) => {
      const lpl = S.add('IFCLOCALPLACEMENT', pl, identityAxis);
      const zb = l.zb ?? l.z;
      const body = sweptBody([extrudeZ(profileOf(l.poly), zb - st.elev, l.z - zb, g.mat)]);
      const slab = S.add('IFCSLAB', gid(`${el.id}|landing${i}`), oh, `${name}:Landing ${i + 1}`, null, null, lpl, body ? pds([body]) : null, null, E('LANDING'));
      count('IfcSlab');
      parts.push(slab);
    });
    S.add('IFCRELAGGREGATES', gid(`${el.id}|rampagg`), oh, null, null, ramp, parts);
    associate(`mat|${g.mat}`, () => matEnt(g.mat), ramp);
    typeOf(el.typeId, 'ramp', ramp);
    productOf.set(el.id, { ent: ramp, pl, st });
    st.contained.push(ramp);
    pset(ramp, 'Pset_RampCommon', { Reference: ident(t.name), RequiredSlope: T('IFCPLANEANGLEMEASURE', Math.atan(1 / g.x)), IsExternal: bool(t.function === 'Exterior') });
    identity(ramp, el, 'Ramps');
  }
}
