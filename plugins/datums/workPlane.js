// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Working planes: the plane a view places and models on. Each plan, section, elevation and 3D view
// can keep its own in view.wp:
//   { kind: 'storey', levelId, offset }        horizontal, at a storey plus an offset
//   { kind: 'refline', id, levelId }           vertical, through a Reference Line (from its storey up)
//   { kind: 'face', o, n, elId, levelId, name } a face of the model (or a grid or wall face) picked in a view
// With none set, a plan works on its own storey, a 3D view on its drawing storey and a section or
// elevation on its own plane. view.wpShow (on unless switched off) shows the plane in the view.
//
// A plane resolves to a frame { o, u, v, n } in model millimetres: o a point on it, u and v unit
// directions in it (u level wherever the plane is not), n its unit normal; s, t are coordinates
// along u and v (src/core/vec3.js).
import * as G from '../../src/core/geom.js';
import { Z3, cross3, norm3, frameOf } from '../../src/core/vec3.js';
import { fmtLen } from '../../src/core/units.js';
import { sectionGeometry } from '../../src/plugin/views.js';
                                                          
                                                                    
                                                                                  
                                                                   
import { hasEnds } from '../../src/plugin/model.js';

/** A view's working plane as it keeps it (view.wp): see the top of this file. */
                       
                                                        
                                                    
                                                                                      

/** The frame of a working plane (planeFrame), with what it is and what it is called. */
                                           
                                                                                            
               
                                                             
                         
                                            
                 
                                                
                
                                                                     
                
                       
                     
 

/** How a length is written. */
                                 

/** The highest storey at or below elevation z (the lowest when z is below them all). */
export function levelAt(doc     , z        )                  {
  const lv = doc.levels();
  return lv.filter((l) => l.elevation <= z + 1).pop() || lv[0] || null;
}

const refName = (doc     , el                               ) => {
  if (el?.name) return el.name;
  const all = doc.byCat('refplane');
  return `Reference Line ${all.findIndex((r) => r.id === el?.id) + 1}`;
};
const offTxt = (off                    , fmt     ) => {
  const o = off || 0;
  return Math.abs(o) > 0.5 ? ` ${o > 0 ? '+' : '-'} ${fmt(Math.abs(o))}` : '';
};
const mm = (v        ) => { return fmtLen(v, { suffix: true }); }; // in the project's units

/** The plane a view works on as set (view.wp), or its own when none is set or what it names is gone. */
export function workPlaneOf(doc     , view                               )                   {
  const wp                        = view?.wp;
  if (wp?.kind === 'storey' && doc.level(wp.levelId)) return wp;
  if (wp?.kind === 'refline' && doc.el(wp.id)?.cat === 'refplane') return wp;
  if (wp?.kind === 'face' && Array.isArray(wp.o) && Array.isArray(wp.n)) return wp;
  return null;
}

/**
 * The frame of the plane a view works on (or of `wp`): { o, u, v, n, kind, levelId, label, set,
 * horizontal, vertical }. `set` says the view has one of its own (Set Working Plane); regen is only
 * needed for an elevation that fits itself to the model.
 */
export function planeFrame(doc     , regen                          , view                               , wp                               = undefined, fmt      = mm)             {
  const own = wp === undefined ? workPlaneOf(doc, view) : wp;
  let F                    = null;
  if (own?.kind === 'storey') {
    const lv = doc.level(own.levelId);
    if (lv) F = { ...frameOf([0, 0, lv.elevation + (own.offset || 0)], Z3), kind: 'storey', levelId: lv.id, label: `${lv.name}${offTxt(own.offset, fmt)}` };
  } else if (own?.kind === 'refline') {
    const r = doc.el(own.id);
    const lv = doc.level(own.levelId) || doc.levels()[0];
    if (r && hasEnds(r)) { // (else, the line deleted or damaged, the view's own plane, below)
      const d = G.norm(G.sub(r.b, r.a));
      const u       = [d[0], d[1], 0], v = Z3;
      F = { o: [r.a[0], r.a[1], lv?.elevation || 0], u, v, n: cross3(u, v), kind: 'refline', refId: r.id, levelId: lv?.id || null, label: `Reference Line: ${refName(doc, r)}` };
    }
  } else if (own?.kind === 'face') {
    F = { ...frameOf(own.o, own.n), kind: 'face', levelId: doc.level(own.levelId) ? own.levelId : levelAt(doc, own.o[2])?.id || null, label: own.name || 'Face' };
  } else if (view?.kind === 'section') {
    const geo = regen ? sectionGeometry(doc, regen, view) : view.a && view.b ? { a: view.a, d: G.norm(G.sub(view.b, view.a)), look: G.perp(G.norm(G.sub(view.b, view.a))) } : null;
    if (geo) {
      const u       = [geo.d[0], geo.d[1], 0], n       = [-geo.look[0], -geo.look[1], 0];
      F = { o: [geo.a[0], geo.a[1], 0], u, v: Z3, n, kind: 'view', levelId: doc.levels()[0]?.id || null, label: `${view.elevation ? 'Elevation' : 'Section'}: ${view.name || ''}` };
    }
  }
  if (!F) {
    const lid = view?.kind === 'plan' ? view.levelId : view?.drawLevel && doc.level(view.drawLevel) ? view.drawLevel : doc.levels()[0]?.id;
    const lv = doc.level(lid);
    F = { ...frameOf([0, 0, lv?.elevation || 0], Z3), kind: 'storey', levelId: lv?.id || null, label: lv?.name || 'Storey' };
  }
  F.set = !!own;
  F.horizontal = Math.abs(F.n[2]) > 0.999;
  F.vertical = Math.abs(F.n[2]) < 1e-3;
  return F;
}

/** The storey and offset to place something on a horizontal working plane: { levelId, offset }. */
export function onHorizontalPlane(doc     , F                               , levelId                = null) {
  if (!F?.horizontal) return null;
  const lid = levelId && doc.level(levelId) ? levelId : F.levelId || levelAt(doc, F.o[2])?.id;
  return { levelId: lid, offset: Math.round((F.o[2] - doc.elev(lid)) * 10) / 10 };
}

/** The working plane described in words, for Properties and the views: "Storey 2 + 500 mm". */
export function workPlaneLabel(doc     , regen                          , view                               , fmt      = mm) {
  const F = planeFrame(doc, regen, view, undefined, fmt);
  return F.set ? F.label : `${F.label} (this view's own)`;
}

/** Set (or with null clear) a view's working plane, as one undoable step; a 3D view on a storey draws there too. */
export function setWorkPlane(doc     , viewId        , wp                  , opts                            = {}) {
  const v = doc.view(viewId);
  if (!v) return false;
  const patch                                                         = { wp: wp || undefined };
  if (opts.show != null) patch.wpShow = opts.show ? undefined : false;
  if (wp?.kind === 'storey' && v.kind === '3d') patch.drawLevel = wp.levelId;
  doc.run(wp ? 'Set Working Plane' : 'Clear Working Plane', () => doc.patch('views', viewId, patch));
  return true;
}

/** Show or hide a view's working plane (one undoable step). */
export function showWorkPlane(doc     , viewId        , on         ) {
  if (!doc.view(viewId)) return;
  doc.run(on ? 'Show Working Plane' : 'Hide Working Plane', () => doc.patch('views', viewId, { wpShow: on ? undefined : false }));
}

/** Whether a view shows its working plane: when one is set and it is not switched off. */
export const wpShown = (view                               ) => !!view?.wp && view.wpShow !== false;

/** The plane of a picked face, as a working plane: level faces become a storey plane plus an offset. */
export function wpFromFace(doc     , P          , n          , name = 'Face', elId                = null)            {
  n = norm3(n);
  if (Math.abs(n[2]) > 0.999) {
    const lv = levelAt(doc, P[2]);
    return { kind: 'storey', levelId: lv?.id ?? '', offset: Math.round((P[2] - (lv?.elevation || 0)) * 10) / 10 };
  }
  // nearly upright faces stand exactly upright (a wall face picked a hair off)
  if (Math.abs(n[2]) < 0.002) n = norm3([n[0], n[1], 0]);
  return { kind: 'face', o: P.map((x) => Math.round(x * 10) / 10)        , n: n.map((x) => Math.round(x * 1e6) / 1e6)        , elId: elId || undefined, levelId: levelAt(doc, P[2])?.id ?? '', name };
}

/** The Properties rows of a view's working plane: which one it is, Set..., and Show. */
export function workPlaneParams()                      {
  return [
    { key: 'wpLabel', label: 'Working Plane', group: 'Working Plane', kind: 'ro', readonly: true, get: (x, c) => (c?.doc ? workPlaneLabel(c.doc, c.regen, x) : '') },
    { key: 'wpSet', label: 'Set Working Plane', group: 'Working Plane', kind: 'button', button: 'Set...', action: 'cmd:workPlane' },
    { key: 'wpShow', label: 'Show Working Plane', group: 'Working Plane', kind: 'bool', get: (x) => wpShown(x), set: (val, x) => (x.wp ? { wpShow: val ? undefined : false } : null) },
  ];
}
