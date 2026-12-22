// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Snapping in the 3D view while a tool draws there (View3D.snap): the model's key points, and the nearest
// one in sight beating the working plane's own snaps.
import { categories } from '../kernel/api.js';
import * as THREE from 'three';
import { app } from '../ctx.js';
import { wallFrame } from '../geometry/regen.js';
import * as G from '../core/geom.js';
import { mepComponent, mepRun } from '../model/categories.js';
                                                     
                                              
                                                                    

// Categories whose key points snap in 3D while drawing, besides the MEP components and runs (mepComponent, mepRun) and
// the classes that say theirs (snaps3d in categories.register).
const SNAP_3D_CATS = new Set(['wall', 'column', 'acolumn', 'beam', 'floor', 'ceiling', 'footing', 'furniture']);

// Key points of the model in 3D, for snapping while drawing: wall location-line ends (base
// and top), column centres and corners, beam ends, slab corners, run ends and connectors.
export function snapPts3d(vw        )            {
  const doc = app.doc;
  if (vw.pts3d?.key === doc.epoch) return vw.pts3d.pts;
  const pts            = [];
  const add = (p                             , z        , kind        , id        ) => { if (p && Number.isFinite(z)) pts.push({ p: [p[0], p[1]], z, kind, id }); };
  for (const el of doc.elements()) {
    const run = mepRun(el.cat);
    const own = categories.get(el.cat)?.snaps3d;
    if (!SNAP_3D_CATS.has(el.cat) && !mepComponent(el.cat) && !run && !own) continue;
    const g = app.regen.get(el.id);
    if (!g) continue;
    // an MEP run (its class says how it runs): its two ends
    if (run) { add(g.A, g.A[2], 'end', el.id); add(g.B, g.B[2], 'end', el.id); continue; }
    // the points its class says (snaps3d in categories.register)
    if (own) { for (const [p, z, kind] of own(el, g) || []) add(p            , z, kind, el.id); continue; }
    switch (el.cat) {
      case 'wall':
        if (!g.L) break;
        for (const z of [g.z0, g.z1]) { add(el.a, z, 'end', el.id); add(el.b, z, 'end', el.id); add(wallFrame(g            , g.L / 2).p, z, 'mid', el.id); }
        break;
      case 'column': case 'acolumn':
        for (const z of [g.z0, g.z1]) add(g.p, z, 'center', el.id);
        for (const q of g.outer) add(q, g.z1, 'end', el.id);
        break;
      case 'beam':
        add(g.axisA, g.zA, 'end', el.id); add(g.axisB, g.zB, 'end', el.id);
        add(G.mid(g.axisA, g.axisB), (g.zA + g.zB) / 2, 'mid', el.id);
        break;
      case 'floor': case 'ceiling': case 'footing':
        for (const sh of g.shapes || []) for (const q of sh.outer) add(q, g.z1, 'end', el.id);
        if (g.p) add(g.p, g.z1, 'center', el.id);
        break;
      case 'furniture':
        add(g.p, g.zBase ?? g.z0, 'center', el.id);
        break;
      default:
        add(g.p, g.z0, 'center', el.id);
        for (const c of g.conns || []) add(c.p, c.p[2], 'center', el.id);
    }
  }
  vw.pts3d = { key: doc.epoch, pts };
  return pts;
}

// A model point within 10 px of the cursor beats the working plane's own snaps, whatever its
// height: the tool gets its plan position, the overlay shows where it really is. Points
// hidden behind other geometry (a ray through the point's own pixel meets something well in
// front of it, other than the point's own element) or outside the clipping box don't count.
export function snap3d(vw        , sx        , sy        , flat       , opts          )        {
  const S = app.snaps;
  const ov = app.snapOverride;
  if (!vw.cam || S.enabled === false || ov === 'off') return flat;
  const allow = (k        ) => (ov ? ov === k : S[k                      ] !== false) && !(opts.exclude || []).includes(k);
  const inv = vw.cam.matrixWorldInverse;
  const depth = (P          ) => -new THREE.Vector3(P[0] / 1000, P[1] / 1000, P[2] / 1000).applyMatrix4(inv).z;
  const planes = vw.clipPlanes();
  const objs = app.scene3d.objs;
  const RANK                         = { end: 0, center: 0, mid: 0.3 };
  const near                                                                       = [];
  for (const q of [...snapPts3d(vw), ...(opts.extraPts || []).filter((x)               => x.z != null)]) {
    if (!allow(q.kind) || opts.ignoreIds?.has(q.id ?? '')) continue;
    const o = q.id && objs.get(q.id);
    if (o && !o.group.visible) continue;
    const P = [q.p[0], q.p[1], q.z];
    const s = vw.project(P);
    const d = Math.hypot(s[0] - sx, s[1] - sy);
    if (d > 10 || s[2] < -1 || s[2] > 1) continue;
    if (planes.length && !planes.every((pl) => pl.distanceToPoint(new THREE.Vector3(P[0] / 1000, P[1] / 1000, P[2] / 1000)) >= -1e-4)) continue;
    near.push({ q, P, s, d, score: d / 10 + (RANK[q.kind] ?? 0.5) });
  }
  near.sort((a, b) => a.score - b.score);
  let best                                                = null;
  for (const c of near) {
    const hit = vw.pick(c.s[0], c.s[1], c.q.id);
    if (hit && depth([hit.point.x * 1000, hit.point.y * 1000, hit.point.z * 1000]) < depth(c.P) - 0.05) continue;
    best = { p: c.q.p, z: c.q.z, kind: c.q.kind, id: c.q.id, px: c.d };
    break;
  }
  if (!best) return flat;
  if (['end', 'mid', 'int', 'center', 'perp'].includes(flat.kind          )) {
    const f = vw.toScreen(flat.p);
    if (Math.hypot(f[0] - sx, f[1] - sy) <= best.px + 0.5) return flat;
  }
  vw.rememberPt(best.p);
  return best;
}
