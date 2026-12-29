// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The projects this browser keeps, as the start screen lists them: its autosaves and its recent projects
// (src/ui/files.js writes both) made into one list, newest first, with each project once.
import type { Doc } from '../model/doc.js';

/** An autosave as their list says it (files.autosaves): its key in the store, and what it is of. */
export interface AutosaveEntry {
  key: string; title?: string; user?: string; seq?: number; time?: number; elements?: number; unsaved?: boolean;
  /** Which project it is (projectId). An autosave an earlier build wrote has none. */
  project?: string;
}
/**
 * A project of Recent projects, as this browser keeps it: which project it is (projectId), its name and number,
 * when, and its JSON text; and, where this build wrote it, the open document it was kept from (session), whether that
 * held work that is in no file, and how many elements.
 */
export interface RecentProject {
  id?: string; name: string; number?: string; time: number; json: string; session?: string; unsaved?: boolean; elements?: number;
}
/** What is said of a recent project without its text, which stays in storage until it is opened. */
export type RecentEntry = Omit<RecentProject, 'json'>;
/** A project the browser keeps, as the start screen lists it: from its autosave, or from the recent projects. */
export interface KeptProject {
  name: string; time: number; elements?: number;
  /** It holds work that is in no file. */
  unsaved: boolean;
  project?: string; session?: string; autosave?: AutosaveEntry; recent?: RecentEntry;
}

/** The key an open document's autosave has in the store. */
export const autosaveKey = (session: string) => `autosave:${session}`;
/** The session of the open document an autosave is of ('' for the one slot of older builds). */
export const sessionOf = (key: string) => /^autosave:(.+)$/.exec(key)?.[1] ?? '';

// Which project an entry is: the id of its first element (the first storey of a new project), which its file
// keeps, so that two projects of one name are two entries. (An entry an earlier build kept has none: it is told
// by its name.)
export const projectId = (doc: Doc): string | undefined => doc.c.elements.keys().next().value;
/** Are two of Recent projects one project? */
export const sameRecent = (a: RecentEntry, b: RecentEntry) => (a.id && b.id ? a.id === b.id : a.name === b.name);

// Are two entries of the start screen copies of one project? A copy saved under another name keeps the ids, so the
// name counts too. A project made afresh each time, as the sample is, has new ids: with nothing unsaved in either,
// and as many elements, two are one.
function sameProject(a: KeptProject, b: KeptProject): boolean {
  if (a.name !== b.name) return false;
  if (!a.project || !b.project || a.project === b.project) return true;
  return !a.unsaved && !b.unsaved && a.elements !== undefined && a.elements === b.elements;
}

/**
 * The projects the browser keeps, newest first, each once. An autosave and a recent project kept from the same open
 * document are one, the newer. Of a project's other copies only the newest is listed, but for an autosave with
 * work that is in no file, which is always listed. `open`: the sessions of what is open now, which are left out.
 */
export function keptProjects(autosaves: readonly AutosaveEntry[], recent: readonly RecentEntry[], open: readonly string[] = []): KeptProject[] {
  const all: KeptProject[] = [
    ...autosaves.map((a) => ({
      name: a.title || 'Project', time: a.time || 0, elements: a.elements, unsaved: !!a.unsaved, project: a.project, session: sessionOf(a.key), autosave: a,
    })),
    ...recent.map((r) => ({
      name: r.name || 'Project', time: r.time || 0, elements: r.elements, unsaved: !!r.unsaved, project: r.id, session: r.session, recent: r,
    })),
  ].filter((p) => !p.session || !open.includes(p.session));
  all.sort((a, b) => b.time - a.time);
  const out: KeptProject[] = [];
  for (const p of all) {
    const twin = p.session ? out.find((x) => x.session === p.session) : undefined;
    if (twin) { twin.autosave ??= p.autosave; continue; } // (its newer copy is listed: this one's slot is still its own)
    if (!(p.unsaved && p.autosave) && out.some((x) => sameProject(x, p))) continue;
    out.push(p);
  }
  return out;
}

/** When something was kept, in words: "Today, 09:42", "Yesterday, 17:20" or the day and the time. */
export function fmtWhen(t: number, now = new Date()): string {
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `Today, ${time}`;
  const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (d.toDateString() === before.toDateString()) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}, ${time}`;
}
