// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The geometry of MEP runs and components. The network (nodes, fittings, systems, flows) is shared by
// all MEP elements: regen.shared('mep') (network.js builds it).
import * as G from '../../src/core/geom.js';
import { sig } from '../../src/plugin/geometry.js';
import { v3, straightStations, isVertical } from '../../src/geometry/sweep3d.js';
import { libraryFamily, libraryConns } from '../../src/model/library.js';
import { turnedOver } from '../../src/geometry/solids.js';
                                                                                                           
                                                         
                                                                                                           
                                                 
                                                  
                                                                   
import { hasPoint } from '../../src/plugin/model.js';

/** A connector of a component, in space: where it is, the way it points, the domain it joins, its system classification, its size and its name. */
                                                                                                          

/** A run's geometry: its centre line and section, the straight piece between its fittings (P0 to P1), the fittings it owns, its system and flow. */
                         
              
          
          
           
           
            
           
               
                      
            
            
                         
              
                    
                       
                  
                                
                
              
                           
                 
                      
             
             
            
               
                                                                        
                                                
 

/** A line of a library fixture's plan symbol, in its own frame: a line, a polyline, a circle or a text. */
                          
                                                           
                                                          
                                                   
                                                                  
                                  
/** A fixture from a library (libraryFamily), in its own frame: its extent, its 3D parts and its plan symbol. */
                                                                                     

/** A component's geometry: a box at p turned by rot, its bottom z0 and top z1, its connectors in space; or a library fixture's family. */
                          
              
          
              
             
             
            
            
            
                
              
                
                 
                     
                               
               
                                                                                                                           
                         
                 
                                                      
                  
                                                                                                                         
                     
            
              
 

// A run: its straight piece (cut back to the fittings at its ends) plus the fittings it owns.
export function mepRunGeo(regen       , el               )                {
  const net             = regen.shared('mep');
  const R = net.runs.get(el.id);
  if (!R) return null;
  const tr = net.trims.get(el.id) ?? {};
  const P0 = v3.add(R.A, v3.mul(R.dir, tr.a)), P1 = v3.sub(R.B, v3.mul(R.dir, tr.b));
  const run = straightStations(P0, P1, R.f, R.ring);
  const fittings = net.fittings.get(el.id) || [];
  const sys = net.sysOf.get(el.id)                         ;
  let z0 = Infinity, z1 = -Infinity, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const st of [run, ...fittings.flatMap((f) => f.pieces)]) {
    for (const s of st) {
      const ez = (Math.abs(s.f.u[2]) * R.w + Math.abs(s.f.v[2]) * R.h) / 2;
      const ex = (Math.abs(s.f.u[0]) * R.w + Math.abs(s.f.v[0]) * R.h) / 2, ey = (Math.abs(s.f.u[1]) * R.w + Math.abs(s.f.v[1]) * R.h) / 2;
      z0 = Math.min(z0, s.p[2] - ez); z1 = Math.max(z1, s.p[2] + ez);
      minX = Math.min(minX, s.p[0] - ex); maxX = Math.max(maxX, s.p[0] + ex); minY = Math.min(minY, s.p[1] - ey); maxY = Math.max(maxY, s.p[1] + ey);
    }
  }
  const g         = {
    cat: el.cat, A: R.A, B: R.B, P0, P1, dir: R.dir, f: R.f, ring: R.ring, shape: R.shape, w: R.w, h: R.h, nominal: R.nominal, len: R.len,
    vertical: isVertical(R.dir), sysId: R.sysId, sysName: sys?.name || '', system: sys, color: R.color, mat: R.mat,
    flow: net.runFlow.get(el.id), run, fittings, z0, z1, bbox: { minX, minY, maxX, maxY },
  };
  g.sig = sig([P0, P1, R.w, R.h, R.shape, R.mat, R.f.u, fittings.map((f) => [f.kind, f.pieces.map((p) => p.map((s) => s.p))])]);
  return g;
}

// A component (terminal, equipment, fixture, sprinkler, light, device): a box placed at p,
// rotated by rot (turned over left to right first where it is mirrored), its bottom `offset` above the
// level, with connectors in world space.
export function mepCompGeo(regen       , el               )          {
  if (!hasPoint(el)) throw new Error(`${el.cat} ${el.id} has no point`); // (from a damaged file: it is not built)
  const at = el.p;
  const t                      = regen.doc.type(el.typeId) || {};
  const z0 = regen.elev(el.levelId) + (el.offset ?? t.offset ?? 0);
  const rot = el.rot || 0, c = Math.cos(rot), s = Math.sin(rot), fx = el.mirrored ? -1 : 1;
  const W = t.w || 600, D = t.d || 600, H = t.h || 100;
  const toW = (q                   )       => [at[0] + fx * q[0] * c - q[1] * s, at[1] + fx * q[0] * s + q[1] * c, z0 + (q[2] || 0)];
  const rect = [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W * 0.5, D / 2]].map((q)       => { const w = toW(q); return [w[0], w[1]]; });
  // interior library fixtures (t.lib, from the interior library): body, plan symbol and connectors from the library
  const own = t.lib ? libraryFamily(t           )                         : null;
  const lib = own && el.mirrored ? turnedOver(own) : own;
  const conns = (lib ? libraryConns(t           ) : t.conns || []).map((cn                                  )            => ({
    p: toW(cn.at), dir: [fx * cn.dir[0] * c - cn.dir[1] * s, fx * cn.dir[0] * s + cn.dir[1] * c, cn.dir[2]], domain: cn.domain, cls: cn.cls, size: cn.size, name: cn.name,
  }));
  const top = lib ? lib.bbox.maxZ : H + (t.neckH || 0);
  const g = { cat: el.cat, p: at, rot, z0, z1: z0 + top, w: W, d: D, h: H, shape: t.shape || 'box', mat: t.mat || 'm-equip', neck: t.neck, neckH: t.neckH, conns, rect }                               ; // (its bbox and sig are added below)
  if (lib) Object.assign(g, { family: lib, zBase: z0, z0: z0 + lib.bbox.minZ });
  if (t.standH) g.standH = t.standH; // equipment on a stand (overhead tank): legs below its base
  if (el.mirrored) g.mirrored = true;
  g.bbox = G.bbox(rect);
  g.sig = sig([rect, z0, W, D, H, t.shape, t.mat, t.neck, t.neckH, t.lib && [t.lib, t.mirror], t.standH, !!el.mirrored]);
  return g;
}
