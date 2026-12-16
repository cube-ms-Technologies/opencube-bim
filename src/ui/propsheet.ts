// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Property sheets: how the app lays out the properties of elements, views and types, in the
// Properties panel (src/ui/props.js) and in Type Settings (src/ui/dialogs.js). Each group is a
// folding card; above them a find box filters by name or value, beside a fold-all button and chips
// that jump to a card. Yes/no values are switches; read-only values are plain text with a lock.
import { icon } from './icons.js';
import { categories } from '../kernel/api.js';
import { esc } from './widgets.js';
import { part } from './dom.js';

/** A row of a property sheet: its group, its label, the control of its value, and whether it is read-only. */
export interface SheetRow {
  group?: string;
  label: string;
  input?: HTMLElement | null;
  ro?: boolean;
}
/** How a property sheet starts and what it tells as it changes (propSheet). */
export interface SheetOpts {
  closed?: Set<string>;
  onToggle?(group: string, folded: boolean): void;
  find?: string;
  onFind?(text: string): void;
  tools?: boolean;
  chips?: boolean;
}

// each class's icon (src/ui/icons.js), for the identity cards of Properties and Type Settings: what the
// class says (icon in categories.register), else the object icon
export const catIcon = (cat: string | null | undefined): string => (cat ? categories.get(cat)?.icon : undefined) || 'family';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string | null, text?: string | null): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let labelSeq = 0; // (ids of the rows' labels, which name their fields)

/**
 * The identity card over a property sheet: the class's icon on an accent-blue tile, the class (or kind
 * of view) in small capitals above the name, and how many are selected. Properties makes the card
 * for a type a picker of types (src/ui/props.js).
 */
export function idCard(cat: string | null | undefined, eyebrow: string | undefined, title: string | undefined, count = 1, ico: string | null = null): HTMLDivElement {
  const d = el('div', 'type-selector static');
  d.innerHTML = `<div class="type-thumb">${icon(ico || catIcon(cat), 36)}</div><div class="type-names"><div class="type-fam">${esc(eyebrow)}</div><div class="type-name">${esc(title)}</div></div>${count > 1 ? `<span class="pp-count" title="${count} selected">${count}</span>` : ''}`;
  return d;
}

/** What a value's control shows, as text (for finding a property by its value). */
export function valueText(input: Element | null | undefined): string {
  if (!input) return '';
  if (input.tagName === 'SELECT') return (input as HTMLSelectElement).selectedOptions?.[0]?.textContent || '';
  if (input.tagName === 'INPUT') return (input as HTMLInputElement).type === 'checkbox' ? ((input as HTMLInputElement).checked ? 'yes' : 'no') : (input as HTMLInputElement).value || '';
  return input.textContent || '';
}

/**
 * A property sheet. `rows`: [{ group, label, input (the value's control), ro (read-only) }], in
 * order, a group's rows together. `opts`:
 *   closed    a Set of the groups folded (kept by the caller), and onToggle(group, folded)
 *   find      the text to find with at first, and onFind(text) as it changes
 *   tools     false: no find box (it shows when there are more than 6 rows)
 *   chips     false: no chips (they show when there are 3 groups or more)
 */
export function propSheet(rows: SheetRow[], opts: SheetOpts = {}): HTMLDivElement {
  const root = el('div', 'ps');
  const closed = opts.closed || new Set();
  const groups: { name: string; rows: SheetRow[] }[] = [];
  for (const r of rows) {
    let g = groups[groups.length - 1];
    if (!g || g.name !== r.group) { g = { name: r.group || 'Other', rows: [] }; groups.push(g); }
    g.rows.push(r);
  }
  let q = String(opts.find || '').trim().toLowerCase();
  let find: HTMLInputElement | null = null, fold: HTMLButtonElement | null = null;
  const secs: { g: { name: string; rows: SheetRow[] }; sec: HTMLElement; items: { row: HTMLDivElement; key: string; input: HTMLElement | null | undefined }[]; count: HTMLSpanElement }[] = [];
  const toggle = (g: { name: string; rows: SheetRow[] }, sec: HTMLElement, on: boolean) => {
    sec.classList.toggle('closed', on);
    part(sec, '.ps-head').setAttribute('aria-expanded', String(!on));
    if (on) closed.add(g.name); else closed.delete(g.name);
    opts.onToggle?.(g.name, on);
    syncFold();
  };
  const syncFold = () => {
    if (!fold) return;
    const all = secs.length && secs.every((s) => s.sec.classList.contains('closed'));
    fold.title = all ? 'Open every group' : 'Fold every group';
    fold.classList.toggle('all', all as boolean);
  };
  if (opts.tools !== false && rows.length > 6) {
    const bar = el('div', 'ps-tools');
    const fi = el('input', 'ps-find');
    find = fi;
    find.type = 'search';
    find.placeholder = 'Find a property';
    find.setAttribute('aria-label', 'Find a property by name or value');
    find.value = opts.find || '';
    find.oninput = () => { q = fi.value.trim().toLowerCase(); opts.onFind?.(fi.value); apply(); };
    find.onkeydown = (e: KeyboardEvent) => {
      e.stopPropagation(); // typing here is not a shortcut, and Enter does not press OK
      if (e.key === 'Escape' && fi.value) { e.preventDefault(); fi.value = ''; q = ''; opts.onFind?.(''); apply(); }
      if (e.key === 'Enter') e.preventDefault();
    };
    fold = el('button', 'ps-fold');
    fold.type = 'button';
    fold.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6 8 2.8 11.5 6M4.5 10 8 13.2 11.5 10"/></svg>';
    fold.onclick = () => {
      const all = secs.every((s) => s.sec.classList.contains('closed'));
      for (const s of secs) toggle(s.g, s.sec, !all);
    };
    bar.append(find, fold);
    root.append(bar);
  }
  let chips: HTMLDivElement | null = null;
  if (opts.chips !== false && groups.length >= 3) {
    chips = el('div', 'ps-chips');
    chips.setAttribute('role', 'navigation');
    chips.setAttribute('aria-label', 'Groups');
    root.append(chips);
  }
  for (const g of groups) {
    const sec = el('section', `ps-sec${closed.has(g.name) ? ' closed' : ''}`);
    sec.dataset.group = g.name;
    const head = el('button', 'ps-head');
    head.type = 'button';
    head.setAttribute('aria-expanded', String(!closed.has(g.name)));
    const count = el('span', 'ps-count', String(g.rows.length));
    head.append(el('span', 'ps-title', g.name), count, el('span', 'ps-chev'));
    head.onclick = () => toggle(g, sec, !sec.classList.contains('closed'));
    const body = el('div', 'ps-rows');
    const items = [];
    for (const r of g.rows) {
      const row = el('div', `ps-row${r.ro ? ' ro' : ''}`);
      const lab = el('div', 'ps-label', r.label);
      lab.title = r.label;
      lab.id = `ps-l-${++labelSeq}`;
      const val = el('div', 'ps-val');
      if (r.input) {
        val.append(r.input);
        // (the field is named by its label, for assistive technology)
        const field = r.input.matches?.('input, select, textarea, button') ? r.input : r.input.querySelector?.('input, select, textarea');
        if (field && !field.getAttribute('aria-label')) field.setAttribute('aria-labelledby', lab.id);
      }
      row.append(lab, val);
      body.append(row);
      items.push({ row, key: `${r.label}`.toLowerCase(), input: r.input });
    }
    sec.append(head, body);
    root.append(sec);
    secs.push({ g, sec, items, count });
    if (chips) {
      const c = el('button', 'ps-chip', g.name);
      c.type = 'button';
      c.onclick = () => {
        if (sec.classList.contains('closed')) toggle(g, sec, false);
        sec.scrollIntoView({ block: 'start', behavior: 'smooth' });
        sec.classList.remove('flash'); void sec.offsetWidth; sec.classList.add('flash');
      };
      chips.append(c);
    }
  }
  const none = el('div', 'ps-none', 'No property matches.');
  root.append(none);
  // find: rows whose name or value holds the text; their cards open while finding
  const apply = () => {
    let shown = 0;
    for (const s of secs) {
      let n = 0;
      for (const it of s.items) {
        const hit = !q || it.key.includes(q) || valueText(it.input).toLowerCase().includes(q);
        it.row.hidden = !hit;
        if (hit) n++;
      }
      s.sec.hidden = !!q && !n;
      s.sec.classList.toggle('finding', !!q);
      s.count.textContent = q ? `${n} of ${s.items.length}` : String(s.items.length);
      shown += n;
    }
    none.hidden = !q || shown > 0;
    if (chips) chips.hidden = !!q;
  };
  apply();
  syncFold();
  return root;
}
