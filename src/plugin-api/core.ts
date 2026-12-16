// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What every point of the plugin API is made of: a registration that can be taken back, and the
// shape of a point with one value per key (src/kernel/registries.js, keyed).

/** What a registration returns: calling it takes the registration out again. */
export type Disposer = () => void;

/** A contribution point with one value per key, such as `api.tools` or `api.panels`. */
export interface KeyedPoint<T> {
  /** Adds `value` under `key`. Throws when the key is empty or already registered. */
  register(key: string, value: T): Disposer;
  /** The value registered under `key`, by this plugin or any other. */
  get(key: string): T | undefined;
  /** Whether anything is registered under `key`. */
  has(key: string): boolean;
  /** Every key registered, in the order they were added. */
  keys(): string[];
}

/** The plugin's own id and version, as `api.plugin` gives them (version '0.0.0' when it says none). */
export interface PluginIdentity {
  /** Lowercase letters, digits and dashes; the name of the plugin's folder. */
  readonly id: string;
  /** The plugin's version, such as '1.0.0'. */
  readonly version: string;
}
