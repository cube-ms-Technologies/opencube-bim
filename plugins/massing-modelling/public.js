// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the plugins that require massing-modelling use of it, besides what it registers: its interface.
// Provisional (docs/PLUGINS.md, What a plugin imports): a plugin may import what it exports, but any
// release may change it. Its other files are its own. docs/PLUGIN-API.md lists every name
// (node tools/plugin-api.mjs --write).
export { applyAction, findMass } from './assist.js';
export { SPACE_AREA, STRUCTURES, TYPOLOGIES, ensureMassing, massingMaterials, massingSettings, siteSet } from './catalog.js';
export { bufferPath, footprintOf, massGeo, obb, orient, sig, stackOf } from './geom.js';
export { massingIfc } from './ifc.js';
export { G_AREA, G_CON, G_CTX, G_ID, G_ZON, MASS_FIELDS, MASS_FLOOR_FIELDS, geo, len, massFloorRows, num, ro, text } from './params.js';
export { settingsRows, settingsTabs } from './settings.js';
export { common, finishPath, pathPrompt, perLoop } from './sketchKinds.js';
export { Part, prismPart, sheet } from './solids.js';
export { doc, needView, redrawn, selMasses, sketch } from './ui.js';
