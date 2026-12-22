// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The geometry of a roof drawn by its outline: each edge that defines a slope gives a face rising
// from it, the faces meet in hips and valleys, and an outline without slopes is a flat roof.
// bottomAt / topAt give the underside and top at a point (walls connect to them).
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { roofFormGeo } from './forms.js';
import { sig } from '../../src/plugin/geometry.js';
                                                                    
                                                    
                                                                    
                                                                             

/**
 * A face of a roof: the area it covers in plan, the edge of the outline it rises from (by outline), its
 * slope (rise over run), the direction it rises toward in plan, a point at its base, and the height of
 * its underside over a plan point.
 */
                           
                  
                      
            
                 
                
                          
                                                                                                       
               
                 
                
 
/** An edge of a roof's outline: its index, ends, direction, inward normal, and the slope it defines (rise over run, 0 for none). */
                                                                                        
/** A roof's geometry, made by outline (roofGeo), by profile or on faces (./forms.js). */
                          
                    
                                                           
                     
                  
                  
                    
                                                                  
                            
                                                                                      
                                                
                  
                                                                   
                                        
                                     
                                           
                                                        
                
                                                  
                     
                                                                    
                
                                                                     
                     
                  
                                            
                   
                                                                                               
                   
                 
 

export function roofGeo(regen       , r               )                 {
  if (r.form) return roofFormGeo(regen, r); // Roof by Profile, Roof on Face (./forms.js)
  const t = regen.doc.type(r.typeId);
  const layers          = regen.layersOf(t);
  const T = layers.reduce((s, l) => s + l.thk, 0);
  const zb = regen.elev(r.levelId) + (r.baseOffset || 0);
  let pts         = (r.boundary ?? []).map((p      ) => [p[0], p[1]]);
  let slopes                    = (r.slopes || []).slice();
  while (slopes.length < pts.length) slopes.push(null);
  if (G.polyArea(pts) < 0) {
    // Reverse and keep each slope with its edge.
    const n = pts.length;
    const rp         = [], rs                    = [];
    for (let i = 0; i < n; i++) {
      rp.push(pts[(n - i) % n]);
      rs.push(slopes[(n - i - 1 + n) % n]);
    }
    pts = rp; slopes = rs;
  }
  const n = pts.length;
  const edges             = [];
  for (let i = 0; i < n; i += 1) {
    const p = pts[i], q = pts[(i + 1) % n];
    const d = G.norm(G.sub(q, p));
    edges.push({ i, p, q, d, nIn: G.perp(d), k: (slopes[i] ?? 0) > 0.01 ? Math.tan((Math.min(slopes[i] ?? 0, 89) * Math.PI) / 180) : 0 }); // (89 degrees at most: tan 90 is 1.6e16)
  }
  const holes           = (r.holes || []).map(G.cw);
  // what the faces are cut from: the outline and holes as they are, or, where the outline crosses
  // itself or holes cross it, lie outside it or overlap, the area they enclose (src/core/clip.js)
  const footprint = C.outlineShapes(pts, holes).shapes;
  const bb = G.bbox(pts);
  const big = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY) * 4 + 10000;
  const bigRect = G.rectPoly([bb.minX - big, bb.minY - big], [bb.maxX + big, bb.maxY + big]);
  const sloped = edges.filter((e) => e.k > 0);
  const faces             = [];
  if (!sloped.length) {
    faces.push({ shapes: footprint, edge: null, k: 0, nIn: [0, 0], p0: pts[0] }                                   );
  } else {
    const wedge = (e          ) => {
      let poly = G.clipHalfPlane(bigRect, G.mul(e.nIn, -1), -G.dot(e.nIn, e.p)); // inside edge line
      const nbrs                     = [[edges[(e.i - 1 + n) % n], e.p], [edges[(e.i + 1) % n], e.q]];
      for (const [o, v] of nbrs) {
        if (o.k <= 0) continue;
        // half-plane g(x) = h_e(x) - h_o(x) with the sign found just inside edge e next to vertex v
        const gx = G.sub(G.mul(e.nIn, e.k), G.mul(o.nIn, o.k));
        const gc = e.k * G.dot(e.nIn, e.p) - o.k * G.dot(o.nIn, o.p);
        const L = G.dist(e.p, e.q);
        const along = v === e.p ? e.d : G.mul(e.d, -1);
        const probe = G.add(G.add(v, G.mul(along, Math.min(L * 0.25, 50))), G.mul(e.nIn, 0.01));
        const sgn = Math.sign(G.dot(gx, probe) - gc) || -1;
        // keep sgn * (gx·x - gc) >= 0  ->  (-sgn*gx)·x <= -sgn*gc
        poly = G.clipHalfPlane(poly, G.mul(gx, -sgn), -sgn * gc);
        if (poly.length < 3) break;
      }
      return poly;
    };
    const wedges = new Map(sloped.map((e) => [e.i, wedge(e)]         ));
    for (const e of sloped) {
      const W = wedges.get(e.i);
      if (!W || W.length < 3) continue;
      let shapes = C.intersection(footprint, [W]);
      const cutters           = [];
      for (const o of sloped) {
        if (o === e) continue;
        const Wo = wedges.get(o.i);
        if (!Wo || Wo.length < 3) continue;
        // region where o is valid and lower: h_o(x) < h_e(x)
        const gx = G.sub(G.mul(o.nIn, o.k), G.mul(e.nIn, e.k));
        const gc = o.k * G.dot(o.nIn, o.p) - e.k * G.dot(e.nIn, e.p);
        const R = G.clipHalfPlane(Wo, gx, gc - 1e-6);
        if (R.length >= 3) cutters.push(R);
      }
      if (cutters.length && shapes.length) shapes = C.difference(shapes, cutters);
      shapes = shapes.filter((s) => C.shapeArea(s) > 100);
      if (shapes.length) faces.push({ shapes, edge: e.i, k: e.k, nIn: e.nIn, p0: e.p }                                   );
    }
  }
  const zOf = (f          , p           ) => zb + (f.k ? f.k * G.dot(G.sub(p, f.p0), f.nIn) : 0);
  for (const f of faces) f.z = (p) => zOf(f, p);
  let zMax = zb + T;
  for (const f of faces) for (const s of f.shapes) for (const p of s.outer) zMax = Math.max(zMax, f.z(p) + T * Math.hypot(1, f.k)); // (square to the slope: topAt)
  const bottomAt = (p           ) => {
    for (const f of faces) for (const s of f.shapes) if (G.pointInShape(p, s)) return f.z(p);
    // nearest face edge when on a boundary
    let best                = null, bd = 5;
    for (const f of faces) for (const s of f.shapes) {
      const dd = G.polyDistance(p, s.outer);
      if (dd < bd) { bd = dd; best = f.z(p); }
    }
    return best;
  };
  // the top surface: the underside plus the build-up measured square to the slope
  const topAt = (p           ) => {
    for (const f of faces) for (const s of f.shapes) if (G.pointInShape(p, s)) return f.z(p) + T * Math.hypot(1, f.k);
    const b = bottomAt(p);
    return b == null ? null : b + T;
  };
  const g          = { faces, footprint, outline: pts, holes, edges, zb, z0: zb, z1: zMax, T, layers, bottomAt, topAt, slopes };
  g.bbox = bb;
  g.area = footprint.reduce((s, sh) => s + C.shapeArea(sh), 0);
  g.sig = sig([pts, slopes, holes, zb, T, layers.map((l) => l.mat)]);
  return g;
}
