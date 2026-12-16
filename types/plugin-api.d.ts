// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API's types for plugins in JavaScript (a JSDoc comment names this file) and for
// tools/check-plugin-types.mjs. They are declared in src/plugin-api/declared.ts, the one source of
// the plugin API's types; this file re-exports them so every path that names it keeps working.
export * from '../src/plugin-api/declared.js';
