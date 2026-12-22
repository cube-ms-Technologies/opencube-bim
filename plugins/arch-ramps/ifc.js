// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Ramps in IFC.
import * as G from '../../src/core/geom.js';
import { E, T, bool, ident } from '../../src/plugin/io.js';
import { rampRunPart } from './geom.js';
                                                        
                                                         
                                                                                              
                                         

/** An entity of the IFC file being written: its number in the file (what S.add returns). */
                             
/** A storey as the IFC export keeps it: its entity, its placement, its height and the products it contains. */
                                                                         
/**
 * What the IFC pass of ramps uses of the export (plugins/io-ifc-export/ifc.js): the project, the file
 * writer S and the helpers the passes share; it holds more, which it does not use.
 */
                     
           
               
                            
                                                    
                            
                                  
          
                    
                                                   
                              
                                                                                         
                                                                                   
                                               
                                                     
                        
                          
                                                              
                                                                    
                                                                             
                                                                                                                
                                                           
                                      
                        
                        
                           
                                                               
                            
 

export function ifcRamps(ifc           ) {
  const { doc, regen, S, gid, pgid, identityAxis, oh, storeyOf, placeIn, matEnt, associate, typeOf, pset, qto, identity, pds, profileOf, extrudeZ,
    tessBody, sweptBody, typeName, m2, productOf, count, elements, m3 } = ifc;
  // IfcRamp aggregating an IfcRampFlight per run (its sloped solid, tessellated) and an IfcSlab
  // LANDING per landing; railings on the ramp go out with the other railings (plugins/arch-railings).
  for (const el of elements) {
    if (el.cat !== 'ramp') continue;
    const g                 = regen.get(el.id);
    if (!g?.runs.length) continue;
    const st = storeyOf(el.baseLevel);
    const t                      = doc.type(el.typeId) || {};
    const pl = placeIn(st);
    const turns = g.runs.slice(1).map((r, i) => G.dot(g.runs[i].d, r.d));
    let kind = 'NOTDEFINED';
    if (turns.length === 0) kind = 'STRAIGHT_RUN_RAMP';
    else if (turns.length === 1) kind = turns[0] < -0.9 ? 'HALF_TURN_RAMP' : turns[0] > 0.9 ? 'TWO_STRAIGHT_RUN_RAMP' : Math.abs(turns[0]) < 0.1 ? 'QUARTER_TURN_RAMP' : 'NOTDEFINED';
    else if (turns.length === 2 && turns.every((d) => Math.abs(d) < 0.1)) kind = 'TWO_QUARTER_TURN_RAMP';
    const name = typeName(el);
    const ramp = S.add('IFCRAMP', pgid(el), oh, name, null, name, pl, null, el.mark || null, E(kind));
    count('IfcRamp');
    const parts        = [];
    const slope = T('IFCPLANEANGLEMEASURE', Math.atan(g.slope));
    g.runs.forEach((r, i) => {
      const part = rampRunPart(g, i);
      const fpl = S.add('IFCLOCALPLACEMENT', pl, identityAxis);
      const rep = part ? tessBody([part], st) : null;
      const flight = S.add('IFCRAMPFLIGHT', gid(`${el.id}|run${i}`), oh, `${name}:Run ${i + 1}`, null, null, fpl, rep ? pds([rep]) : null, null, E('STRAIGHT'));
      count('IfcRampFlight');
      pset(flight, 'Pset_RampFlightCommon', { ClearWidth: T('IFCPOSITIVELENGTHMEASURE', g.width), Slope: slope });
      qto(flight, `${el.id}|run${i}`, 'Qto_RampFlightBaseQuantities', [['L', 'Length', r.len], ['L', 'Width', g.width], ['A', 'GrossArea', m2(r.len * g.width)], ['V', 'NetVolume', m3(Math.abs(G.polyArea(r.prof ?? [])) * g.width)]]);
      parts.push(flight);
    });
    g.landings.forEach((l, i) => {
      const lpl = S.add('IFCLOCALPLACEMENT', pl, identityAxis);
      const zb = l.zb ?? l.z;
      const body = sweptBody([extrudeZ(profileOf(l.poly), zb - st.elev, l.z - zb, g.mat)]);
      const slab = S.add('IFCSLAB', gid(`${el.id}|landing${i}`), oh, `${name}:Landing ${i + 1}`, null, null, lpl, body ? pds([body]) : null, null, E('LANDING'));
      count('IfcSlab');
      parts.push(slab);
    });
    S.add('IFCRELAGGREGATES', gid(`${el.id}|rampagg`), oh, null, null, ramp, parts);
    associate(`mat|${g.mat}`, () => matEnt(g.mat), ramp);
    typeOf(el.typeId, 'ramp', ramp);
    productOf.set(el.id, { ent: ramp, pl, st });
    st.contained.push(ramp);
    pset(ramp, 'Pset_RampCommon', { Reference: ident(t.name), RequiredSlope: T('IFCPLANEANGLEMEASURE', Math.atan(1 / g.x)), IsExternal: bool(t.function === 'Exterior') });
    identity(ramp, el, 'Ramps');
  }
}
