// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Filter Selection (SF; the Selected tab, the right-click menu and Properties when several layers are
// selected): the layers in the selection, each with how many of its elements are selected and a tick;
// OK keeps only the ticked layers. A group counts once, under Groups; elements of linked models count
// under Linked elements; views and viewports under Views.
import { nested } from '../kernel/api.js';
import { app, shell } from '../ctx.js';
import { modal } from './dialogs.js';
import { catLabel, catOf } from '../model/categories.js';
import { unitOf } from '../model/groups.js';
import { entryIn } from '../core/lists.js';
import { parseSubRef } from '../model/nested.js';
import { icon } from './icons.js';
import { catIcon } from './propsheet.js';
                                           
import { part } from './dom.js';

/** A layer of the selection: its key, what it is called, its icon, its ids as selected, and its units (a group counted once). */
                                                                                                                           

/** The selection by layer: [{ key, label, icon, ids (as selected), units (counted) }], largest first. */
export function selectionLayers(ids           = [...app.selection], doc      = app.doc)                   {
  const by                              = new Map();
  const units                      = new Map(); // unit id -> layer key, so a group's members count once
  for (const id of ids) {
    let key        , label        , ico                    ;
    const u = doc.el(id) ? unitOf(id, doc) : id;
    const el = doc.el(u), sub = el ? null : parseSubRef(id, doc);
    if (el) {
      const c = catOf(el);
      key = c; label = catLabel(c); ico = catIcon(c);
    } else if (sub) {
      const host = doc.el(sub.id)?.cat, kind = host ? nested.get(host) : undefined;
      if (!host || !kind) continue;
      key = `${host}:sub`; label = kind.plural ?? `${kind.noun} elements`; ico = kind.icon; } // elements inside another (a linked model's)
    else if (doc.view?.(id) || String(id).includes(':')) { key = 'views'; label = 'Views'; ico = 'section'; }
    else continue;
    const L = entryIn(by, key, () => ({ key, label, icon: ico, ids: []            , units: new Set        () }));
    L.ids.push(id);
    L.units.add(u);
    units.set(u, key);
  }
  return [...by.values()].sort((a, b) => b.units.size - a.units.size || a.label.localeCompare(b.label));
}

/** The ids to keep when only `keys` stay ticked. */
export function keepLayers(layers                  , keys                  )           {
  const on = new Set(keys);
  return layers.filter((L) => on.has(L.key)).flatMap((L) => L.ids);
}

export function filterSelection() {
  const layers = selectionLayers();
  if (!layers.length) { shell().toast('Select some elements first.', 'warn'); return; }
  const ticked = new Set(layers.map((L) => L.key));
  const total = layers.reduce((s, L) => s + L.units.size, 0);
  let list                , sum                 ;
  const paint = () => {
    for (const row of list.children                                 ) {
      const on = ticked.has(row.dataset.key ?? '');
      row.classList.toggle('off', !on);
      part(row, 'input').checked = on;
    }
    const n = layers.filter((L) => ticked.has(L.key)).reduce((s, L) => s + L.units.size, 0);
    sum.textContent = `${n} of ${total} stay selected`;
  };
  modal({
    title: 'Filter Selection',
    width: 420,
    build: (b             ) => {
      b.classList.add('sf-body');
      const bar = document.createElement('div');
      bar.className = 'sf-bar';
      const all = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Tick all' });
      const none = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Tick none' });
      all.onclick = () => { for (const L of layers) ticked.add(L.key); paint(); };
      none.onclick = () => { ticked.clear(); paint(); };
      sum = document.createElement('span');
      sum.className = 'sf-sum';
      bar.append(all, none, sum);
      list = document.createElement('div');
      list.className = 'sf-list';
      list.setAttribute('role', 'group');
      list.setAttribute('aria-label', 'Layers in the selection');
      for (const L of layers) {
        const row = document.createElement('label');
        row.className = 'sf-row';
        row.dataset.key = L.key;
        row.innerHTML = `<input type="checkbox" checked><span class="sf-ico">${icon(L.icon, 18)}</span><span class="sf-name"></span><span class="sf-n">${L.units.size}</span>`;
        part(row, '.sf-name').textContent = L.label;
        part(row, 'input').onchange = (e) => { if ((e.target                    ).checked) ticked.add(L.key); else ticked.delete(L.key); paint(); };
        list.append(row);
      }
      b.append(bar, list);
      paint();
    },
    buttons: [
      { label: 'Cancel' },
      { label: 'OK', primary: true, run: () => {
        const keep = keepLayers(layers, ticked);
        shell().setSelection(keep);
        const n = layers.filter((L) => ticked.has(L.key)).reduce((s, L) => s + L.units.size, 0);
        if (n !== total) shell().toast(n ? `${n} of ${total} kept in the selection.` : 'Nothing is selected now.');
      } },
    ],
  }                               ); // (dialogs.js is not type-checked yet: its modal reads its buttons from its default, with no run)
}
