// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the plugins that require civil-terrain use of it, besides what it registers: its interface.
// Provisional (docs/PLUGINS.md, What a plugin imports): a plugin may import what it exports, but any
// release may change it. Its other files are its own. docs/PLUGIN-API.md lists every name
// (node tools/plugin-api.mjs --write).
export { civilContent, ensureCivil, rl } from './catalog.js';
export { civilClass, civilSketch, civilTool } from './classes.js';
export { G_CIV, G_CON, G_DIM, IDENT, geo, len, level, ro, rot, typeOf } from './params.js';
export { onStorey, typeId } from './sketchKinds.js';
export { terrainRegions, topoVolumes } from './terrain.js';
export { CivilPointTool, sitePlanner, toSitePlan } from './tools.js';
