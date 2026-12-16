// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Shared pieces of the Object Editor (../editor.js): DOM helper, the views' working
// planes, and formula-aware arithmetic on geometry fields (moving and mirroring forms whose
// positions are formulas keeps them formulas).
import { isPlainNumber } from '../../families-runtime/public.js';
import { icon, h } from '../../../src/plugin/ui.js';

/** The app's h (src/plugin/ui.js): what it sets on the element it makes are its ElementAttrs: class, text, html,
 *  on<event> listeners, and checked, disabled and value, as properties; any other as an attribute. */
export { h } from '../../../src/plugin/ui.js';
/** h's attributes, as the editor gives them: values of every kind, listeners too, so any. */
export type Attrs = { [name: string]: unknown };
/** A child `h` appends: an element, or text (a number as its text); null and undefined are left out. */
export type Kid = Node | string | number | null | undefined;

export const round3 = (v: number) => Math.round(v * 1000) / 1000;
export const cssVar = (n: string, fb: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || fb;

/** The editor's drawing views: Plan, Front and Right ('side'). */
export type PaneKind = 'plan' | 'front' | 'side';
/**
 * A working plane: its origin o, the directions u and v its points (s, t) run along and its normal n,
 * in the object's frame (mm); label names it, and ref is what it was taken from (a storey, with an
 * offset, or a section's view).
 */
export interface WorkPlane { o: number[]; u: number[]; v: number[]; n: number[]; label?: string; ref?: { kind: string; id?: string; offset?: number } }

// The editor's three drawing views and the working plane a form sketched in each lies on:
// points (s, t) on the plane, extruded or blended along n. Plan looks down; Front looks from the
// front (-Y) at X/Z; Right looks from the right (+X) at Y/Z.
export const PANE_WP: Record<PaneKind, WorkPlane> = {
  plan: { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1], label: 'Plan' },
  front: { o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, 1, 0], label: 'Front' },
  side: { o: [0, 0, 0], u: [0, 1, 0], v: [0, 0, 1], n: [1, 0, 0], label: 'Right' },
};
export const PANE_NAME: Record<PaneKind | '3d', string> = { plan: 'Plan', front: 'Front', side: 'Right', '3d': '3D' };
// a 3D point (x, y, z) in a view's own 2D coordinates
export const project = (kind: PaneKind, x: number, y: number, z: number): number[] => (kind === 'plan' ? [x, y] : kind === 'front' ? [x, z] : [y, z]);
// a 2D offset in a view -> [dx, dy, dz]
export const unproject = (kind: PaneKind, a: number, b: number): number[] => (kind === 'plan' ? [a, b, 0] : kind === 'front' ? [a, 0, b] : [0, a, b]);

// ---------------------------------------------------------------- formula-aware field arithmetic
const LOW = /[<>=]|\b(and|or|not)\b/i; // operators below + and - (comparisons, logic)
const num = (n: number) => String(round3(n));

/** A field of a form or a symbol: a number, or a formula of the object's properties as text (a number as text too). */
export type Expr = string | number;

/** expression + d: a number stays a number; "a - 5" + 10 becomes "a + 5"; anything else gains "+ d". */
export function shiftExpr<E extends Expr | undefined>(e: E, d: number): E | string {
  if (!d) return e;
  const s = String(e ?? '0').trim() || '0';
  if (isPlainNumber(s)) return num(Number(s) + d);
  if (!LOW.test(s)) {
    const m = s.match(/^(.*\S)\s*([+-])\s*(\d+(?:\.\d+)?)$/);
    if (m && !/[+\-*/^(,]$/.test(m[1].trim())) {
      const k = (m[2] === '-' ? -1 : 1) * Number(m[3]) + d;
      if (Math.abs(k) < 1e-9) return m[1].trim();
      return `${m[1].trim()} ${k < 0 ? '-' : '+'} ${num(Math.abs(k))}`;
    }
    return `${s} ${d < 0 ? '-' : '+'} ${num(Math.abs(d))}`;
  }
  return `(${s}) ${d < 0 ? '-' : '+'} ${num(Math.abs(d))}`;
}

/** -expression: numbers flip sign, "-(a)" becomes "a", anything else "-(...)". */
export function negExpr(e: Expr | undefined): string {
  const s = String(e ?? '0').trim() || '0';
  if (isPlainNumber(s)) return Number(s) === 0 ? '0' : num(-Number(s));
  const m = s.match(/^-\((.*)\)$/);
  if (m && balanced(m[1])) return m[1].trim();
  if (/^[A-Za-z_][A-Za-z0-9_]*$|^\[[^\]]+\]$/.test(s)) return `-${s}`;
  return `-(${s})`;
}
/** a - b as an expression (for mirrored cylinder starts). */
export const subExpr = (a: Expr | undefined, b: Expr | undefined): string => (isPlainNumber(a) && isPlainNumber(b) ? num(Number(a) - Number(b)) : `${String(a).trim()} - (${String(b).trim()})`);

function balanced(s: string) {
  let d = 0;
  for (const c of s) { if (c === '(') d++; else if (c === ')' && --d < 0) return false; }
  return d === 0;
}

// ------------------------------------------------------------------ rows of the editor's Properties
/** A heading in the editor's Properties. */
export const section = (el: HTMLElement, title: string) => { el.append(h('div', { class: 'fe-psec', text: title })); };
let prowSeq = 0;
/** A row of the editor's Properties: its label names its field (the first, in a group), so a screen reader says what it is. */
export function prow(el: HTMLElement, label: string, input: HTMLElement, key?: string, note?: string) {
  if (key && input) input.dataset.key = key;
  const lab = h('label', { text: label, title: note || label });
  const field = input?.matches('input, select, textarea') ? input : input?.querySelector<HTMLElement>('input, select, textarea');
  if (field) { if (!field.id) field.id = `fe-field-${++prowSeq}`; lab.htmlFor = field.id; }
  el.append(h('div', { class: 'fe-prow' }, lab, input));
}
/** The head of the editor's Properties: an icon, and two lines. */
export function header(el: HTMLElement, ic: string, top: string, bottom: string) {
  el.append(h('div', { class: 'fe-phead' }, h('span', { class: 'fe-phead-ic', html: icon(ic, 32) }), h('div', {}, h('small', { text: top }), h('b', { text: bottom }))));
}
