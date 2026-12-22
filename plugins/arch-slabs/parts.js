// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The 3D parts of a floor or a ceiling: one for each layer of its type (one for the whole at Low
// detail); a shaped slab's follow the triangles of its top.
import { tinEdges } from '../../src/geometry/tin.js';
import { Part, prism } from '../../src/geometry/solids.js';
                                                               
                                         

export function slabParts(g                            , detail = 'medium')         {
  if (!g) return [];
  if (g.shape) return shapedSlabParts(g, detail);
  const parts         = [];
  if (detail === 'coarse' || g.layers.length === 1) {
    const core = g.layers.find((l) => l.core) || g.layers[0];
    for (const s of g.shapes) parts.push(prism(core.mat, s.outer, s.holes, g.z0, g.z1));
    return parts;
  }
  let o = 0;
  for (const l of g.layers) {
    const zt = g.z1 - o, zb = zt - l.thk;
    for (const s of g.shapes) parts.push(prism(l.mat, s.outer, s.holes, zb, zt));
    o += l.thk;
  }
  return parts;
}

// A shaped slab: each layer between two surfaces over the top's triangles. Without a Variable layer
// the whole build-up follows the top; with one, the layers above it follow, it thickens or thins,
// and the layers below stay flat.
function shapedSlabParts(g         , detail        ) {
  if (!g.shape) return [];
  const { tin, variable: vi, dzOf } = g.shape;
  const one = detail === 'coarse' || g.layers.length === 1;
  const layers = one ? [{ mat: (g.layers.find((l) => l.core) || g.layers[0]).mat, thk: g.T, variable: vi >= 0 }] : g.layers;
  const parts         = [];
  let o = 0;
  layers.forEach((l, i) => {
    const flatTop = g.z1 - o, flatBot = flatTop - l.thk;
    const isVar = one ? vi >= 0 : i === vi;
    const below = !one && vi >= 0 && i > vi;
    const top = (dz        ) => (below ? flatTop : flatTop + dzOf(dz));
    const bot = (dz        ) => (below || isVar ? flatBot : flatBot + dzOf(dz));
    parts.push(surfacePart(l.mat, tin, top, bot));
    o += l.thk;
  });
  return parts;
}

// A solid between two surfaces over a TIN's triangles: top(z) and bot(z) give the heights from each
// point's z; the sides close it along the TIN's boundary.
function surfacePart(mat        , tin            , top                       , bot                       ) {
  const part = new Part(mat);
  const P = tin.pts;
  const at = (n        , f                       ) => [P[n][0], P[n][1], f(P[n][2])];
  for (const [i, j, k] of tin.tris) {
    part.tri(at(i, top), at(j, top), at(k, top));
    part.tri(at(i, bot), at(k, bot), at(j, bot));
  }
  for (const loop of tinEdges(tin)) {
    for (let a = 0; a + 1 < loop.length; a++) {
      const p = loop[a], q = loop[a + 1];
      if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 1e-6) continue;
      part.quad([p[0], p[1], bot(p[2])], [q[0], q[1], bot(q[2])], [q[0], q[1], top(q[2])], [p[0], p[1], top(p[2])]);
    }
  }
  return part;
}
