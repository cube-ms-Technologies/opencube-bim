// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A class of MEP element, as the plugin of its discipline brings it: mepClass(api, cat, def).
//   def: { order, typed, label, one, ifc, mep, run, ceiling, schedule, ... }
//   ifc       its IFC class ('IfcDuctSegment')
//   mep       its discipline: 'mechanical', 'plumbing' or 'electrical' (the plan it shows in)
//   systems   true: its elements belong to systems that have a system type (ducts, pipes and what
//             joins them); its runs show their System Type and carry a flow, a component shows
//             the systems it is on. A run without it has a Service Type instead
//   run       for ducts, pipes, trays and conduits; a class without it is a component (a
//             terminal, a fixture, equipment). { domain, fitting, belowSlab, section, slope, ifc }:
//     domain     the connector domain it joins ('air')
//     fitting    what its fittings are called ('Duct Fitting')
//     belowSlab  how far under the slab above a new run starts
//     section    its section, sized by width and height (or by diameter where it is round):
//                { shape, w, h, d } with the sizes a run without its own takes, where shape is
//                'rect', 'round', 'channel' or (type) => one of them. A run sized by nominal
//                diameter (a pipe, a conduit) has { shape: 'round', sizes, d, od(dn, type), showOD }:
//                the sizes offered, the outside diameter of one, and showOD for an Outside
//                Diameter row in its Properties; it draws single-line except at high detail
//     slope      true: it can be laid to a fall (the tool offers a slope)
//     ifc        { pre, port, fitting, qto: [name, area], carrier, type(text, round), size(text) }:
//                its predefined type, the kind of its ports, its fittings' IFC class, its set of
//                quantities and the name of its cross-section area in it, carrier for a cable
//                carrier (fittings of that kind, no flow at its ports); reading one in, the type
//                it takes when the file names none of the project's (from the words of its names,
//                and whether it is round) and its nominal size from those words
//   ceiling   true for a component that hangs under the slab above (and shows in ceiling plans)
//   ceilingAbove  a type set higher than this hangs under the slab above as well
//   flow      true for a component with a design flow of its own (Flow (L/s))
//   load      true for a component with an apparent load (VA)
//   source    true for equipment a system starts from: supply leaves it and return comes back
//             to it, and its type's flow is no design flow
//   onWall    true for a component that sits on the face of a wall it is placed near
//   ifcPre    the predefined type of its IFC class for a type whose shape IFC has none for
//             (NOTDEFINED when not given)
//   ifcRead   { IfcClass: (pre, text, system) => typeId }: the IFC classes it is read in from, and
//             the type each takes, from the predefined type, the words of its names and the
//             classification of its system
//   schedule  the columns a schedule of the class starts with
// Everything else (geometry, solids, the network, a run's grips) is the same for every class.
import { app } from '../../src/plugin.js';
import * as G from '../../src/core/geom.js';
import { moveElements, turnOver } from '../../src/model/ops.js';
import { tLen, tMat, TYPE_IDENT, hasEnds } from '../../src/plugin/model.js';
import { RUN_CATS, COMP_CATS, MEP_CATS, DOMAIN_OF, FITTING_LABEL } from './catalog.js';
import { mepRunGeo, mepCompGeo } from './regen.js';
import { mepRunParts, mepCompParts } from './solids.js';
import { mepParams, mepTypeParams } from './params.js';
import { shell } from '../../src/plugin/ui.js';
                                                                                               
                                                               
                                                         
                                                            

/** The shape of a run's section: rectangular, round, or an open channel (a cable tray). */
                                                        
/**
 * A run's section (run.section): its shape (or its shape for a type), and the sizes a run without its
 * own takes; or, for a run sized by nominal diameter, the sizes offered, the outside diameter of each,
 * and whether its Properties show it.
 */
                        
                                                                                                                                                                      
                                                                                                                                    
/** How a class of run is written to IFC and read from it (run.ifc). */
                            
                             
              
                               
               
                                 
                  
                                                                             
                                    
                                                                      
                    
                                                                                                                                     
                                             
                                                                                 
                                     
 
/** What a class of run is (def.run). */
                            
                                               
                 
                                                       
                  
                                                       
                    
                      
                                  
                  
                 
 
/** A class of MEP element as the plugin of its discipline describes it: mepClass(api, cat, def), the comment above says what each part means. */
                                                  
                                                
                    
                  
                    
                        
                 
                 
                   
                   
                  
                                                                                          
                      
 
/** A grip of a run in a plan: where it is, what it draws while dragged and what dropping it does. */
                                                                                                                              

/** Type Settings of an MEP type (a run type or a component type). */
export const mepTypeSettings = (t            ) => mepTypeParams(t, { tLen, tMat, TYPE_IDENT }) ?? [];

export function mepClass(api           , cat        , { schedule, ...def }             ) {
  const run = def.run;
  (run ? RUN_CATS : COMP_CATS).add(cat);
  MEP_CATS.add(cat);
  if (run) { DOMAIN_OF[cat] = run.domain; FITTING_LABEL[cat] = run.fitting; }
  api.onDeactivate(() => { RUN_CATS.delete(cat); COMP_CATS.delete(cat); MEP_CATS.delete(cat); delete DOMAIN_OF[cat]; delete FITTING_LABEL[cat]; });
  api.categories.register(cat, { group: 'model', ...(run ? { grips: runGrips } : {}), ...def });
  api.params.register(cat, { instance: mepParams(cat, def), type: mepTypeSettings });
  api.schedules.register(cat, { fields: schedule });
  api.regen.register(cat, { geometry: run ? mepRunGeo : mepCompGeo });
  api.solids.register(cat, run ? (_el, g) => mepRunParts(g) : (_el, g) => mepCompParts(g));
  // a component mirrored is turned over (regen.js), so that one not the same both sides (a water closet, a basin and its
  // taps) comes out as its mirror image
  if (!run) api.ops.transform(cat, turnOver);
}

// A run's grips in a plan: its ends, which drag with whatever is connected there; a riser has one grip moving both ends.
function runGrips(el               )            {
  const id = el.id;
  if (!hasEnds(el)) return [];
  if (G.eq(el.a, el.b, 0.5)) {
    return [{ id, p: el.a, drag: () => {}, overlay: (g, cur) => { if (cur) g.circle(cur, 0, { px: 6 }); }, drop: (cur) => app.doc.run('Move Riser', () => moveElements([id], G.sub(cur, el.a))) }];
  }
  return (['a', 'b']         ).map((k) => ({
    id, p: el[k], drag: () => {},
    overlay: (g, cur) => { if (cur) g.line(k === 'a' ? cur : el.a, k === 'b' ? cur : el.b, { w: 2 }); },
    drop: (cur) => app.doc.run('Drag End', () => dragRunEnd(id, k, cur)),
  }));
}

// Move one end of a run; other runs of its class ending at the same point follow it.
function dragRunEnd(id        , k           , cur      ) {
  const doc = app.doc;
  const el = doc.el(id);
  const old = el?.[k];
  if (!el || !old) return;
  const z = doc.elev(el.levelId) + (k === 'a' ? el.offA ?? 0 : el.offB ?? el.offA ?? 0);
  doc.setEl(id, { [k]: cur });
  for (const r of doc.byCat(el.cat)) {
    if (r.id === id) continue;
    const rz = doc.elev(r.levelId);
    for (const [kk, off] of [['a', r.offA ?? 0], ['b', r.offB ?? r.offA ?? 0]]         ) {
      const p = r[kk];
      if (p && G.eq(p, old, 2) && Math.abs(rz + off - z) < 2) doc.setEl(r.id, { [kk]: cur });
    }
  }
}

/** What a command runs to start a tool: mepTool(MEPRunTool, 'duct'). */
export const mepTool =                      (T                            , ...args   ) => () => shell().setTool(new T(...args));
