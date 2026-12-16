// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Formulas in the Object Editor and Custom Objects. A plugin that brings them
// requires this plugin and fills in `formulas.ui` (the input that takes a formula, the Formula
// column of the two tables of properties, a field's formula checked). Without it:
//   - a field takes a number. A formula that is there shows as its value, never as itself, and a
//     number typed over it replaces it;
//   - a property with a formula shows its value and can be given one, which drops the formula
//     (every type keeps what the formula gave it);
//   - forms have no Visible condition, and are not given a material from a property.
// An object's formulas are still evaluated by the objects' runtime; outside the editor the same
// rules apply (plugins/families-runtime/formulas.js).
import { fmtLen, parseLen } from '../../src/core/units.js';
import { evaluate, isPlainNumber } from '../families-runtime/public.js';
import { h, round3 } from './objectEditor/util.js';
import type { FamilyParam, FamilyType, Resolved, Values } from './editor.js';

/** What a field's input is told: a placeholder, and whether it may be left empty. */
export interface FieldOptions { placeholder?: string; allowEmpty?: boolean }
/** What a field's formula may use: the values of the object's properties, and their names. */
export interface FieldContext { values?: Values; names?: string[] }
/** What a plugin that brings formulas fills in (formulas.ui). */
export interface FormulasUi {
  /** The input of a field, which takes a formula. */
  input(value: unknown, len: boolean, onCommit: (value: string) => void, opts?: FieldOptions, ctx?: FieldContext): HTMLElement;
  /** The Formula column of the Object Editor's Object Types: its heading, and a property's cell. */
  typesHead(): HTMLElement;
  typesCell(p: FamilyParam, ctx: { resolved: Resolved[]; names: string[]; typeIdx: number; changed: () => void }): HTMLElement;
  /** The Formula column of a Custom Object's Object Types: its heading, and a property's cell. */
  customHead(): HTMLElement;
  customCell(p: FamilyParam, ctx: { res: Resolved; params: FamilyParam[]; draw: () => void }): HTMLElement;
  /** Checks a field's formula: throws what is wrong with it. */
  check(formula: string, values: Values, names: string[]): void;
}

/** What a plugin that brings formulas fills in: { input, typesHead, typesCell, customHead, customCell, check }. */
export const formulas: { ui: FormulasUi | null } = { ui: null };
export const hasFormulas = () => !!formulas.ui;

/** The value of a field: the number it is, or what its formula gives (NaN where it gives none). */
export function fieldValue(value: unknown, values: Values = {}, names: string[] = []) {
  const t = String(value ?? '').trim();
  if (t === '') return NaN;
  if (isPlainNumber(t)) return Number(t);
  try { const v = evaluate(t, (n: string) => values[n], names as never[]); return typeof v === 'number' ? v : NaN; } catch { return NaN; }
}

/** An input that takes a number only: a length in project units when `len`. ctx: { values, names }. */
export function numberInput(value: unknown, len: boolean, onCommit: (value: string) => void, opts: FieldOptions = {}, ctx: FieldContext = {}) {
  const v = fieldValue(value, ctx.values, ctx.names);
  const inp = h('input', { type: 'text', placeholder: opts.placeholder || '', spellcheck: 'false' });
  inp.value = Number.isFinite(v) ? (len ? fmtLen(v) : String(round3(v))) : '';
  const read = () => {
    const t = inp.value.trim();
    if (!t) return opts.allowEmpty ? { value: '' } : { error: 'Required' };
    const n = len ? (/[A-Za-z_[\]]/.test(t.replace(/\b(mm|cm|m|in|ft)\b/g, '')) ? NaN : parseLen(t)) : (isPlainNumber(t) ? Number(t) : NaN);
    return Number.isFinite(n) ? { value: String(round3(n)) } : { error: 'Type a number.' };
  };
  const mark = (r: { error?: string }) => { inp.classList.toggle('err', !!r.error); inp.title = r.error || ''; };
  inp.oninput = () => mark(read());
  inp.onchange = () => { const r = read(); mark(r); if (!r.error && r.value !== undefined) onCommit(r.value); };
  inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
  return inp;
}

/** The input of a field: one that takes a formula where formulas are loaded, a number otherwise. */
export const fieldInput = (value: unknown, len: boolean, onCommit: (value: string) => void, opts?: FieldOptions, ctx?: FieldContext) => (formulas.ui ? formulas.ui.input(value, len, onCommit, opts, ctx) : numberInput(value, len, onCommit, opts, ctx));

/** A property given a value where it had a formula: the formula goes, and every type keeps what it gave it. */
export function dropFormula(p: FamilyParam, types: FamilyType[], resolved: Resolved[]) {
  if (!p.formula) return;
  types.forEach((t, i) => { t.values ||= {}; t.values[p.name] = resolved[i].values[p.name]; });
  p.formula = '';
}
