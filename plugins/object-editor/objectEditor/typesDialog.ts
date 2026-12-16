// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Object Types: every property of the object as a row (name, kind, group, occurrence, formula) and
// every type as a column of values, so types are compared and edited side by side. Changes go into
// the editor at once (each one an undo step) and its views follow behind the dialog.
//   api: { ed(), commit(), refresh(), setType(i) }
import { app } from '../../../src/plugin.js';
import { resolveValues, paramNames, KIND_DEFAULT } from '../../families-runtime/build.js';
import { h } from './util.js';
import { formulas, hasFormulas, dropFormula } from '../formulas.js';
import { KINDS, GROUPS, showValue, coerceValue, valueInput, renameParam, countRefs, checkParamName } from './values.js';
import { shell } from '../../../src/plugin/ui.js';
import type { Editor, FamilyParam, FamilyType, Resolved } from '../editor.js';
import type { ToastKind } from '../../../src/plugin-api/index.js';

/** What the editor gives Object Types: itself (open while the dialog is), and what to do after a change. */
export interface TypesApi { ed(): Editor | null; commit(): void; refresh(): void; setType(i: number): void }

const toast = (m: string, k?: ToastKind) => app.ui?.toast?.(m, k);

export function objectTypesDialog(api: TypesApi) {
  let host: HTMLDivElement;
  const ed = (): Editor => {
    const e = api.ed();
    if (!e) throw new Error('The types dialog needs an open object editor');
    return e;
  };
  const changed = () => { api.commit(); api.refresh(); draw(); };

  const typeNames = () => new Set(ed().fam.types.map((t) => t.name));
  async function addType(copyOf: FamilyType | null = null) {
    const fam = ed().fam;
    const src = copyOf ?? fam.types[ed().typeIdx];
    const n = await app.dialogs.prompt(copyOf ? 'Duplicate Type' : 'New Type', 'Name:', copyOf ? `${src.name} 2` : 'New Type');
    if (!n) return;
    if (typeNames().has(n)) { toast('A type with that name already exists.', 'err'); return; }
    fam.types.push({ name: n, values: structuredClone(src?.values || {}) });
    api.setType(fam.types.length - 1);
    changed();
  }
  async function renameType(t: FamilyType) {
    const n = await app.dialogs.prompt('Rename Type', 'Name:', t.name);
    if (!n || n === t.name) return;
    if (typeNames().has(n)) { toast('A type with that name already exists.', 'err'); return; }
    t.name = n;
    changed();
  }
  function deleteType(i: number) {
    const fam = ed().fam;
    if (fam.types.length <= 1) { toast('An object needs at least one type.', 'warn'); return; }
    fam.types.splice(i, 1);
    api.setType(Math.min(ed().typeIdx, fam.types.length - 1));
    changed();
  }
  async function addParam() {
    const fam = ed().fam;
    const n = await app.dialogs.prompt('New Property', 'Name:', 'New Property');
    if (!n) return;
    const err = checkParamName(fam, n);
    if (err) { toast(err, 'err'); return; }
    fam.params.push({ name: n.trim(), kind: 'len', group: 'Dimensions', instance: false, formula: '' });
    for (const t of fam.types) { t.values ||= {}; t.values[n.trim()] = KIND_DEFAULT.len; }
    changed();
  }
  async function deleteParam(p: FamilyParam) {
    const fam = ed().fam;
    const uses = countRefs(fam, p.name);
    if (uses && !(await app.dialogs.confirm(`"${p.name}" is used in ${uses} formula or geometry field(s). Delete it anyway? Those fields will show errors until you fix them.`, 'Delete Property'))) return;
    fam.params = fam.params.filter((q) => q !== p);
    for (const t of fam.types) delete t.values?.[p.name];
    changed();
  }

  function draw() {
    if (!host || !ed()) return;
    const fam = ed().fam;
    host.innerHTML = '';
    const resolved: Resolved[] = fam.types.map((t) => resolveValues(fam, t.values || {}));
    const names = paramNames(fam);
    const table = h('table', { class: 'fe-tt' });
    const head = h('tr', {},
      h('th', { class: 'fe-tt-name' }, 'Property'), h('th', {}, 'Kind'), h('th', {}, 'Group'),
      h('th', { title: 'Occurrence: set on each placed element (the type value is the default)' }, 'Occ.'),
      hasFormulas() ? (formulas.ui?.typesHead() ?? null) : null);
    fam.types.forEach((t, i) => {
      const more = h('button', { class: 'fe-tt-more', title: `${t.name}: rename, duplicate or delete`, 'aria-label': `${t.name} type options` }, '⋯');
      more.onclick = (e) => {
        e.stopPropagation();
        const r = more.getBoundingClientRect();
        shell().menu(r.left, r.bottom + 2, [
          { label: 'Make current', run: () => { api.setType(i); api.refresh(); draw(); } },
          { label: 'Rename...', run: () => renameType(t) },
          { label: 'Duplicate...', run: () => addType(t) },
          '-',
          { label: 'Delete', disabled: fam.types.length <= 1, run: () => deleteType(i) },
        ]);
      };
      head.append(h('th', { class: `fe-tt-type${i === ed().typeIdx ? ' cur' : ''}`, title: i === ed().typeIdx ? 'The type the views show' : 'Click to show this type in the views', onclick: () => { api.setType(i); api.refresh(); draw(); } },
        h('span', { text: t.name }), more));
    });
    head.append(h('th', { class: 'fe-tt-x' }));
    table.append(h('thead', {}, head));
    const body = h('tbody');
    const groups = [...new Set([...GROUPS, ...fam.params.map((p) => p.group || 'Other')])];
    for (const g of groups) {
      const list = fam.params.filter((p) => (p.group || 'Other') === g);
      if (!list.length) continue;
      body.append(h('tr', { class: 'group' }, h('td', { colspan: (hasFormulas() ? 6 : 5) + fam.types.length, text: g })));
      for (const p of list) body.append(row(p, groups, resolved, names));
    }
    table.append(body);
    host.append(fam.params.length ? h('div', { class: 'fe-tt-wrap' }, table) : h('div', { class: 'fe-empty', text: hasFormulas() ? 'No properties yet. Add one, then use its name in a form\'s fields (Width, [Leg Size]).' : 'No properties yet.' }));
  }

  function row(p: FamilyParam, groups: string[], resolved: Resolved[], names: string[]) {
    const fam = ed().fam;
    const nameIn = h('input', { type: 'text', value: p.name, 'aria-label': 'Property name' });
    nameIn.onchange = () => {
      const n = nameIn.value.trim();
      if (n === p.name) return;
      const err = checkParamName(fam, n, p);
      if (err) { toast(err, 'err'); nameIn.value = p.name; return; }
      renameParam(fam, p.name, n);
      changed();
    };
    const kindSel = h('select', { 'aria-label': 'Kind' }, ...KINDS.map(([k, l]) => h('option', { value: k, text: l })));
    kindSel.value = p.kind;
    kindSel.onchange = () => {
      p.kind = kindSel.value;
      for (const t of fam.types) if (t.values?.[p.name] !== undefined) t.values[p.name] = coerceValue(p.kind, t.values[p.name]);
      changed();
    };
    const groupSel = h('select', { 'aria-label': 'Group' }, ...groups.map((g) => h('option', { value: g, text: g })));
    groupSel.value = p.group || 'Other';
    groupSel.onchange = () => { p.group = groupSel.value; changed(); };
    const occ = h('input', { type: 'checkbox', checked: !!p.instance, 'aria-label': 'Occurrence property', onchange: () => { p.instance = occ.checked; changed(); } });
    // its formula, where a plugin brings formulas
    const fTd = hasFormulas() ? formulas.ui?.typesCell(p, { resolved, names, typeIdx: ed().typeIdx, changed }) : null;
    const tr = h('tr', {}, h('td', { class: 'fe-tt-name' }, nameIn), h('td', {}, kindSel), h('td', {}, groupSel), h('td', { class: 'ctr' }, occ), fTd);
    fam.types.forEach((t, i) => {
      const v = resolved[i].values[p.name];
      if (p.formula && hasFormulas()) tr.append(h('td', { class: `ro${i === ed().typeIdx ? ' cur' : ''}`, title: 'Set by its formula', text: showValue(p, v) }));
      // (a value given where there is a formula drops the formula: formulas.js)
      else tr.append(h('td', { class: i === ed().typeIdx ? 'cur' : '' }, valueInput(p, p.formula ? v : t.values?.[p.name] ?? v, (nv) => { dropFormula(p, fam.types, resolved); t.values ||= {}; t.values[p.name] = nv; changed(); })));
    });
    tr.append(h('td', { class: 'fe-tt-x' }, h('button', { class: 'x', title: `Delete ${p.name}`, onclick: () => deleteParam(p) }, '×')));
    return tr;
  }

  app.dialogs.modal({
    title: 'Object Types', width: 'min(1180px, 96vw)',
    build: (b: HTMLElement) => {
      b.classList.add('fe-tt-body');
      host = h('div');
      b.append(
        h('div', { class: 'fe-tt-bar' },
          h('button', { class: 'btn', onclick: addParam }, '+ Property'),
          h('button', { class: 'btn', onclick: () => addType() }, '+ Type'),
          h('span', { class: 'fe-tt-note', text: `Each column is a type. Click a type's name to show it in the views; ⋯ renames, duplicates or deletes it.${hasFormulas() ? ' A property with a formula takes its value from it in every type.' : ''}` })),
        host);
      // Enter commits a cell (and keeps the dialog open)
      host.addEventListener('keydown', (e) => { if (e.key === 'Enter') { (e.target as HTMLElement).blur?.(); e.stopPropagation(); } });
      draw();
    },
    buttons: [{ label: 'Done', primary: true }],
  });
}
