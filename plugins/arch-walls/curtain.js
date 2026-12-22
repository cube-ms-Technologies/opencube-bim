// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plain curtain wall: mullions at the type's spacing with glass between them, as 3D parts
// and in plans. A curtain wall with a facade (arch-curtain-walls) draws its own grid instead.
import * as G from '../../src/core/geom.js';
import { wallFrame } from '../../src/plugin/geometry.js';
import { BLACK } from '../../src/plugin/views.js';
import { Part, box, d3, Z } from '../../src/geometry/solids.js';
import { facade } from './facade.js';
                                                
                                          

// A plain curtain wall's grid lines from lo to hi, every sp: as a facade grid has them (plugins/arch-curtain-walls
// facade.ts gridPositions), 50 mm apart or more and at most 1,000, or none; counted, not stepped, so that a step
// lost in a coordinate far from the origin still ends.
/** Panels of a plain curtain wall, at most: a grid of more is left out (one panel). */
export const MOST_PANELS = 20000;
// the grid's lines along u and up z, or none either way where they make more than MOST_PANELS panels
function grid(g       , cw         ) {
  const us = gridLines(0, g.L, cw.vSpacing), zs = gridLines(g.z0, g.z1, cw.hSpacing);
  return (us.length + 1) * (zs.length + 1) > MOST_PANELS ? { us: [], zs: [] } : { us, zs };
}
export function gridLines(lo        , hi        , sp        ) {
  const out           = [];
  if (!(sp >= 50) || (hi - lo) / sp > 1000) return out;
  for (let k = 1; k <= 1000; k++) { const x = lo + k * sp; if (!(x < hi - 50)) break; out.push(x); }
  return out;
}

export function curtainParts(g       )         {
  const cw = g.curtain;
  if (!cw) return [];
  const mull = new Part(cw.mullionMat), glass = new Part(cw.panelMat);
  const L = g.L;
  const lines = grid(g, cw);
  const us = [0, ...lines.us, L];
  const zs = [g.z0, ...lines.zs, g.z1];
  const mw = cw.mullionW, md = cw.mullionD;
  for (const u of us) {
    const fr = wallFrame(g, u);
    box(null, [fr.p[0], fr.p[1], (g.z0 + g.z1) / 2], d3(fr.d), d3(fr.n), Z, mw / 2, md / 2, (g.z1 - g.z0) / 2, mull);
  }
  for (let i = 0; i + 1 < us.length; i++) {
    const ua = us[i] + mw / 2, ub = us[i + 1] - mw / 2;
    if (ub - ua < 1) continue;
    // straight panels and transoms on the chord between the two profile bars (curved walls facet)
    const pa = wallFrame(g, ua).p, pb = wallFrame(g, ub).p;
    const len = G.dist(pa, pb);
    if (len < 1) continue;
    const dc = G.norm(G.sub(pb, pa)), nc = G.perp(dc), m = G.mid(pa, pb);
    for (const z of zs) box(null, [m[0], m[1], Math.min(Math.max(z, g.z0 + mw / 2), g.z1 - mw / 2)], d3(dc), d3(nc), Z, len / 2, md / 2 - 2, mw / 2, mull);
    for (let j = 0; j + 1 < zs.length; j++) {
      const za = zs[j] + mw / 2, zb = zs[j + 1] - mw / 2;
      if (zb - za < 1) continue;
      box(null, [m[0], m[1], (za + zb) / 2], d3(dc), d3(nc), Z, len / 2, cw.panelThk / 2, (zb - za) / 2, glass);
    }
  }
  return [mull, glass];
}

export function drawCurtain(g       , id        , push          , ht         , cutZ         ) {
  if (g.facade && facade.plan?.(g, id, push, ht, cutZ ?? (g.z0 + g.z1) / 2)) return; // its own grid, panels and bars (facade.js)
  const cw = g.curtain;
  if (!cw) return;
  const pt2 = (u        , v        ) => { const fr = wallFrame(g, u); return G.add(fr.p, G.mul(fr.n, v)); };
  const N = g.arc ? Math.min(G.MOST_STEPS, Math.max(2, Math.ceil(g.L / 300))) : 1;
  const along = (v        ) => { const pts = []; for (let i = 0; i <= N; i++) pts.push(pt2((g.L * i) / N, v)); return pts; };
  push({ id, cat: 'wall', t: 'poly', pts: [...along(cw.mullionD / 2), ...along(-cw.mullionD * 0.5).reverse()], z: 50, pick: 'area', ht });
  push({ id, cat: 'wall', t: 'pl', pts: along(cw.panelThk / 2), stroke: BLACK, w: 'thin', z: 55, pick: 'none', ht });
  push({ id, cat: 'wall', t: 'pl', pts: along(-cw.panelThk / 2), stroke: BLACK, w: 'thin', z: 55, pick: 'none', ht });
  const us = [0, ...grid(g, cw).us, g.L];
  for (const u of us) {
    const fr = wallFrame(g, u);
    const a = G.sub(fr.p, G.mul(fr.d, cw.mullionW / 2)), b = G.add(fr.p, G.mul(fr.d, cw.mullionW / 2));
    push({ id, cat: 'wall', t: 'poly', pts: G.segRect(a, b, cw.mullionD / 2), fill: '#3a3a3a', stroke: BLACK, w: 'proj', z: 56, pick: 'none', ht });
  }
}
