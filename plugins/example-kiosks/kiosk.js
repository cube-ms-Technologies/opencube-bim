// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A kiosk: a square booth standing at a point on a storey, turned by `rot`, with an optional canopy
// that overhangs it. Its record is { cat: 'kiosk', typeId, levelId, p: [x, y], rot, offset, side };
// its type says how tall it is (h), whether it has a canopy (roofed) and its material (mat).
//
// Everything here is worked out from the record and its type, never stored: the geometry
// (regen.register), the 3D parts (solids.register), the plan drawing (planDisplay.register) and the
// IFC entity (ifc.export.element). It imports from the plugin API only (docs/PLUGIN-API.md).
import * as G from '../../src/core/geom.js';
import { partsFor, prism, sig } from '../../src/plugin/geometry.js';
import { BLACK } from '../../src/plugin/views.js';
                                                         
                                                              

                                            

export const SIDE = 2000;      // a kiosk's side where its record gives none (mm)
export const HEIGHT = 2600;    // its height where its type gives none (mm)
const CANOPY = 300;            // how far a canopy overhangs each side (mm)
const CANOPY_DEPTH = 150;      // how thick the canopy is (mm)

/** What kioskGeometry works out for one kiosk: where it stands, its side, bottom and top, its outline and its canopy's (in plan), its material. */
                                                                                                                                                         

/** The square of half-side s about a point, turned by a rotation. */
export const square = (p      , rot        , s        )         => [[-s, -s], [s, -s], [s, s], [-s, s]].map((q) => G.add(G.rotate(q, rot), p));

/**
 * The geometry of one kiosk, or null where it cannot be made: a type or a storey that is gone (a
 * concurrent edit can delete either) is not an error.
 */
export function kioskGeometry(regen                , el               )                  {
  const type = regen.doc.type(el.typeId);
  if (!type || !el.levelId || !regen.doc.el(el.levelId) || !Array.isArray(el.p)) return null;
  const p       = [el.p[0], el.p[1]];
  const side = (el.side                      ) ?? SIDE; // (side is a size here: other classes keep a word in it)
  const z0 = regen.elev(el.levelId) + (el.offset || 0);
  const z1 = z0 + (type.h ?? HEIGHT);
  const outline = square(p, el.rot || 0, side / 2);
  const canopy = type.roofed ? square(p, el.rot || 0, side / 2 + CANOPY) : null;
  const mat         = type.mat || 'm-kiosk';
  return { p, side, z0, z1, outline, canopy, mat, bbox: G.bbox(canopy || outline), sig: sig([outline, canopy, z0, z1, mat]) };
}

/** Its 3D parts: the booth, and the canopy over it where its type has one. */
export function kioskParts(_el               , geo                 ) {
  if (!geo) return [];
  if (!geo.canopy) return [prism(geo.mat, geo.outline, [], geo.z0, geo.z1)];
  const top = geo.z1 - CANOPY_DEPTH;
  return [prism(geo.mat, geo.outline, [], geo.z0, top), prism(geo.mat, geo.canopy, [], top, geo.z1)];
}

/**
 * How kiosks draw in plans: one element at a time, so a plan view keeps what a kiosk drew until the
 * kiosk, its geometry or the view changes. The booth is cut by the plan; its canopy is above the
 * cut and is dashed. The point at its middle is one to snap to.
 */
export const kioskPlan = {
  order: 120,
  elements: [{
    cats: ['kiosk'],
    draw(ctx                                                                                                              , el               , geo                 ) {
      if (!geo || geo.z0 > ctx.R.cut || geo.z1 < ctx.R.depth) return;
      ctx.push({ id: el.id, cat: 'kiosk', t: 'poly', pts: geo.outline, stroke: BLACK, w: 'cut', z: 48, pick: 'area' });
      if (geo.canopy) ctx.push({ id: el.id, cat: 'kiosk', t: 'poly', pts: geo.canopy, stroke: BLACK, w: 'thin', dash: 'hidden', z: 48, pick: 'none' });
      ctx.pt(geo.p, 'center', el.id);
    },
  }],
}                            ;

// What the IFC writer (plugins/io-ifc-export) hands each element's writer, as far as kiosks use it:
// an entity it has added is its number in the file (ref).
                                
                                                                                  
                     
                                                       
             
                                  
                              
                                                                                 
                           
                                                              
 

/**
 * One kiosk in an IFC file: an IfcBuildingElementProxy whose body is its 3D parts. The writer finds
 * its storey (st) and placement (pl), and fills in its material and its place in the storey once it
 * is returned.
 */
export function kioskIfc(ifc           , el               , geo          , { st, pl, name }                                             )         {
  const body = ifc.tessBody(partsFor(el, geo, 'medium'), st);
  const ent = ifc.S.add('IFCBUILDINGELEMENTPROXY', ifc.pgid(el), ifc.oh, name, null, name, pl, body ? ifc.pds([body]) : null, el.mark || null, null);
  ifc.count('IfcBuildingElementProxy');
  ifc.identity(ent, el, 'Kiosk');
  return ent;
}
