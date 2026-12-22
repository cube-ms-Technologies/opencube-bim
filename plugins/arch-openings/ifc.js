// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Doors and windows to IFC: IfcDoor and IfcWindow placed in their wall's storey, filling the
// opening the walls' pass cut for them, so this pass runs after the walls'.
import * as G from '../../src/core/geom.js';
import { partsFor } from '../../src/plugin/geometry.js';
import { E, bool, ident } from '../../src/plugin/io.js';
                                                        
                                                                                              
                                            

/** An entity of the IFC file being written: its number in the file (what S.add returns). */
                             
/** A storey as the IFC export keeps it: its entity, its placement, its height and the products it contains. */
                                                                         
/**
 * What the IFC pass of doors and windows uses of the export (plugins/io-ifc-export/ifc.js): the project,
 * the file writer S and the helpers the passes share; it holds more, which it does not use.
 */
                     
           
               
                            
                                                    
                            
                                  
          
                                                   
                              
                                                                    
                                                                         
                                                                          
                                                                                                           
                                      
                        
                          
                                                              
                                                                                                            
                                                                             
                                                                                                                
                                                           
                                      
                        
                           
                                                               
                                                                             
                                  
                                             
                         
                            
 

export function ifcHosted(ifc           ) {
  const { doc, regen, S, gid, pgid, oh, storeyOf, placeIn, matEnt, associate, typeOf, pset, qto, identity, pds, storeyXf, tessBody, sweptBody, boxSolid,
    typeName, m2, hostedOpening, fillsDone, productOf, count, elements } = ifc;
  const DOOR_OP                             = { double: 'DOUBLE_DOOR_SINGLE_SWING', sliding: 'DOUBLE_DOOR_SLIDING', opening: 'NOTDEFINED' };
  for (const el of elements) {
    if (el.cat !== 'door' && el.cat !== 'window') continue;
    const g                    = regen.get(el.id);
    const host = doc.el(el.hostId          );
    if (!g || !host) continue;
    const st = storeyOf(host.baseLevel);
    const t                      = g.type || {};
    const pl = placeIn(st);
    let body = tessBody(partsFor(el, g, 'medium'), st);
    if (!body) {
      // Cased openings have no leaf: model the casing so the element still has a body.
      const xf = storeyXf(st);
      const hw = g.w / 2, th = g.T + 20;
      const items        = [];
      for (const s of [-1, 1]) {
        const c = G.add(g.c, G.mul(g.d, s * (hw - 10)));
        const q = xf(c[0], c[1], g.z0);
        items.push(boxSolid([q[0], q[1]], g.d, 20, th, q[2], g.h, t.frameMat || 'm-wood'));
      }
      const q = xf(g.c[0], g.c[1], g.z1 - 20);
      items.push(boxSolid([q[0], q[1]], g.d, g.w, th, q[2], 20, t.frameMat || 'm-wood'));
      body = sweptBody(items);
    }
    const name = typeName(el);
    let ent     ;
    if (el.cat === 'door') {
      const op = g.kind === 'single' ? (g.hand > 0 ? 'SINGLE_SWING_LEFT' : 'SINGLE_SWING_RIGHT') : (DOOR_OP[g.kind] || 'NOTDEFINED');
      ent = S.add('IFCDOOR', pgid(el), oh, name, null, name, pl, body ? pds([body]) : null, el.mark || null, g.h, g.w, E('DOOR'), E(op), null);
      count('IfcDoor');
      typeOf(el.typeId, 'door', ent, { op });
    } else {
      const part = g.kind === 'casement' || g.kind === 'sliding' ? 'DOUBLE_PANEL_VERTICAL' : 'SINGLE_PANEL';
      ent = S.add('IFCWINDOW', pgid(el), oh, name, null, name, pl, body ? pds([body]) : null, el.mark || null, g.h, g.w, E('WINDOW'), E(part), null);
      count('IfcWindow');
      typeOf(el.typeId, 'window', ent, { part });
    }
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    const op = hostedOpening.get(el.id);
    if (op && !fillsDone.has(el.id)) { S.add('IFCRELFILLSELEMENT', gid(`${el.id}|fills`), oh, null, null, op, ent); fillsDone.add(el.id); }
    const fm = t.frameMat;
      if (fm) associate(`mat|${fm}`, () => matEnt(fm), ent);
    const hostType = doc.type(host.typeId);
    const ext = (hostType?.function || 'Exterior') === 'Exterior'; // (a wall type with no function is Exterior, as Properties shows it)
    pset(ent, el.cat === 'door' ? 'Pset_DoorCommon' : 'Pset_WindowCommon', { Reference: ident(t.name || ''), IsExternal: bool(ext) });
    identity(ent, el, el.cat === 'door' ? 'Doors' : 'Windows');
    qto(ent, el.id, el.cat === 'door' ? 'Qto_DoorBaseQuantities' : 'Qto_WindowBaseQuantities', [['L', 'Width', g.w], ['L', 'Height', g.h], ['A', 'Area', m2(g.w * g.h)]]);
  }
}
