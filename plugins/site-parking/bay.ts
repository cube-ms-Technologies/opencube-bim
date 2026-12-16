// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A parking bay: its four corners in plan (A and B on the aisle, C and D at the back), on its storey
// plus its offset. Its record is { cat: 'parking', levelId, offset, corners: [A, B, C, D], mark,
// mat, typeId }. It is drawn as painted lines (100 mm wide, 5 mm proud of the floor) down both
// sides and across the back, the aisle side open, with its mark (the bay's number) in the middle.
//
// Everything here is worked out from the record, never stored: the geometry (regen.register), the
// 3D part (solids.register), the plan drawing (planDisplay.register) and the IFC entity
// (ifc.export.register). It imports from the plugin API only (docs/PLUGIN-API.md).
import * as G from '../../src/core/geom.js';
import { E, I, T, bool, label } from '../../src/plugin/io.js';
import { sig } from '../../src/plugin/geometry.js';
import { BLACK } from '../../src/plugin/views.js';
import type { BBox, Vec2 } from '../../src/core/geom.js';
import type { Vec3 } from '../../src/core/vec3.js';
import type { declared } from '../../src/plugin-api/index.js';

type ElementRecord = declared.ElementRecord;

/** How wide the painted lines are (mm). */
export const LINE = 100;
/** How far the paint stands proud of the floor (mm). */
export const PAINT = 5;

/** What bayGeometry works out for one bay: its triangles and material, bottom and top, painted lines, corners, middle, label, extent. */
export interface BayGeo {
  pos: number[];
  mat: string;
  z0: number;
  z1: number;
  lines: Vec2[][];
  corners: Vec2[];
  mid: Vec2;
  label: string;
  bbox: BBox;
  sig: string;
}

/** The bay's four corners, or null where its record does not have four points. */
export function cornersOf(el: ElementRecord): Vec2[] | null {
  const c: unknown = el.corners;
  if (!Array.isArray(c) || c.length !== 4 || !c.every(G.isPoint)) return null;
  return c.map((p): Vec2 => [p[0], p[1]]);
}

/** The geometry of one bay, or null where its record does not have four corners (one from a damaged file). */
export function bayGeometry(regen: declared.Regen, el: ElementRecord): BayGeo | null {
  const c = cornersOf(el);
  if (!c) return null;
  const z0 = regen.elev(el.levelId) + (el.offset || 0), z1 = z0 + PAINT;
  const mid: Vec2 = [(c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4];
  const pos: number[] = [];
  const lines: Vec2[][] = [[c[0], c[3]], [c[3], c[2]], [c[2], c[1]]];
  const tri = (a: Vec3, b: Vec3, d: Vec3) => pos.push(...a, ...b, ...d);
  for (const [p, q] of lines) {
    // a strip along the line, on the inside of the bay
    const u = G.norm(G.sub(q, p));
    let n = G.perp(u);
    if (G.dot(n, G.sub(mid, p)) < 0) n = G.mul(n, -1);
    const quad = [p, q, G.add(q, G.mul(n, LINE)), G.add(p, G.mul(n, LINE))];
    const top: Vec3[] = quad.map((v) => [v[0], v[1], z1]), bot: Vec3[] = quad.map((v) => [v[0], v[1], z0]);
    const [t0, t1, t2, t3] = G.polyArea(quad) > 0 ? top : [top[0], top[3], top[2], top[1]];
    tri(t0, t1, t2); tri(t0, t2, t3);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      tri(bot[i], bot[j], top[j]); tri(bot[i], top[j], top[i]);
    }
  }
  const mat = el.mat || regen.doc.type(el.typeId)?.mat || 'm-default';
  return { pos, mat, z0, z1, lines, corners: c, mid, label: el.mark || '', bbox: G.bbox(c), sig: sig([c, z0, el.mark, mat]) };
}

/** Its 3D part: the painted lines, in its material. */
export function bayParts(_el: ElementRecord, geo: BayGeo | null): declared.Part[] {
  return geo?.pos.length ? [{ mat: geo.mat, pos: geo.pos }] : [];
}

/** What a plan gives the bays it draws (buildPlan in src/views/display.ts), as far as they use it. */
interface PlanCtx {
  R: { depth: number; top: number };
  paper(mm: number): number;
  push(item: object): void;
  seg(a: Vec2, b: Vec2, id: string): void;
}

/**
 * How bays draw in plans: the bay (picked by its area), its painted lines (snapped to and picked by
 * their edges) and its number in the middle, where it lies within the plan's view range.
 */
export const bayPlan = {
  order: 180,
  elements: [{
    cats: ['parking'],
    draw({ R, paper, push, seg }: PlanCtx, el: ElementRecord, g: BayGeo | null) {
      if (!g || g.z1 < R.depth - 1 || g.z0 > R.top + 1) return;
      push({ id: el.id, cat: 'parking', t: 'poly', pts: g.corners, z: 30, pick: 'area' });
      for (const [a, b] of g.lines) {
        push({ id: el.id, cat: 'parking', t: 'line', a, b, stroke: BLACK, w: 'thin', z: 31, pick: 'edge' });
        seg(a, b, el.id);
      }
      if (!g.label) return;
      const text = { t: 'text', p: g.mid, text: g.label, size: paper(2.2), align: 'center', base: 'middle', color: BLACK };
      push({ id: el.id, cat: 'parking', ...text, z: 31, pick: 'none' });
    },
  }],
} satisfies declared.PlanPass;

// What the IFC writer (plugins/io-ifc-export) hands each export pass, as far as bays use it: an
// entity it has added is its number in the file (ref).
interface IfcRef { ref: number }
interface IfcStorey { ent: IfcRef; pl: IfcRef; elev: number; contained: IfcRef[] }
interface IfcWriter {
  regen: declared.Regen;
  elements: readonly ElementRecord[];
  S: { add(type: string, ...args: unknown[]): IfcRef };
  oh: IfcRef;
  pgid(el: ElementRecord): string;
  storeyOf(levelId: string | undefined): IfcStorey;
  placeIn(st: IfcStorey): IfcRef;
  tessBody(parts: readonly declared.Part[], st: IfcStorey): IfcRef | null;
  pds(reps: IfcRef[]): IfcRef;
  count(cls: string): void;
  associate(key: string, make: () => IfcRef, ent: IfcRef): void;
  matEnt(id: string): IfcRef;
  pset(ent: IfcRef, name: string, props: Record<string, unknown>): void;
  identity(ent: IfcRef, el: ElementRecord, cat: string): void;
  productOf: Map<string, { ent: IfcRef; pl: IfcRef; st: IfcStorey }>;
}

// a property of the record's own as an IFC value: a number, a yes or no, or text (cut to 255 characters)
const propValue = (v: unknown) => {
  if (typeof v === 'boolean') return bool(v);
  if (typeof v === 'number' && Number.isFinite(v)) return Number.isInteger(v) ? T('IFCINTEGER', I(v)) : T('IFCREAL', v);
  if (v == null || v === '') return null;
  return label(String(v).slice(0, 255));
};

/**
 * The bays of the model in an IFC file (ifc.export.register): each an IfcBuildingElementProxy whose
 * body is its painted lines, in its storey, with its material and its own properties.
 */
export function ifcBays(ifc: IfcWriter): void {
  const { regen, S, oh, pgid, storeyOf, placeIn, tessBody, pds, count, associate, matEnt, pset, identity, productOf } = ifc;
  for (const el of ifc.elements) {
    if (el.cat !== 'parking') continue;
    const g: BayGeo | null = regen.get(el.id);
    if (!g?.pos.length) continue;
    const st = storeyOf(el.levelId);
    const pl = placeIn(st);
    const body = tessBody([{ mat: g.mat, pos: g.pos }], st);
    const name = el.name || 'Parking bay';
    const ent = S.add('IFCBUILDINGELEMENTPROXY', pgid(el), oh, name, null, name, pl, body ? pds([body]) : null, el.mark || null, E('NOTDEFINED'));
    count('IfcBuildingElementProxy');
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    associate(`mat|${g.mat}`, () => matEnt(g.mat), ent);
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(el.props || {}).slice(0, 200)) {
      const pv = propValue(v);
      if (pv) props[k.slice(0, 255)] = pv;
    }
    pset(ent, 'Imported_Properties', props);
    identity(ent, el, 'Parking');
  }
}
