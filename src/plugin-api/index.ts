// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API in strict TypeScript: what a plugin uses to register tools, commands and UI panels,
// and to read and change the model. Types only: nothing here runs, the app's modules import it for
// types only, and the browser never loads it. The app, its plugins among them, is written in
// TypeScript and runs as ES modules with their types stripped: no bundle, and nothing to build first.
//
// A plugin in TypeScript imports the types, and uses `app` from src/plugin.js as it is, typed as the
// app itself (docs/PLUGINS.md, Types, has this example, and tests/typescript.mjs compiles it). Typing
// `app` as PluginApp instead breaks code that hands its document to a function taking declared.Doc
// (docs/PLUGINS.md says why; tests/plugin_tutorial.mjs compiles the tutorial's plugin as it is written):
//
//   import type { Plugin } from '../../src/plugin-api/index.js';
//   import { app } from '../../src/plugin.js';
//   export default {
//     id: 'kiosks',
//     activate(api) {
//       api.commands.register('kiosk', { label: 'Kiosk', run: () => app.ui?.startTool('kiosk') });
//     },
//   } satisfies Plugin;
//
// A plugin in JavaScript can be checked against them too, with `// @ts-check` at its top and the
// comment between `export default` and the parenthesised object (over the export, it is not applied):
//   export default /** @satisfies {import('../../src/plugin-api/index.js').Plugin} */ ({ ... });
//
// This folder is the one source of the plugin API's types. declared.ts declares every point as the
// kernel describes it, loosely where a shape belongs to the class that makes it; the other files type
// the points for tools, commands and UI panels, and the model, strictly. A point moves from
// declared.ts to a strict file as it gets strict types. The declared types are exported here under
// `declared` (`declared.CategoryDef`), and types/plugin-api.d.ts re-exports them for plugins in
// JavaScript and for tools/check-plugin-types.mjs.
//
// checks.ts holds the strict types to the kernel's own code (src/kernel/api.js, src/model/doc.js,
// src/tools/tool.js, src/ui/shell.js), and the declared Doc, Regen, transaction and action context to
// what the app hands a plugin (src/model/doc.js, src/geometry/regen.js, src/kernel/actions.js), so
// `tsc -p .` fails when they no longer describe it.
// tests/typescript.mjs runs that check, and checks that every type here has a doc comment.

export type * from './app.js';
export type * from './commands.js';
export type * from './core.js';
export type * from './model.js';
export type * from './panels.js';
export type * from './plugin.js';
export type * from './tools.js';
export type * as declared from './declared.js';
