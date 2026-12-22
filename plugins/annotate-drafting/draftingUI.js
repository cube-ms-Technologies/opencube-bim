// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// New 2D View and New Legend: the two dialogs that make views drawn without the model.
import { app, actions } from '../../src/plugin.js';
import { h, modal, shell } from '../../src/plugin/ui.js';
import { uniqueName } from '../../src/plugin/model.js';
import { legendKinds } from './legend.js';

/** The attributes of an element h makes: 'class', 'html', handlers ('onclick'), and the element's own. */

const stop =                        (el   ) => { el.addEventListener('keydown', (e) => e.stopPropagation()); return el; };

const SCALES_2D = [1, 2, 5, 10, 20, 25, 50, 100];

export function newDraftingView() {
  let name                  , scale                   ;
  const used = new Set([...app.doc.c.views.values()].map((x) => x.name));
  modal({
    title: 'New 2D View', width: 420,
    build: (b) => {
      b.append(h('p', { class: 'dlg-note' }, 'A blank view for standard details and diagrams drawn in 2D: 2D lines, hatch areas, text, dimensions and revision clouds. It prints and exports like any view.'));
      name = stop(h('input', { type: 'text', value: uniqueName('2D Detail 1', used), style: 'flex:1' }));
      scale = h('select');
      for (const s of SCALES_2D) scale.append(h('option', { value: s }, `1 : ${s}`));
      scale.value = '10';
      b.append(h('div', { class: 'row' }, h('label', {}, 'Name'), name), h('div', { class: 'row' }, h('label', {}, 'Scale'), scale));
    },
    buttons: [
      { label: 'OK', primary: true, run: () => actions.run('annotate.newDraftingView', { name: name.value.trim() || '2D Detail', scale: Number(scale.value) }).then(({ viewId }) => { shell().openView(viewId); }) },
      { label: 'Cancel' },
    ],
  });
}

export function newLegend(content                = null) {
  const used = new Set([...app.doc.c.views.values()].map((x) => x.name));
  // (the action annotate.newLegend: ./actions.js)
  const make = (c        , n        ) => actions.run('annotate.newLegend', { content: c, name: n }).then(({ viewId }) => { shell().openView(viewId); });
  if (content) { make(content, uniqueName(legendKinds().find(([k]) => k === content)?.[1] || 'Legend', used)); return; }
  let sel                   , name                  ;
  modal({
    title: 'New Legend', width: 440,
    build: (b) => {
      b.append(h('p', { class: 'dlg-note' }, 'A legend is drawn from the project and stays up to date. It can be printed and exported like any view.'));
      sel = h('select');
      for (const [k, t] of legendKinds()) sel.append(h('option', { value: k }, t));
      name = stop(h('input', { type: 'text', value: uniqueName('Symbols', used), style: 'flex:1' }));
      sel.onchange = () => { name.value = uniqueName(legendKinds().find(([k]) => k === sel.value)?.[1] ?? 'Legend', used); };
      b.append(h('div', { class: 'row' }, h('label', {}, 'Content'), sel), h('div', { class: 'row' }, h('label', {}, 'Name'), name));
    },
    buttons: [{ label: 'OK', primary: true, run: () => make(sel.value, name.value.trim() || 'Legend') }, { label: 'Cancel' }],
  });
}
