// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Roofs to IFC: an IfcRoof of its kind (flat, shed, gable, hip, or what a roof by profile or on
// faces says), with its body as an IfcSlab of the roof.
import { partsFor } from '../../src/plugin/geometry.js';
import { E, bool, ident } from '../../src/plugin/io.js';
                                                                                              
                                         

/** An entity of the IFC file being written: its number in the file (what S.add returns). */
                             
/** A storey as the IFC export keeps it: its entity, its placement, its height and the products it contains. */
                                                                         
/**
 * What the IFC pass of roofs uses of the export (plugins/io-ifc-export/ifc.js): the project, the file
 * writer S and the helpers the passes share; it holds more, which it does not use.
 */
                     
           
               
                            
                                                    
                            
                                  
          
                    
                                                   
                              
                                                                          
                        
                          
                                                         
                                                              
                                                                    
                                                                             
                                                                                                                
                                                           
                                      
                        
                           
                                                               
                            
 

export function ifcRoofs(ifc           ) {
  const { doc, regen, S, gid, pgid, identityAxis, oh, storeyOf, placeIn, matEnt, layerSet, associate, typeOf, pset, qto, identity, pds, tessBody, typeName,
    m2, productOf, count, elements } = ifc;
  for (const el of elements) {
    if (el.cat !== 'roof') continue;
    const g                 = regen.get(el.id);
    if (!g) continue;
    const st = storeyOf(el.levelId);
    const t                      = doc.type(el.typeId) || {};
    const pl = placeIn(st);
    const sloped = (g.slopes || []).filter((s) => s != null && s > 0.01).length;
    const kind = g.ifcKind || (!sloped ? 'FLAT_ROOF' : sloped === 1 ? 'SHED_ROOF' : sloped === g.outline.length ? 'HIP_ROOF' : 'GABLE_ROOF'); // roofs by profile and on faces say theirs
    const name = typeName(el);
    const roof = S.add('IFCROOF', pgid(el), oh, name, null, name, pl, null, el.mark || null, E(kind));
    count('IfcRoof');
    const spl = S.add('IFCLOCALPLACEMENT', pl, identityAxis);
    const body = tessBody(partsFor(el, g, 'medium'), st);
    const slab = S.add('IFCSLAB', gid(`${el.id}|roofslab`), oh, `${name}:Slab`, null, name, spl, body ? pds([body]) : null, null, E('ROOF'));
    count('IfcSlab');
    S.add('IFCRELAGGREGATES', gid(`${el.id}|roofagg`), oh, null, null, roof, [slab]);
    typeOf(el.typeId, 'roof', slab);
    // the body has its type's layers (the set itself, not its usage: its faces may slope), else its one material
    const core = (g.layers.find((l) => l.core) || g.layers[0])?.mat;
    if (t.layers?.length) associate(`type-lset|${el.typeId}`, () => layerSet(t              , t.family), slab);
    else if (core) associate(`mat|${core}`, () => matEnt(core), slab);
    productOf.set(el.id, { ent: roof, pl, st });
    st.contained.push(roof);
    pset(roof, 'Pset_RoofCommon', { Reference: ident(t.name), IsExternal: bool(true) });
    identity(roof, el, 'Roofs');
    qto(slab, el.id, 'Qto_SlabBaseQuantities', [['L', 'Width', g.T], ['A', 'GrossArea', m2(g.area ?? 0)]]);
  }
}
