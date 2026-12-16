// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Editions: a manifest says which plugins a build loads and what the build is called.
//
//   { "id": "open",
//     "plugins": ["datums", "arch-walls", "https://example.org/my-plugin/index.js"],
//     "branding": { "name": "...", "about": "...", "links": [{ "label": "...", "url": "https://..." }] },
//     "my-plugin": { "anything": "the plugin of that id reads as its api.config" } }
//
// The kernel reads `id`, `plugins` and `branding`. Every other key is the configuration of the
// plugin it names. An entry of `plugins` is a plugin's id (its folder, with an index.js, under
// the base the plugins are loaded from) or the address of its module, so a third-party plugin is
// loaded from wherever it is served; a relative address is taken from that base.
//
// Loading is all or nothing: where a module cannot be loaded or is not a plugin, or a plugin
// requires one the manifest does not list, loadEdition throws a PluginError naming what is
// missing and nothing of the edition is started.
import { plugins, PluginError } from './plugins.js';
import type { PluginDef } from './plugins.js';

/** An edition's manifest (editions/<id>.json): its id, its plugins (ids or addresses), its branding, and each plugin's settings under its id. */
export interface EditionManifest {
  id: string;
  plugins: string[];
  /** What the build is called and says of itself (src/ui/brand.js reads it). */
  branding?: Record<string, unknown>;
  [pluginId: string]: unknown;
}
/** The edition that is loaded: its id, its branding and the ids of its plugins. */
export interface Edition { id: string; branding: Record<string, unknown>; plugins: string[] }

const OWN = new Set(['id', 'plugins', 'branding']);
const isAddress = (entry: string) => /[/:]|\.m?js$/.test(entry);
let current: Edition | null = null;

/** The edition that is loaded: { id, branding, plugins: [ids] }, or null before one is. */
export const edition = () => current;

/** What a manifest says for plugins: { [pluginId]: settings }, every key but the kernel's own. */
export const editionConfig = (manifest: Record<string, unknown> | null | undefined) => Object.fromEntries(Object.entries(manifest || {}).filter(([k]) => !OWN.has(k)));

/** Throws a PluginError when this is not an edition's manifest. */
export function checkManifest(manifest: unknown): EditionManifest {
  const bad: (why: string) => never = (why) => { throw new PluginError(`This is not an edition's manifest: ${why}.`); };
  const notRecord = (v: unknown) => typeof v !== 'object' || v === null || Array.isArray(v);
  if (notRecord(manifest)) bad('it is not a record');
  const m = manifest as Record<string, unknown>;
  if (typeof m.id !== 'string' || !m.id) bad('it has no id');
  const plugins = m.plugins;
  if (!Array.isArray(plugins) || plugins.some((p: unknown) => typeof p !== 'string' || !p)) bad('its plugins are not a list of ids and addresses');
  const ids = plugins as string[];
  const twice = ids.filter((p, i) => ids.indexOf(p) !== i);
  if (twice.length) bad(`it lists ${[...new Set(twice)].join(', ')} more than once`);
  if (m.branding !== undefined && notRecord(m.branding)) bad('its branding is not a record');
  // (every other key is the settings of a plugin, its api.config)
  const loose = Object.keys(m).filter((k) => !OWN.has(k) && notRecord(m[k]));
  if (loose.length) bad(`the settings it gives ${loose.join(', ')} are not a record`);
  return m as unknown as EditionManifest; // (checked above, field by field)
}

/**
 * Load an edition: import what its manifest lists, register the plugins and activate them.
 * base: where plugins are loaded from (an address ending in /); first: ids already registered
 * that are activated before them; load(url): how a module is imported (tests give their own).
 * Returns the edition: { id, branding, plugins: [ids] }.
 */
export async function loadEdition(manifest: EditionManifest, { base, first = [], load = (url) => import(url) }: { base?: string | URL; first?: string[]; load?: (url: string) => Promise<unknown> } = {}): Promise<Edition> {
  checkManifest(manifest);
  const defs: PluginDef[] = [], failed: string[] = [];
  await Promise.all(manifest.plugins.map(async (entry, i) => {
    let url = entry;
    try {
      url = new URL(isAddress(entry) ? entry : `${entry}/index.js`, base).href;
      const def = ((await load(url)) as { default?: PluginDef } | null)?.default; // (checked next)
      if (!def || typeof def.id !== 'string' || typeof def.activate !== 'function') throw new Error('its module does not export a plugin');
      if (!isAddress(entry) && def.id !== entry) throw new Error(`its module is the plugin '${def.id}'`);
      defs[i] = def;
    } catch (err) { failed.push(`${entry} (${(err as Error).message})`); }
  }));
  if (failed.length) throw new PluginError(`Cannot start: ${failed.length === 1 ? 'a plugin' : 'plugins'} of the ${manifest.id} edition could not be loaded: ${failed.join('; ')}`, failed);
  const ids = defs.map((def) => def.id);
  const twice = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (twice.length) throw new PluginError(`Cannot start: the ${manifest.id} edition loads ${[...new Set(twice)].join(', ')} more than once`, twice);
  for (const def of defs) plugins.register(def);
  await plugins.activate([...first, ...ids], { config: editionConfig(manifest) });
  current = { id: manifest.id, branding: manifest.branding || {}, plugins: ids };
  return current;
}
