// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Document store: where a project's snapshots and named versions are kept.
//
// A store is anything with these calls (all return Promises):
//
//   load(docId, { afterSeq })            -> { snapshot, seq, changes, ...info } | null
//       the latest snapshot (the project as JSON text), the sequence number it stands at and
//       the change sets sequenced after `afterSeq` that the store knows of
//   saveSnapshot(docId, snapshot, info)  -> version
//       info: { seq, name, user, time, ... }. With a name the snapshot is also kept as a named
//       version; without one it only replaces the latest snapshot (an autosave)
//   listVersions(docId)                  -> [{ id, name, user, time, seq, size }], newest first
//   loadVersion(docId, versionId)        -> { snapshot, seq, ...info } | null
//   deleteVersion(docId, versionId)
//   appendChanges(docId, changeSets)     keep change sets made after the latest snapshot
//
// LocalDocumentStore keeps everything in a key-value store: the browser's IndexedDB in the app
// (the autosave and the recent projects live there), a Map in tests. A store on a server only
// has to offer the same calls.
import type { ChangeSet } from './changes.js';

/** A key-value store: { get, set, delete }, all async. What get gives is whatever was set under the key. */
export interface KeyValueStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}
/** The list kept under key: what was set there, or [] where nothing (or something other than a list) is. */
export async function listAt<T>(kv: KeyValueStore, key: string): Promise<T[]> {
  const v = await kv.get(key);
  return Array.isArray(v) ? v : [];
}
/** What is said of a snapshot as it is saved: a name keeps it as a named version; anything else is kept with it. */
export interface SnapshotInfo { name?: string | null; user?: string; time?: number; seq?: number; [field: string]: unknown }
/** A named version of a project, as listVersions lists it. */
export interface VersionInfo { id: string; name: string; user: string; time: number; seq: number; size: number }
/** What saveSnapshot gives: the named version it kept, or for a snapshot with no name the same with no id or name. */
export type SavedSnapshot = VersionInfo | (Omit<VersionInfo, 'id' | 'name'> & { id: null; name: null });
/** A snapshot as load and loadVersion give it: the project as JSON text (snapshot), its sequence number, and what was said of it. */
export interface LoadedSnapshot extends SnapshotInfo { snapshot: unknown }
/** The latest snapshot as load gives it, with the change sets sequenced after it that the store knows of. */
export interface LoadedDocument extends LoadedSnapshot { seq: number; changes: Partial<ChangeSet>[] }
/** Where a project's snapshots and named versions are kept (the calls this file's header lists). */
export interface DocumentStore {
  load(docId: string, opts?: { afterSeq?: number }): Promise<LoadedDocument | null>;
  saveSnapshot(docId: string, snapshot: unknown, info?: SnapshotInfo): Promise<SavedSnapshot>;
  listVersions(docId: string): Promise<VersionInfo[]>;
  loadVersion(docId: string, versionId: string): Promise<LoadedSnapshot | null>;
  deleteVersion(docId: string, versionId: string): Promise<void>;
  appendChanges(docId: string, changeSets: Partial<ChangeSet>[]): Promise<void>;
}
/** A snapshot as LocalDocumentStore keeps it: the project's JSON text and what was said of it. */
interface StoredSnapshot extends SnapshotInfo { json: string }

/** A key-value store in memory: { get, set, delete }, all async. */
export function memoryKV(): KeyValueStore {
  const m: Map<string, unknown> = new Map();
  return {
    async get(key) { return m.get(key); },
    async set(key, value) { m.set(key, value); },
    async delete(key) { m.delete(key); },
  };
}

/**
 * A key-value store in the browser's IndexedDB (one object store, 'kv'). A key missing in
 * `name` is read from `legacy` when that database exists, so data kept under an older name
 * carries over (src/kernel/namespace.js); with one, a deleted key is kept as null, so the older
 * value does not show through again. Storage that is not available makes every call a no-op:
 * saving is best effort; a write the browser refuses (its storage full) fails.
 */
export function idbKV(name: string, { legacy = null }: { legacy?: string | null } = {}): KeyValueStore {
  const open = (db: string): Promise<IDBDatabase> => new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open(db, 1); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  let hasLegacy: Promise<boolean> | null = null;
  const legacyThere = () => (hasLegacy ||= !legacy ? Promise.resolve(false)
    : Promise.resolve(indexedDB.databases?.()).then((l) => !!l?.some((d) => d.name === legacy)).catch(() => false));
  const rawGet = async (db: string, key: string) => {
    try {
      const d = await open(db);
      try {
        return await new Promise((res) => { const r = d.transaction('kv').objectStore('kv').get(key); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
      } finally { d.close(); }
    } catch { return null; }
  };
  const write = async (fn: (store: IDBObjectStore) => void) => {
    let d: IDBDatabase;
    try { d = await open(name); } catch { return; } // (storage unavailable)
    // a transaction the browser aborts, as when the storage quota is full, fails the write: it never
    // hangs, and the caller hears of it (an autosave whose change sets were not kept writes a snapshot)
    try {
      await new Promise<void>((res, rej) => {
        const tx = d.transaction('kv', 'readwrite');
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error || new Error('The browser did not keep what was written.'));
        fn(tx.objectStore('kv'));
      });
    } finally { d.close(); }
  };
  return {
    async get(key) {
      const v = await rawGet(name, key);
      if (v !== undefined || !legacy || !(await legacyThere())) return v; // a stored null (removed) stays removed
      return rawGet(legacy, key);
    },
    set: (key, value) => write((s) => s.put(value, key)),
    delete: (key) => write((s) => (legacy ? s.put(null, key) : s.delete(key))),
  };
}

const textOf = (snapshot: unknown) => (typeof snapshot === 'string' ? snapshot : JSON.stringify(snapshot));

export class LocalDocumentStore implements DocumentStore {
  declare kv: KeyValueStore;
  declare versionSaves: Map<string, Promise<unknown>>;
  constructor(kv: KeyValueStore = memoryKV()) { this.kv = kv; this.versionSaves = new Map(); }

  async load(docId: string, { afterSeq = 0 }: { afterSeq?: number } = {}): Promise<LoadedDocument | null> {
    const cur = (await this.kv.get(docId)) as StoredSnapshot | undefined; // (what saveSnapshot set)
    if (!cur) return null;
    const { json, ...info } = cur;
    const log: Partial<ChangeSet>[] = await listAt(this.kv, `${docId}/changes`);
    return { ...info, snapshot: json, seq: info.seq || 0, changes: log.filter((s) => (s.seq || 0) > Math.max(afterSeq, info.seq || 0)) };
  }

  async saveSnapshot(docId: string, snapshot: unknown, info: SnapshotInfo = {}): Promise<SavedSnapshot> {
    const json = textOf(snapshot);
    const { name, ...rest } = info;
    const entry = { ...rest, time: info.time ?? Date.now(), seq: info.seq || 0, json };
    if (name !== undefined && name !== null) {
      // a named version: kept beside the latest snapshot, listed with who and when (the versions of a
      // project are saved one after another: two saved at once would take the same number)
      const save = async () => {
        const list: VersionInfo[] = await listAt(this.kv, `${docId}/versions`);
        const n = list.reduce((m, v) => Math.max(m, Number(String(v.id).slice(1)) || 0), 0) + 1;
        const version: VersionInfo = { id: `v${n}`, name: String(name), user: info.user || '', time: entry.time, seq: entry.seq, size: json.length };
        await this.kv.set(`${docId}/v/${version.id}`, { ...version, json });
        await this.kv.set(`${docId}/versions`, [version, ...list]);
        return version;
      };
      const next = (this.versionSaves.get(docId) || Promise.resolve()).then(save);
      this.versionSaves.set(docId, next.catch(() => {}));
      return next;
    }
    await this.kv.set(docId, entry);
    // change sets the snapshot already holds are no longer needed
    const log: Partial<ChangeSet>[] = await listAt(this.kv, `${docId}/changes`);
    if (log.length) await this.kv.set(`${docId}/changes`, log.filter((s) => (s.seq || 0) > entry.seq));
    return { id: null, name: null, user: info.user || '', time: entry.time, seq: entry.seq, size: json.length };
  }

  async listVersions(docId: string): Promise<VersionInfo[]> {
    return listAt(this.kv, `${docId}/versions`);
  }

  async loadVersion(docId: string, versionId: string): Promise<LoadedSnapshot | null> {
    const v = (await this.kv.get(`${docId}/v/${versionId}`)) as (StoredSnapshot & VersionInfo) | undefined; // (what saveSnapshot set)
    if (!v) return null;
    const { json, ...info } = v;
    return { ...info, snapshot: json };
  }

  async deleteVersion(docId: string, versionId: string) {
    const list: VersionInfo[] = await listAt(this.kv, `${docId}/versions`);
    await this.kv.set(`${docId}/versions`, list.filter((v) => v.id !== versionId));
    await this.kv.delete(`${docId}/v/${versionId}`);
  }

  async appendChanges(docId: string, sets: Partial<ChangeSet>[]) {
    const log: Partial<ChangeSet>[] = await listAt(this.kv, `${docId}/changes`);
    await this.kv.set(`${docId}/changes`, [...log, ...sets]);
  }
}
