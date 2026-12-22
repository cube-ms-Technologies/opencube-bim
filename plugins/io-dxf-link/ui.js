// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Link DXF: a drawing read from a DXF file and placed under a plan, in its units, origin to origin
// or centre to centre, on the storey or in the one view.
import { app, actions } from '../../src/plugin.js';
import { pickFile, shell } from '../../src/plugin/ui.js';
import { parseDXF } from '../../src/io/dxf.js';
                                                            

export async function linkDXF() {
  const c = shell().activeView;
  if (c?.kind !== 'plan') { shell().toast('Open the plan view to link the DXF into.', 'warn'); return; }
  const f = await pickFile('.dxf')               ;
  if (!f) return;
  const text = await f.text();
  const parsed = parseDXF(text);
  const h = app.dialogs.h;
  let units                   , pos                   , thisView                  ;
  app.dialogs.modal({
    title: `Link DXF — ${f.name}`, width: 460,
    build: (b             ) => {
      units = h('select');
      for (const [k, lab] of [['auto', `As in the file (${parsed.units || 'unitless'})`], ['mm', 'Millimeters'], ['cm', 'Centimeters'], ['m', 'Meters'], ['in', 'Inches'], ['ft', 'Feet']]) units.append(h('option', { value: k }, lab));
      pos = h('select');
      for (const [k, lab] of [['origin', 'Origin to origin'], ['center', 'Centre to centre']]) pos.append(h('option', { value: k }, lab));
      thisView = h('input', { type: 'checkbox' });
      b.append(
        h('div', { class: 'row' }, h('label', {}, 'Units:'), units),
        h('div', { class: 'row' }, h('label', {}, 'Placement:'), pos),
        h('div', { class: 'row' }, h('label', { style: 'width:auto' }, thisView, ' Current view only')),
        h('div', { class: 'note' }, `${parsed.entities.length} entities on ${parsed.layers.length} layers. ${parsed.warnings.length ? parsed.warnings.join(' ') : ''}`),
        h('div', { class: 'note' }, 'Linked lines snap and can be picked by Wall, Grid and Beam tools (Pick Lines).'),
      );
    },
    buttons: [
      {
        label: 'Open', primary: true, run: () => {
          // (the action io.linkDXF: ./actions.js)
          const v = shell().activeView            ;
          return actions.run('io.linkDXF', { text, name: f.name, levelId: v.view?.levelId, ...(thisView.checked ? { viewId: v.id } : {}), units: units.value, ...(pos.value === 'center' ? { center: [v.cx, v.cy] } : {}) })
            .then(() => { v.zoomToFit(); }, (e) => { shell().toast(e.message, 'err'); return false; });
        },
      },
      { label: 'Cancel' },
    ],
  });
}
