// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The keys that run commands: what a key is, which ones cannot be used, and the shortcuts a person chose,
// kept in this browser over the ones the app and its plugins come with. A command keeps the keys it was
// given until some are chosen for it; a key chosen for one command is no longer another's by default.
// There are three kinds, each with its own choices, so that changing how shortcuts are typed (File > Set Up
// the Interface) changes none of them: letters typed one after another (WA), one letter (W), and a function
// key or a key held with Ctrl or Alt (F8, Ctrl+Shift+E; Ctrl is also a Mac's Command key).
// src/kernel/commands.js answers what a command's keys are now; src/ui/shortcutsUI.js is where they are chosen.
import { app } from '../ctx.js';

export type KeyKind = 'pairs' | 'single' | 'chords';
/** The keys chosen: by kind, a command's id and its keys (none: it has no shortcut of that kind). */
export type Shortcuts = { readonly [kind in KeyKind]?: { readonly [commandId: string]: readonly string[] } };
export const KEY_KINDS: readonly KeyKind[] = ['pairs', 'single', 'chords'];

/** The tool each letter starts in the one-letter style. A command that an edition leaves out leaves its letter free. */
export const LETTERS: { readonly [letter: string]: string } = {
  A: 'align', B: 'beam', C: 'column', D: 'door', F: 'floor', G: 'grid', I: 'dim', K: 'copy', L: 'dline', M: 'move', N: 'window',
  O: 'offset', Q: 'rotate', R: 'room', S: 'stair', T: 'text', U: 'roof', W: 'wall', X: 'trim', Z: 'zoomFit',
};
/** The commands run with Ctrl held, whoever registers them (Print is a plugin's). */
const HELD: { readonly [key: string]: string } = {
  'Ctrl+Z': 'undo', 'Ctrl+Y': 'redo', 'Ctrl+Shift+Z': 'redo', 'Ctrl+S': 'save', 'Ctrl+Shift+S': 'saveAs', 'Ctrl+O': 'open',
  'Ctrl+C': 'copyClipboard', 'Ctrl+X': 'cutClipboard', 'Ctrl+V': 'paste', 'Ctrl+P': 'print', 'Ctrl+A': 'selectAllVisible',
};

const F_KEY = /^F([1-9]|1[0-2])$/;
const CHORD = /^((Ctrl|Alt)\+(Shift\+)?([A-Z0-9]|F([1-9]|1[0-2]))|(Shift\+)?F([1-9]|1[0-2]))$/;

/** What kind of key this is, or null when it is none. */
export function kindOf(key: string): KeyKind | null {
  if (CHORD.test(key)) return 'chords';
  if (/^[A-Z]$/.test(key)) return 'single';
  return /^[A-Z0-9]{2,3}$/.test(key) ? 'pairs' : null;
}

/** The function key pressed, or the key held with Ctrl or Alt, as it is written here (Ctrl+Shift+E); '' for any other. */
export function chordOf(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): string {
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.altKey) return ''; // (AltGr on many keyboards, which types a character)
  // (a letter by what it types, so that it is where the keyboard shows it; by its place where Alt, Shift or another
  // alphabet makes it type something else)
  const base = F_KEY.test(e.key) ? e.key : /^[a-z0-9]$/i.test(e.key) ? e.key.toUpperCase() : /^(?:Key|Digit)([A-Z0-9])$/.exec(e.code ?? '')?.[1];
  if (!base || !(ctrl || e.altKey || F_KEY.test(base))) return '';
  return `${ctrl ? 'Ctrl+' : e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${base}`;
}

/** Keys a browser or the system keeps for itself: the page is not told of them, or cannot stop what they do. */
const KEPT = new Set([
  'Ctrl+N', 'Ctrl+T', 'Ctrl+W', 'Ctrl+Q', 'Ctrl+Shift+N', 'Ctrl+Shift+T', 
  'Ctrl+Shift+W', 'Ctrl+Shift+Q', 'Ctrl+Shift+P', 'Ctrl+F4', 'Alt+F4', 'F11',
]);
/** What a browser does with a key when the app does not take it. */
const BROWSER: { readonly [key: string]: string } = {
  F1: 'opens its help', F3: 'finds in the page', F5: 'loads the page again', F12: 'opens its developer tools', 'Ctrl+R': 'loads the page again',
  'Ctrl+F': 'finds in the page', 'Ctrl+L': 'goes to the address', 'Alt+D': 'goes to the address', 'Ctrl+D': 'adds a bookmark', 'Ctrl+0': 'resets the zoom',
};

/** Why a key cannot be a shortcut, or '' when it can. */
export function refusal(key: string): string {
  if (!kindOf(key)) return `${key || 'That'} is not a shortcut.`;
  if (KEPT.has(key)) return `${key} belongs to the browser, which does not pass it on.`;
  if (key === 'Ctrl+K') return 'Ctrl+K always opens the command search.';
  if (key === 'F2') return 'F2 always renames, or opens the command line\'s history.';
  return '';
}
/** What to know before using a key, or ''. */
export const caution = (key: string): string => (BROWSER[key] ? `In a browser ${key} ${BROWSER[key]}. Over a view it will run this instead.` : '');

/** Whether two keys of a kind cannot both be used: the same, or letters that begin the other, which would run first. */
export const clash = (kind: KeyKind, a: string, b: string): boolean => a === b || (kind === 'pairs' && (a.startsWith(b) || b.startsWith(a)));

const MOST = 2000, MOST_KEYS = 8, LONGEST_ID = 120;
/**
 * Shortcuts from a file or from storage, with only what can be used: each key valid, and one command's alone.
 * `left` counts the keys left out. A command that is not here is kept: its plugin may come later.
 */
export function readShortcuts(raw: unknown): { shortcuts: Shortcuts; left: number } {
  const shortcuts: { [kind in KeyKind]?: { [id: string]: string[] } } = {};
  let left = 0;
  for (const kind of KEY_KINDS) {
    const given = (raw as { [k: string]: unknown } | null | undefined)?.[kind];
    if (!given || typeof given !== 'object' || Array.isArray(given)) continue;
    const used: string[] = [], out: [string, string[]][] = [];
    for (const [id, list] of Object.entries(given).slice(0, MOST)) {
      if (!Array.isArray(list) || !id || id.length > LONGEST_ID || id === '__proto__') { left++; continue; }
      const keys: string[] = [];
      for (const k of list.slice(0, MOST_KEYS) as unknown[]) {
        if (typeof k === 'string' && kindOf(k) === kind && !refusal(k) && !used.some((u) => clash(kind, u, k))) { keys.push(k); used.push(k); } else left++;
      }
      if (keys.length || !list.length) out.push([id, keys]); // (an empty list is a choice: no shortcut)
    }
    if (out.length) shortcuts[kind] = Object.fromEntries(out);
  }
  return { shortcuts, left };
}

let seen: unknown, chosen: Shortcuts = {};
/** The shortcuts chosen in this browser. */
export function chosenKeys(): Shortcuts {
  const raw = app.prefs?.shortcuts;
  if (raw !== seen) { seen = raw; chosen = readShortcuts(raw).shortcuts; }
  return chosen;
}

/** The keys of a kind that a command comes with: `given`, what it was registered with, and the app's own. */
export function defaultKeys(id: string, kind: KeyKind, given: readonly string[]): string[] {
  if (kind === 'single') return Object.keys(LETTERS).filter((l) => LETTERS[l] === id);
  const own = given.filter((k) => CHORD.test(k) === (kind === 'chords'));
  return [...new Set(kind === 'pairs' ? own : [...Object.keys(HELD).filter((k) => HELD[k] === id), ...own])];
}

/** The keys of a kind that run a command now. `has` says whether a command is there: one that is not holds no key. */
export function keysNow(id: string, kind: KeyKind, given: readonly string[], has: (id: string) => boolean): string[] {
  const mine = chosenKeys()[kind] ?? {};
  if (Object.hasOwn(mine, id)) return [...mine[id]];
  const taken = Object.keys(mine).filter(has).flatMap((other) => mine[other]);
  return defaultKeys(id, kind, given).filter((k) => !taken.some((t) => clash(kind, t, k)));
}

/**
 * The shortcuts with other keys for a command, or its own again (`keys` as it comes with them). A command that had
 * chosen one of them gives it up, and one left with none by that goes back to its own.
 */
export function withKeys(all: Shortcuts, kind: KeyKind, id: string, keys: readonly string[], own: readonly string[]): Shortcuts {
  const next: [string, readonly string[]][] = [];
  for (const [other, list] of Object.entries(all[kind] ?? {})) {
    if (other === id) continue;
    const rest = list.filter((k) => !keys.some((n) => clash(kind, n, k)));
    if (rest.length || !list.length) next.push([other, rest]);
  }
  if (JSON.stringify(keys) !== JSON.stringify(own)) next.push([id, keys]);
  return { ...all, [kind]: Object.fromEntries(next) };
}
