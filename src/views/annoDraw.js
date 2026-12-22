// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Drawing-set annotations shared by plans, sections, 2D views, legends and sheets: the outline
// of a revision cloud, slope indicators, coordinate labels, the split "view / sheet" bubble
// of section, elevation and detail markers, and the boundary a detail view shows in its parent.
// Items are display-list items (see painter.js) in view coordinates; `paper(mm)` turns paper
// millimetres into view units at the view's scale.
import { annotations } from '../kernel/api.js';
import * as G from '../core/geom.js';
                                                             
                                           
                                                  
                                                                                             
                                               
                                          

/** Paper millimetres in view units, at the view's scale. */
                                           

/** Where a view is placed: its number and its sheet's (a marker's bubble shows them). */
                                                         

const BLACK = '#000000';
export const PAT_GREY = '#4a4a4a';

// ---------------------------------------------------------------- revision clouds
const signedArea = (pts             ) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
};

/** The scalloped outline of a cloud around `pts` (a closed polygon), with arcs about `arc` long. */
export function cloudPoints(pts             , arc        )              {
  const n = pts.length;
  if (n < 2 || !(arc > 0)) return pts.slice();
  const ccw = signedArea(pts) >= 0;
  const out         = [];
  for (let i = 0; i < n; i += 1) {
    const p = pts[i], q = pts[(i + 1) % n];
    const len = G.dist(p, q);
    if (len < 1e-6) continue;
    const d = G.mul(G.sub(q, p), 1 / len);
    const nrm = ccw ? [d[1], -d[0]] : [-d[1], d[0]]; // outward
    const k = Math.max(1, Math.round(len / arc));
    for (let j = 0; j < k; j++) {
      const s = G.add(p, G.mul(d, (len * j) / k)), e = G.add(p, G.mul(d, (len * (j + 1)) / k));
      const c = len / k, h = c * 0.32;
      const R = (c * c / 4 + h * h) / (2 * h);
      const m = G.mid(s, e);
      const ctr = G.sub(m, G.mul(nrm, R - h));
      // the centre is inside the chord (the sagitta is under half the chord), so the short arc
      // from s to e is the one that bulges outwards
      const a0 = Math.atan2(s[1] - ctr[1], s[0] - ctr[0]);
      const a1 = Math.atan2(e[1] - ctr[1], e[0] - ctr[0]);
      const span = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
      const steps = 8;
      for (let t = 0; t < steps; t++) {
        const a = a0 + (span * t) / steps;
        out.push([ctr[0] + R * Math.cos(a), ctr[1] + R * Math.sin(a)]);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- reference bubbles
/**
 * The bubble of a section, elevation or detail marker: split across the middle with the view
 * number above and the sheet number below once the view is on a sheet; otherwise a short label.
 */
export function refBubble(push      , id               , c           , r        , ref                             , label                           , paper       , extra                = {}) {
  push({ id, cat: 'viewMarker', t: 'circle', c, r, stroke: BLACK, fill: '#ffffff', w: 'proj', z: 98, pick: 'area', viewMarker: true, ...extra });
  if (ref) {
    push({ id, cat: 'viewMarker', t: 'line', a: [c[0] - r, c[1]], b: [c[0] + r, c[1]], stroke: BLACK, w: 'thin', z: 99, pick: 'none' });
    push({ id, cat: 'viewMarker', t: 'text', p: [c[0], c[1] + r * 0.45], text: ref.view, size: paper(2.2), align: 'center', base: 'middle', color: BLACK, bold: true, z: 99, pick: 'none' });
    push({ id, cat: 'viewMarker', t: 'text', p: [c[0], c[1] - r * 0.45], text: ref.sheet, size: paper(1.8), align: 'center', base: 'middle', color: BLACK, z: 99, pick: 'none' });
  } else {
    push({ id, cat: 'viewMarker', t: 'text', p: c, text: label || '', size: paper(2.2), align: 'center', base: 'middle', color: BLACK, z: 99, pick: 'none' });
  }
}

// A rounded rectangle as a closed polyline.
function roundRect(r      , rad        ) {
  const pts         = [];
  const rr = Math.min(rad, (r.maxX - r.minX) / 3, (r.maxY - r.minY) / 3);
  const corner = (cx        , cy        , a0        ) => { for (let i = 0; i <= 4; i++) { const a = a0 + (i * Math.PI) / 8; pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); } };
  corner(r.maxX - rr, r.minY + rr, -Math.PI / 2);
  corner(r.maxX - rr, r.maxY - rr, 0);
  corner(r.minX + rr, r.maxY - rr, Math.PI / 2);
  corner(r.minX + rr, r.minY + rr, Math.PI);
  return pts;
}

/** A detail view's boundary in its parent view, with a leader to its reference bubble. */
export function drawDetailMarker(child            , rect                         , push      , paper       , ref                  ) {
  if (!rect) return;
  const id = child.id;
  push({ id, cat: 'viewMarker', t: 'pl', pts: roundRect(rect, paper(4)), closed: true, stroke: BLACK, w: 'medium', z: 96, pick: 'edge', viewMarker: true });
  const r = paper(5);
  const corner = [rect.maxX, rect.maxY];
  const c            = child.calloutBubble || [corner[0] + r * 2.2, corner[1] + r * 2.2];
  const dir = G.norm(G.sub(c, corner));
  push({ id, cat: 'viewMarker', t: 'line', a: corner, b: G.sub(c, G.mul(dir, r)), stroke: BLACK, w: 'thin', z: 96, pick: 'edge' });
  refBubble(push, id, c, r, ref, shortName(child.name), paper);
}

const shortName = (name                    ) => {
  const m = /(\d+)\s*$/.exec(String(name || ''));
  return m ? m[1] : String(name || '').slice(0, 3);
};

// ---------------------------------------------------------------- 2D views, legends and sheets
/**
 * The view's own annotations for views without a model (2D views, legends, sheets): each as its
 * class draws it.
 */
export function drawPlainAnnotations(doc     , regen       , view            , push      , paper       , snaps                          , shown                                 = () => true) {
  const scale = view.scale || 1;
  // snap points and segments the classes report; `snaps` is null in a view without snapping
  const pt = (p           , kind        , id         ) => { return snaps?.pts.push({ p, kind, id }); };
  const seg = (a           , b           , id         ) => snaps?.segs.push({ a, b, id });
  for (const el of doc.elements()) {
    if (el.viewId !== view.id || !shown(el)) continue;
    annotations.get(el.cat)?.(doc             , el, push, paper, { regen, view, kind: 'plain', scale, pt, seg }); // annotations.register (src/kernel/api.js)
  }
}
