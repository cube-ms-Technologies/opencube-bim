// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Schedule Properties dialog (Fields, Filter, Sorting/Grouping).
import { app, mirror, actions } from '../../src/plugin.js';
import { schedules, paramsForAll, objectRuntime } from '../../src/kernel/api.js';
import { FIELD_DEFS } from '../../src/model/params.js';
import { SCHEDULE_FIELDS } from '../../src/model/views.js';
import { tableStyleTab, savedTableStyle } from './tableStyleUI.js';
import { tableStyleOf } from './scheduleTable.js';
import { shell } from '../../src/plugin/ui.js';
                                                         
                                                     

/** What el() sets on an element: attributes (true: there, false or null: left out), its class and style, and `on...` listeners. */
                                                                                                     
/** What el() puts in an element: elements and texts, in lists or not; null and undefined are left out. */
                                            
/** What the dialog edits, written back on OK: the schedule's fields, three filters, two sort keys, its grouping, totals and Table Style. */
                         
                   
                                                        
                                         
                  
                   
                  
                         
 

// what is registered (schedules.register(cat, { available }))
const CAT_FIELDS = mirror(schedules, {}, (d) => d.available);

export function fieldsFor(cat        )           {
  const base = (CAT_FIELDS[cat] || Object.keys(FIELD_DEFS))            ; // (every class registers a list: the function the plugin API also allows is not read here)
  const extra = [...(SCHEDULE_FIELDS[cat] || []), ...paramsForAll.all().flatMap((d) => d.columns?.(cat) || [])]; // and what is on offer for every class (params.forAll({ columns }))
  // the properties of the objects this class's elements use (Object Types), as "fp:Name" fields
  return [...new Set([...base, ...extra, ...(objectRuntime()?.fieldKeys?.(app.doc, cat) || [])])].filter((k) => FIELD_DEFS[k]);
}

const OPS                                = [['eq', 'equals'], ['neq', 'does not equal'], ['contains', 'contains'], ['gt', 'is greater than'], ['lt', 'is less than']];

function el                                       (tag   , attrs        = {}, ...kids                 )                           {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v          ;
    else if (k === 'style') n.style.cssText = v          ;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v                 );
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v          );
  }
  for (const c of kids.flat()) if (c != null) n.append(c);
  return n;
}

function fieldSelect(keys          , value        , noneLabel        ) {
  const s = el('select');
  if (noneLabel) s.append(el('option', { value: '' }, noneLabel));
  for (const k of keys) s.append(el('option', { value: k }, FIELD_DEFS[k].label));
  s.value = value || '';
  return s;
}

// startTab: 'fields', 'filter', 'sort' or 'style' (Table Style)
export function openScheduleProperties(viewId        , startTab = 'fields') {
  const v                      = app.doc.view(viewId);
  if (v?.kind !== 'schedule') return null;
  const available = fieldsFor(v.cat ?? '');
  const st                = {
    fields: (v.fields || []).filter((k        ) => FIELD_DEFS[k]),
    filters: [0, 1, 2].map((i) => ({ key: v.filters?.[i]?.key || '', op: v.filters?.[i]?.op || 'eq', value: (v.filters?.[i]?.value ?? '')           })),
    sort: [0, 1].map((i) => ({ key: v.sort?.[i]?.key || '', desc: !!v.sort?.[i]?.desc })),
    groupBy: v.groupBy || '',
    itemize: v.itemize !== false,
    totals: !!v.totals,
    tableStyle: tableStyleOf(v),
  };
  let tab = startTab || 'fields';

  const build = (body             ) => {
    body.innerHTML = '';
    const tabs = el('div', { class: 'tabs' });
    for (const [k, label] of [['fields', 'Fields'], ['filter', 'Filter'], ['sort', 'Sort & Group'], ['style', 'Table Style']]) {
      tabs.append(el('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; build(body); } }, label));
    }
    body.append(tabs);
    if (tab === 'fields') body.append(fieldsTab(body));
    else if (tab === 'filter') body.append(filterTab());
    else if (tab === 'style') body.append(tableStyleTab(st, v, st.fields, () => build(body)));
    else body.append(sortTab());
  };

  const fieldsTab = (body             ) => {
    const left = el('select', { multiple: true });
    for (const k of available.filter((x) => !st.fields.includes(x))) left.append(el('option', { value: k }, FIELD_DEFS[k].label));
    const right = el('select', { multiple: true });
    for (const k of st.fields) right.append(el('option', { value: k }, FIELD_DEFS[k].label));
    const picked = (s                   ) => [...s.selectedOptions].map((o) => o.value);
    const add = () => { const ks = picked(left); st.fields.push(...ks.filter((k) => !st.fields.includes(k))); build(body); };
    const remove = () => { const ks = new Set(picked(right)); st.fields = st.fields.filter((k) => !ks.has(k)); build(body); };
    const move = (dir        ) => {
      const ks = picked(right);
      if (ks.length !== 1) return;
      const i = st.fields.indexOf(ks[0]);
      const j = i + dir;
      if (j < 0 || j >= st.fields.length) return;
      [st.fields[i], st.fields[j]] = [st.fields[j], st.fields[i]];
      build(body);
      const r2 = body.querySelectorAll                   ('.two-col select')[1];
      if (r2) r2.value = ks[0];
    };
    left.addEventListener('dblclick', add);
    right.addEventListener('dblclick', remove);
    return el('div', {},
      el('div', { class: 'two-col' },
        el('div', {}, el('div', { class: 'note' }, 'Fields to choose from:'), left),
        el('div', { class: 'stack' },
          el('button', { class: 'btn', onclick: add }, 'Add →'),
          el('button', { class: 'btn', onclick: remove }, '← Remove')),
        el('div', {}, el('div', { class: 'note' }, 'Columns (in order):'), right)),
      el('div', { class: 'row', style: 'justify-content:flex-end;margin-top:8px' },
        el('button', { class: 'btn', onclick: () => move(-1) }, 'Move Up'),
        el('button', { class: 'btn', onclick: () => move(1) }, 'Move Down')),
      el('div', { class: 'note' }, 'Double-click a field to add or remove it.'));
  };

  const filterTab = () => {
    const wrap = el('div', {});
    const keys = [...new Set([...st.fields, ...available])];
    st.filters.forEach((f, i) => {
      const fs = fieldSelect(keys, f.key, '(none)');
      fs.addEventListener('change', () => { f.key = fs.value; });
      const os = el('select');
      for (const [k, l] of OPS) os.append(el('option', { value: k }, l));
      os.value = f.op;
      os.addEventListener('change', () => { f.op = os.value; });
      const val = el('input', { type: 'text', value: f.value ?? '' });
      val.addEventListener('input', () => { f.value = val.value; });
      wrap.append(el('div', { class: 'row' }, el('label', {}, i === 0 ? 'Filter by:' : 'And:'), fs, os, val));
    });
    wrap.append(el('div', { class: 'note' }, 'Lengths are typed in project units; areas in m² (or SF), volumes in m³ (or CF).'));
    return wrap;
  };

  const sortTab = () => {
    const wrap = el('div', {});
    const keys = [...new Set([...st.fields, ...available])];
    st.sort.forEach((s, i) => {
      const fs = fieldSelect(keys, s.key, '(none)');
      fs.addEventListener('change', () => { s.key = fs.value; });
      const name = `sortdir${i}`;
      const asc = el('input', { type: 'radio', name, checked: !s.desc });
      const desc = el('input', { type: 'radio', name, checked: !!s.desc });
      asc.addEventListener('change', () => { if (asc.checked) s.desc = false; });
      desc.addEventListener('change', () => { if (desc.checked) s.desc = true; });
      wrap.append(el('div', { class: 'row' }, el('label', {}, i === 0 ? 'Sort by:' : 'Then by:'), fs,
        el('label', { style: 'width:auto' }, asc, ' Ascending'), el('label', { style: 'width:auto' }, desc, ' Descending')));
    });
    const gs = fieldSelect(keys, st.groupBy, '(none)');
    gs.addEventListener('change', () => { st.groupBy = gs.value; });
    wrap.append(el('div', { class: 'row' }, el('label', {}, 'Group by:'), gs, el('span', { class: 'note' }, 'Header and subtotal rows per group')));
    const it = el('input', { type: 'checkbox', checked: st.itemize });
    it.addEventListener('change', () => { st.itemize = it.checked; });
    const tot = el('input', { type: 'checkbox', checked: st.totals });
    tot.addEventListener('change', () => { st.totals = tot.checked; });
    wrap.append(el('div', { class: 'row' }, el('label', { style: 'width:auto' }, tot, ' Grand totals')));
    wrap.append(el('div', { class: 'row' }, el('label', { style: 'width:auto' }, it, ' List every element')));
    return wrap;
  };

  return app.dialogs.modal({
    title: `Schedule Settings — ${v.name}`,
    width: 640,
    build,
    buttons: [
      {
        label: 'OK', primary: true,
        run: () => {
          if (!st.fields.length) { shell().toast?.('Schedule at least one field.', 'err'); return false; }
          const patch = {
            fields: [...st.fields],
            filters: st.filters.filter((f) => f.key).map((f) => ({ key: f.key, op: f.op, value: f.value })),
            sort: st.sort.filter((s) => s.key).map((s) => ({ key: s.key, desc: !!s.desc })),
            groupBy: st.groupBy || null,
            itemize: st.itemize,
            totals: st.totals,
            tableStyle: savedTableStyle(st),
          };
          return actions.run('schedules.setSettings', { schedule: viewId, ...patch }).then(() => true, (e) => { shell().toast?.(e.message, 'err'); return false; });
        },
      },
      { label: 'Cancel', run: () => true },
    ],
  });
}
