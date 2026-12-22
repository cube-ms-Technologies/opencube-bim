// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Stairs in IFC: an IfcStair of its IfcStairType, aggregating an IfcStairFlight per run (with its walking
// line, from its first riser to its last tread, as its Axis) and an IfcSlab LANDING per landing; what its
// type says that IFC has no attribute for is in openCUBE_Stair (./ifcRead.js reads it all back).
import * as G from '../../src/core/geom.js';
import { E, I, T, ident, label, psetName } from '../../src/plugin/io.js';
import { stairParts } from './geom.js';
                                                                                              
                                                        
                                                                   
                                          

/** An entity of the IFC file being written. */
                                   
/** A storey of the IFC file: its entity, its placement, its elevation and what it contains. */
                                                                                                                
/** The IFC export (plugins/io-ifc-export, the `ifc` of ifc.export.register's run), as far as this pass uses it. */
                     
           
               
                            
                                                          
                
                          
                            
                                  
                                                   
                                    
                                                                         
                                                                                                
                                                           
                                                                        
                                    
                     
                                                  
                                                                                    
                                                                          
                                      
                                
                                                                          
                                                                           
                                                                 
                           
                                                                           
                                              
                            
 

export function ifcStairs(ifc           ) {
  const { doc, regen, S, gid, pgid, pt3, identityAxis, oh, ctxAxis, storeyOf, placeIn, matEnt, associate, typeOf, pset, identity, shapeRep, pds, profileOf,
    extrudeZ, tessBody, sweptBody, typeName, productOf, count, elements } = ifc;
  for (const el of elements) {
    if (el.cat !== 'stair') continue;
    const g                  = regen.get(el.id);
    if (!g?.runs.length) continue;
    const st = storeyOf(el.baseLevel);
    const t                      = doc.type(el.typeId) || {};
    const pl = placeIn(st);
    let kind = 'NOTDEFINED';
    if (g.runs.length === 1) kind = 'STRAIGHT_RUN_STAIR';
    else if (g.runs.length === 2) {
      const dd = G.dot(g.runs[0].d, g.runs[1].d);
      kind = dd < -0.9 ? 'HALF_TURN_STAIR' : dd > 0.9 ? 'TWO_STRAIGHT_RUN_STAIR' : Math.abs(dd) < 0.1 ? 'QUARTER_TURN_STAIR' : 'NOTDEFINED';
    }
    const name = typeName(el);
    const stair = S.add('IFCSTAIR', pgid(el), oh, name, null, name, pl, null, el.mark || null, E(kind));
    count('IfcStair');
    const parts              = [];
    let prev                = null;
    g.runs.forEach((r, i) => {
      const upto = stairParts({ ...g, runs: g.runs.slice(0, i + 1), landings: [] });
      const runParts             = [];
      const body = upto[0];
      const prevBody = prev ? prev[0] : null;
      if (body) runParts.push({ mat: body.mat, pos: body.pos.slice(prevBody ? prevBody.pos.length : 0) });
      runParts.push(...upto.slice(1 + (prev ? prev.length - 1 : 0)));
      prev = upto;
      const fpl = S.add('IFCLOCALPLACEMENT', pl, identityAxis);
      const rep = tessBody(runParts, st);
      // its walking line, from its first riser (at the foot of the flight) to its last tread; a flight of one
      // riser has no tread, and its line goes over the step it climbs (to where it lands), for its direction
      const [end, rise] = r.n > 1 ? [r.b, r.n - 1] : [G.add(r.a, G.mul(r.d, g.tread)), 1];
      const walk = G.dist(r.a, end) > 0 ? shapeRep(ctxAxis, 'Axis', 'Curve3D', [S.add('IFCPOLYLINE', [pt3(r.a[0], r.a[1], r.zs - st.elev), pt3(end[0], end[1], r.zs + rise * g.R - st.elev)])]) : null;
      const reps = [walk, rep].filter((x)                 => !!x);
      const flight = S.add('IFCSTAIRFLIGHT', gid(`${el.id}|run${i}`), oh, `${name}:Run ${i + 1}`, null, null, fpl, reps.length ? pds(reps) : null, null, I(r.n), I(Math.max(r.n - 1, 0)), g.R, g.tread, E('STRAIGHT'));
      count('IfcStairFlight');
      parts.push(flight);
    });
    g.landings.forEach((l, i) => {
      const lpl = S.add('IFCLOCALPLACEMENT', pl, identityAxis);
      const body = sweptBody([extrudeZ(profileOf(l.poly), l.z - g.landingThk - st.elev, g.landingThk, g.mat)]);
      const slab = S.add('IFCSLAB', gid(`${el.id}|landing${i}`), oh, `${name}:Landing ${i + 1}`, null, null, lpl, body ? pds([body]) : null, null, E('LANDING'));
      count('IfcSlab');
      parts.push(slab);
    });
    S.add('IFCRELAGGREGATES', gid(`${el.id}|stairagg`), oh, null, null, stair, parts);
    typeOf(el.typeId, 'stair', stair);
    associate(`mat|${g.mat}`, () => { return matEnt(g.mat); }, stair);
    productOf.set(el.id, { ent: stair, pl, st });
    st.contained.push(stair);
    const len = (v        ) => (v > 0 ? T('IFCPOSITIVELENGTHMEASURE', v) : undefined);
    pset(stair, 'Pset_StairCommon', {
      Reference: ident(t.name), NumberOfRiser: T('IFCCOUNTMEASURE', g.actualRisers), NumberOfTreads: T('IFCCOUNTMEASURE', Math.max(0, g.actualRisers - g.runs.length)),
      RiserHeight: T('IFCPOSITIVELENGTHMEASURE', g.R), TreadLength: T('IFCPOSITIVELENGTHMEASURE', g.tread), NosingLength: len(g.nosing), WaistThickness: len(g.waist),
    });
    pset(stair, psetName('Stair'), {
      RunWidth: len(g.width), MaximumRiserHeight: len(g.maxRiser), MinimumRunWidth: len(t.width ?? g.width), LandingThickness: len(g.landingThk),
      TreadMaterial: g.treadMat ? label(doc.mat(g.treadMat)?.name || '') : undefined,
    });
    identity(stair, el, 'Stairs');
  }
}
