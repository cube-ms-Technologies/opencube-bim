// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a plugin imports from the core, besides the `api` its activate() is given: the app's state
// and the registries a plugin's own modules use outside activate(). Stable (docs/PLUGINS.md, What a
// plugin imports): what it exports keeps its name and its meaning, and taking a name out or changing
// what it means is a breaking release. The modules of src/plugin/ (the model, geometry, views, tools,
// the UI, files) are the provisional part of the plugin API; the rest of src/ may change without
// notice. docs/PLUGIN-API.md lists every name.
//
//   app          the open project and what goes with it: doc, regen, selection, bus, ui, ...
//   actions      user operations: actions.run(id, input), actions.get(id), ...
//   checkSchema  checks a value against an action's input schema
//   commands     commands.get(id), commands.run(id)
//   lazy         a command's run that loads its module first: lazy(() => import('./x.js'), 'fn', ...args)
//   lazyTool     the same for a tool: lazyTool(() => import('./tool.js'), 'ToolClass', ...args)
//   listed, keyed, grouped   a point of a plugin's own that others add to (docs/PLUGINS.md, A plugin)
//   mirror       an object kept the same as a keyed point's entries
//   toBase64, fromBase64     bytes to text and back, as projects keep files
//
// The helpers in src/core/ that hold no state belong to the provisional part, imported from where
// they are: geom.js (2D geometry), vec3.js (3D vectors), clip.js (clipping), units.js (lengths and
// their units).
export { app } from './ctx.js';
export { actions, checkSchema } from './kernel/actions.js';
export { commands, lazy, lazyTool } from './kernel/commands.js';
export { listed, keyed, grouped, mirror } from './kernel/registries.js';
export { toBase64, fromBase64 } from './kernel/blobs.js';
