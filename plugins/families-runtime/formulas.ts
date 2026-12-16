// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Formulas in objects: whether they are shown and written, and what an object keeps of them.
//
// A plugin that brings formula editing turns `formulaEditing.on` on.
// Without it, an object's formulas stay in the file as they are and are still worked out (the
// shapes and values are what they always were), but they are never shown:
//   - a property with a formula shows its value (the one stored with the type or element, else
//     what the formula gives), under its plain name, and takes a new value; giving it one drops
//     that formula only, and every type and element of the object keeps what the formula gave it;
//   - a new object (a template, or the editable copy of a built-in type) starts with no formulas
//     in its properties and no Visible conditions: each type is given the values they gave it.
// With it, each formula's result is stored with the types (and, for a property set per element,
// with the elements) whenever the object is loaded or a value changes, so that what a formula gave
// is in the file for whatever reads it without working it out.
import { resolveValues, paramNames, bool } from './build.js';
import type { Doc, TypeRecord } from '../../src/plugin-api/declared.js';
import type { Family, FamilyDraft, FamilyParam, Formula, Values } from './build.js';

export const formulaEditing = { on: false };

const hasFormula = (p: FamilyParam) => !!(p.formula && String(p.formula).trim());

/** The object's properties with a formula: per type (instance false) or per element (instance true). */
export const formulaParams = (family: FamilyDraft | null | undefined, instance: boolean) => (family?.params || []).filter((p) => hasFormula(p) && !!p.instance === !!instance);

/** What the formulas give for these values: { [name]: value }, for the properties per type or per element. */
export function formulaResults(family: FamilyDraft, values: Values, instance = false): Values {
  const ps = formulaParams(family, instance);
  if (!ps.length) return {};
  const resolved = resolveValues(family, values).values;
  return Object.fromEntries(ps.map((p) => [p.name, resolved[p.name]]));
}

/**
 * The results to store with a type's (or an element's) values: every formula's where formulas are
 * written; otherwise only those already stored, kept up to date.
 */
export function storedResults(family: FamilyDraft, values: Values, instance = false, present: Values | undefined = values): Values {
  const all = formulaResults(family, values, instance);
  if (formulaEditing.on) return all;
  return Object.fromEntries(Object.entries(all).filter(([name]) => present && present[name] !== undefined));
}

/**
 * A property given a value where it had a formula (inside a transaction): the object's formula for
 * it goes, and every type and element of the object keeps what the formula gave it.
 */
export function dropFormulaInProject(doc: Doc, familyId: string, name: string) {
  const fam = doc.family(familyId) as Family | undefined;
  const p = fam?.params?.find((x) => x.name === name);
  if (!fam || !p || !hasFormula(p)) return false;
  const types: TypeRecord[] = [...doc.c.types.values()].filter((t) => t.familyId === familyId);
  if (p.instance) {
    const ofType = new Map(types.map((t) => [t.id, t]));
    for (const el of doc.elements()) {
      const t = el.typeId ? ofType.get(el.typeId) : undefined;
      if (!t) continue;
      const v = resolveValues(fam, { ...(t.values || {}), ...(el.values || {}) }).values[name];
      doc.setEl(el.id, { values: { ...(el.values || {}), [name]: v } });
    }
  }
  for (const t of types) {
    const v = resolveValues(fam, t.values || {}).values[name];
    doc.patch('types', t.id, { values: { ...(t.values || {}), [name]: v } });
  }
  doc.patch('families', familyId, { params: fam.params.map((x) => (x.name === name ? { ...x, formula: '' } : x)), rev: (fam.rev || 0) + 1 });
  return true;
}

/**
 * An object with no formulas in its properties and no Visible conditions: each type is given the
 * values its formulas gave it, and a form or line is kept or left out as its condition was for the
 * first type. Its forms still follow its properties.
 */
export function withoutFormulas<F extends FamilyDraft>(family: F): F {
  const fam: FamilyDraft = structuredClone(family);
  const names = paramNames(fam);
  const types = fam.types?.length ? fam.types : [{ name: 'Type 1', values: {} }];
  const ps = (fam.params || []).filter(hasFormula);
  for (const t of types) {
    const resolved = resolveValues(fam, t.values || {}).values;
    t.values = { ...(t.values || {}), ...Object.fromEntries(ps.map((p) => [p.name, resolved[p.name]])) };
  }
  const first = resolveValues(fam, types[0].values).values;
  const settle = <T extends { visible?: Formula | null }>(list: T[] | undefined) => (list || []).filter((s) => {
    if (s.visible === undefined || s.visible === null || String(s.visible).trim() === '') return true;
    let shown = true;
    try { shown = bool(s.visible, first, names); } catch { shown = true; }
    s.visible = '';
    return shown;
  });
  fam.solids = settle(fam.solids);
  fam.symbolic = settle(fam.symbolic);
  for (const p of fam.params || []) if (hasFormula(p)) p.formula = '';
  fam.types = types;
  return fam as F;
}

/** A new object as it starts in this edition: as made where formulas are written, without them otherwise. */
export const asCreated = <F extends FamilyDraft | null | undefined>(family: F): F => (family && !formulaEditing.on ? withoutFormulas(family) : family);
