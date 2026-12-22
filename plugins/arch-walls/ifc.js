// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Walls to IFC: IfcWall with its axis and body (an extrusion where the wall is a plain one, the
// triangles of its parts otherwise), its material layers, its openings and its quantities. Later
// passes find each wall's entity where this one leaves it.
import * as G from '../../src/core/geom.js';
import { partsFor, wallFrame, wallSection,            } from '../../src/plugin/geometry.js';
import { facade } from './facade.js';
import { wallFunction } from './params.js';
import { E, bool, ident, label, psetName, real } from '../../src/plugin/io.js';
                                                        
                                                          
                                                                          
                                                             
                                       

// An entity the IFC writer has added: its number in the file.
                                
// A storey as the writer keeps it: its entity and placement, its height, and the products it contains.
                                                                                  
// What the IFC writer hands each pass (plugins/io-ifc-export, not type-checked yet): the project, the entity writer, the helpers and
// tables this pass uses; the writer's other helpers are not read here.
                     
           
               
                         
                                                       
             
                
                       
                  
                  
                            
                               
                                                   
                                 
                                                                        
                              
                                   
                           
                                                                
                             
                                                                      
                                                                            
                                                           
                                                                                                          
                                                           
                                               
                                                
                                                                           
                                                                                                       
                                                     
                                                                                         
                                                                                            
                                                                         
                                                   
                                                         
                          
                          
                                                                           
                                                                                            
                                                                              
                                     
                                              
                         
                                                                               
                                                                     
                            
 

export function ifcWalls(ifc           ) {
  const { doc, regen, S, gid, pgid, pt3, dir3, zAxis, axis3, identityAxis, oh, ctxBody, ctxAxis, storeyOf, placeIn, matEnt, layerSet, associate, typeOf,
    pset, qto, identity, shapeRep, pds, profileOf, extrudeZ, faceSets, tessBody, sweptBody, rectProfile, typeName, m2, hostedOpening, fillsDone,
    productOf, count, elements, wallArc, wallBodyShape, wallAxisCurve, m3 } = ifc;
  for (const el of elements) {
    if (el.cat !== 'wall') continue;
    const g = regen.get(el.id)                ;
    if (!g) continue;
    const st = storeyOf(el.baseLevel);
    const t = doc.type(el.typeId) || {}           ;
    if (g.curtain) {
      const pl = placeIn(st);
      // its profile bars and facade panels are its parts (IfcMember MULLION, IfcPlate CURTAIN_PANEL)
      const pieces = g.facade && facade.pieces ? facade.pieces(g) : [];
      const body = pieces.length ? null : tessBody(partsFor(el, g, 'medium'), st);
      const ent = S.add('IFCCURTAINWALL', pgid(el), oh, typeName(el), null, typeName(el), pl, body ? pds([body]) : null, el.mark || null, E('NOTDEFINED'));
      count('IfcCurtainWall');
      if (pieces.length) {
        const kids = pieces.map((pc, k) => {
          const bar = pc.role === 'bar';
          const b = tessBody([{ mat: pc.mat, pos: pc.pos }], st);
          const kid = S.add(bar ? 'IFCMEMBER' : 'IFCPLATE', gid(`${el.id}|fpart${k}`), oh, pc.name, null, bar ? pc.profile || 'Profile Bar' : 'Facade Panel', S.add('IFCLOCALPLACEMENT', pl, identityAxis), b ? pds([b]) : null, null, E(bar ? 'MULLION' : 'CURTAIN_PANEL'));
          count(bar ? 'IfcMember' : 'IfcPlate');
          associate(`mat|${pc.mat}`, () => matEnt(pc.mat), kid);
          return kid;
        });
        S.add('IFCRELAGGREGATES', gid(`${el.id}|facadeparts`), oh, null, null, ent, kids);
      }
      productOf.set(el.id, { ent, pl, st });
      st.contained.push(ent);
      typeOf(el.typeId, 'curtain', ent);
      pset(ent, 'Pset_CurtainWallCommon', { Reference: ident(t.name), IsExternal: bool(true) });
      identity(ent, el, 'Walls');
      qto(ent, el.id, 'Qto_CurtainWallQuantities', [['L', 'Length', g.L], ['L', 'Height', g.z1 - g.z0], ['A', 'GrossSideArea', m2(g.L * (g.z1 - g.z0))]]);
      continue;
    }
    const a = g.a, d = g.d, n = g.n;
    const pl = S.add('IFCLOCALPLACEMENT', st.pl, axis3(pt3(a[0], a[1], 0), dir3(d[0], d[1], 0)));
    const loc = (p           ) => [G.dot(G.sub(p, a), d), G.dot(G.sub(p, a), n)];
    const coreMat = (g.layers.find((l) => l.core) || g.layers[0])?.mat || 'm-default';
    let body               ;
    if (g.profiled || g.topProfile || g.arc || g.taper) {
      // Curved, profiled, roof-attached, tapered or slanted walls: faceted body, one face set per layer.
      const parts = partsFor(el, { ...g, openings: [], shape2d: wallBodyShape(el, g) }, 'medium');
      const items = faceSets(parts, (x, y, z) => { const q = loc([x, y]); return [q[0], q[1], z - st.elev]; });
      body = items.length ? shapeRep(ctxBody, 'Body', 'Tessellation', items) : null;
    } else {
      body = sweptBody([extrudeZ(profileOf(g.poly.map(loc)), g.z0 - st.elev, g.z1 - g.z0, coreMat)]);
    }
    const axisRep = shapeRep(ctxAxis, 'Axis', 'Curve2D', [wallAxisCurve(el, loc)]);
    const ent = S.add('IFCWALL', pgid(el), oh, typeName(el), null, typeName(el), pl, pds(body ? [axisRep, body] : [axisRep]), el.mark || null, E('STANDARD'));
    count('IfcWall');
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    typeOf(el.typeId, 'wall', ent);
    const sense = g.s > 0 ? 'NEGATIVE' : 'POSITIVE';
    associate(`wall-usage|${el.typeId}|${sense}|${real(g.extOff)}`, () => S.add('IFCMATERIALLAYERSETUSAGE', layerSet(t, t.family), E('AXIS2'), E(sense), g.extOff, null), ent);
    const fn = wallFunction(t); // (Exterior where its type has none, as Properties shows it)
    pset(ent, 'Pset_WallCommon', { Reference: ident(t.name), IsExternal: bool(fn === 'Exterior'), LoadBearing: bool(!!(el.structural || t.structural)) });
    // what its type is for, which IsExternal tells only in part (Retaining, Foundation...)
    pset(ent, psetName('Wall'), { Function: label(fn) });
    identity(ent, el, 'Walls');
    const h = g.z1 - g.z0;
    const footArea = Math.abs(G.polyArea(g.poly));
    let openVol = 0;
    for (const o of g.openings) openVol += Math.max(0, Math.min(o.u1, g.L) - Math.max(o.u0, 0)) * Math.max(0, Math.min(o.z1, g.z1) - Math.max(o.z0, g.z0)) * g.Tmean;
    // a tapered wall's volume follows its mean thickness (the footprint is its base)
    const grossVol = footArea * h * (g.Tbot ? g.Tmean / g.Tbot : 1);
    qto(ent, el.id, 'Qto_WallBaseQuantities', [['L', 'Length', g.L], ['L', 'Height', h], ['L', 'Width', g.T], ['A', 'GrossFootprintArea', m2(footArea)], ['V', 'GrossVolume', m3(grossVol)], ['V', 'NetVolume', m3(Math.max(0, grossVol - openVol))]]);

    // Openings: one void per hosted door/window/opening or embedded glazed facade.
    // (voids reach through a leaning wall's faces at every height)
    const secs = g.taper ? [wallSection(g, g.z0), wallSection(g, g.z1)] : [g];
    const yMin = Math.min(...secs.map((x) => x.rightOff)) - 100, yMax = Math.max(...secs.map((x) => x.leftOff)) + 100;
    const arcR = wallArc(el)?.r || 0;
    for (const o of g.openings) {
      const z0 = Math.max(o.z0, g.z0 - 1), z1 = o.z1;
      if (o.u1 - o.u0 < 1 || z1 - z0 < 1) continue;
      let solid        ;
      if (g.arc || arcR) {
        // Curved host: a straight box on the tangent at the opening centre, deep enough to
        // pass through the wall despite the curvature.
        const F = wallFrame(g, (o.u0 + o.u1) / 2);
        const lo = loc(F.p);
        const w = o.u1 - o.u0;
        const sag = arcR > w / 2 ? arcR - Math.sqrt(arcR * arcR - (w / 2) * (w / 2)) : w / 2;
        const across = (yMax - yMin) + 2 * sag;
        solid = S.add('IFCEXTRUDEDAREASOLID', rectProfile(0, 0, w, across), axis3(pt3(lo[0], lo[1], z0 - st.elev), dir3(G.dot(F.d, d), G.dot(F.d, n), 0)), zAxis, z1 - z0);
      } else {
        solid = S.add('IFCEXTRUDEDAREASOLID', rectProfile((o.u0 + o.u1) / 2, (yMin + yMax) / 2, o.u1 - o.u0, yMax - yMin), axis3(pt3(0, 0, z0 - st.elev)), zAxis, z1 - z0);
      }
      const opl = S.add('IFCLOCALPLACEMENT', pl, identityAxis);
      const hostedEl = doc.el(o.id);
      const oname = o.cat === 'curtain' ? 'Glazed Facade Opening' : o.cat === 'opening' ? 'Wall Opening' : `Opening for ${hostedEl?.mark || o.cat}`;
      const op = S.add('IFCOPENINGELEMENT', gid(`${o.id}|opening|${el.id}`), oh, oname, null, null, opl, pds([shapeRep(ctxBody, 'Body', 'SweptSolid', [solid])]), null, E('OPENING'));
      count('IfcOpeningElement');
      S.add('IFCRELVOIDSELEMENT', gid(`${o.id}|voids|${el.id}`), oh, null, null, ent, op);
      if (o.cat === 'opening' && hostedEl) {
        identity(op, hostedEl, 'Wall Openings');
        qto(op, hostedEl.id, 'Qto_OpeningElementBaseQuantities', [['L', 'Width', o.u1 - o.u0], ['L', 'Height', o.z1 - o.z0], ['L', 'Depth', g.T]]);
      }
      if (!hostedOpening.has(o.id)) hostedOpening.set(o.id, op);
    }
  }
  // Embedded glazed facades fill the opening they cut.
  for (const [id, op] of hostedOpening) {
    const el = doc.el(id);
    const prod = productOf.get(id);
    if (el?.cat === 'wall' && prod && !fillsDone.has(id)) {
      S.add('IFCRELFILLSELEMENT', gid(`${id}|fills`), oh, null, null, op, prod.ent);
      fillsDone.add(id);
    }
  }
}
