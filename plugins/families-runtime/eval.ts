// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// User-defined (loadable) families: evaluation of a family type into geometry.
//
// Contract used by the classes that draw with objects (through Regen.familyOf: objects.runtime in src/kernel/api.js):
//
//   familyGeometry(doc, type, el, family) -> null | {
//     parts: [{ mat, pos: number[] }],   // triangle soup, millimetres, LOCAL frame
//     plan:  [item],                     // 2D symbolic items in the LOCAL frame (display-list shapes:
//                                        //   { t:'line', a, b } | { t:'pl', pts, closed } | { t:'poly', pts }
//                                        //   | { t:'circle', c, r } | { t:'arc', c, r, a0, a1 }, plus optional w/dash)
//     bbox:  { minX, minY, minZ, maxX, maxY, maxZ },
//   }
//   LOCAL frame: furniture/generic components -> origin at the insertion point, X/Y plan, Z up from
//   the instance's level + offset. Doors/windows -> X along the host wall (0 = opening centre),
//   Y across the wall (+ toward the exterior face), Z up from the sill (0 = bottom of the opening).
//
//   familyTypeParams(type, doc) -> parameter definitions for the Type Properties dialog
//   (same shape as model/params.js typeParams()).
//
// Family records live in doc.c.families; family types are ordinary types with `familyId`.
// Door/window family types also carry w, h, sill and kind so hosting and schedules work.
import { app } from '../../src/plugin.js';
import { evaluateFamily, resolveValues, arcToPolyline } from './build.js';
import { formulaEditing, formulaParams, storedResults, dropFormulaInProject } from './formulas.js';
import { classLabel, withNewGroups } from '../../src/model/migrate.js'; // object files with the old class names
import { OBJECT_FORMAT, objectFormats } from '../../src/kernel/namespace.js';
import { ringsProblem } from '../../src/core/geom.js';
import type { Doc, ElementRecord, FamilyRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { Param, ParamCtx } from '../../src/plugin/model.js';
import type { Box3, PartData, Vec2 } from '../../src/plugin/geometry.js';
import type { Value } from './expr.js';
import type { Family, FamilyDraft, FamilyParam, PlanItem, Values } from './build.js';

/** An object's geometry in its frame: its meshes, its plan items, its extents, and its properties' values and errors. */
export interface FamilyGeometry { parts: PartData[]; plan: PlanItem[]; bbox: Box3; values: Values; errors: Record<string, string> }
/** The fields of a door or window type that an object's values give it (hosting, tags and schedules read them). */
export interface MirroredFields { mat?: Value; w?: number; h?: number; sill?: number; kind?: string }
/** A record that holds values of an object's properties: a type, or an element. */
type ValuesHolder = ElementRecord | TypeRecord;

export const FAMILY_FORMAT = OBJECT_FORMAT;

// ---------------------------------------------------------------- geometry
/** A placed object's geometry from its type's definition (objects.runtime), or an object's being edited (a draft, with no id yet). */
export function familyGeometry(doc: Doc | null | undefined, type: TypeRecord | null | undefined, el: ElementRecord | null | undefined, family: FamilyRecord): FamilyGeometry | null;
export function familyGeometry(doc: Doc | null | undefined, type: Partial<TypeRecord> | null | undefined, el: Partial<ElementRecord> | null | undefined, family?: FamilyDraft | null): FamilyGeometry | null;
export function familyGeometry(doc: Doc | null | undefined, type: Partial<TypeRecord> | null | undefined, el: Partial<ElementRecord> | null | undefined, family?: FamilyDraft | FamilyRecord | null): FamilyGeometry | null {
  // (a family record is a family: its fields are this plugin's, ./build.js)
  const fam = (family || (type?.familyId && (doc || app.doc)?.family(type.familyId))) as FamilyDraft | null | undefined;
  if (!fam) return null;
  const input = { ...(type?.values || {}), ...(el?.values || {}) };
  const ev = evaluateFamily(fam, input);
  // Doors/windows follow the instance's flip controls by mirroring the local frame.
  const hosted = fam.cat === 'door' || fam.cat === 'window';
  const sx = hosted && el?.flipHand ? -1 : 1;
  const sy = hosted && el?.flipFacing ? -1 : 1;
  const mirror = sx * sy < 0;
  const P = (p: Vec2): Vec2 => [p[0] * sx, p[1] * sy];
  const parts: PartData[] = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const s of ev.solids) {
    if (!s.part || s.hidden) continue;
    const pos = s.part.pos.slice();
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] *= sx; pos[i + 1] *= sy;
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    if (mirror) for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; }
    parts.push({ mat: s.part.mat, pos });
  }
  const plan: PlanItem[] = [];
  for (const s of ev.symbolic) {
    if (!s.item) continue;
    const it = s.item.t === 'arc' ? arcToPolyline(s.item) : s.item;
    plan.push(mapItem(it, P));
  }
  if (fam.showOutlineInPlan !== false) {
    for (const s of ev.solids) {
      if (!s.plan || s.hidden) continue;
      const src = fam.solids[s.index];
      if (src?.showInPlan === false) continue;
      plan.push(mapItem({ ...s.plan, w: 'proj' }, P));
    }
  }
  for (const it of plan) for (const p of itemPoints(it)) {
    if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
  }
  if (!Number.isFinite(minX)) { minX = -150; maxX = 150; minY = -150; maxY = 150; }
  if (!Number.isFinite(minZ)) { minZ = 0; maxZ = 1; }
  return { parts, plan, bbox: { minX, minY, minZ, maxX, maxY, maxZ }, values: ev.values, errors: ev.errors };
}

function mapItem(it: PlanItem, P: (p: Vec2) => Vec2): PlanItem {
  switch (it.t) {
    case 'line': return { ...it, a: P(it.a), b: P(it.b) };
    case 'pl': case 'poly': return { ...it, pts: it.pts.map(P) };
    case 'circle': return { ...it, c: P(it.c) };
    default: return it;
  }
}

function itemPoints(it: PlanItem): Vec2[] {
  if (it.t === 'line') return [it.a, it.b];
  if (it.t === 'pl' || it.t === 'poly') return it.pts;
  if (it.t === 'circle') return [[it.c[0] - it.r, it.c[1] - it.r], [it.c[0] + it.r, it.c[1] + it.r]];
  return [];
}

// ---------------------------------------------------------------- type / instance parameters
// Fields mirrored onto door/window types so hosting, tags and schedules keep working.
export function mirrorFields(family: FamilyDraft, values: Values): MirroredFields {
  const out: MirroredFields = {};
  const mat = (family.params || []).find((p) => p.kind === 'material');
  if (mat && values[mat.name]) out.mat = values[mat.name];
  if (family.cat === 'door' || family.cat === 'window') {
    out.w = Number(values.Width) || 900;
    out.h = Number(values.Height) || 2100;
    const op = String(values.Operation || family.kind || '').toLowerCase();
    if (family.cat === 'window') {
      out.sill = Number(values['Default Sill Height'] ?? 900) || 0;
      out.kind = op.includes('slid') ? 'sliding' : op.includes('case') ? 'casement' : op.includes('fix') ? 'fixed' : family.kind || 'fixed';
    } else {
      out.kind = op.includes('doub') ? 'double' : op.includes('slid') ? 'sliding' : op.includes('open') ? 'opening' : 'single';
    }
  }
  return out;
}

// A property of an object as a row of Properties or Type Settings. Where formulas are written
// (formulas.js), a property with a formula shows it and is driven by it; elsewhere it shows its
// value and takes a new one, which drops that formula only.
function paramDef(param: FamilyParam, family: Family, doc: Doc | undefined, instance = false): Param<ValuesHolder> {
  const formula = param.formula && String(param.formula).trim();
  const kind = param.kind === 'angle' ? 'angle' : param.kind;
  const shown = !!formula && formulaEditing.on;
  const inert = !!formula && !formulaEditing.on;
  const angle = (v: Value) => (param.kind === 'angle' ? (Number(v) * Math.PI) / 180 : v);
  const read = (rec: ValuesHolder) => {
    // (a formula that is not shown: the value stored with the record, where there is one)
    if (inert && rec?.values && rec.values[param.name] !== undefined) return angle(rec.values[param.name]);
    const input = instance ? { ...(typeValues(rec, doc)), ...(rec.values || {}) } : { ...(rec.values || {}) };
    return angle(resolveValues(family, input).values[param.name]);
  };
  const def: Param<ValuesHolder> = {
    key: `fp:${param.name}`, label: shown ? `${param.name} = ${formula}` : param.name,
    group: param.group || 'Other', kind: shown ? (kind === 'len' ? 'len' : 'ro') : kind,
    get: read,
  };
  if (shown) { def.readonly = true; return def; }
  // the record given a value: with what the object's formulas give stored beside it (formulas.js)
  const patchFor = (v: Value, rec: ValuesHolder, fam: FamilyDraft) => {
    const val = param.kind === 'angle' ? ((v as number) * 180) / Math.PI : v;
    const given = { ...(rec.values || {}), [param.name]: val };
    if (instance) return { values: { ...given, ...storedResults(fam, { ...typeValues(rec, doc), ...given }, true, rec.values) } };
    const values = { ...given, ...storedResults(fam, given, false, rec.values) };
    return { values, ...mirrorFields(fam, resolveValues(fam, values).values) };
  };
  // (until it is applied, the object as it will be: without this property's formula)
  const dropped = inert ? { ...family, params: family.params.map((p) => (p.name === param.name ? { ...p, formula: '' } : p)) } : family;
  def.set = (v, rec) => patchFor(v, rec, dropped);
  // what reaches beyond the record: the formula dropped from the object (every type and element
  // keeps what it gave them), and the results stored with the elements of a type that changed
  const perElement = formulaParams(family, true).length > 0;
  if (inert || (!instance && perElement)) {
    def.apply = (v, rec, ctx: Partial<ParamCtx> = {}) => {
      const d: Doc = ctx.doc || doc || app.doc;
      if (inert) dropFormulaInProject(d, family.id, param.name);
      const fam = (d.family(family.id) as Family | undefined) || family;
      if (instance) { const el = d.el(rec.id); if (el) d.setEl(el.id, patchFor(v, el, fam)); return; }
      const t = d.type(rec.id);
      if (!t) return;
      d.patch('types', t.id, patchFor(v, t, fam));
      const own = d.type(t.id);
    if (perElement && own) refreshElements(d, fam, own);
    };
  }
  return def;
}

// the results stored with the elements of a type (formulas.js, storedResults), after the type changed
function refreshElements(doc: Doc, fam: FamilyDraft, type: TypeRecord) {
  for (const el of doc.elements()) {
    if (el.typeId !== type.id) continue;
    const r = storedResults(fam, { ...(type.values || {}), ...(el.values || {}) }, true, el.values);
    if (Object.keys(r).some((k) => el.values?.[k] !== r[k])) doc.setEl(el.id, { values: { ...(el.values || {}), ...r } });
  }
}

function typeValues(el: ValuesHolder | undefined, doc: Doc | undefined): Values {
  const t = (doc || app.doc)?.type(el?.typeId as string | undefined);
  return t?.values || {};
}

export function familyTypeParams(type: TypeRecord | null | undefined, doc?: Doc) {
  const d: Doc = doc || app.doc;
  const fam = (type?.familyId ? d?.family(type.familyId) : undefined) as Family | undefined;
  if (!fam) return [];
  return (fam.params || []).filter((p) => !p.instance).map((p) => paramDef(p, fam, d, false));
}

// Instance parameters of a family instance (for the Properties palette).
export function familyInstanceParams(el: ElementRecord | null | undefined, doc?: Doc) {
  const d: Doc = doc || app.doc;
  const t = d?.type(el?.typeId);
  const fam = (t?.familyId && d.family(t.familyId)) as Family | undefined;
  if (!fam) return [];
  return (fam.params || []).filter((p) => { return p.instance; }).map((p) => paramDef(p, fam, d, true));
}

// ---------------------------------------------------------------- loading into a project
// Adds or updates the family and its project types. Must run inside doc.run().
// Returns the ids of the family's project types (in family type order).
export function loadFamilyInto(doc: Doc, family: FamilyDraft) {
  const fam = structuredClone(family);
  if (!fam.id) fam.id = doc.newId('f');
  // rev changes on every load so geometry caches keyed by signature refresh (core: include family.rev in sig)
  fam.rev = ((doc.family(fam.id)?.rev as number | undefined) || 0) + 1;
  if (doc.family(fam.id)) doc.patch('families', fam.id, fam);
  else doc.add('families', fam);
  const existing: TypeRecord[] = [...doc.c.types.values()].filter((t) => t.familyId === fam.id);
  const ids: string[] = [];
  for (const ft of fam.types || []) {
    const resolved = resolveValues(fam, ft.values || {}).values;
    // (with what the formulas give stored beside the values: formulas.js)
    const values = { ...(ft.values || {}), ...storedResults(fam, ft.values || {}, false) };
    const rec = { cat: fam.cat, family: fam.name, name: ft.name, familyId: fam.id, values, ...mirrorFields(fam, resolved) };
    const ex = existing.find((t) => t.name === ft.name);
    if (ex) { doc.patch('types', ex.id, rec); ids.push(ex.id); }
    else ids.push(doc.add('types', { id: doc.newId('t'), ...rec }).id);
  }
  if (formulaParams(fam, true).length) for (const id of ids) { const t = doc.type(id); if (t) refreshElements(doc, fam, t); }
  const keep = new Set(ids);
  const used = new Set([...doc.elements()].map((e) => e.typeId));
  for (const t of existing) if (!keep.has(t.id) && !used.has(t.id)) doc.remove('types', t.id);
  return ids;
}

// Family as edited in the project: its own types, with values taken from project types where present.
export function familyForEditing(doc: Doc, familyId: string) {
  const fam = structuredClone(doc.family(familyId) as Family | undefined);
  if (!fam) return null;
  const projectTypes: TypeRecord[] = [...doc.c.types.values()].filter((t) => t.familyId === familyId);
  for (const ft of fam.types || []) {
    const pt = projectTypes.find((t) => t.name === ft.name);
    if (pt?.values) ft.values = { ...ft.values, ...pt.values };
  }
  for (const pt of projectTypes) if (!fam.types.some((ft) => ft.name === pt.name)) fam.types.push({ name: pt.name, values: { ...(pt.values || {}) } });
  return fam;
}

// ---------------------------------------------------------------- files
export function serializeFamily(family: FamilyDraft) {
  return JSON.stringify({ format: FAMILY_FORMAT, version: 1, family }, null, 1);
}

export function parseFamilyFile(text: string): FamilyDraft {
  let json: unknown;
  try { json = JSON.parse(text); } catch { throw new Error('This file is not an object file (it is not valid JSON).'); }
  const file = json && typeof json === 'object' ? (json as { format?: unknown; family?: unknown; params?: unknown; solids?: unknown }) : null;
  const found = typeof file?.format === 'string' && objectFormats().includes(file.format) ? file.family : file?.params && file?.solids ? file : null;
  if (!found || typeof found !== 'object') throw new Error('This file is not an object file (.ocobj).');
  const fam = found as FamilyDraft; // (its fields are checked next)
  if (!['furniture', 'door', 'window'].includes(fam.cat)) throw new Error(`Unsupported family category "${fam.cat}".`);
  if (!Array.isArray(fam.params) || !Array.isArray(fam.solids)) throw new Error('The family file is incomplete.');
  // (a sketch of more points or loops than can be worked out: src/core/geom.js)
  const tooBig = ringsProblem(fam, 'This object');
  if (tooBig) throw new Error(`${tooBig}, so it cannot be loaded.`);
  if (!Array.isArray(fam.types) || !fam.types.length) fam.types = [{ name: 'Type 1', values: {} }];
  fam.symbolic = fam.symbolic || [];
  if (fam.category) fam.category = classLabel(fam.category);
  fam.params = withNewGroups(fam.params);
  return fam;
}
