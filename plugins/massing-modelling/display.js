// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Masses, site limits, zones and context in plans: a pass for each class. A mass is filled in the
// colour of the floor its plan cuts (or its ground floor), with the floor plates above drawn
// thin where they step in, and labelled with its floors and height. Site limits are red
// dash-dot lines with the buildable line dashed inside; zones are blue; surface parking grey.
import * as G from '../../src/core/geom.js';
import { elementShown } from '../../src/plugin/views.js';
import { overlays3d } from '../../src/kernel/api.js';
import { massingSettings } from './catalog.js';
                                                        
                                                                                              
                                                                              
                                         

const pastel = (hex        , t = 0.45) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `#${c.map((v) => Math.round(v + (255 - v) * t).toString(16).padStart(2, '0')).join('')}`;
};

// Masses in plan.
export function planMasses(doc     , regen       , view            , R           , push                     , temp                         , paper                      , pt                   , seg                    ) {
  const S = massingSettings(doc);
  const shown = (el               ) => elementShown(view, el, temp);
  // while something shows coloured tiles over the model (an analysis result), masses are drawn without their fill
  const covered = overlays3d.all().some((o) => o.shown?.(view));
  const snapRing = (id        , ring             ) => ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; pt(p, 'end', id); pt(G.mid(p, q), 'mid', id); seg(p, q, id); });
  for (const el of doc.byCat('mass')) {
    if (!shown(el)) continue;
    const g                 = regen.get(el.id);
    if (!g || g.z0 > R.top + 1) continue;
    // the floor at the plan's cut, or the ground floor when the cut is below the mass
    const cutF = g.floors.find((f) => g.base + f.z0 <= R.cut && g.base + f.z1 > R.cut) || g.floors[0];
    const color = S.fn(cutF?.fn || g.fn).color;
    push({ id: el.id, cat: 'mass', t: 'shapes', shapes: cutF ? cutF.shapes : g.foot, fill: covered ? null : pastel(color), stroke: '#2b2f36', w: 'cut', z: 30, pick: 'area' });
    // plates that step in above
    const seen = new Set([cutF?.inset ?? 0]);
    for (const f of g.floors) {
      if (seen.has(f.inset) || f.z0 + g.base < R.cut) continue;
      seen.add(f.inset);
      for (const s of f.shapes) push({ id: el.id, cat: 'mass', t: 'pl', pts: s.outer, closed: true, stroke: '#2b2f36', w: 'thin', dash: 'hidden', z: 31, pick: 'none' });
    }
    for (const r of g.roofs) for (const f of r.faces) push({ id: el.id, cat: 'mass', t: 'pl', pts: f.pts.map((p) => [p[0], p[1]]), closed: true, stroke: '#5b6270', w: 'fine', z: 31, pick: 'none' });
    const c = G.polyCentroid(g.foot[0].outer);
    if (view.detail !== 'coarse') push({ id: el.id, cat: 'mass', t: 'text', p: c, text: `${el.name ? `${el.name}\n` : ''}${g.floors.length} F · ${((g.height + g.rise) / 1000).toFixed(1)} m`, size: paper(2), align: 'center', base: 'middle', color: '#1f2329', z: 61, pick: 'none' });
    for (const s of g.foot) snapRing(el.id, s.outer);
  }
}
