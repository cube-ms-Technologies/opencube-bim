// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An object's file: what Save writes (.ocobj, its JSON: families-runtime/eval.js serializeFamily) and what
// Load Object takes. An edition whose earlier builds wrote objects under another extension names it in
// this plugin's settings ("object-editor": { "alsoOpens": [".ext"] }), and Load Object takes those too.
export const OBJECT_EXT = '.ocobj';
let alsoOpens: string[] = [];
/** Take the edition's settings for this plugin (api.config). */
export function setObjectFileConfig(config: { alsoOpens?: unknown } | null | undefined) {
  alsoOpens = (Array.isArray(config?.alsoOpens) ? config.alsoOpens : []).filter((x): x is string => typeof x === 'string' && /^\.[a-z0-9]+$/i.test(x) && x !== OBJECT_EXT);
}
/** The extensions Load Object takes (besides a .zip holding one). */
export const objectFileExts = () => [OBJECT_EXT, ...alsoOpens, '.json'];
