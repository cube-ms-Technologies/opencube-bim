// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A roof's 3D parts: its top in the material of its first layer and its body in the core's, over
// each face, closed along the roof's edges. Roofs by profile and on a face bring theirs made.
import * as G from '../../src/core/geom.js';
import { Part, addShape, windRings } from '../../src/geometry/solids.js';
import type { PointLike } from '../../src/core/geom.js';
import type { RoofGeo } from './geom.js';

export function roofParts(g: RoofGeo | null | undefined) {
  if (!g) return [];
  if (g.parts) return g.parts; // roofs by profile and on a face are built by regen (./forms.js)
  const top = g.layers[0]?.mat || 'm-default';
  const core = (g.layers.find((l) => l.core) || g.layers[0])?.mat || 'm-default';
  const ptop = new Part(top), pbody = new Part(core);
  const onBoundary = (p: PointLike) => {
    if (G.polyDistance(p, g.outline) < 0.6) return true;
    return g.holes.some((h) => G.polyDistance(p, h) < 0.6);
  };
  for (const f of g.faces) {
    // the build-up is measured square to the slope, as topAt has it (walls connected to the top meet it):
    // straight up, a sloped face is that much thicker
    const vT = g.T * Math.hypot(1, f.k || 0);
    // (the two parts close the roof between them, their faces looking out of it: the top up, the
    // underside down, the edges out, the outline counter-clockwise and its holes clockwise)
    for (const s of f.shapes.map(windRings)) {
      addShape(ptop, s.outer, s.holes, (p) => [p[0], p[1], f.z(p) + vT]);
      addShape(pbody, s.outer, s.holes, (p) => [p[0], p[1], f.z(p)], true);
      for (const ring of [s.outer, ...s.holes]) {
        for (let i = 0; i < ring.length; i++) {
          const p = ring[i], q = ring[(i + 1) % ring.length];
          if (!onBoundary(p) || !onBoundary(q) || !onBoundary(G.mid(p, q))) continue;
          pbody.quad([p[0], p[1], f.z(p)], [q[0], q[1], f.z(q)], [q[0], q[1], f.z(q) + vT], [p[0], p[1], f.z(p) + vT]);
        }
      }
    }
  }
  return [ptop, pbody];
}
