// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API: files: IFC values, the frames and rounding IFC readers work with, saving and opening, zip,
// the project file, DXF helpers.
// Part of the plugin API with src/plugin.js. Provisional (docs/PLUGINS.md, What a plugin imports): a plugin
// may import what it exports, but any release may change it. The files it takes them from are the core's own.
// docs/PLUGIN-API.md lists every name (node tools/plugin-api.mjs --write).
export { arcPoints } from '../io/dxf.js';
export { IDENT, fx, highOf, lowOf, round1, round2, round6 } from '../io/ifcMath.js';
export { E, I, PSET_PREFIX, T, bool, ident, ifcGuid, label, psetName, real } from '../io/ifcValues.js';
export { packProject, readProject } from '../io/projectFile.js';
export { pickFileToOpen, saveFile, unpack } from '../io/save.js';
export { zipFiles } from '../io/zip.js';

// Types of the core's that plugins use (types only: nothing runs). They keep their meaning as the names above do.
                                              
                                                   
