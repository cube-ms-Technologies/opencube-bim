// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API: geometry: solids and their parts, sweeps, regeneration and what it works out for walls.
// Part of the plugin API with src/plugin.js. Provisional (docs/PLUGINS.md, What a plugin imports): a plugin
// may import what it exports, but any release may change it. The files it takes them from are the core's own.
// docs/PLUGIN-API.md lists every name (node tools/plugin-api.mjs --write).
export { Regen, sig, wallFrame, wallProject, wallSection } from '../geometry/regen.js';
export { noticing, partFailed } from '../core/failures.js';
export { partsFor, prism, slice, soupVolume, sweep } from '../geometry/solids.js';
export { sweepPath, sweepTriangles } from '../geometry/sweep.js';
export { profileRing, rotAxis, runFrame, straightStations, v3 } from '../geometry/sweep3d.js';

// Types of the core's that plugins use (types only: nothing runs). They keep their meaning as the names above do.
                                           
                                                                                                                                                          
                                                                                                  
                                                                                
                                                             
                                                                                
