// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Massing Settings is made of tabs, each with rows, which plugins add:
//   settingsTabs.add({ id, label, order })
//   settingsRows.add({ tab, order, build({ body, s, S, cur, set, render, doc }) })
// `s` is the settings being edited (saved with OK), `S` the settings as they are with every default
// filled in, cur(key) the value to show, set(key) what an input calls with a new value, render()
// draws the tab again. Tabs and rows show lowest order first.
import { app, listed } from '../../src/plugin.js';
import { h, numIn, row } from '../../src/plugin/ui.js';
                                                            
                                                                  

/** A tab of Massing Settings (settingsTabs.add). */
                                                                         
/** The massing settings as the project keeps them (what Massing Settings edits): only what was entered, and what other plugins keep there. */
                                                                                                                                                 
/** What a tab's rows are built with (see above). */
                                  
                    
                           
                     
                            
                                             
                 
           
 
/** Rows of a tab of Massing Settings (settingsRows.add). */
                                                                                                

export const settingsTabs = listed             ('massing.settings.tabs');
export const settingsRows = listed              ('massing.settings.rows');

// Where the project is: its position on earth, its time zone, where north is, how high it lies.
// Until the latitude and longitude are entered the site is "Not set": its fields are empty, and sun and climate
// figures stand at 0°, 0°, UTC and moderate climate values.
export function locationRows({ body, s, cur, set }                 ) {
  const unset = s.lat == null || s.lon == null;
  const at = (k        ) => (unset && (k === 'lat' || k === 'lon' || k === 'tz') && s[k] == null ? '' : cur(k)          );
  const hint = { placeholder: 'Not set' };
  body.append(unset ? h('div', { class: 'note', style: 'margin-bottom:8px' }, 'Not set: enter the site\'s latitude and longitude for sun and climate figures.') : '',
    row('Latitude, longitude', numIn(at('lat'), set('lat'), hint), numIn(at('lon'), set('lon'), hint)), row('UTC offset (h)', numIn(at('tz'), set('tz'), hint)),
    row('True north (° clockwise from up)', numIn(cur('north')          , set('north'))), row('Site elevation (m above sea)', numIn(cur('elevation')          , set('elevation'))));
}

// The functions a floor can have: colour, net share, unit size, parking, base energy use, whether it counts in the FAR.
export function functionRows({ body, s, S, render }                 ) {
  const fns                          = S.functions.map((f) => ({ ...f, ...((s.functions || []).find((x) => x.id === f.id) || {}) }));
  // (only what is entered is saved: a figure left empty is not, and the function's own stands)
  const save = () => {
    s.functions = fns.map((f) => {
      const out                        = { id: f.id, name: f.name, color: f.color, eff: f.eff, unit: f.unit, park: f.park, base: f.base, gains: f.gains, occ: f.occ, far: f.far, parking: f.parking };
      for (const k of Object.keys(out)                          ) if (out[k] === undefined) delete out[k];
      return out;
    });
  };
  const tbl = h('table', { class: 'grid' }, h('tr', {}, ...['Function', 'Colour', 'Net/GFA', 'Unit m²', 'Parking /100 m²', 'Base kWh/m²', 'In FAR'].map((x) => h('th', {}, x))));
  for (const f of fns) {
    const cell = (k                                  , w = 60) => { const i = h('input', { type: 'number', step: 'any', value: f[k] ?? '', style: `width:${w}px` }); i.oninput = () => { f[k] = i.value === '' ? undefined : parseFloat(i.value); save(); }; i.onkeydown = (e               ) => e.stopPropagation(); return i; };
    const name = h('input', { type: 'text', value: f.name }); name.oninput = () => { f.name = name.value; save(); }; name.onkeydown = (e               ) => e.stopPropagation();
    const col = h('input', { type: 'color', value: f.color }); col.oninput = () => { f.color = col.value; save(); };
    const far = h('input', { type: 'checkbox', checked: f.far !== false && !f.parking }); far.onchange = () => { f.far = far.checked; save(); };
    tbl.append(h('tr', {}, h('td', {}, name), h('td', {}, col), h('td', {}, cell('eff')), h('td', {}, cell('unit')), h('td', {}, cell('park')), h('td', {}, cell('base')), h('td', {}, far)));
  }
  body.append(tbl, h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn', onclick: () => {
    app.dialogs.prompt('Add Function', 'Name:', '').then((name               ) => {
      if (!name) return;
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (fns.some((f) => f.id === id)) return;
      fns.push({ id, name, color: '#8fa3b8', eff: 0.8, park: 0, base: 50, gains: 6, occ: 12 });
      save(); render();
    });
  } }, 'Add Function...'), h('span', { class: 'note' }, 'Net/GFA gives net (rentable) area; unit size gives unit counts.')));
}
