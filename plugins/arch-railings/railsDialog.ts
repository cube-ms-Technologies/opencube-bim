// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Intermediate Rails: the rails of a railing type, each with its name, its height above the
// path, its offset to the side and its profile. Type Settings opens it from the row's button
// (edit in ./params.js) and takes the rails it gives back with the dialog's other changes.
import { app } from '../../src/plugin.js';
import { h, modal, shell } from '../../src/plugin/ui.js';
import { fmtLen, parseLen, lengthProblem } from '../../src/core/units.js';
import { ensureProfiles } from '../profiles/public.js';
import { profilePicker } from '../profiles/ui.js';
import type { RailDef, RailingType } from './geom.js';

// What goes in an element made with h: other elements, or text.
// A button of a dialog: its label, whether it is the main one, and what it does (false keeps the dialog open).
interface DialogButton { label: string; primary?: boolean; run?(): boolean | void }
// modal as this dialog calls it (src/ui/dialogs.js, not type-checked yet, takes its buttons for ones without run): a title, a width,
// what fills the dialog's body, and its buttons.
type ModalOf = (def: { title: string; width?: number | string; build(body: HTMLElement): void; buttons?: DialogButton[]; onClose?(): void }) => unknown;

const keep = (e: Event) => e.stopPropagation(); // keys in these inputs never reach the dialog's Enter / Esc

export function editRailsDialog(t: RailingType, onDone: (rails: RailDef[]) => void) {
  ensureProfiles(app.doc);
  const rails: RailDef[] = structuredClone(t.rails || []);
  let host: HTMLElement;
  const draw = () => {
    host.innerHTML = '';
    const tb = h('table', { class: 'grid' }, h('tr', {}, h('th', {}, 'Name'), h('th', { style: 'width:96px' }, 'Height'), h('th', { style: 'width:86px' }, 'Offset'), h('th', {}, 'Profile'), h('th', { style: 'width:30px' }, '')));
    rails.forEach((r, i) => {
      const nm = h('input', { type: 'text', value: r.name || `Rail ${i + 1}`, onkeydown: keep, onchange: () => { r.name = nm.value; } });
      const len = (key: 'h' | 'off') => {
        const inp = h('input', { type: 'text', value: fmtLen(r[key] || 0), onkeydown: keep });
        inp.onchange = () => {
          const v = parseLen(inp.value);
          if (Number.isFinite(v)) r[key] = v; else shell().toast(lengthProblem(inp.value) || `"${inp.value}" is not a length.`, 'err');
          inp.value = fmtLen(r[key] || 0);
        };
        return inp;
      };
      const pick = profilePicker(r.profile || '', (v: string) => { r.profile = v || undefined; draw(); }, { usage: 'rail', none: '<Same as top rail>' });
      tb.append(h('tr', {}, h('td', {}, nm), h('td', {}, len('h')), h('td', {}, len('off')), h('td', {}, pick), h('td', {}, h('button', { class: 'pe-x', type: 'button', title: 'Remove this rail', onclick: () => { rails.splice(i, 1); draw(); } }, '×'))));
    });
    if (!rails.length) tb.append(h('tr', {}, h('td', { colspan: 5, class: 'note' }, 'No intermediate rails: only the top rail.')));
    host.append(tb);
  };
  (modal as ModalOf)({
    title: `Intermediate Rails — ${t.name}`, width: 720,
    build: (b) => {
      host = h('div');
      b.append(h('div', { class: 'note' }, `Heights are above the railing's path (the top rail is at ${fmtLen(t.height || 1050)}); a positive offset moves a rail to the left of the path.`), host,
        h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn', type: 'button', onclick: () => { const top = t.height || 1050; const hs = rails.map((r) => r.h); let hh = Math.round((top * 0.6) / 50) * 50; while (hs.includes(hh) && hh > 100) hh -= 150; rails.push({ name: `Rail ${rails.length + 1}`, h: hh, off: 0 }); draw(); } }, 'Add rail')));
      draw();
    },
    buttons: [
      { label: 'OK', primary: true, run: () => { if (rails.some((r) => !(r.h > 0))) { shell().toast('Each rail needs a height above the path.', 'err'); return false; } onDone(rails.map((r) => ({ name: r.name || 'Rail', h: r.h, off: r.off || 0, ...(r.profile ? { profile: r.profile } : {}) })).sort((a, b) => b.h - a.h)); return true; } },
      { label: 'Cancel' },
    ],
  });
}
