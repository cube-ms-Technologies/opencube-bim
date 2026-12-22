// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Drawing what src/model/viewLinks.js adds to views: Clip Zones in plans (and as boxes in 3D views)
// and, in a plan that has parts, each part's View Clipping. Neither is printed: a sheet's plan
// (viewOnSheet, onSheet) leaves them out.
import { app } from '../ctx.js';
import { zoneRect, zoneRange, zoneCovers, partsOf } from '../model/viewLinks.js';
                                                 
                                           
                                                                           
                                         
                                           
                                                          

/** What drawClipZones3d reads of a 3D view's controller (src/views/view3d.js). */
                              
                                      
                                                   
               
                                                  
                     
                                                                 
                                   
 

export const ZONE_INK = '#e8590c'; // stays a colour on the dark canvas (painter.js darkInk)
export const PART_INK = '#845ef7';

/**
 * Adds a plan's Clip Zones (those whose height range takes in its cut plane) and its parts'
 * outlines to its display list. shown(el): elementShown for this view; paper(mm): paper mm in model mm.
 */
export function drawViewLinks(doc     , view            , R           , push      , shown                                , paper       , pt       ) {
  if (view.onSheet) return;
  for (const z of doc.byCat('clipZone')) {
    if (!shown(z) || !zoneCovers(z, R.cut)) continue;
    const r = zoneRect(z);
    const pts = [[r.minX, r.minY], [r.maxX, r.minY], [r.maxX, r.maxY], [r.minX, r.maxY]];
    push({ id: z.id, cat: 'clipZone', t: 'pl', pts, closed: true, stroke: ZONE_INK, xc: true, w: 'medium', dash: 'center', z: 97, pick: 'edge' });
    push({ id: z.id, cat: 'clipZone', t: 'text', p: [r.minX + paper(1.5), r.maxY - paper(1.5)], text: z.name || 'Clip Zone', size: paper(2.2), align: 'left', base: 'top', color: ZONE_INK, z: 97, pick: 'area' });
    for (const p of pts) pt?.(p, 'end', z.id);
  }
  if (view.kind !== 'plan' || view.partOf || view.vg?.viewMarker?.visible === false) return;
  for (const part of partsOf(doc, view.id)) {
    const c = part.cropOn && part.crop;
    if (!c) continue;
    const pts = [[c.minX, c.minY], [c.maxX, c.minY], [c.maxX, c.maxY], [c.minX, c.maxY]];
    push({ cat: 'viewMarker', t: 'pl', pts, closed: true, stroke: PART_INK, xc: true, w: 'thin', dash: 'center', z: 96, pick: 'none' });
    push({ cat: 'viewMarker', t: 'text', p: [c.maxX - paper(1.5), c.minY + paper(1.5)], text: part.name, size: paper(2), align: 'right', base: 'bottom', color: PART_INK, z: 96, pick: 'none' });
  }
}

/** Clip Zones as boxes in a 3D view (v3d: its controller, with project([x, y, z] mm) -> CSS px). */
export function drawClipZones3d(ctx                          , v3d             ) {
  const view = v3d.view;
  if (!view || !v3d.cam || !app.doc || view.vg?.clipZone?.visible === false) return;
  const list = app.doc.byCat('clipZone');
  if (!list.length) return;
  const temp = v3d.temp;
  ctx.save();
  ctx.font = '11px "Segoe UI", Arial, sans-serif';
  ctx.textBaseline = 'bottom';
  for (const z of list) {
    if (view.hidden?.includes(z.id) || temp?.hideIds?.has(z.id) || temp?.hideCats?.has('clipZone')) continue;
    if ((temp?.isoIds && !temp.isoIds.has(z.id)) || (temp?.isoCats && !temp.isoCats.has('clipZone'))) continue;
    const r = zoneRect(z), [lo, hi] = zoneRange(z);
    const P              = [];
    for (const x of [r.minX, r.maxX]) for (const y of [r.minY, r.maxY]) for (const zz of [lo, hi]) P.push(v3d.project([x, y, zz]));
    if (P.some((p) => Math.abs(p[2]) > 1)) continue; // a corner behind the camera
    const sel = !!app.selection?.has(z.id);
    ctx.strokeStyle = sel ? '#1f6fe5' : ZONE_INK;
    ctx.globalAlpha = sel ? 1 : 0.75;
    ctx.lineWidth = sel ? 1.6 : 1;
    ctx.setLineDash([10, 3, 2, 3]);
    ctx.beginPath();
    for (const [i, j] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) { ctx.moveTo(P[i][0], P[i][1]); ctx.lineTo(P[j][0], P[j][1]); }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = ctx.strokeStyle;
    const top = P.filter((_, i) => i % 2 === 1).sort((a, b) => a[1] - b[1])[0];
    ctx.fillText(z.name || 'Clip Zone', top[0] + 4, top[1] - 3);
  }
  ctx.restore();
}
