// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Undo and Redo History: the named steps on the document's undo and redo stacks (src/model/doc.js),
// newest first, and stepping back or forward through several of them at once. Each step stays its
// own entry, so what was undone in one go can be redone one step at a time, or all together.
import type { Doc } from './doc.js';

/** Which stack: what Undo takes back, or what Redo brings back. */
export type HistoryWhich = 'undo' | 'redo';

export const HISTORY_SHOWN = 10;

/** The last `max` steps that Undo (which = 'undo') or Redo ('redo') would take, newest first: [{ name, index }]. */
export function historyList(doc: Doc, which: HistoryWhich = 'undo', max = HISTORY_SHOWN): { name: string; index: number }[] {
  const stack = which === 'redo' ? doc.redoStack : doc.undoStack;
  const out: { name: string; index: number }[] = [];
  for (let i = stack.length - 1; i >= 0 && out.length < max; i--) out.push({ name: stack[i].name || 'Edit', index: out.length });
  return out;
}

/** Undo (or redo) `n` steps in a row; returns the names of the steps taken, in the order they were taken. */
export function stepHistory(doc: Doc, which: HistoryWhich, n: number): string[] {
  const names: string[] = [];
  for (let i = 0; i < n; i++) {
    const name = which === 'redo' ? doc.redo() : doc.undo();
    if (!name) break;
    names.push(name);
  }
  return names;
}

export const undoSteps = (doc: Doc, n: number) => stepHistory(doc, 'undo', n);
export const redoSteps = (doc: Doc, n: number) => stepHistory(doc, 'redo', n);

/** What the status bar says after stepping: "Undid 3 steps: Wall, Door, Move". */
export function historyMessage(which: HistoryWhich, names: string[]): string {
  if (!names.length) return which === 'redo' ? 'Nothing to redo.' : 'Nothing to undo.';
  const verb = which === 'redo' ? 'Redid' : 'Undid';
  if (names.length === 1) return `${verb}: ${names[0]}`;
  return `${verb} ${names.length} steps: ${names.join(', ')}`;
}
