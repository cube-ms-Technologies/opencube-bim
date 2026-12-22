// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How a change suggested for a mass is applied (floors, floor height, function, depth,
// length, a turn, a move, the roof, removal). What it is told of a project is the business of the plugin
// that asks it.
import * as G from '../../src/core/geom.js';
import { massingSettings } from './catalog.js';
import { stackOf, withFloors } from './geom.js';
                                                            
                                            

/** A change a review suggests for a mass (APPLY_SUGGESTION): the mass by id or name, the change with the number (m, degrees, floors) or the text it takes, and a name for its undo step. */
                                                             
                                                                                                                      
                                                
                         

// A mass named by id or name.
export function findMass(doc     , ref                           )                    {
  const ms = doc.byCat('mass');
  return ms.find((m) => m.id === ref) || ms.find((m) => (m.name || '').toLowerCase() === String(ref || '').toLowerCase()) || null;
}

// Apply a review action { mass, param, number, text } to the document; returns the mass id or null.
export function applyAction(doc     , a            ) {
  const m = findMass(doc, a.mass);
  if (!m) return null;
  const st = stackOf(m);
  const clearLegacy = { floors: undefined, floorH: undefined, fn: undefined };
  let patch                             = null;
  switch (a.param) {
    case 'floors': patch = { stack: withFloors(st, a.number), ...clearLegacy }; break; // (as Floors in Properties gives them)
    case 'floor_height': if (a.number > 2) patch = { stack: st.map((g) => ({ ...g, h: a.number * 1000 })), ...clearLegacy }; break;
    case 'function': if (massingSettings(doc).functions.some((f) => f.id === a.text)) patch = { stack: st.map((g) => ({ ...g, fn: a.text })), floorFns: undefined, ...clearLegacy }; break;
    case 'depth': if (m.gen && a.number > 4) patch = { gen: { ...m.gen, W: a.number * 1000, ...(m.gen.type === 'tower' ? { L2: a.number * 1000 } : {}) } }; break;
    case 'length': if (m.gen && a.number > 4) patch = { gen: { ...m.gen, L: a.number * 1000 } }; break;
    case 'rotate_deg': {
      const ang = (a.number * Math.PI) / 180, c = m.boundary ? G.polyCentroid(m.boundary) : [0, 0];
      const turn = (p             ) => G.rotate(p, ang, c);
      if (m.gen) patch = { gen: { ...m.gen, rot: (m.gen.rot || 0) + ang } };
      else if (m.boundary) patch = { boundary: m.boundary.map(turn), ...(m.holes ? { holes: m.holes.map((h) => h.map(turn)) } : {}) }; // (its courtyards with it)
      break;
    }
    case 'move_x_m': case 'move_y_m': {
      const d = a.param === 'move_x_m' ? [a.number * 1000, 0] : [0, a.number * 1000];
      if (m.gen?.type === 'line') patch = { gen: { ...m.gen, path: (m.gen.path ?? []).map((p) => G.add(p, d)) } };
      else if (m.gen?.c) patch = { gen: { ...m.gen, c: G.add(m.gen.c, d) } };
      else if (m.boundary) patch = { boundary: m.boundary.map((p) => G.add(p, d)), holes: (m.holes || []).map((h) => h.map((p) => G.add(p, d))) };
      break;
    }
    case 'roof': if (['flat', 'gable', 'hip', 'shed'].includes(a.text)) patch = { roof: a.text === 'flat' ? undefined : a.text }; break;
    case 'delete': doc.run('AI: delete mass', () => doc.delEl(m.id)); return m.id;
    default: break;
  }
  if (!patch) return null;
  doc.run(`AI: ${a.label || a.param}`, () => doc.setEl(m.id, patch));
  return m.id;
}
