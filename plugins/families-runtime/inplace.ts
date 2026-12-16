// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Custom Object: an object made inside the project for one element, in a model class chosen
// first (Object Class and Properties). It is the library-object system used in place:
//   - the definition is an ordinary object record in doc.c.families (properties with kinds, groups,
//     formulas and occurrence/type, one type, solids), marked inplace: true, cat: 'inplace', with
//     `category` (a CATS key) and the class's object properties in `fparams`;
//   - its forms are object solids: the sketched extrusion, blend, revolve and sweep of forms.js,
//     solid or void (voids cut the other forms: csg.js via build.js evaluateFamily);
//   - its one type is an ordinary object type (familyId, values), so Type Settings, the
//     Properties palette (familyInstanceParams) and schedules read its properties;
//   - the element is { cat: 'inplace', category, typeId, levelId, p, rot, offset, mirrored }. The object's
//     frame is the project's plan (moved by p, turned by rot, turned over left to right first where it is
//     mirrored, as Mirror leaves it) with z up from the storey + offset.
// The element shows, schedules, hides and exports as `category` (catOf in categories.js).
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { app } from '../../src/plugin.js';
import { CATS, catLabel, catOf } from '../../src/plugin/model.js';
import { E, label, psetName } from '../../src/plugin/io.js';
import { categories } from '../../src/kernel/api.js';
import { evaluateFamily, resolveValues } from './build.js';
import { loadFamilyInto, mirrorFields } from './eval.js';
import { orientSoup, meshVolume } from '../../src/geometry/csg.js';
import { slice, turnedOverPos } from '../../src/geometry/solids.js';
import type { Doc, ElementRecord, Regen, TypeRecord, ViewRecord } from '../../src/plugin-api/declared.js';
import type { Doc as ModelDoc, FieldDef, Param, ParamCtx, UndoStep } from '../../src/plugin/model.js';
import type { BBox, PointLike } from '../../src/core/geom.js';
import type { Shape } from '../../src/core/clip.js';
import type { PartData, Vec3 } from '../../src/plugin/geometry.js';
import type { Family, FamilyDraft, FamilyParam, FamilySolid, Values } from './build.js';

/** An object property of a class (the Object Class and Properties dialog): a yes / no, a choice of options, or a text. */
export interface FamilyParamDef { key: string; label: string; kind: 'bool' | 'enum' | 'text'; def: string | boolean; options?: string[]; locked?: string }
/** What a new custom object starts with: its class, name and storey, and its object properties, properties and values. */
export interface InPlaceSpec { category: string; name?: string; levelId?: string; fparams?: Record<string, string | boolean>; params?: FamilyParam[]; values?: Values }
/** A custom object's frame: its point and turn in plan (cos, sin), the height it is placed at, and fx: -1 where it is turned over left to right (mirrored), else 1. */
export interface InPlaceFrame { p: number[]; c: number; s: number; z: number; fx: number }
/** A custom object's geometry, in the project's frame (inPlaceGeo). */
export interface InPlaceGeo {
  inplace: true;
  category: string;
  family: string;
  p: number[];
  rot: number;
  zBase: number;
  /** The finished forms, cut by the voids. */
  parts: (PartData & { index: number })[];
  /** The void forms (shown while editing). */
  voids: { index: number; pos: number[] }[];
  /** Every form, for picking. */
  forms: { index: number; pos: number[]; void?: boolean }[];
  errors: { index: number; error: string }[];
  empty: boolean;
  z0: number;
  z1: number;
  bbox: BBox;
  volume: number;
  values: Values;
  sig?: string;
  /** What a plan worked out from it last (planInPlace), for the cut and depth it was worked out at. */
  planCache?: { key: string; cuts: { mat: string; shapes: Shape[] }[]; proj: Shape[]; cutAll: Shape[] };
}

// ---------------------------------------------------------------- what a plan pass draws with
/** The heights a plan shows: its cut plane, how far down it sees, and (a ceiling plan) how far up. */
interface PlanRange { cut: number; depth: number; top: number }
/** Adds an item to the plan's display list. */
type Push = (item: { id: string; cat: string; t: string; [field: string]: unknown }) => void;
/** Adds a point or a segment that snaps. */
type SnapPoint = (p: PointLike, kind: string, id: string) => void;
type SnapSegment = (a: PointLike, b: PointLike, id: string) => void;
/** What a plan pass is given (src/views/display.js), as far as this one reads it. */
interface PlanCtx { doc: Doc; view: ViewRecord; R: PlanRange; detail: string; rcp: boolean; push: Push; pt: SnapPoint; seg: SnapSegment; halftone(el: ElementRecord): boolean }

// ---------------------------------------------------------------- what an IFC pass is given
/** An entity of the IFC file being written. */
interface IfcEntity { ref: number }
/** A storey of the IFC file: its entity, its placement, its elevation and what it contains. */
interface IfcStorey { ent: IfcEntity; pl: IfcEntity; elev: number; contained: IfcEntity[]; spaces: IfcEntity[] }
/** The IFC export (plugins/io-ifc-export, the `ifc` of ifc.export.register's run), as far as this pass uses it. */
interface IfcExport {
  doc: Doc;
  regen: Regen;
  elements: ElementRecord[];
  S: { add(type: string, ...args: unknown[]): IfcEntity };
  oh: IfcEntity;
  pgid(el: ElementRecord): string;
  storeyOf(levelId: string | undefined): IfcStorey;
  placeIn(st: IfcStorey): IfcEntity;
  tessBody(parts: PartData[], st: IfcStorey): IfcEntity | null;
  pds(reps: IfcEntity[]): IfcEntity;
  count(cls: string): void;
  productOf: Map<string, { ent: IfcEntity; pl: IfcEntity; st: IfcStorey }>;
  matEnt(id: string): IfcEntity;
  associate(key: string, relating: () => IfcEntity, obj: IfcEntity): void;
  pset(obj: IfcEntity, name: string, props: Record<string, unknown>): void;
  identity(obj: IfcEntity, el: ElementRecord, cat: string | undefined): void;
  qto(obj: IfcEntity, seed: string, name: string, list: [kind: string, name: string, value: number][]): void;
  m3(v: number): number;
  /** The export's other helpers and state. */
  [member: string]: unknown;
}

// ---------------------------------------------------------------- classes and object properties
// The model classes a custom object can be made in.
const INPLACE_CAT_KEYS = ['casework', 'ceiling', 'acolumn', 'elecEquip', 'elecFixture', 'entourage', 'floor', 'furniture', 'furnitureSys', 'generic',
  'lightFixture', 'mechEquip', 'parking', 'planting', 'plumbFixture', 'railing', 'ramp', 'roof', 'siteEl', 'specialtyEquip', 'stair', 'column', 'footing', 'beam', 'wall'];
// Those of them that are registered, by label (the same array throughout: it follows the classes as plugins load).
export const INPLACE_CATS: string[] = [];
const refillInPlaceCats = () => {
  INPLACE_CATS.length = 0;
  INPLACE_CATS.push(...INPLACE_CAT_KEYS.filter((k) => CATS[k]).sort((a, b) => CATS[a].label.localeCompare(CATS[b].label)));
};
categories.onChange(refillInPlaceCats);
refillInPlaceCats();

const COMPONENT_CATS = new Set(['casework', 'furniture', 'furnitureSys', 'generic', 'specialtyEquip', 'plumbFixture', 'mechEquip', 'lightFixture', 'elecFixture', 'elecEquip', 'planting', 'entourage', 'parking', 'siteEl']);
const STRUCTURAL_CATS = new Set(['column', 'beam', 'footing']);
const PART_TYPES: Record<string, string[]> = {
  mechEquip: ['Normal'], plumbFixture: ['Normal'], lightFixture: ['Normal'], elecFixture: ['Normal', 'Junction Box'],
  elecEquip: ['Panelboard', 'Switchboard', 'Transformer', 'Other Panel', 'Equipment Switch'],
};

// The object properties of a class, as the Object Class and Properties dialog lists them.
export function familyParamDefs(cat: string) {
  const out: FamilyParamDef[] = [
    { key: 'workPlaneBased', label: 'On Working Plane', kind: 'bool', def: false },
    { key: 'alwaysVertical', label: 'Always Vertical', kind: 'bool', def: true },
    { key: 'cutWithVoids', label: 'Cut by Voids When Placed', kind: 'bool', def: false },
    { key: 'shared', label: 'Shared', kind: 'bool', def: false, locked: 'Custom objects cannot be shared: only library objects nest inside other objects as shared objects.' },
  ];
  if (COMPONENT_CATS.has(cat)) out.push({ key: 'roomCalcPoint', label: 'Room Reference Point', kind: 'bool', def: false });
  if (PART_TYPES[cat]) out.push({ key: 'partType', label: 'Part Type', kind: 'enum', options: PART_TYPES[cat], def: PART_TYPES[cat][0] });
  if (STRUCTURAL_CATS.has(cat)) {
    out.push({ key: 'structMaterial', label: 'Structural Material Type', kind: 'enum', options: ['Concrete', 'Steel', 'Precast Concrete', 'Wood', 'Other'], def: 'Concrete' });
    out.push({ key: 'canHostRebar', label: 'Can Host Rebar', kind: 'bool', def: STRUCTURAL_CATS.has(cat) && cat !== 'beam' });
  }
  out.push({ key: 'classCode', label: 'Classification Code', kind: 'text', def: '' }, { key: 'classTitle', label: 'Classification Title', kind: 'text', def: '' });
  return out;
}

// Values for a category's family parameters, keeping what still applies from `prev`.
export function familyParamValues(cat: string, prev: Record<string, string | boolean> = {}) {
  const out: Record<string, string | boolean> = {};
  for (const d of familyParamDefs(cat)) {
    let v = prev[d.key] ?? d.def;
    if (d.locked) v = d.def;
    if (d.kind === 'enum' && !(d.options ?? []).includes(v as string)) v = d.def;
    out[d.key] = d.kind === 'bool' ? !!v : v;
  }
  return out;
}

// ---------------------------------------------------------------- records
export const isInPlace = (el: ElementRecord | null | undefined) => el?.cat === 'inplace';
export function famOf(doc: Pick<Doc, 'type' | 'family'>, el: ElementRecord | null | undefined): Family | null {
  const t = (el?.typeId && doc.type(el.typeId)) as TypeRecord | undefined;
  return t?.familyId ? (doc.family(t.familyId) as Family | undefined) || null : null;
}

export function uniqueFamilyName(doc: Doc, base: string) {
  const used = new Set([...doc.c.families.values()].map((f) => f.name));
  if (!used.has(base)) return base;
  const m = /^(.*?)\s*(\d+)$/.exec(base);
  const stem = m ? m[1] : base;
  let n = m ? Number(m[2]) + 1 : 2;
  while (used.has(`${stem} ${n}`)) n++;
  return `${stem} ${n}`;
}

// A new custom object with an empty definition (inside doc.run).
export function createInPlace(doc: Doc, { category, name, levelId, fparams = {}, params = [], values = {} }: InPlaceSpec): ElementRecord {
  if (!CATS[category]) throw new Error(`Unknown category "${category}"`);
  const fam: Family = {
    id: doc.newId('f'), inplace: true, cat: 'inplace', category, name: uniqueFamilyName(doc, name || `${catLabel(category, false)} 1`),
    fparams: familyParamValues(category, fparams), params: structuredClone(params), types: [], solids: [], symbolic: [], showOutlineInPlan: false,
  };
  fam.types = [{ name: fam.name, values: { ...values } }];
  const [typeId] = loadFamilyInto(doc, fam);
  return doc.addEl({ cat: 'inplace', category, typeId, levelId, p: [0, 0], rot: 0, offset: 0, mark: '', comments: '' });
}

// Writes a changed copy of the element's family back, with its one type (inside doc.run).
export function commitFamily(doc: Doc, el: ElementRecord, fam: FamilyDraft): Family {
  const cur = famOf(doc, el), typeId = el.typeId;
  if (!cur || !typeId) throw new Error('The element has lost its in-place family');
  const next = { ...fam, id: cur.id, rev: (cur.rev || 0) + 1 };
  if (!next.types?.length) next.types = [{ name: next.name, values: {} }];
  next.types = [{ ...next.types[0], name: next.name }];
  doc.patch('families', cur.id, next);
  const values = { ...(next.types[0].values || {}) };
  doc.patch('types', typeId, { cat: 'inplace', family: next.name, name: next.name, familyId: cur.id, values, ...mirrorFields(next, resolveValues(next, values).values) });
  return next;
}

const editFam = <R>(doc: Doc, elId: string, fn: (fam: Family, el: ElementRecord) => R): R => {
  const el = doc.el(elId);
  const fam = structuredClone(famOf(doc, el));
  if (!el || !fam) throw new Error('Not an in-place element');
  const r = fn(fam, el);
  commitFamily(doc, el, fam);
  return r;
};

export const FORM_LABEL: Record<string, string> = { extrusion: 'Extrusion', blend: 'Blend', revolve: 'Revolve', sweep: 'Sweep', box: 'Box', cylinder: 'Cylinder' };
export const formLabel = (s: { name?: string; void?: boolean; kind?: string } | null | undefined) => s?.name || `${s?.void ? 'Void ' : ''}${FORM_LABEL[s?.kind as string] || 'Form'}`;

export function addForm(doc: Doc, elId: string, form: FamilySolid) {
  return editFam(doc, elId, (fam) => {
    const kind = `${form.void ? 'Void ' : ''}${FORM_LABEL[form.kind] || 'Form'}`;
    const n = fam.solids.filter((s) => formLabel(s).startsWith(kind)).length + 1;
    fam.solids.push({ name: `${kind} ${n}`, mat: 'm-default', visible: '', ...form });
    return fam.solids.length - 1;
  });
}
export function updateForm(doc: Doc, elId: string, i: number, patch: Partial<FamilySolid>) {
  editFam(doc, elId, (fam) => { if (fam.solids[i]) fam.solids[i] = { ...fam.solids[i], ...patch } as FamilySolid; });
}
export function deleteForm(doc: Doc, elId: string, i: number) {
  editFam(doc, elId, (fam) => { fam.solids.splice(i, 1); });
}
export function setCategory(doc: Doc, elId: string, category: string, fparams?: Record<string, string | boolean>) {
  if (!CATS[category]) throw new Error(`Unknown category "${category}"`);
  editFam(doc, elId, (fam) => { fam.category = category; fam.fparams = familyParamValues(category, fparams || fam.fparams); });
  doc.setEl(elId, { category });
}
export function renameInPlace(doc: Doc, elId: string, name: string) {
  const cur = famOf(doc, doc.el(elId));
  if (!cur || !name || name === cur.name) return cur?.name;
  const nm = uniqueFamilyName(doc, name);
  editFam(doc, elId, (fam) => { fam.name = nm; });
  return nm;
}
// Object Types: the property list and the type's values (occurrence values stay on the element);
// solids: the forms again when a renamed property was used in their fields.
export function setFamilyParams(doc: Doc, elId: string, params: FamilyParam[], values: Values | null | undefined, solids?: FamilySolid[] | null) {
  editFam(doc, elId, (fam) => {
    fam.params = structuredClone(params);
    if (solids) fam.solids = structuredClone(solids);
    const names = new Set(params.map((p) => p.name));
    fam.types = [{ name: fam.name, values: Object.fromEntries(Object.entries(values || {}).filter(([k]) => names.has(k))) }];
  });
  const el = doc.el(elId);
  if (el?.values) {
    const names = new Set(params.filter((p) => p.instance).map((p) => p.name));
    const kept = Object.fromEntries(Object.entries(el.values).filter(([k]) => names.has(k)));
    doc.setEl(elId, { values: Object.keys(kept).length ? kept : undefined });
  }
}

// A copy of a custom object gets an object definition of its own (the definition is copied too).
// c: the copy, before it is added; snapshot: the definition, when the source was cut to the clipboard.
export function copyInPlaceFamily(doc: Doc, c: ElementRecord, snapshot?: Family | null) {
  const t = (c.typeId && doc.type(c.typeId)) as TypeRecord | undefined;
  const src = ((t?.familyId && doc.family(t.familyId)) as Family | undefined) || snapshot;
  if (!src) return c;
  const fam = structuredClone(src);
  fam.id = doc.newId('f');
  fam.name = uniqueFamilyName(doc, src.name);
  delete fam.rev;
  fam.types = [{ name: fam.name, values: { ...(t?.values || src.types?.[0]?.values || {}) } }];
  const [typeId] = loadFamilyInto(doc, fam);
  c.typeId = typeId;
  c.category = c.category || src.category;
  return c;
}

// Deleting a custom object deletes its definition and type (inside the same transaction).
export function dropInPlaceFamily(doc: Doc, el: ElementRecord | null | undefined) {
  const t = (el?.typeId && doc.type(el.typeId)) as TypeRecord | undefined;
  if (!el || !t?.familyId || !doc.family(t.familyId)?.inplace) return;
  for (const o of doc.elements()) if (o.id !== el.id && o.typeId === t.id) return;
  doc.remove('types', t.id);
  doc.remove('families', t.familyId);
}

// The definition record to carry with a clipboard copy of a custom object.
export function clipFamily(doc: Doc, el: ElementRecord) {
  return isInPlace(el) ? structuredClone(famOf(doc, el)) : undefined;
}

// ---------------------------------------------------------------- frames
export function frameOf(doc: Pick<Doc, 'elev'>, el: ElementRecord): InPlaceFrame {
  const r = el.rot || 0;
  return { p: el.p || [0, 0], c: Math.cos(r), s: Math.sin(r), z: doc.elev(el.levelId) + (el.offset || 0), fx: el.mirrored ? -1 : 1 };
}
export function toWorld(F: InPlaceFrame, q: PointLike): Vec3 { return [F.p[0] + F.fx * q[0] * F.c - q[1] * F.s, F.p[1] + F.fx * q[0] * F.s + q[1] * F.c, F.z + (q[2] || 0)]; }
export function toLocal(F: InPlaceFrame, w: PointLike): Vec3 { const x = w[0] - F.p[0], y = w[1] - F.p[1]; return [F.fx * (x * F.c + y * F.s), -x * F.s + y * F.c, (w[2] || 0) - F.z]; }
export const dirToLocal = (F: InPlaceFrame, d: PointLike): Vec3 => [F.fx * (d[0] * F.c + d[1] * F.s), -d[0] * F.s + d[1] * F.c, d[2] || 0];
export const dirToWorld = (F: InPlaceFrame, d: PointLike): Vec3 => [F.fx * d[0] * F.c - d[1] * F.s, F.fx * d[0] * F.s + d[1] * F.c, d[2] || 0];

function placePos(F: InPlaceFrame, local: number[]) {
  const pos = F.fx < 0 ? turnedOverPos(local) : local; // (its triangles still facing out)
  const out: number[] = new Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    out[i] = F.p[0] + pos[i] * F.c - pos[i + 1] * F.s;
    out[i + 1] = F.p[1] + pos[i] * F.s + pos[i + 1] * F.c;
    out[i + 2] = F.z + pos[i + 2];
  }
  return out;
}

const hash = (v: unknown) => {
  const s = JSON.stringify(v);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `${(h >>> 0).toString(36)}:${s.length}`;
};

// ---------------------------------------------------------------- geometry (regen)
// World-space parts of the finished forms, the void forms (shown while editing), per-form parts
// for picking, the extents and the volume.
export function inPlaceGeo(regen: Regen, el: ElementRecord): InPlaceGeo | null {
  const doc = regen.doc;
  const t = doc.type(el.typeId);
  const fam = famOf(doc, el);
  if (!fam) return null;
  const F = frameOf(doc, el);
  const ev = evaluateFamily(fam, { ...(t?.values || {}), ...(el.values || {}) });
  const parts: InPlaceGeo['parts'] = [], voids: InPlaceGeo['voids'] = [], forms: InPlaceGeo['forms'] = [], errors: InPlaceGeo['errors'] = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let volume = 0;
  const grow = (pos: number[]) => {
    for (let i = 0; i < pos.length; i += 3) {
      if (pos[i] < minX) minX = pos[i]; if (pos[i] > maxX) maxX = pos[i];
      if (pos[i + 1] < minY) minY = pos[i + 1]; if (pos[i + 1] > maxY) maxY = pos[i + 1];
      if (pos[i + 2] < minZ) minZ = pos[i + 2]; if (pos[i + 2] > maxZ) maxZ = pos[i + 2];
    }
  };
  for (const s of ev.solids) {
    if (s.error) errors.push({ index: s.index, error: s.error });
    if (s.voidPart) { const pos = placePos(F, s.voidPart.pos); voids.push({ index: s.index, pos }); forms.push({ index: s.index, pos, void: true }); continue; }
    if (!s.part?.pos?.length) continue;
    const pos = placePos(F, s.part.pos);
    parts.push({ mat: s.part.mat, pos, index: s.index });
    forms.push({ index: s.index, pos });
    grow(pos);
    volume += meshVolume(s.cut ? pos : orientSoup(pos));
  }
  const empty = !Number.isFinite(minX);
  if (empty) { minX = F.p[0] - 1; maxX = F.p[0] + 1; minY = F.p[1] - 1; maxY = F.p[1] + 1; minZ = F.z; maxZ = F.z; }
  const g: InPlaceGeo = {
    inplace: true, category: el.category ?? '', family: fam.name, p: F.p, rot: el.rot || 0, zBase: F.z, parts, voids, forms, errors, empty,
    z0: minZ, z1: maxZ, bbox: { minX, minY, maxX, maxY }, volume: Math.abs(volume), values: ev.values,
  };
  g.sig = hash([fam.id, fam.rev, t?.values, el.values, F, el.category]);
  return g;
}

// ---------------------------------------------------------------- plan display
const BLACK = '#000000';
const PAT = '#4a4a4a';
const RCP_CATS = new Set(['ceiling', 'lightFixture', 'airTerminal', 'sprinkler']);

// Below the cut: the outline of what is seen from above (up-facing triangles, clipped to the cut).
function projection(parts: { pos: number[] }[], top: number, bottom: number): Shape[] {
  const polys: number[][][] = [];
  for (const part of parts) {
    const P = part.pos;
    for (let i = 0; i + 8 < P.length; i += 9) {
      const a = [P[i], P[i + 1], P[i + 2]], b = [P[i + 3], P[i + 4], P[i + 5]], c = [P[i + 6], P[i + 7], P[i + 8]];
      const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (nz <= 1e-6) continue;
      if (Math.max(a[2], b[2], c[2]) < bottom) continue;
      let poly = [a, b, c];
      if (Math.max(a[2], b[2], c[2]) > top) {
        const out: number[][] = [];
        for (let k = 0; k < poly.length; k++) {
          const p = poly[k], q = poly[(k + 1) % poly.length];
          const pin = p[2] <= top, qin = q[2] <= top;
          if (pin) out.push(p);
          if (pin !== qin) { const t = (top - p[2]) / (q[2] - p[2]); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, top]); }
        }
        poly = out;
      }
      if (poly.length >= 3) polys.push(G.ccw(poly.map((p) => [p[0], p[1]])));
    }
  }
  return polys.length ? C.union(polys) : [];
}

// Plan items for a custom object: cut where the view's cut plane crosses it (filled with its
// materials' cut patterns, cut lines), projection lines for what lies below.
export function planInPlace(el: ElementRecord, g: InPlaceGeo | null | undefined, R: PlanRange, push: Push, pt: SnapPoint, seg: SnapSegment, opts: { rcp?: boolean; doc?: Doc; detail?: string; halftone?: boolean } = {}) {
  if (!g?.parts?.length) return;
  const cat = el.category ?? '';
  const ht = !!opts.halftone;
  const id = el.id;
  if (opts.rcp) {
    if (!RCP_CATS.has(cat) || g.z1 < R.cut - 1 || g.z0 > R.top + 1) return;
  } else if (g.z1 < R.depth - 1 || g.z0 > R.cut || (cat === 'ceiling' && g.z1 < R.cut)) return;
  const key = `${opts.rcp ? 'r' : 'p'}|${R.cut}|${R.depth}`;
  if (!g.planCache || g.planCache.key !== key) {
    const cuts: { mat: string; shapes: Shape[] }[] = [];
    if (!opts.rcp && g.z0 <= R.cut && g.z1 >= R.cut) {
      for (const part of g.parts) {
        const loops = slice(part.pos, [0, 0, R.cut], [0, 0, 1]).map((lp) => { return lp.map((p) => [p[0], p[1]]); }).filter((lp) => Math.abs(G.polyArea(lp)) > 10);
        if (!loops.length) continue;
        const shapes = C.boolean('union', loops.map((lp) => ({ outer: lp, holes: [] })), [], 'evenodd');
        if (shapes.length) cuts.push({ mat: part.mat, shapes });
      }
    }
    let proj: Shape[] = [];
    try {
      proj = opts.rcp ? projection(g.parts.map((p) => ({ pos: flipZ(p.pos) })), -R.cut, -R.top - 1) : projection(g.parts, R.cut, R.depth - 1);
    } catch { proj = []; }
    g.planCache = { key, cuts, proj, cutAll: cuts.length ? C.union(cuts.flatMap((c) => c.shapes)) : [] };
  }
  const { cuts, proj, cutAll } = g.planCache;
  for (const s of proj) {
    for (const ring of [s.outer, ...s.holes]) {
      push({ id, cat: 'inplace', t: 'pl', pts: ring, closed: true, stroke: BLACK, w: 'proj', z: 30, pick: 'edge', ht });
      ring.forEach((p, i) => { pt(p, 'end', id); seg(p, ring[(i + 1) % ring.length], id); });
    }
  }
  for (const c of cuts) {
    const m = opts.doc?.mat?.(c.mat);
    const fill = opts.detail === 'coarse' ? '#6b6b6b' : m?.cut && m.cut !== 'none' ? { pat: m.cut, color: PAT } : '#d6dbe1';
    push({ id, cat: 'inplace', t: 'shapes', shapes: c.shapes, fill, stroke: null, z: 49, pick: 'area', ht });
  }
  for (const s of cutAll) {
    for (const ring of [s.outer, ...s.holes]) {
      push({ id, cat: 'inplace', t: 'pl', pts: ring, closed: true, stroke: BLACK, w: 'cut', z: 60, pick: 'edge', ht });
      ring.forEach((p, i) => { pt(p, 'end', id); seg(p, ring[(i + 1) % ring.length], id); });
    }
  }
}

// Reflected ceiling plans look up: mirror heights so "up-facing" means facing down.
function flipZ(pos: number[]) { const out = pos.slice(); for (let i = 2; i < out.length; i += 3) out[i] = -out[i]; for (let i = 0; i + 8 < out.length; i += 9) for (let k = 0; k < 3; k++) { const t = out[i + 3 + k]; out[i + 3 + k] = out[i + 6 + k]; out[i + 6 + k] = t; } return out; }

// ---------------------------------------------------------------- Properties and schedules
const ro = (key: string, label: string, group: string, get: (e: ElementRecord, c: ParamCtx) => unknown, kind = 'ro'): Param => ({ key, label, group, kind, get, readonly: true });
const fparam = (key: string) => (e: ElementRecord, c: ParamCtx) => famOf(c.doc, e)?.fparams?.[key];
// The plan pass of custom objects (planDisplay.register('inplace', { order: 160 })), one at a time.
export const planInPlaceObjects = {
  elements: [{
    cats: ['inplace'],
    draw({ doc, view, R, detail, rcp, push, pt, seg, halftone }: PlanCtx, el: ElementRecord, g: InPlaceGeo) {
      planInPlace(el, g, R, push, pt, seg, { rcp, doc, detail, halftone: halftone(el) || !!view.vg?.[catOf(el) ?? '']?.halftone });
    },
  }],
};

export const INPLACE_INSTANCE: Param[] = [
  { key: 'levelId', label: 'Storey', group: 'Placement', kind: 'level', get: (e) => e.levelId ?? null, set: (v) => (v ? { levelId: v } : null) },
  { key: 'offset', label: 'Offset from Storey', group: 'Placement', kind: 'len', get: (e) => e.offset || 0, set: (v) => ({ offset: v }) },
  { ...ro('workPlaneBased', 'On Working Plane', 'Placement', (e, c) => !!fparam('workPlaneBased')(e, c), 'bool') },
  ro('volume', 'Volume', 'Dimensions', (e, c) => c.regen.get(e.id)?.volume || 0, 'vol'),
  { ...ro('structMaterial', 'Structural Material Type', 'Structural', fparam('structMaterial')), when: (e) => STRUCTURAL_CATS.has(e.category ?? '') },
  ro('category', 'Layer', 'Identification', (e) => catLabel(e.category ?? '', true)),
  { ...ro('partType', 'Part Type', 'Identification', fparam('partType')), when: (e) => !!e.category && !!PART_TYPES[e.category] },
  ro('classCode', 'Classification Code', 'Identification', (e, c) => { return fparam('classCode')(e, c) || ''; }),
  ro('classTitle', 'Classification Title', 'Identification', (e, c) => fparam('classTitle')(e, c) || ''),
  { key: 'mark', label: 'Mark', group: 'Identification', kind: 'text', get: (e) => e.mark ?? '', set: (v) => ({ mark: v }) },
  { key: 'comments', label: 'Comments', group: 'Identification', kind: 'text', get: (e) => e.comments ?? '', set: (v) => ({ comments: v }) },
];

// Schedule fields for family parameters ("fp:Width"): any element whose type comes from a family.
export function familyField(name: string, doc: Doc | null | undefined = app.doc): FieldDef {
  let kind: string | undefined;
  for (const f of doc?.c.families.values() || []) { const p = (f.params || []).find((q: FamilyParam) => q.name === name); if (p) { kind = p.kind; break; } }
  return {
    label: name, kind: kind === 'len' ? 'len' : undefined,
    get: (e, c) => {
      const t = (e.typeId && c.doc.type(e.typeId)) as TypeRecord | undefined;
      const fam = (t?.familyId && c.doc.family(t.familyId)) as Family | undefined;
      const p = fam && (fam.params || []).find((q) => q.name === name);
      if (!fam || !p) return '';
      const v = resolveValues(fam, { ...(t?.values || {}), ...(e.values || {}) }).values[name];
      if (p.kind === 'material') return c.doc.mat(v as string)?.name || '';
      if (p.kind === 'bool') return v ? 'Yes' : 'No';
      return v;
    },
  };
}

// The family parameter fields a schedule of `cat` can offer: those of the families its elements use.
export function familyFieldKeys(doc: Doc | null | undefined, cat: string) {
  const out: string[] = [];
  for (const f of doc?.c.families.values() || []) {
    if ((f.inplace ? f.category : f.cat) !== cat) continue;
    for (const p of f.params || []) if (!out.includes(`fp:${p.name}`)) out.push(`fp:${p.name}`);
  }
  return out;
}

// ---------------------------------------------------------------- IFC
export function inPlaceIfc(doc: Pick<Doc, 'type' | 'family'>, el: ElementRecord) {
  const fam = famOf(doc, el);
  const cat = el.category ?? '', cls = CATS[cat]?.ifc || 'IfcBuildingElementProxy';
  return { cls, label: catLabel(cat, true), name: fam?.name || catLabel(cat, false), fparams: fam?.fparams || {} };
}

// ---------------------------------------------------------------- one undo step for an editing session
// The last undo entry before a session; the session's own entries come after it.
export const undoMark = (doc: ModelDoc) => doc.undoStack[doc.undoStack.length - 1] || null;
function firstAfter(doc: ModelDoc, mark: UndoStep | null) {
  if (!mark) return 0;
  const i = doc.undoStack.lastIndexOf(mark);
  return i < 0 ? 0 : i + 1;
}
export const changedSince = (doc: ModelDoc, mark: UndoStep | null) => doc.undoStack.length > firstAfter(doc, mark);

// Fold the entries since `mark` into one (finishing a custom object is one undo step).
export function squashSince(doc: ModelDoc, mark: UndoStep | null, name: string) {
  return doc.squashUndo(firstAfter(doc, mark), name);
}

// Undo the entries since `mark` and forget them (Cancel Model).
export function rollbackSince(doc: ModelDoc, mark: UndoStep | null) {
  const i = firstAfter(doc, mark);
  let n = 0;
  while (doc.undoStack.length > i && doc.canUndo()) { doc.undo(); n++; }
  if (n) doc.redoStack.splice(doc.redoStack.length - n, n);
  return n;
}

// ---------------------------------------------------------------- the IFC pass of custom objects
// (ifc.export.register('inplace', { order: 120 }))
export function ifcInPlace(ifc: IfcExport) {
  const { doc, regen, S, pgid, oh, storeyOf, placeIn, matEnt, associate, pset, qto, identity, pds, tessBody, productOf, count, elements, m3 } = ifc;
  // As their class's IFC class (Generic Objects: IfcBuildingElementProxy), named by their object.
  for (const el of elements) {
    if (el.cat !== 'inplace') continue;
    const g: InPlaceGeo | null = regen.get(el.id);
    if (!g?.parts?.length) continue;
    const st = storeyOf(el.levelId);
    const pl = placeIn(st);
    const body = tessBody(g.parts, st);
    const ip = inPlaceIfc(doc, el);
    const pre = ({ IfcSlab: el.category === 'floor' ? 'FLOOR' : 'NOTDEFINED', IfcCovering: 'CEILING', IfcWall: 'STANDARD' } as Record<string, string>)[ip.cls] || 'NOTDEFINED';
    const ent = S.add(ip.cls.toUpperCase(), pgid(el), oh, ip.name, null, ip.name, pl, body ? pds([body]) : null, el.mark || null, ...(ip.cls === 'IfcCivilElement' ? [] : [E(pre)]));
    count(ip.cls);
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    const mat = g.parts[0]?.mat;
    if (mat) associate(`mat|${mat}`, () => matEnt(mat), ent);
    const fp = ip.fparams;
    pset(ent, psetName('CustomObject'), { Object: label(ip.name), Class: label(ip.label), ClassificationCode: fp.classCode ? label(fp.classCode) : undefined, ClassificationTitle: fp.classTitle ? label(fp.classTitle) : undefined, PartType: fp.partType ? label(fp.partType) : undefined, StructuralMaterial: fp.structMaterial ? label(fp.structMaterial) : undefined });
    identity(ent, el, ip.label);
    if (g.volume > 0) qto(ent, el.id, 'BaseQuantities', [['V', 'NetVolume', m3(g.volume)]]);
  }
}
