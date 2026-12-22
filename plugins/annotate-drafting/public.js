// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the plugins that require annotate-drafting use of it, besides what it registers: its interface.
// Provisional (docs/PLUGINS.md, What a plugin imports): a plugin may import what it exports, but any
// release may change it. Its other files are its own. docs/PLUGIN-API.md lists every name
// (node tools/plugin-api.mjs --write).
export { noteGrips } from './annoTools.js';
export { ARROWS, TAG_LEADER_PROPS } from './leaders.js';
export { legendLayout, tableItems } from './legend.js';
export { drawTagLeader } from './notes.js';
export { legendView } from './views.js';
// (the legend dialog's module loads when it is first wanted)
export const newLegend = async (...args                                                        ) => (await import('./draftingUI.js')).newLegend(...args);
