// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the plugins that require mep-core use of it, besides what it registers: its interface.
// Provisional (docs/PLUGINS.md, What a plugin imports): a plugin may import what it exports, but any
// release may change it. Its other files are its own. docs/PLUGIN-API.md lists every name
// (node tools/plugin-api.mjs --write).
export { COMP_CATS, DOMAIN_OF, RUN_CATS, ensureMEP, isMEP, mepMaterials } from './catalog.js';
export { mepClass, mepTool } from './classes.js';
export { networkSteps } from './network.js';
export { planOpeners } from './tools.js';
