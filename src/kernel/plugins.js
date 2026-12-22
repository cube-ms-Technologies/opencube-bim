// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Plugins: every feature of the app is one, added through the contribution points (api.js).
//
//   registerPlugin({
//     id: 'mep-hvac',
//     version: '1.0.0',
//     requires: ['mep-core'],          // loaded first; the app does not start without them
//     optional: ['io-ifc-export'],     // loaded first when present: api.has('io-ifc-export')
//     schemaVersion: 1,                // the version of the records this plugin writes (1 when not said)
//     migrate(json, from) { ... },     // optional: a project written at an older schemaVersion, brought up to date
//     activate(api) { ... },           // registers what the plugin brings
//     deactivate() { ... },            // optional; what was registered through api is removed anyway
//   });
//
// A saved project records which plugins wrote it and at which schemaVersion (plugins.written()).
// When one is opened (plugins.opening), a plugin whose records in the file are older gets its
// migrate(json, from) called on the project's JSON before it is loaded: `from` is the file's
// schemaVersion, and records are replaced, not changed in place (they may be frozen). Records newer
// than the plugin here are kept and shown, and the document refuses to change them.
import { pluginApi, projectOpening } from './api.js';
                                           
                                                      
                                                      
                                                             

/** A plugin as registerPlugin takes it: what its index exports (docs/PLUGINS.md), and kernel: true for the kernel's own part (src/builtin.js). */
                                                      
/** A plugin as it is known: its definition with its version, schemaVersion, requires and optional filled in. */
                                                                                                                                           

const known                           = new Map();   // id -> definition
const active                                                           = new Map();  // id -> { def, disposers }
const extra                             = {};          // contribution points that live outside the kernel (commands)

export class PluginError extends Error {
  /** What is missing, in words: a plugin and why it is needed, for each. */
                            
                       
  constructor(message        , missing           = []) { super(message); this.name = 'PluginError'; this.missing = missing; }
}

/** Make a plugin known. Returns its definition. */
export function registerPlugin(def           )              {
  if (!def || typeof def.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(def.id)) throw new TypeError(`registerPlugin: '${def?.id}' is not a plugin id (lowercase letters, digits and dashes)`);
  if (typeof def.activate !== 'function') throw new TypeError(`registerPlugin('${def.id}'): activate(api) is needed`);
  const entry = { version: '0.0.0', schemaVersion: 1, requires: [], optional: [], ...def };
  if (!Number.isInteger(entry.schemaVersion) || entry.schemaVersion < 1) throw new TypeError(`registerPlugin('${def.id}'): schemaVersion is a whole number from 1 up`);
  if (entry.migrate !== undefined && typeof entry.migrate !== 'function') throw new TypeError(`registerPlugin('${def.id}'): migrate is a function (json, from)`);
  known.set(entry.id, entry);
  return entry;
}

/**
 * `ids` in the order to activate them: each after what it requires, and after its optional
 * plugins that are among them. Throws a PluginError naming every required plugin that is missing.
 */
export function pluginOrder(ids                   , defs                                                                = known) {
  const want = new Set(ids);
  const missing           = [];
  for (const id of want) {
    const def = defs.get(id);
    if (!def) { missing.push(`${id} (not found)`); continue; }
    for (const r of def.requires || []) if (!want.has(r)) missing.push(`${r} (required by ${id})`);
  }
  if (missing.length) throw new PluginError(`Cannot start: missing ${missing.length === 1 ? 'plugin' : 'plugins'} ${missing.join(', ')}`, missing);
  const out           = [], state                               = new Map();
  const visit = (id        , path          ) => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'open') throw new PluginError(`Plugins depend on each other in a circle: ${[...path, id].join(' -> ')}`);
    state.set(id, 'open');
    const def = defs.get(id);
    if (!def) throw new PluginError(`Cannot start: missing plugin ${id} (not found)`, [id]);
    for (const dep of [...(def.requires || []), ...(def.optional || []).filter((o) => want.has(o))]) visit(dep, [...path, id]);
    state.set(id, 'done');
    out.push(id);
  };
  for (const id of ids) visit(id, []);
  return out;
}

export const plugins = {
  register: registerPlugin,
  get: (id        ) => known.get(id) || null,
  known: () => [...known.keys()],
  /** The plugins that are active, in the order they were activated: [{ id, version, schemaVersion }]. */
  active: () => { return [...active.values()].map(({ def }) => ({ id: def.id, version: def.version, schemaVersion: def.schemaVersion })); },
  /** What a saved project says of the plugins that wrote it: { [id]: { version, schema } } (the kernel's own part, src/builtin.js, is left out). */
  written: () => Object.fromEntries([...active.values()].filter(({ def }) => !def.kernel).map(({ def }) => [def.id, { version: def.version, schema: def.schemaVersion }])),
  /**
   * A project's JSON about to be loaded. `by` is what the file says of its plugins (null in a file
   * that does not record it: every plugin at schema 1). Each active plugin whose records in the
   * file are older migrates them; returns the ids of the plugins whose records are newer.
   */
  opening(json             , by                                             = null) {
    const newer              = new Set();
    for (const { def } of active.values()) {
      const from = by?.[def.id]?.schema ?? 1;
      if (from > def.schemaVersion) newer.add(def.id);
      else if (from < def.schemaVersion && def.migrate) def.migrate(json, from);
    }
    // what else is done to a project as it is opened (project.opening in ./api.js)
    for (const step of projectOpening.all()) step(json);
    return newer;
  },
  isActive: (id        ) => active.has(id),
  /** How many things an active plugin has registered through its api: what is taken out again when it is unloaded. */
  registered: (id        ) => active.get(id)?.disposers.length || 0,

  /** A contribution point that lives outside the kernel: provide(name, (track, plugin) => api part). */
  provide(name        , make            ) { extra[name] = make; },

  /** Activate these plugins (and nothing else) in dependency order. config: { [pluginId]: settings }. */
  async activate(ids                   , { config = {} }                                       = {}) {
    const all = [...new Set([...active.keys(), ...ids])];
    for (const id of pluginOrder(all)) {
      if (active.has(id)) continue;
      const def = known.get(id);
      if (!def) throw new PluginError(`Cannot start: missing plugin ${id} (not found)`, [id]);
      const { api, disposers } = pluginApi(def, { config: (config[id] || {})                           , has: (other) => active.has(other), extra });
      try {
        await def.activate(api);
      } catch (err) {
        for (const off of disposers.reverse()) { try { off(); } catch { /* keep taking the rest out */ } }
        throw new PluginError(`Plugin '${id}' could not start: ${(err         ).message}`);
      }
      active.set(id, { def, disposers });
    }
    return plugins.active();
  },

  /** Unload a plugin: everything it registered is taken back out. Refused while another active plugin requires it. */
  async deactivate(id        ) {
    const entry = active.get(id);
    if (!entry) return false;
    const needs = [...active.values()].filter(({ def }) => (def.requires || []).includes(id)).map(({ def }) => def.id);
    if (needs.length) throw new PluginError(`'${id}' is required by ${needs.join(', ')}`);
    try { await entry.def.deactivate?.(); } finally {
      for (const off of entry.disposers.reverse()) { try { off(); } catch (err) { console.warn(`plugin ${id}: could not undo a registration`, err); } }
      active.delete(id);
    }
    return true;
  },

  /** Unload everything, last activated first (tests). */
  async reset() {
    for (const id of [...active.keys()].reverse()) {
      const entry = active.get(id);
      if (!entry) continue;
      try { await entry.def.deactivate?.(); } catch { /* still take its registrations out */ }
      for (const off of entry.disposers.reverse()) { try { off(); } catch { /* next */ } }
      active.delete(id);
    }
  },
};
