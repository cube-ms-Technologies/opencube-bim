// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC spaces read in as rooms: a point inside the space's outline on its storey, its name and
// number. `imp` is the importer (plugins/io-ifc-import).
import * as G from '../../src/core/geom.js';
import { round2 } from '../../src/plugin/io.js';
import type { Importer } from '../io-ifc-import/ifcImport.js';

export function readSpace(imp: Importer, id: number) {
  const p = imp.L(id);
  if (!p) return false;
  const F = imp.placement(p.ObjectPlacement);
  let poly: number[][] | null = null, z0: number | null = null;
  for (const { item, frame } of imp.bodyItems(p, F)) {
    const ex = imp.extrusion(item, frame);
    if (!ex) continue;
    const pts = ex.prof.outer.map((q) => ex.toW(q));
    poly = pts.map((q) => [q[0], q[1]]);
    z0 = Math.min(pts[0][2], pts[0][2] + ex.dirW[2] * ex.depth);
    break;
  }
  if (!poly) {
    const mesh = imp.meshOf(id);
    if (!mesh) return false;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity; z0 = Infinity;
    for (let i = 0; i < mesh.pos.length; i += 3) { minX = Math.min(minX, mesh.pos[i]); maxX = Math.max(maxX, mesh.pos[i]); minY = Math.min(minY, mesh.pos[i + 1]); maxY = Math.max(maxY, mesh.pos[i + 1]); z0 = Math.min(z0, mesh.pos[i + 2]); }
    poly = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]];
  }
  const pnt = interiorPoint(poly);
  const levelId = imp.levelFor(id, z0);
  const name = imp.S(p.LongName) || imp.S(p.Name) || 'Room';
  const number = imp.S(p.LongName) ? imp.S(p.Name) : '';
  // a space that is part of a room (the app writes services spaces so) comes back as a space
  const cat = imp.S(p.CompositionType) === 'PARTIAL' ? 'space' : 'room';
  imp.doc.addEl({ cat, levelId, p: round2(pnt), name: name === 'Room' && cat === 'space' ? 'Space' : name, number, ifcGuid: imp.S(p.GlobalId) });
  imp.bump(cat);
  return true;
}

function interiorPoint(poly: number[][]) {
  const c = G.polyCentroid(poly);
  if (G.pointInPoly(c, poly)) return c;
  const bb = G.bbox(poly);
  for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const y = bb.minY + (bb.maxY - bb.minY) * f;
    const xs: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    xs.sort((p, q) => p - q);
    let best: number[] | null = null;
    for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1] - xs[i] > best[1] - best[0]) best = [xs[i], xs[i + 1]];
    if (best) return [(best[0] + best[1]) / 2, y];
  }
  return c;
}
