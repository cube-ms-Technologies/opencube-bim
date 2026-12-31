// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The names the app keeps things under, in the browser and in its files: one namespace, 'opencube', for
// every localStorage key ('opencube.prefs'), the IndexedDB database, the project's JSON (its `format`) and
// an object file's.
//
// An edition whose earlier builds used another namespace names it, in the kernel's "formerly" setting
// (docs/PLUGINS.md, Editions), and what those builds kept carries over: their localStorage keys are copied
// to the new ones that hold nothing yet (carryOverStorage, at start-up before any module reads one), their
// database is read wherever the new one holds nothing (src/kernel/store.js, idbKV's `legacy`), and the
// projects and objects they wrote open, to be saved under the new names. An edition that names none
// carries nothing over.
export const NS = 'opencube';
let former = '';

/** Take the edition's former namespace ('' or anything not a name: none). Set before the app's modules load (src/main.js). */
export function setFormerNamespace(name: unknown) {
  former = typeof name === 'string' && /^[a-z][a-z0-9-]*$/.test(name) && name !== NS ? name : '';
}
export const formerNamespace = () => former;

/** A localStorage key of the app's: 'opencube.<name>'. */
export const storageKey = (name: string) => `${NS}.${name}`;
/** How the names of the marks of opens under way start (src/io/openProject.js): each is the mark of the tab that wrote it, which ends it. */
export const OPENING_MARKS = 'opening:';
/** The browser database the app keeps projects in, and the former namespace's (null for none). */
export const DATABASE = NS;
export const formerDatabase = () => former || null;

/** The format a project's JSON says, and an object file's. */
export const PROJECT_FORMAT = 'opencube-bim';
export const OBJECT_FORMAT = `${NS}-object`;
/** The formats a file may say and still be read: the current one, then the former namespace's. */
export const projectFormats = (): string[] => [PROJECT_FORMAT, ...(former ? [former] : [])];
export const objectFormats = (): string[] => [OBJECT_FORMAT, ...(former ? [`${former}-family`] : [])];

// (a browser told to keep nothing of a site throws where the property is read)
const storage = () => { try { return globalThis.localStorage; } catch { return null; } };

/**
 * Copy what the former namespace kept in localStorage ('<former>.<name>') to the new keys
 * ('opencube.<name>') that hold nothing yet, but for the marks of opens under way (the tab that wrote
 * one ends it, under its own key). The old keys stay as they are: an earlier build open in another tab
 * still reads them. Returns how many keys were copied.
 */
export function carryOverStorage(ls: Storage | null | undefined = storage()): number {
  if (!former || !ls) return 0;
  let copied = 0;
  try {
    const from = `${former}.`;
    const keys: string[] = [];
    for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k?.startsWith(from) && !k.startsWith(from + OPENING_MARKS)) keys.push(k); }
    for (const k of keys) {
      const to = storageKey(k.slice(from.length));
      const val = ls.getItem(k);
      if (ls.getItem(to) === null && val !== null) { ls.setItem(to, val); copied++; }
    }
  } catch { /* storage unavailable: nothing to carry over */ }
  return copied;
}
