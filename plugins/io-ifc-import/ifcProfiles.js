// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The profiles of an IFC file's extrusions, read as the app's sections: a rectangle (or a hollow one), a
// circle, an I, or any other outline with its holes.
import * as G from '../../src/core/geom.js';
import { fx, IDENT } from '../../src/plugin/io.js';
                                                         
                                                                 
                                               

// Profile -> { kind, outer (local 2D, mm), holes, dims }
export function profile(imp          , p                  )                 {
  const W = imp.W;
  if (!p) return null;
  const pos = imp.axis(p.Position);
  const tr = (q      ) => { const r = fx.apply(pos, [q[0], q[1], 0]); return [r[0], r[1]]; };
  const mm = imp.mm;
  if (imp.is(p, W.IFCRECTANGLEPROFILEDEF) || imp.is(p, W.IFCRECTANGLEHOLLOWPROFILEDEF)) {
    const x = (imp.N(p.XDim) ?? 0) * mm, y = (imp.N(p.YDim) ?? 0) * mm;
    const outer = [[-x / 2, -y / 2], [x / 2, -y / 2], [x / 2, y / 2], [-x * 0.5, y / 2]].map(tr);
    const hollow = imp.is(p, W.IFCRECTANGLEHOLLOWPROFILEDEF);
    return { kind: hollow ? 'hss' : 'rect', outer, holes: [], x, y, t: hollow ? (imp.N(p.WallThickness) ?? 0) * mm : 0, pos };
  }
  if (imp.is(p, W.IFCCIRCLEPROFILEDEF) || imp.is(p, W.IFCCIRCLEHOLLOWPROFILEDEF)) {
    const r = (imp.N(p.Radius) ?? 0) * mm;
    const outer         = [];
    for (let i = 0; i < 32; i++) outer.push(tr([Math.cos((i / 32) * Math.PI * 2) * r, Math.sin((i / 32) * Math.PI * 2) * r]));
    return { kind: 'round', outer, holes: [], d: 2 * r, pos };
  }
  if (imp.is(p, W.IFCISHAPEPROFILEDEF)) {
    const bf = (imp.N(p.OverallWidth) ?? 0) * mm, d = (imp.N(p.OverallDepth) ?? 0) * mm;
    const tw = (imp.N(p.WebThickness) ?? 0) * mm, tf = (imp.N(p.FlangeThickness) ?? 0) * mm;
    const x = bf / 2, y = d / 2, w = tw / 2;
    const outer = [[-x, -y], [x, -y], [x, -y + tf], [w, -y + tf], [w, y - tf], [x, y - tf], [x, y], [-x, y], [-x, y - tf], [-w, y - tf], [-w, -y + tf], [-x, -y + tf]].map(tr);
    return { kind: 'I', outer, holes: [], bf, d, tw, tf, x: bf, y: d, pos };
  }
  if (imp.is(p, W.IFCARBITRARYCLOSEDPROFILEDEF) || imp.is(p, W.IFCARBITRARYPROFILEDEFWITHVOIDS)) {
    const ring = (c         ) => {
      const pts = imp.curvePoints(imp.LR(c));
      if (!pts || pts.length < 3) return null;
      const r = pts.map((q) => [q[0], q[1]]);
      if (G.eq(r[0], r[r.length - 1], 0.01)) r.pop();
      return G.cleanPoly(r, 0.01);
    };
    const outer = ring(p.OuterCurve);
    if (!outer || outer.length < 3) return null;
    const holes = imp.is(p, W.IFCARBITRARYPROFILEDEFWITHVOIDS) ? imp.list(p.InnerCurves).map(ring).filter((h) => h && h.length >= 3)             : [];
    return { kind: 'poly', outer, holes, pos: IDENT };
  }
  return null;
}
