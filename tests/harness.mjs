// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Makes the browser ES modules importable from Node (module.registerHooks: 22.15 or later; the tests, which run TypeScript, need 22.18).
// Import this first, then load app modules with dynamic import():
//   await import('./harness.mjs');
//   const { newProject } = await import('../src/model/template.js');
// (tools/overlay.mjs resolves "three" as the browser import map does, and the modules of an overlay,
// OPENCUBE_OVERLAY, with this repository's; locate() and list() find the files of both)
import { createRequire } from 'node:module';
import { OVERLAY, locate, list } from '../tools/overlay.mjs';

const root = new URL('../', import.meta.url);

// ClipperLib is loaded as a classic script in the browser (window.ClipperLib).
globalThis.window = globalThis;
const require = createRequire(import.meta.url);
globalThis.ClipperLib = require('../vendor/clipper.js');

export const ROOT = root;
export { OVERLAY, locate, list };

// Tests run with the document's records frozen: code that changes a record directly, instead of
// through a transaction, throws where it happens.
const { Doc } = await import('../src/model/doc.js');
Doc.strict = true;

// The edition the tests run in, loaded as the app loads one at start-up (src/main.js, src/app.js):
// its name first, then the kernel's own part, then the plugins its manifest lists. It is the one
// OPENCUBE_TEST_EDITION names, else the open edition (or, without one, the first edition there is). An overlay's
// editions count as this repository's.
const { readFileSync, existsSync } = await import('node:fs');
const only = () => list('editions').filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5));
const editionName = process.env.OPENCUBE_TEST_EDITION || (existsSync(locate('editions/open.json')) ? 'open' : only()[0]);
export const EDITION = JSON.parse(readFileSync(locate(`editions/${editionName}.json`), 'utf8'));
const { setBranding } = await import('../src/ui/brand.js');
setBranding(EDITION.branding);
const { setFormerNamespace } = await import('../src/kernel/namespace.js');
setFormerNamespace(EDITION.kernel?.formerly);
const { plugins } = await import('../src/kernel/plugins.js');
const { loadEdition } = await import('../src/kernel/editions.js');
const kernelOwn = (await import('../src/builtin.js')).default;
plugins.register(kernelOwn);
await loadEdition(EDITION, { base: new URL('plugins/', root), first: [kernelOwn.id] });

// The plugins that depend on one, from what each says it requires, so that a test of a plugin alone
// names none of the others (an edition, or a repository built on this one, may have more of them).
const requiresOf = (id) => plugins.get(id)?.requires || [];
/** The active plugins that require `id` themselves: those its unloading is refused for. */
export const requirers = (id) => plugins.active().map((p) => p.id).filter((p) => requiresOf(p).includes(id));
/** The active plugins that require `id`, themselves or through others, last activated first: the order they unload in. */
export function dependants(id) {
  const found = new Set();
  const visit = (x) => { for (const p of requirers(x)) if (!found.has(p)) { found.add(p); visit(p); } };
  visit(id);
  return plugins.active().map((p) => p.id).filter((p) => found.has(p)).reverse();
}
