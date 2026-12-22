// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Custom Object dialogs: Object Class and Properties (the first step, and again from the
// custom object editor's Properties panel) and Object Types (properties of the usual kinds with
// values and formulas, the Object Editor's own property rows).
import { app } from '../../../src/plugin.js';
import { CATS, catLabel } from '../../../src/plugin/model.js';
import { INPLACE_CATS, familyParamDefs, familyParamValues } from '../../families-runtime/inplace.js';
import { resolveValues, KIND_DEFAULT } from '../../families-runtime/build.js';
import { KINDS, GROUPS, showValue, coerceValue, valueInput, refRegex } from '../editor.js';
import { formulas, hasFormulas } from '../formulas.js';
                                                                                                  
                                                          
                                                                  

/** The dialogs' element maker (src/ui/dialogs.js): class, html and on<event> listeners, any other attribute as an attribute; then the children. */
                                                                                                                                                 
/** An object property of a class, as familyParamDefs lists it: a Yes/No (bool), a choice of options (enum) or a text, with its default; locked says why it cannot be changed. */
                                                                                                                           
/** What Object Class and Properties starts from, and says. */
                                                                                                                           
/** What Object Types edits: a copy of the object's properties, its type's values and its forms (renaming a property rewrites them). */
                                                                                   

const h              = (...a) => app.dialogs.h(...a);
const toast = (m        , k            ) => app.ui?.toast?.(m, k);

// Disciplines for the class list's filter.
const DISCIPLINES                                            = {
  all: ['All disciplines', null],
  architecture: ['Architecture', ['casework', 'ceiling', 'acolumn', 'entourage', 'floor', 'furniture', 'furnitureSys', 'generic', 'lightFixture', 'parking', 'planting', 'plumbFixture', 'railing', 'ramp', 'roof', 'siteEl', 'specialtyEquip', 'stair', 'wall']],
  structure: ['Structure', ['column', 'footing', 'beam', 'floor', 'wall', 'generic', 'specialtyEquip']],
  mechanical: ['Mechanical', ['mechEquip', 'generic', 'specialtyEquip']],
  electrical: ['Electrical', ['elecEquip', 'elecFixture', 'lightFixture', 'generic']],
  piping: ['Piping', ['plumbFixture', 'mechEquip', 'generic']],
};

// Object Class and Properties. Resolves { category, fparams } or null (Cancel).
export function categoryDialog(opts                  = {})                                                                                  {
  return new Promise((resolve) => {
    const asked = opts.category;
    let cat = asked && (INPLACE_CATS            ).includes(asked) ? asked : 'generic';
    let values                                   = familyParamValues(cat, opts.fparams || {});
    let list                   , table                  , disc                   , search                  ;
    const fillList = () => {
      const allowed = DISCIPLINES[disc.value]?.[1];
      const q = search.value.trim().toLowerCase();
      list.innerHTML = '';
      for (const c of INPLACE_CATS            ) {
        if (allowed && !allowed.includes(c)) continue;
        if (q && !CATS[c].label.toLowerCase().includes(q)) continue;
        list.append(h('option', { value: c }, CATS[c].label));
      }
      if ([...list.options].some((o) => o.value === cat)) list.value = cat;
      else if (list.options.length) { cat = list.options[0].value; list.value = cat; values = familyParamValues(cat, values); fillParams(); }
    };
    const fillParams = () => {
      table.innerHTML = '';
      table.append(h('tr', {}, h('th', {}, 'Property'), h('th', {}, 'Value')));
      for (const d of familyParamDefs(cat)                       ) {
        let input                                      ;
        if (d.kind === 'bool') {
          input = h('input', { type: 'checkbox', onchange: () => { values[d.key] = (input                    ).checked; } });
          input.checked = !!values[d.key];
          if (d.locked) { input.disabled = true; input.title = d.locked; }
        } else if (d.kind === 'enum') {
          input = h('select', { onchange: () => { values[d.key] = input.value; } });
          for (const o of d.options ?? []) input.append(h('option', { value: o }, o));
          input.value = values[d.key]          ;
        } else {
          input = h('input', { type: 'text', value: values[d.key] || '', oninput: () => { values[d.key] = input.value; } });
          input.style.width = '100%';
        }
        input.dataset.fparam = d.key;
        table.append(h('tr', { title: d.locked || '' }, h('td', {}, d.label), h('td', {}, input)));
      }
    };
    app.dialogs.modal({
      title: opts.title || 'Object Layer and Properties', width: 520,
      build: (b             ) => {
        disc = h('select', { onchange: () => fillList() });
        for (const [k, [label]] of Object.entries(DISCIPLINES)) disc.append(h('option', { value: k }, label));
        search = h('input', { type: 'search', class: 'dlg-search', placeholder: 'Filter layers', oninput: () => fillList() });
        list = h('select', { size: 10, class: 'ip-cat-list', onchange: () => { cat = list.value; values = familyParamValues(cat, values); fillParams(); } });
        list.style.cssText = 'width:100%;height:200px;margin-top:4px';
        table = h('table', { class: 'grid ip-fparams' });
        b.append(
          h('div', { class: 'note' }, opts.intro || 'Select a layer for the element you are about to model, and set its object properties. The element then shows, schedules, hides and exports as that layer.'),
          h('div', { style: 'font-weight:600;margin:8px 0 4px' }, 'Object Layer'),
          h('div', { class: 'row' }, h('label', {}, 'Filter list:'), disc),
          search, list,
          h('div', { style: 'font-weight:600;margin:10px 0 4px' }, 'Object Properties'),
          h('div', { style: 'max-height:30vh;overflow:auto' }, table),
        );
        fillList();
        fillParams();
        setTimeout(() => list.focus(), 40);
      },
      buttons: [
        { label: 'OK', primary: true, run: () => resolve({ category: cat, fparams: { ...values } }) },
        { label: 'Cancel', run: () => resolve(null) },
      ],
      onClose: () => resolve(null),
    });
  });
}

// The name of a new custom object.
export function nameDialog(value        )                         {
  return app.dialogs.prompt('Name', 'Name:', value);
}

// ---------------------------------------------------------------- Object Types
// Edits a copy of the family's parameters and type values; resolves { params, values, solids } or null.
export function familyTypesDialog(fam        , typeValues                    )                            {
  return new Promise((resolve) => {
    const work            = { params: structuredClone(fam.params || []), values: structuredClone(typeValues || fam.types?.[0]?.values || {}), solids: structuredClone(fam.solids || []) };
    let host                ;
    const draw = () => {
      host.innerHTML = '';
      const res           = resolveValues({ params: work.params, types: [{ values: work.values }] }, work.values);
      const table = h('table', { class: 'grid ip-ftypes' },
        h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Kind'), h('th', {}, 'Group'), h('th', { title: 'Occurrence property: set per element in Properties' }, 'Occurrence'), formulas.ui ? formulas.ui.customHead() : null, h('th', {}, 'Value'), h('th', {}, '')));
      if (!work.params.length) table.append(h('tr', {}, h('td', { colspan: hasFormulas() ? 7 : 6, class: 'vg-none' }, hasFormulas() ? 'No properties yet. Add one, then use its name in a form\'s fields (Extrusion End = Height).' : 'No properties yet.')));
      for (const p of work.params) table.append(row(p, res));
      host.append(table);
    };
    const row = (p             , res          ) => {
      const name = h('input', { type: 'text', value: p.name });
      name.onchange = () => {
        const n = name.value.trim();
        if (!n || n === p.name) { name.value = p.name; return; }
        if (/[[\]"]/.test(n) || work.params.some((q) => q !== p && q.name.toLowerCase() === n.toLowerCase())) { toast('Use a unique name without [ ] or ".', 'err'); name.value = p.name; return; }
        rename(work, p.name, n);
        draw();
      };
      const kind = h('select', {
        onchange: () => {
          const was = p.kind;
          p.kind = kind.value;
          // a number does not make a material, a Yes/No or a text: those start from their defaults
          work.values[p.name] = ['material', 'bool', 'text'].includes(p.kind) || ['material', 'bool', 'text'].includes(was) ? (KIND_DEFAULT                              )[p.kind] : coerceValue(p.kind, work.values[p.name]);
          if (p.kind === 'material' && p.group === 'Dimensions') p.group = 'Materials';
          draw();
        },
      });
      for (const [k, l] of KINDS) kind.append(h('option', { value: k }, l));
      kind.value = p.kind;
      const group = h('select', { onchange: () => { p.group = group.value; } });
      for (const g of [...new Set([...GROUPS, p.group || 'Other'])]) group.append(h('option', { value: g }, g));
      group.value = p.group || 'Other';
      const inst = h('input', { type: 'checkbox', onchange: () => { p.instance = inst.checked; } });
      inst.checked = !!p.instance;
      // its formula, where a plugin brings formulas; a value given where there is one drops it
      const fTd = formulas.ui ? formulas.ui.customCell(p, { res, params: work.params, draw }) : null;
      const val = p.formula && hasFormulas() ? h('td', { class: 'ro', title: 'Driven by its formula' }, showValue(p, res.values[p.name])) : h('td', {}, valueInput(p, p.formula ? res.values[p.name] : work.values[p.name] ?? res.values[p.name], (v) => { p.formula = ''; work.values[p.name] = v; draw(); }));
      const del = h('button', { class: 'x', title: 'Delete property', onclick: () => { work.params = work.params.filter((q) => q !== p); delete work.values[p.name]; draw(); } }, '×');
      return h('tr', { 'data-param': p.name }, h('td', {}, name), h('td', {}, kind), h('td', {}, group), h('td', { style: 'text-align:center' }, inst), fTd, val, h('td', {}, del));
    };
    const add = async () => {
      const n = (await app.dialogs.prompt('New Property', 'Name:', 'New Property'))?.trim();
      if (!n) return;
      if (/[[\]"]/.test(n) || work.params.some((q) => q.name.toLowerCase() === n.toLowerCase())) { toast('Use a unique name without [ ] or ".', 'err'); return; }
      work.params.push({ name: n, kind: 'len', group: 'Dimensions', instance: false, formula: '' });
      work.values[n] = KIND_DEFAULT.len;
      draw();
    };
    app.dialogs.modal({
      title: `Object Types: ${fam.name}`, width: 820,
      build: (b             ) => {
        host = h('div', { style: 'max-height:56vh;overflow:auto' });
        b.append(
          h('div', { class: 'row' }, h('button', { class: 'btn', onclick: add }, 'New Property...'), h('span', { class: 'note', style: 'margin-left:8px' }, `${catLabel(fam.category ?? 'generic', false)} custom object: one type, "${fam.name}". Type properties show in Type Settings, occurrence properties in Properties; both can be scheduled.`)),
          host,
        );
        draw();
      },
      buttons: [
        { label: 'OK', primary: true, run: () => resolve(work) },
        { label: 'Cancel', run: () => resolve(null) },
      ],
      onClose: () => resolve(null),
    });
  });
}

// Rename a parameter in the formulas, the form fields that use it and the type values.
function rename(work           , oldN        , newN        ) {
  const re = refRegex(oldN);
  const repl = /^[A-Za-z_][A-Za-z0-9_]*$/.test(newN) ? newN : `[${newN}]`;
  const fix =    (s   ) => (typeof s === 'string' ? s.replace(re, repl) : s);
  for (const p of work.params) { if (p.formula) p.formula = fix(p.formula); if (p.name === oldN) p.name = newN; }
  for (const s of work.solids) {
    for (const k of ['from', 'to', 'a0', 'a1', 'visible']) if (k in s) s[k] = fix(s[k]);
    if (s.mat === `param:${oldN}`) s.mat = `param:${newN}`;
  }
  if (oldN in work.values) { work.values[newN] = work.values[oldN]; delete work.values[oldN]; }
}
