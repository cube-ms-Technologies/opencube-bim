// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The two shapes every contribution point is made of. Whatever is registered comes with a function
// that takes it back out again, so a plugin can be unloaded cleanly.
import type { Disposer } from '../plugin-api/core.js';
import { entryIn } from '../core/lists.js';

/** A point with one value per key (keyed): what is registered under each key, and who hears of changes. */
export interface Keyed<T> {
  /** The point's name, as its errors say it. */
  readonly name: string;
  /** Adds `value` under `key`; throws when the key is empty or taken. */
  register(key: string, value: T): Disposer;
  /** What is registered under `key` (none for a missing key). */
  get(key: string | null | undefined): T | undefined;
  has(key: string): boolean;
  keys(): string[];
  values(): T[];
  entries(): [string, T][];
  readonly size: number;
  /** Hear of every key registered or taken out. */
  onChange(fn: (key: string) => void): () => boolean;
}

/** A point of any number of values, in the order they were added (listed). */
export interface Listed<T> {
  /** The point's name. */
  readonly name: string;
  add(value: T): Disposer;
  all(): T[];
  readonly size: number;
  /** Hear of every value added or taken out. */
  onChange(fn: () => void): () => boolean;
}

/** A point of several values per key, in the order they were added (grouped). */
export interface Grouped<T> {
  /** The point's name. */
  readonly name: string;
  add(key: string, value: T): Disposer;
  /** The values under `key` (a new list; empty when there are none). */
  of(key: string): T[];
  keys(): string[];
  readonly size: number;
  /** Hear of every key a value was added under or taken out of. */
  onChange(fn: (key: string) => void): () => boolean;
}

/** One value per key: register(key, value) -> disposer; get, has, keys, values, entries, size. */
export function keyed<T>(name: string): Keyed<T> {
  const map: Map<string, T> = new Map();
  const listeners: Set<(key: string) => void> = new Set();
  const changed = (key: string) => { for (const fn of [...listeners]) fn(key); };
  return {
    name,
    register(key, value) {
      if (key === undefined || key === null || key === '') throw new TypeError(`${name}.register: a key is needed`);
      if (map.has(key)) throw new Error(`${name}: '${key}' is already registered`);
      map.set(key, value);
      changed(key);
      return () => { if (map.get(key) === value) { map.delete(key); changed(key); } };
    },
    get: (key) => map.get(key as string),
    has: (key) => map.has(key),
    keys: () => [...map.keys()],
    values: () => [...map.values()],
    entries: () => [...map.entries()],
    get size() { return map.size; },
    /** Hear of every key registered or taken out: onChange(fn(key)) -> disposer. */
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/** Any number of values, in the order they were added: add(value) -> disposer; all(), size. */
export function listed<T>(name: string): Listed<T> {
  const list: T[] = [];
  const listeners: Set<() => void> = new Set();
  const changed = () => { for (const fn of [...listeners]) fn(); };
  return {
    name,
    add(value) {
      list.push(value);
      changed();
      return () => { const i = list.indexOf(value); if (i >= 0) { list.splice(i, 1); changed(); } };
    },
    all: () => [...list],
    get size() { return list.length; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/** Several values per key, in the order they were added: add(key, value) -> disposer; of(key). */
export function grouped<T>(name: string): Grouped<T> {
  const map: Map<string, T[]> = new Map();
  const listeners: Set<(key: string) => void> = new Set();
  const changed = (key: string) => { for (const fn of [...listeners]) fn(key); };
  return {
    name,
    add(key, value) {
      entryIn(map, key, () => []).push(value);
      changed(key);
      return () => { const l = map.get(key); const i = l ? l.indexOf(value) : -1; if (l && i >= 0) { l.splice(i, 1); if (!l.length) map.delete(key); changed(key); } };
    },
    of: (key) => [...(map.get(key) || [])],
    keys: () => [...map.keys()],
    get size() { return map.size; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/**
 * Keep a plain object in step with a keyed registry: target[key] = pick(value, key) for every key
 * where pick gives something. For code that looks things up in a table by key.
 */
export function mirror<T>(reg: Keyed<T>, target?: Record<string, T>): Record<string, T>;
export function mirror<T, V>(reg: Keyed<T>, target: Record<string, V> | undefined, pick: (value: T, key: string) => V | undefined): Record<string, V>;
export function mirror(reg: Keyed<unknown>, target: Record<string, unknown> = {}, pick: (value: unknown, key: string) => unknown = (v) => v) {
  const set = (key: string) => {
    const v = reg.has(key) ? pick(reg.get(key), key) : undefined;
    if (v === undefined) delete target[key]; else target[key] = v;
  };
  for (const key of reg.keys()) set(key);
  reg.onChange(set);
  return target;
}
