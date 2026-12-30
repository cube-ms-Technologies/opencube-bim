// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Railings in IFC: an IfcRailing; one built on profiles is the swept solids of its parts.
import { partsFor, sweepPath } from '../../src/plugin/geometry.js';
import { E, T, ident, label, psetName } from '../../src/plugin/io.js';
import { railingLayout } from './geom.js';
import type { Sweep } from '../../src/plugin/geometry.js';
import type { ElementRec } from '../../src/plugin/model.js';
import type { Part } from '../../src/plugin-api/declared.js';
import type { RailingGeo, RailingType } from './geom.js';

// An entity the IFC writer has added: its number in the file.
interface IfcRef { ref: number }
// A storey as the writer keeps it: its entity and placement, its height, and the products it contains.
interface IfcStorey { ent: IfcRef; pl: IfcRef; elev: number; contained: IfcRef[] }
// What the IFC writer hands each pass and each element's writer (plugins/io-ifc-export, not type-checked yet): the entity writer and
// the helpers railings use; the writer's other helpers are not read here.
interface IfcExport {
  S: { add(type: string, ...args: unknown[]): IfcRef };
  oh: IfcRef;
  zAxis: IfcRef;
  identityAxis: IfcRef;
  ctxBody: IfcRef;
  gid(seed: string): string;
  pgid(el: ElementRec): string;
  pds(reps: IfcRef[]): IfcRef;
  count(cls: string): void;
  associate(key: string, make: () => IfcRef, obj: IfcRef): void;
  matEnt(id: string): IfcRef;
  sweepBody(list: { sw: Sweep; name: string; mat: string }[], st: IfcStorey): IfcRef | null;
  namedProfile(loops: number[][][], name: string): IfcRef | null;
  styled(item: IfcRef, matId: string): IfcRef;
  pt3(x: number, y: number, z: number): IfcRef;
  dir3(x: number, y: number, z: number): IfcRef;
  shapeRep(ctx: IfcRef, id: string, type: string, items: IfcRef[]): IfcRef;
  tessBody(parts: readonly Part[] | null, st: IfcStorey): IfcRef | null;
  typeOf(typeId: string | undefined, kind: string, obj: IfcRef): void;
  pset(obj: IfcRef, name: string, props: { [name: string]: unknown }): void;
  identity(obj: IfcRef, el: ElementRec, cat: string): void;
  [helper: string]: unknown;
}

// A railing built on profiles is decomposed, as IFC suggests, into an IfcMember per rail (swept
// with mitred corners), one for its balusters (extruded up) and an IfcPlate for glass panels.
export function profileRailingParts(ifc: IfcExport, el: ElementRec, g: RailingGeo, st: IfcStorey, railPl: IfcRef): IfcRef[] {
  const { S, gid, oh, identityAxis, pds, count, associate, matEnt, sweepBody, namedProfile, styled, pt3, zAxis, dir3, shapeRep, ctxBody } = ifc;
  const mat = g.t?.mat || 'm-steel';
  const L = railingLayout(g);
  const parts: IfcRef[] = [];
  const part = (cls: string, seed: string, name: string, pre: string, body: IfcRef | null, matId: string) => {
    if (!body) return;
    const ent = S.add(cls.toUpperCase(), gid(`${el.id}|${seed}`), oh, name, null, name, S.add('IFCLOCALPLACEMENT', railPl, identityAxis), pds([body]), null, E(pre));
    count(cls);
    associate(`mat|${matId}`, () => matEnt(matId), ent);
    parts.push(ent);
  };
  L.rails.forEach((r, i) => { part('IfcMember', `rail${i}`, r.name, 'USERDEFINED', sweepBody([{ sw: sweepPath(r.path, r.shape, { mode: 'normal', off: r.off }), name: r.shape.name || r.name, mat }], st), mat); });
  const bprof = L.balusters.length ? namedProfile([L.bal.outer, ...(L.bal.holes || [])], L.bal.name || 'Baluster') : null;
  if (bprof) {
    const items = L.balusters.map((b) => styled(S.add('IFCEXTRUDEDAREASOLID', bprof, S.add('IFCAXIS2PLACEMENT3D', pt3(b.p[0], b.p[1], b.z0 - st.elev), zAxis, dir3(b.ax[0], b.ax[1], 0)), zAxis, b.z1 - b.z0), mat));
    part('IfcMember', 'balusters', 'Balusters', 'POST', shapeRep(ctxBody, 'Body', 'SweptSolid', items), mat);
  }
  if (L.brackets.length) {
    const items = L.brackets.flatMap((b) => {
      const prof = namedProfile([b.shape.outer], 'Bracket');
      const at = S.add('IFCAXIS2PLACEMENT3D', pt3(b.p[0], b.p[1], b.z0 - st.elev), zAxis, dir3(b.ax[0], b.ax[1], 0));
      return prof ? [styled(S.add('IFCEXTRUDEDAREASOLID', prof, at, zAxis, b.z1 - b.z0), mat)] : [];
    });
    part('IfcMember', 'brackets', 'Brackets', 'USERDEFINED', shapeRep(ctxBody, 'Body', 'SweptSolid', items), mat);
  }
  if (L.panels.length) part('IfcPlate', 'panels', 'Glass Panels', 'SHEET', sweepBody(L.panels.map((p) => ({ sw: sweepPath(p.path, p.shape, { mode: 'vertical', joins: 'butt' }), name: 'Glass Panel', mat: 'm-glass' })), st), 'm-glass');
  return parts;
}

// One railing (ifc.export.element in src/kernel/api.js): st its storey, t its type, pl its placement.
export function ifcRailing(ifc: IfcExport, el: ElementRec, g: RailingGeo, { st, t, pl, name }: { st: IfcStorey; t: RailingType; pl: IfcRef; name: string }): IfcRef {
  const { S, pgid, gid, oh, pds, tessBody, count, typeOf, pset, identity } = ifc;
  // railings built on profiles are the swept solids of their parts (above); the rest tessellated
  const body = g.prof ? null : tessBody(partsFor(el, g, 'medium'), st);
  const ent = S.add('IFCRAILING', pgid(el), oh, name, null, name, pl, body ? pds([body]) : null, el.mark || null, E(t.glass ? 'GUARDRAIL' : 'HANDRAIL'));
  count('IfcRailing');
  typeOf(el.typeId, 'railing', ent);
  pset(ent, 'Pset_RailingCommon', { Reference: ident(t.name), Height: T('IFCPOSITIVELENGTHMEASURE', g.height) });
  if (g.prof) {
    pset(ent, psetName('RailingProfiles'), { TopRail: label(g.prof.top?.name || `Square ${g.prof.topSize} mm`), Rails: T('IFCCOUNTMEASURE', g.prof.rails.length), Baluster: label(g.prof.bal?.name || `Square ${g.prof.balSize} mm`) });
    const parts = profileRailingParts(ifc, el, g, st, pl);
    if (parts.length) S.add('IFCRELAGGREGATES', gid(`${el.id}|railparts`), oh, 'Railing Parts', null, ent, parts);
  }
  identity(ent, el, 'Railings');
  return ent;
}
