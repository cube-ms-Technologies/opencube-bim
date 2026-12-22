// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A section or elevation on paper (views.registerKind(kind, { paper })): its cut and its
// annotations as items at its scale, and the model beyond the cut behind them, as an image or,
// where lines are wanted (a PDF, DXF), as projected edges with the hidden ones removed.
import * as THREE from 'three';
import { app } from '../../src/plugin.js';
import { sectionGeometry } from '../../src/plugin/views.js';
                                                          
                                                     
import { modelImage } from '../../src/views/paper.js';
import { visibleEdges, cutMask, MAX_PX } from '../../src/views/projection.js';
import { buildSection } from './sectionView.js';
                                                              
                                                                                                     
                                                                 
                                                    

/** A section or elevation on paper (SECTION_PAPER.info): its line, its items, its scale, its middle and its size on paper (mm). */
                                                                                                                               

/** That as the paper hands it back to image and edges (src/views/paper.js): with the view and its kind. */
                                                                        

/** The orthographic camera that sees the whole of a section or elevation, from its cut. */
export function sectionCamera(view            , geo                 ) {
  const halfW = geo.L / 2 / 1000, halfH = (geo.zMax - geo.zMin) / 2 / 1000;
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.0005, (geo.depth || 10000) / 1000);
  cam.up.set(0, 0, 1);
  const u = geo.L / 2, z = (geo.zMin + geo.zMax) / 2, w = view.elevation ? -1 : 1;
  const pos = new THREE.Vector3((geo.a[0] + geo.d[0] * u + geo.look[0] * w) / 1000, (geo.a[1] + geo.d[1] * u + geo.look[1] * w) / 1000, z / 1000);
  cam.position.copy(pos);
  cam.lookAt(pos.clone().add(new THREE.Vector3(geo.look[0], geo.look[1], 0)));
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  return cam;
}

// (the open project's, at its epoch: another project opened, a copy of this one at the same epoch, starts again with none kept)
const cache = new Map                              ();
let keptFor          = null;

/**
 * Projected edges of a section or elevation as display-list items in its view coordinates
 * (u along the view, z), or null where WebGL is not available. Faces cut by the section are left
 * to the cut poché (`cutItems`, items with cut: true).
 */
export function sectionEdges(info                                                                   )                       {
  const { view, geo } = info;
  if (keptFor !== app.doc) { cache.clear(); keptFor = app.doc; }
  const key = `${app.doc.epoch}|${view.id}|s`;
  if (cache.has(key)) return cache.get(key)                        ;
  const L = geo.L, H = geo.zMax - geo.zMin;
  const res = Math.min(MAX_PX / L, MAX_PX / H, 0.25);
  const wpx = Math.max(2, Math.round(L * res)), hpx = Math.max(2, Math.round(H * res));
  const mask = cutMask(info.items || [], wpx, hpx, (p           ) => [p[0] / L * wpx, (p[1] - geo.zMin) / H * hpx]);
  const segs = visibleEdges(view, sectionCamera(view, geo), { wpx, hpx, mask, eps: Math.max(2e-4, 20 / (geo.depth || 10000)) });
  const items = segs ? [{ id: null, cat: 'projection', t: 'multi', segs: segs.map(([p, q]) => [[(p[0] + 1) / 2 * L, geo.zMin + (p[1] + 1) / 2 * H], [(q[0] + 1) / 2 * L, geo.zMin + (q[1] + 1) / 2 * H]]), stroke: '#000000', w: 'thin', z: 1, pick: 'none' }] : null;
  cache.set(key, items);
  for (const k of cache.keys()) { if (cache.size <= 40) break; cache.delete(k); }
  return items;
}

export const SECTION_PAPER = {
  info(v            , { doc, regen, scale: asked }                                                         )                          {
    const geo = sectionGeometry(doc, regen, v);
    if (!geo) return null;
    const scale = asked || v.scale || 100;
    const items = buildSection(doc       , regen         , v, geo, { sheetNumbers: app.sheetNumbers?.() }).items.filter((it) => it.cat !== 'crop');
    return {
      geo, items, scale,
      mc: [geo.L / 2, (geo.zMin + geo.zMax) / 2],
      w: Math.max(10, geo.L / scale), h: Math.max(10, (geo.zMax - geo.zMin) / scale),
    };
  },
  image: (info            , res        ) => modelImage(info.view, sectionCamera(info.view, info.geo), info.geo.L, info.geo.zMax - info.geo.zMin, res, { cap: 3200, style: info.view.style || 'hidden' }),
  // as lines in Hidden Line and Wireframe; a shaded one keeps its image unless lines are asked for
  edges(info            , { lines3d = false }                        = {}) {
    const st = info.view.style || 'hidden';
    if (!lines3d && (st === 'shaded' || st === 'consistent')) return null;
    return sectionEdges(info);
  },
};
