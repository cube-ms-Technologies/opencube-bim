// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API: the document and its records: element operations (move, copy, delete, levels, marks), classes and their
// labels, hosts, properties, records kept one per item, views, materials, new projects.
// Part of the plugin API with src/plugin.js. Provisional (docs/PLUGINS.md, What a plugin imports): a plugin
// may import what it exports, but any release may change it. The files it takes them from are the core's own.
// docs/PLUGIN-API.md lists every name (node tools/plugin-api.mjs --write).
export { MATERIALS } from '../model/catalog.js';
export { CATS, catLabel, catOf } from '../model/categories.js';
export { fillColour } from '../model/colourFill.js';
export { entryIn } from '../core/lists.js';
export { hasEnds, hasPoint } from '../model/fields.js';
export { Doc, isProjectJSON, acceptFormat } from '../model/doc.js';
export { registerSettingsRecord } from '../model/projectJson.js';
export { hostOf, hostsOf } from '../model/hosts.js';
export { familyAliases, withNewFamily } from '../model/migrate.js';
export { subRef } from '../model/nested.js';
export { setOpeningView } from '../model/openingView.js';
export { addLevel, copyElements, deleteElements, mirrorElements, moveElements, nextMark, pasteToLevels, raiseBaseTop, raiseElements, raiseEnds, raiseField, rotateElements, uniqueName } from '../model/ops.js';
export { filterHidden } from '../model/overrides.js';
export { IDENT, TYPE_IDENT, angleP, boolP, lenP, levelP, ro, tLen, tMat, tText, textP, viewParams } from '../model/params.js';
export { items, listToItems, patchItem, putItem, removeItem, setItems } from '../model/records.js';
export { newProject } from '../model/template.js';
export { viewLinkParams } from '../model/viewLinks.js';
export { planView, scheduleView, sectionView, view3d } from '../model/views.js';

// Types of the core's that plugins use (types only: nothing runs). They keep their meaning as the names above do.
                                                                                                                                                                
                                                                
                                                         
                                                         
                                                                            
