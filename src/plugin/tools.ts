// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API: tools: the base class, sketches, placing points, and the plane a view places on.
// Part of the plugin API with src/plugin.js. Provisional (docs/PLUGINS.md, What a plugin imports): a plugin
// may import what it exports, but any release may change it. The files it takes them from are the core's own.
// docs/PLUGIN-API.md lists every name (node tools/plugin-api.mjs --write).
export { viewWorkPlane } from '../kernel/api.js';
export { draftsIn, draftingHint } from '../tools/draw.js';
export { PointTool } from '../tools/place.js';
export { SKETCH, SketchTool, outerLoops } from '../tools/sketch.js';
export { Tool, opt } from '../tools/tool.js';

// Types of the core's that plugins use (types only: nothing runs). They keep their meaning as the names above do.
export type { Grip } from '../tools/select.js';
export type { SketchKind, SketchLine, SketchLoop, SketchShape, ToolTab } from '../tools/sketch.js';
export type { OverlayGfx, View3dController, ViewController } from '../tools/tool.js';
