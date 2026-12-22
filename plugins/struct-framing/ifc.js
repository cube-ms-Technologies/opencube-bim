// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Columns, pillars and beams in IFC: IfcColumn, IfcBeam, and IfcMember for braces.
import { partsFor } from '../../src/plugin/geometry.js';
import { E, T, bool, label, ident, psetName } from '../../src/plugin/io.js';
                                                        
                                                                                              
                                                    

/** An entity of the IFC file being written: its number in the file (what S.add returns). */
                                    
/** A storey as the IFC export keeps it: its entity, its placement, its height and the products it contains. */
                                                                                
/** An element's product as the IFC export wrote it: its entity, its placement and its storey. */
                                                                 
/**
 * What this plugin's IFC passes use of the export (plugins/io-ifc-export/ifc.js): the project, the file
 * writer S and the helpers the passes share; it holds more, which they do not use.
 */
                            
           
               
                            
                                                    
                            
                                  
          
                                 
                                            
                                             
                                                 
             
               
               
                                                   
                              
                                         
                          
                                                              
                                                                                                            
                                                                             
                                                                                                                
                                                           
                                                                
                                                                                                                   
                                                                                         
                        
                                                                   
                                                              
                                      
                        
                        
                           
                                     
                            
 

export function ifcFraming(ifc           ) {
  const { doc, regen, S, pgid, pt3, pt2, dir3, zAxis, axis3, oh, ctxBody, ctxAxis, storeyOf, placeIn, matEnt, styled, associate, typeOf, pset, qto,
    identity, shapeRep, pds, profileOf, tessBody, polyArea, typeName, m2, productOf, count, elements, m3 } = ifc;
  const sectionProfile = (t                     , cx        , cy        , beam = false) => {
    // a beam's angle hangs from its heel at the top: the IFC L (heel bottom-left) turned -90°
    const pos = S.add('IFCAXIS2PLACEMENT2D', pt2(cx, cy), beam && t?.shape === 'L' ? S.add('IFCDIRECTION', [0, -1]) : null);
    switch (t?.shape) {
      case 'C': return S.add('IFCUSHAPEPROFILEDEF', E('AREA'), t.name, pos, t.d, t.bf, t.tw, t.tf, null, null, null);
      case 'L': return beam ? S.add('IFCLSHAPEPROFILEDEF', E('AREA'), t.name, pos, t.bf, t.d, t.t, null, null, null) : S.add('IFCLSHAPEPROFILEDEF', E('AREA'), t.name, pos, t.d, t.bf, t.t, null, null, null);
      case 'round': return S.add('IFCCIRCLEPROFILEDEF', E('AREA'), t.name, pos, (t.d || 300) / 2);
      case 'I': return S.add('IFCISHAPEPROFILEDEF', E('AREA'), t.name, pos, t.bf, t.d, t.tw, t.tf, null, null, null);
      case 'hss': return S.add('IFCRECTANGLEHOLLOWPROFILEDEF', E('AREA'), t.name, pos, t.b, t.h, t.t, null, null);
      default: return S.add('IFCRECTANGLEPROFILEDEF', E('AREA'), t?.name || null, pos, t?.b || 300, t?.h || 300);
    }
  };
  for (const el of elements) {
    if (el.cat !== 'column' && el.cat !== 'acolumn') continue;
    const g                   = regen.get(el.id);
    if (!g) continue;
    const st = storeyOf(el.baseLevel);
    const t                      = doc.type(el.typeId) || {};
    const pl = placeIn(st);
    const len = g.z1 - g.z0;
    // mirrored, its section is turned over left to right: a channel's is the channel turned half a turn, an angle's its outline
    const half = el.mirrored && t.shape === 'C' ? Math.PI : 0;
    const prof = el.mirrored && t.shape === 'L' ? profileOf(g.prof.outer, g.prof.holes, t.name) : sectionProfile(t, 0, 0);
    const solid = styled(S.add('IFCEXTRUDEDAREASOLID', prof, axis3(pt3(g.p[0], g.p[1], g.z0 - st.elev), dir3(Math.cos(g.rot + half), Math.sin(g.rot + half), 0)), zAxis, len), g.mat);
    const name = typeName(el);
    const ent = S.add('IFCCOLUMN', pgid(el), oh, name, null, name, pl, pds([shapeRep(ctxBody, 'Body', 'SweptSolid', [solid])]), el.mark || null, E('COLUMN'));
    count('IfcColumn');
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    typeOf(el.typeId, 'column', ent);
    associate(`mat|${g.mat}`, () => matEnt(g.mat), ent);
    pset(ent, 'Pset_ColumnCommon', { Reference: ident(t.name), LoadBearing: bool(el.cat === 'column'), IsExternal: bool(false) });
    identity(ent, el, el.cat === 'column' ? 'Columns' : 'Pillars');
    const area = polyArea(g.prof.outer, g.prof.holes);
    qto(ent, el.id, 'Qto_ColumnBaseQuantities', [['L', 'Length', len], ['A', 'CrossSectionArea', m2(area)], ['V', 'NetVolume', m3(area * len)]]);
  }

  for (const el of elements) {
    if (el.cat !== 'beam') continue;
    const g                 = regen.get(el.id);
    if (!g) continue;
    const st = storeyOf(el.levelId);
    const t                      = doc.type(el.typeId) || {};
    const pl = placeIn(st);
    const A                           = [g.a[0], g.a[1], g.zA - st.elev], B                           = [g.b[0], g.b[1], g.zB - st.elev];
    const v = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const L = Math.hypot(v[0], v[1], v[2]);
    if (L < 1) continue;
    const depth = g.prof.depth;
    const pos = S.add('IFCAXIS2PLACEMENT3D', pt3(A[0], A[1], A[2]), dir3(v[0], v[1], v[2]), dir3(g.n[0], g.n[1], 0));
    const name = typeName(el);
    const axisRep = shapeRep(ctxAxis, 'Axis', 'Curve3D', [S.add('IFCPOLYLINE', [pt3(...A), pt3(...B)])]);
    // coped beams go as their cut solid; the rest as an extruded profile
    const body = g.copes?.length ? tessBody(partsFor(el, g), st) : shapeRep(ctxBody, 'Body', 'SweptSolid', [styled(S.add('IFCEXTRUDEDAREASOLID', sectionProfile(t, 0, -depth / 2, true), pos, zAxis, L), g.mat)]);
    const ent = S.add(el.usage === 'brace' ? 'IFCMEMBER' : 'IFCBEAM', pgid(el), oh, name, null, name, pl, pds([axisRep, body]), el.mark || null, E(el.usage === 'brace' ? 'BRACE' : 'BEAM'));
    if (el.pieceMark) pset(ent, psetName('Steel'), { PieceMark: label(el.pieceMark) });
    count(el.usage === 'brace' ? 'IfcMember' : 'IfcBeam');
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    typeOf(el.typeId, el.usage === 'brace' ? 'member' : 'beam', ent);
    associate(`mat|${g.mat}`, () => matEnt(g.mat), ent);
    pset(ent, el.usage === 'brace' ? 'Pset_MemberCommon' : 'Pset_BeamCommon', { Reference: ident(t.name), LoadBearing: bool(true), IsExternal: bool(false), Span: T('IFCPOSITIVELENGTHMEASURE', Math.max(L, 1)) });
    identity(ent, el, 'Beams');
    const area = polyArea(g.prof.outer, g.prof.holes);
    qto(ent, el.id, 'Qto_BeamBaseQuantities', [['L', 'Length', L], ['A', 'CrossSectionArea', m2(area)], ['V', 'NetVolume', m3(area * L)]]);
  }
}
