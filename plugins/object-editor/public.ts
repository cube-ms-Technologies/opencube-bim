// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the plugins that require object-editor use of it, besides what it registers: its interface.
// Provisional (docs/PLUGINS.md, What a plugin imports): a plugin may import what it exports, but any
// release may change it. Its other files are its own. docs/PLUGIN-API.md lists every name
// (node tools/plugin-api.mjs --write).
export { formulas } from './formulas.js';
export { h, round3 } from './objectEditor/util.js';
