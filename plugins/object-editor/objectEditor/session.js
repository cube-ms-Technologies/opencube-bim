// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Object Editor open now, and what its parts share: the labels of its forms and symbols, the type in hand and
// its values, an undo step (commit), evaluating the object, and the redraws a part asks for. editor.js, which
// draws the editor, sets those (redraw) as it loads, so no part of the editor loads the module that loads it.
import { app } from '../../../src/plugin.js';
import { evaluateFamily } from '../../families-runtime/public.js';
import { featureEdges } from './panes.js';
                                                                    
                                                                  
                                                                 

/** The open editor (one object at a time); setEditor opens and closes it. */
export let ed                = null;
export function setEditor(e               ) { ed = e; }
/** The open editor, for what gives back something of it: called only while one is open (an edit, a redraw). */
export function openEditor()         {
  if (!ed) throw new Error('The Object Editor is not open.');
  return ed;
}

/** What redraws the editor: its undo and Add state, everything after an edit, the ribbon, and the prompt. */
export const redraw = { state() {}, edit() {}, ribbon() {}, prompt() {} };

export const toast = (m        , k            ) => app.ui?.toast?.(m, k);
export const FORM_LABEL                         = {
  box: 'Box', cylinder: 'Cylinder', extrusion: 'Extrusion', blend: 'Blend', revolve: 'Revolve', sweep: 'Sweep',
};
const SYM_LABEL                         = { line: 'Line', pl: 'Polyline', arc: 'Arc', circle: 'Circle' };
export const SYM_ICON                         = { line: 'line', pl: 'line', arc: 'arc3', circle: 'circle' };
export const SYMBOLS = new Set(['line', 'arc', 'circle']);

export const snap = () => { const o = openEditor(); return JSON.stringify({ fam: o.fam, typeIdx: o.typeIdx }); };
export const curType = () => { const o = openEditor(); return o.fam.types[o.typeIdx] || o.fam.types[0]; };
export const curValues = () => { const t = curType(); t.values ||= {}; return t.values; };
export const redraw2d = () => { if (!ed) return; for (const p of Object.values(ed.panes || {})) p.draw(); };
export const formName = (s                        ) => s?.name || `${s?.void ? 'Void ' : ''}${FORM_LABEL[s?.kind ?? ''] || 'Form'}`;
export const symName = (it                        ) => `${SYM_LABEL[it?.t ?? ''] || 'Symbol'}`;
export const selObj = ()                    => (ed?.sel ? (ed.sel.kind === 'solid' ? ed.fam.solids : ed.fam.symbolic)[ed.sel.i] : null);

/** Record the object as it is now: one undo step. */
export function commit() {
  if (!ed) return;
  ed.unadded = true;
  ed.unsaved = true;
  const s = snap();
  if (ed.hist[ed.hi] !== s) {
    ed.hist.splice(ed.hi + 1);
    ed.hist.push(s);
    if (ed.hist.length > 200) ed.hist.shift();
    ed.hi = ed.hist.length - 1;
  }
  redraw.state();
}

export function evaluateNow()             {
  const o = openEditor();
  const ev = evaluateFamily(o.fam               , curValues());
  o.ev = ev;
  o.edges = new Map();
  for (const s of ev.solids) {
    const part = s.part || s.voidPart;
    if (part?.pos?.length) o.edges.set(s.index, featureEdges(part.pos));
  }
  return ev;
}
