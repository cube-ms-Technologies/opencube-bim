// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Small pieces dialogs are made of: inputs, rows, a file picker, and areas and shares as text.
import { saveFile } from '../io/save.js';
import type { Kid } from './dialogs.js';

/** An element's attributes for `h`: 'class', 'text', 'html', 'style' (text, or an object of properties), listeners
 *  ('onclick', ...), and checked, disabled and value, set as properties; any other as an attribute ('' for true).
 *  null, undefined and false set nothing. */
export type ElementAttrs = { [name: string]: unknown };
/** What the app makes its elements with (h): a tag, its attributes and its children (nodes, or text). */
export type MakeElement = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: ElementAttrs | null, ...kids: Kid[]) => HTMLElementTagNameMap[K];

/** Makes an element of a tag, its attributes (ElementAttrs) and its children (nodes, or text); the app's one way to. */
// (style may be an object of properties, set one at a time: a value from a project is a value of that
// property, or nothing where it is not one, and never more CSS)
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: ElementAttrs | null = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = String(v);
    else if (k === 'text') e.textContent = String(v);
    else if (k === 'html') e.innerHTML = String(v);
    else if (k === 'style' && typeof v === 'object') { for (const [p, x] of Object.entries(v)) if (x != null && x !== '') e.style.setProperty(p, String(x)); }
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'checked' || k === 'disabled' || k === 'value') (e as unknown as { [property: string]: unknown })[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c != null) e.append((c as Node).nodeType ? c as Node : String(c));
  return e;
}

const ESCAPES: { [c: string]: string } = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Text made safe to put in HTML: in an element, or in an attribute quoted with " or '. The app's one escape. */
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
export const m2 = (v: number) => `${Math.round(v).toLocaleString()} m²`;
export const pct = (v: number | null | undefined) => (v == null ? '–' : `${(100 * v).toFixed(1)}%`);

export const download = saveFile;

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept;
    inp.onchange = () => resolve(inp.files?.[0] || null);
    inp.click();
  });
}

export const numIn = (value: number | string, on: (value: number) => void, attrs: ElementAttrs = {}) => {
  const i = h('input', { type: 'number', value: String(value), step: 'any', style: 'width:90px', ...attrs });
  i.oninput = () => { const v = parseFloat(i.value); if (Number.isFinite(v)) on(v); };
  i.onkeydown = (e) => e.stopPropagation();
  return i;
};
export const textIn = (value: string | null | undefined, on: (value: string) => void, attrs: ElementAttrs = {}) => {
  const i = h('input', { type: 'text', value: value ?? '', style: 'flex:1', ...attrs });
  i.oninput = () => on(i.value);
  i.onkeydown = (e) => e.stopPropagation();
  return i;
};
export const select = (opts: readonly (readonly [value: string, label: string])[], value: string, on: (value: string) => void, attrs: ElementAttrs = {}) => { const s = h('select', { onchange: (ev: Event) => on((ev.target as HTMLSelectElement).value), ...attrs }, ...opts.map(([v, l]) => h('option', { value: v }, l))); s.value = value; return s; };
export const check = (label: string, value: unknown, on: (on: boolean) => void) => h('label', { style: 'display:inline-flex;gap:4px;align-items:center;margin-right:10px' }, h('input', { type: 'checkbox', checked: !!value, onchange: (ev: Event) => on((ev.target as HTMLInputElement).checked) }), label);
export const row = (label: string, ...ctl: Kid[]) => h('div', { class: 'row' }, h('label', { style: 'min-width:170px' }, label), ...ctl);

// the list boxes given keys, and the one whose picked row takes the focus when it is drawn again (a pick
// redraws the list, often its dialog too, and the focus would be lost with the row it was on)
const keyed = new WeakSet<HTMLElement>();
let refocus: string | null = null;

/**
 * Makes a list whose rows are picked with a click a list box the keyboard uses too (WAI-ARIA listbox): call
 * it each time the list is drawn, with its name, its rows and the row picked. Each row is an option, the
 * picked one (or the first) in the Tab order; Up and Down, Home and End move between the rows, and Enter or
 * Space picks the one the focus is on, as a click does. A row's double click is left as it is.
 */
export function listbox(box: HTMLElement, label: string, rows: readonly HTMLElement[], picked: HTMLElement | null | undefined) {
  // (an empty list is no list box: it says so in a note of its own)
  if (rows.length) { box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', label); }
  else { box.removeAttribute('role'); box.removeAttribute('aria-label'); }
  const first = picked && rows.includes(picked) ? picked : rows[0];
  for (const r of rows) {
    r.setAttribute('role', 'option');
    r.setAttribute('aria-selected', String(r === picked));
    r.tabIndex = r === first ? 0 : -1;
  }
  // (a list drawn before it is put in its dialog takes the focus once it is in: after this task's code)
  if (refocus === label && first) { refocus = null; if (first.isConnected) first.focus(); else queueMicrotask(() => first.focus()); }
  if (keyed.has(box)) return;
  keyed.add(box);
  box.addEventListener('keydown', (e) => {
    const all = [...box.querySelectorAll<HTMLElement>('[role=option]')];
    const at = all.indexOf(e.target as HTMLElement);
    if (at < 0) return;
    const to = (i: number) => {
      const r = all[Math.max(0, Math.min(all.length - 1, i))];
      if (!r) return;
      for (const x of all) x.tabIndex = x === r ? 0 : -1;
      r.focus();
      r.scrollIntoView?.({ block: 'nearest' });
    };
    if (e.key === 'ArrowDown') to(at + 1);
    else if (e.key === 'ArrowUp') to(at - 1);
    else if (e.key === 'Home') to(0);
    else if (e.key === 'End') to(all.length - 1);
    else if (e.key === 'Enter' || e.key === ' ') {
      refocus = label;
      all[at].click();
      if (refocus === label) { refocus = null; if (all[at].isConnected) all[at].focus(); } // (not drawn again)
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
}

/**
 * A ResizeObserver that hands on the elements whose sizes changed in the next frame, not in its own callback. A callback
 * that reads the layout (an element's scrollWidth, say) makes WebKit lay out changes still pending, so an element another
 * observer was just told the size of changes size during the notifications, and WebKit reports a ResizeObserver loop.
 */
export function whenResized(on: (els: Element[]) => void): ResizeObserver {
  const changed = new Set<Element>();
  let rq = 0;
  return new ResizeObserver((es) => {
    for (const e of es) changed.add(e.target);
    if (!rq) rq = requestAnimationFrame(() => { rq = 0; const els = [...changed].filter((el) => el.isConnected); changed.clear(); on(els); });
  });
}
