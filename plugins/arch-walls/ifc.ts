// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Walls to IFC: IfcWall with its axis and body (an extrusion where the wall is a plain one, the
// triangles of its parts otherwise), its material layers, its openings and its quantities, and an
// IfcRelConnectsPathElements where two walls join. Later passes find each wall's entity where this
// one leaves it.
import * as G from '../../src/core/geom.js';
import { partsFor, wallFrame, wallSection, type Regen } from '../../src/plugin/geometry.js';
import { facade } from './facade.js';
import { wallFunction } from './params.js';
import { E, bool, ident, label, psetName, real } from '../../src/plugin/io.js';
import type { PointLike } from '../../src/core/geom.js';
import type { Shape } from '../../src/plugin/geometry.js';
import type { Doc, ElementRec, TypeRec } from '../../src/plugin/model.js';
import type { Part } from '../../src/plugin-api/declared.js';
import type { WallG, WallJoin } from './geom.js';

// An entity the IFC writer has added: its number in the file.
interface IfcRef { ref: number }
// A storey as the writer keeps it: its entity and placement, its height, and the products it contains.
interface IfcStorey { ent: IfcRef; pl: IfcRef; elev: number; contained: IfcRef[] }
// What the IFC writer hands each pass (plugins/io-ifc-export, not type-checked yet): the project, the entity writer, the helpers and
// tables this pass uses; the writer's other helpers are not read here.
interface IfcExport {
  doc: Doc;
  regen: Regen;
  elements: ElementRec[];
  S: { add(type: string, ...args: unknown[]): IfcRef };
  oh: IfcRef;
  zAxis: IfcRef;
  identityAxis: IfcRef;
  ctxBody: IfcRef;
  ctxAxis: IfcRef;
  gid(seed: string): string;
  pgid(el: ElementRec): string;
  storeyOf(levelId: string | undefined): IfcStorey;
  placeIn(st: IfcStorey): IfcRef;
  tessBody(parts: readonly Part[] | null, st: IfcStorey): IfcRef | null;
  pds(reps: IfcRef[]): IfcRef;
  typeName(el: ElementRec): string;
  count(cls: string): void;
  associate(key: string, make: () => IfcRef, obj: IfcRef): void;
  matEnt(id: string): IfcRef;
  typeOf(typeId: string | undefined, kind: string, obj: IfcRef): void;
  pset(obj: IfcRef, name: string, props: { [name: string]: unknown }): void;
  identity(obj: IfcRef, el: ElementRec, cat: string): void;
  qto(obj: IfcRef, seed: string, name: string, list: [kind: string, name: string, value: number][]): void;
  axis3(p?: IfcRef | null, refDir?: IfcRef | null): IfcRef;
  pt3(x: number, y: number, z: number): IfcRef;
  dir3(x: number, y: number, z: number): IfcRef;
  shapeRep(ctx: IfcRef, id: string, type: string, items: IfcRef[]): IfcRef;
  faceSets(parts: readonly Part[] | null, xf: (x: number, y: number, z: number) => number[]): IfcRef[];
  sweptBody(items: (IfcRef | null)[]): IfcRef | null;
  extrudeZ(prof: IfcRef | null, z0: number, depth: number, matId: string): IfcRef | null;
  profileOf(outer: PointLike[], holes?: PointLike[][], name?: string | null): IfcRef | null;
  wallAxisCurve(el: ElementRec, loc: (p: PointLike) => number[]): IfcRef;
  wallBodyShape(el: ElementRec, g: WallG): Shape[];
  layerSet(t: TypeRec, kind: string | undefined): IfcRef;
  m2(mm2: number): number;
  m3(mm3: number): number;
  wallArc(el: ElementRec): { c: number[]; r: number; ccw: boolean } | null;
  rectProfile(cx: number, cy: number, x: number, y: number, refDir?: IfcRef | null): IfcRef;
  /** The opening each hosted element (or embedded facade) cuts, by its id. */
  hostedOpening: Map<string, IfcRef>;
  /** The elements whose opening is filled. */
  fillsDone: Set<string>;
  /** Each product written, by element id: its entity, placement and storey. */
  productOf: Map<string, { ent: IfcRef; pl: IfcRef; st: IfcStorey }>;
  [helper: string]: unknown;
}

// A wall written with an axis: what the connections need of it.
interface WrittenWall { g: WallG; ent: IfcRef }

// The joins of the walls as IFC connections: one IfcRelConnectsPathElements for each two walls that join at a
// point, which says where along its axis each of them meets the other: at its start or its end, or, for the wall
// another one butts into, somewhere along it (ATPATH). Where three or more walls meet, each two of them have one.
// Glazed facades have none: they are written without an axis, and no wall joins them.
function ifcWallJoins(ifc: IfcExport, walls: Map<string, WrittenWall>) {
  const { S, gid, oh } = ifc;
  const done = new Set<string>();
  const at = (end: 'a' | 'b') => (end === 'a' ? 'ATSTART' : 'ATEND');
  for (const [id, { g, ent }] of walls) {
    const ends: ['a' | 'b', WallJoin][] = [['a', g.joinA], ['b', g.joinB]];
    for (const [end, j] of ends) {
      if (!j.join) continue;
      const P = end === 'a' ? g.a : g.b;
      for (const other of j.with || []) {
        const v = walls.get(other);
        if (!v) continue;
        const where = j.join === 'tee' ? 'ATPATH' : at(G.dist(v.g.a, P) <= G.dist(v.g.b, P) ? 'a' : 'b');
        // (walls that end at one point name each other: the first of them writes it)
        const key = [`${id}|${at(end)}`, `${other}|${where}`].sort().join('|');
        if (done.has(key)) continue;
        done.add(key);
        // (no priorities: which layer runs through is not said; RelatedConnectionType comes before RelatingConnectionType)
        S.add('IFCRELCONNECTSPATHELEMENTS', gid(`${key}|connects`), oh, null, null, null, v.ent, ent, [], [], E(at(end)), E(where));
      }
    }
  }
}

export function ifcWalls(ifc: IfcExport) {
  const { doc, regen, S, gid, pgid, pt3, dir3, zAxis, axis3, identityAxis, oh, ctxBody, ctxAxis, storeyOf, placeIn, matEnt, layerSet, associate, typeOf,
    pset, qto, identity, shapeRep, pds, profileOf, extrudeZ, faceSets, tessBody, sweptBody, rectProfile, typeName, m2, hostedOpening, fillsDone,
    productOf, count, elements, wallArc, wallBodyShape, wallAxisCurve, m3 } = ifc;
  const written = new Map<string, WrittenWall>();
  for (const el of elements) {
    if (el.cat !== 'wall') continue;
    const g = regen.get(el.id) as WallG | null;
    if (!g) continue;
    const st = storeyOf(el.baseLevel);
    const t = doc.type(el.typeId) || {} as TypeRec;
    if (g.curtain) {
      const pl = placeIn(st);
      // its profile bars and facade panels are its parts (IfcMember MULLION, IfcPlate CURTAIN_PANEL)
      const pieces = g.facade && facade.pieces ? facade.pieces(g) : [];
      const body = pieces.length ? null : tessBody(partsFor(el, g, 'medium'), st);
      const ent = S.add('IFCCURTAINWALL', pgid(el), oh, typeName(el), null, typeName(el), pl, body ? pds([body]) : null, el.mark || null, E('NOTDEFINED'));
      count('IfcCurtainWall');
      if (pieces.length) {
        const kids = pieces.map((pc, k) => {
          const bar = pc.role === 'bar';
          const b = tessBody([{ mat: pc.mat, pos: pc.pos }], st);
          const kid = S.add(bar ? 'IFCMEMBER' : 'IFCPLATE', gid(`${el.id}|fpart${k}`), oh, pc.name, null, bar ? pc.profile || 'Profile Bar' : 'Facade Panel', S.add('IFCLOCALPLACEMENT', pl, identityAxis), b ? pds([b]) : null, null, E(bar ? 'MULLION' : 'CURTAIN_PANEL'));
          count(bar ? 'IfcMember' : 'IfcPlate');
          associate(`mat|${pc.mat}`, () => matEnt(pc.mat), kid);
          return kid;
        });
        S.add('IFCRELAGGREGATES', gid(`${el.id}|facadeparts`), oh, null, null, ent, kids);
      }
      productOf.set(el.id, { ent, pl, st });
      st.contained.push(ent);
      typeOf(el.typeId, 'curtain', ent);
      pset(ent, 'Pset_CurtainWallCommon', { Reference: ident(t.name), IsExternal: bool(true) });
      identity(ent, el, 'Walls');
      qto(ent, el.id, 'Qto_CurtainWallQuantities', [['L', 'Length', g.L], ['L', 'Height', g.z1 - g.z0], ['A', 'GrossSideArea', m2(g.L * (g.z1 - g.z0))]]);
      continue;
    }
    const a = g.a, d = g.d, n = g.n;
    const pl = S.add('IFCLOCALPLACEMENT', st.pl, axis3(pt3(a[0], a[1], 0), dir3(d[0], d[1], 0)));
    const loc = (p: PointLike) => [G.dot(G.sub(p, a), d), G.dot(G.sub(p, a), n)];
    const coreMat = (g.layers.find((l) => l.core) || g.layers[0])?.mat || 'm-default';
    let body: IfcRef | null;
    if (g.profiled || g.topProfile || g.arc || g.taper) {
      // Curved, profiled, roof-attached, tapered or slanted walls: faceted body, one face set per layer.
      const parts = partsFor(el, { ...g, openings: [], shape2d: wallBodyShape(el, g) }, 'medium');
      const items = faceSets(parts, (x, y, z) => { const q = loc([x, y]); return [q[0], q[1], z - st.elev]; });
      body = items.length ? shapeRep(ctxBody, 'Body', 'Tessellation', items) : null;
    } else {
      body = sweptBody([extrudeZ(profileOf(g.poly.map(loc)), g.z0 - st.elev, g.z1 - g.z0, coreMat)]);
    }
    const axisRep = shapeRep(ctxAxis, 'Axis', 'Curve2D', [wallAxisCurve(el, loc)]);
    const ent = S.add('IFCWALL', pgid(el), oh, typeName(el), null, typeName(el), pl, pds(body ? [axisRep, body] : [axisRep]), el.mark || null, E('STANDARD'));
    count('IfcWall');
    written.set(el.id, { g, ent });
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    typeOf(el.typeId, 'wall', ent);
    const sense = g.s > 0 ? 'NEGATIVE' : 'POSITIVE';
    associate(`wall-usage|${el.typeId}|${sense}|${real(g.extOff)}`, () => S.add('IFCMATERIALLAYERSETUSAGE', layerSet(t, t.family), E('AXIS2'), E(sense), g.extOff, null), ent);
    const fn = wallFunction(t); // (Exterior where its type has none, as Properties shows it)
    pset(ent, 'Pset_WallCommon', { Reference: ident(t.name), IsExternal: bool(fn === 'Exterior'), LoadBearing: bool(!!(el.structural || t.structural)) });
    // what its type is for, which IsExternal tells only in part (Retaining, Foundation...)
    pset(ent, psetName('Wall'), { Function: label(fn) });
    identity(ent, el, 'Walls');
    const h = g.z1 - g.z0;
    const footArea = Math.abs(G.polyArea(g.poly));
    let openVol = 0;
    for (const o of g.openings) openVol += Math.max(0, Math.min(o.u1, g.L) - Math.max(o.u0, 0)) * Math.max(0, Math.min(o.z1, g.z1) - Math.max(o.z0, g.z0)) * g.Tmean;
    // a tapered wall's volume follows its mean thickness (the footprint is its base)
    const grossVol = footArea * h * (g.Tbot ? g.Tmean / g.Tbot : 1);
    qto(ent, el.id, 'Qto_WallBaseQuantities', [['L', 'Length', g.L], ['L', 'Height', h], ['L', 'Width', g.T], ['A', 'GrossFootprintArea', m2(footArea)], ['V', 'GrossVolume', m3(grossVol)], ['V', 'NetVolume', m3(Math.max(0, grossVol - openVol))]]);

    // Openings: one void per hosted door/window/opening or embedded glazed facade.
    // (voids reach through a leaning wall's faces at every height)
    const secs = g.taper ? [wallSection(g, g.z0), wallSection(g, g.z1)] : [g];
    const yMin = Math.min(...secs.map((x) => x.rightOff)) - 100, yMax = Math.max(...secs.map((x) => x.leftOff)) + 100;
    const arcR = wallArc(el)?.r || 0;
    for (const o of g.openings) {
      const z0 = Math.max(o.z0, g.z0 - 1), z1 = o.z1;
      if (o.u1 - o.u0 < 1 || z1 - z0 < 1) continue;
      let solid: IfcRef;
      if (g.arc || arcR) {
        // Curved host: a straight box on the tangent at the opening centre, deep enough to
        // pass through the wall despite the curvature.
        const F = wallFrame(g, (o.u0 + o.u1) / 2);
        const lo = loc(F.p);
        const w = o.u1 - o.u0;
        const sag = arcR > w / 2 ? arcR - Math.sqrt(arcR * arcR - (w / 2) * (w / 2)) : w / 2;
        const across = (yMax - yMin) + 2 * sag;
        solid = S.add('IFCEXTRUDEDAREASOLID', rectProfile(0, 0, w, across), axis3(pt3(lo[0], lo[1], z0 - st.elev), dir3(G.dot(F.d, d), G.dot(F.d, n), 0)), zAxis, z1 - z0);
      } else {
        solid = S.add('IFCEXTRUDEDAREASOLID', rectProfile((o.u0 + o.u1) / 2, (yMin + yMax) / 2, o.u1 - o.u0, yMax - yMin), axis3(pt3(0, 0, z0 - st.elev)), zAxis, z1 - z0);
      }
      const opl = S.add('IFCLOCALPLACEMENT', pl, identityAxis);
      const hostedEl = doc.el(o.id);
      const oname = o.cat === 'curtain' ? 'Glazed Facade Opening' : o.cat === 'opening' ? 'Wall Opening' : `Opening for ${hostedEl?.mark || o.cat}`;
      const op = S.add('IFCOPENINGELEMENT', gid(`${o.id}|opening|${el.id}`), oh, oname, null, null, opl, pds([shapeRep(ctxBody, 'Body', 'SweptSolid', [solid])]), null, E('OPENING'));
      count('IfcOpeningElement');
      S.add('IFCRELVOIDSELEMENT', gid(`${o.id}|voids|${el.id}`), oh, null, null, ent, op);
      if (o.cat === 'opening' && hostedEl) {
        identity(op, hostedEl, 'Wall Openings');
        qto(op, hostedEl.id, 'Qto_OpeningElementBaseQuantities', [['L', 'Width', o.u1 - o.u0], ['L', 'Height', o.z1 - o.z0], ['L', 'Depth', g.T]]);
      }
      if (!hostedOpening.has(o.id)) hostedOpening.set(o.id, op);
    }
  }
  ifcWallJoins(ifc, written);
  // Embedded glazed facades fill the opening they cut.
  for (const [id, op] of hostedOpening) {
    const el = doc.el(id);
    const prod = productOf.get(id);
    if (el?.cat === 'wall' && prod && !fillsDone.has(id)) {
      S.add('IFCRELFILLSELEMENT', gid(`${id}|fills`), oh, null, null, op, prod.ent);
      fillsDone.add(id);
    }
  }
}
