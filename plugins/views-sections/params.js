// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The properties of a section or elevation, in the order Properties shows them
// (views.registerKind(kind, { params })): the rows views share, and its depth, clipping and
// working plane.
                                                       
                                                                   

/** The rows every view has, which a kind of view puts among its own (views.registerKind: params; src/model/params.js). */
                                 
                          
                             
                           
                            
                        
                           
                                                                               
                                 
 

export const sectionViewParams = (v            , { name, opening, scale, detail, vg, style, workPlane }                )                      => [
  scale, detail, vg, style,
  { key: 'depth', label: 'View Depth', group: 'Extents', kind: 'len', get: (x) => x.depth, set: (val) => ({ depth: val }), readonlyIf: (x            ) => x.elevation && x.auto !== false },
  { key: 'cropOn', label: 'Clip View', group: 'Extents', kind: 'bool', get: (x) => x.cropOn !== false, set: (val) => ({ cropOn: val }) },
  { key: 'cropVisible', label: 'View Clipping Visible', group: 'Extents', kind: 'bool', get: (x) => x.cropVisible !== false, set: (val) => ({ cropVisible: val }) },
  ...(v.elevation ? [{ key: 'auto', label: 'Fit to Model (auto extents)', group: 'Extents', kind: 'bool', get: (x            ) => x.auto !== false, set: (val         ) => ({ auto: val }) }] : []),
  ...workPlane,
  name, opening,
];
