// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The projects this browser keeps, as the start screen lists them: its autosaves and its recent projects
// (src/ui/files.js writes both) made into one list, newest first, with each project once; and how the recent
// projects are kept.
import { listAt } from '../kernel/store.js';
import type { KeyValueStore } from '../kernel/store.js';
import type { Doc } from '../model/doc.js';

/** An autosave as their list says it (files.autosaves): its key in the store, and what it is of. */
export interface AutosaveEntry {
  key: string; title?: string; user?: string; seq?: number; time?: number; elements?: number; unsaved?: boolean;
  /** Which project it is (projectId). An autosave an earlier build wrote has none. */
  project?: string;
  number?: string; client?: string;
}
/**
 * A project of Recent projects, as their list says it: which project it is (projectId), its name, number and client, and
 * when; and, where this build wrote it, the open document it was kept from (session), whether that held work that is
 * in no file, how many elements, and the length of its text, which stays in storage until it is opened (recentText).
 */
export interface RecentEntry {
  id?: string; name: string; number?: string; client?: string; time: number; session?: string; unsaved?: boolean; elements?: number; size?: number;
  /** The name of the file it was read from (in the viewer's list: src/ui/mobile/kept.js). */
  file?: string;
}
/** A project the browser keeps, as the start screen lists it: from its autosave, or from the recent projects. */
export interface KeptProject {
  name: string; time: number; elements?: number; number?: string; client?: string;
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
      name: a.title || 'Project', number: a.number, client: a.client, time: a.time || 0, elements: a.elements, unsaved: !!a.unsaved,
      project: a.project, session: sessionOf(a.key), autosave: a,
    })),
    ...recent.map((r) => ({
      name: r.name || 'Project', number: r.number, client: r.client, time: r.time || 0, elements: r.elements, unsaved: !!r.unsaved,
      project: r.id, session: r.session, recent: r,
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

// ---------------------------------------------------------------- where the recent projects are kept
// Their list says what each is, and the text of each is under a key of its own: the list is read without them, and
// one more project kept does not write the others again. (An earlier build kept each text in the list itself: it is
// read from there too, and gets its own key when the list is next written.)
const LIST = 'recent';
const RECENT_MAX = 50;
const RECENT_ROOM = 192 << 20; // (what all their texts may take together, in characters: beyond it the oldest go)
interface Listed extends RecentEntry { json?: string }
const textKey = (r: RecentEntry) => `recent:${r.id ?? `name:${r.name}`}`;

/** Recent projects, newest first. */
export async function recentEntries(kv: KeyValueStore): Promise<RecentEntry[]> {
  return (await listAt<Listed>(kv, LIST)).map(({ json, ...r }) => ({ ...r, size: r.size ?? json?.length }));
}

/** The text one of them was kept as (its project's JSON), or null where it is not kept any more. */
export async function recentText(kv: KeyValueStore, r: RecentEntry): Promise<string | null> {
  const kept = (await listAt<Listed>(kv, LIST)).find((x) => sameRecent(x, r));
  if (!kept) return null;
  const text = kept.json ?? await kv.get(textKey(kept));
  return typeof text === 'string' ? text : null;
}

// (their list is read, changed and written again: one at a time, or of two at once the second would lose the first)
let writing: Promise<unknown> = Promise.resolve();
function inTurn(write: () => Promise<void>): Promise<void> {
  const run = writing.then(write);
  writing = run.catch(() => {});
  return run;
}

/** Keep a project at the top of them, in place of its older copy: the oldest beyond the count (most) or the room (in characters) go. */
export const keepRecent = (
  kv: KeyValueStore, entry: RecentEntry, json: string, { most = RECENT_MAX, room: all = RECENT_ROOM }: { most?: number; room?: number } = {},
): Promise<void> => inTurn(async () => {
  await kv.set(textKey(entry), json);
  const list = await listAt<Listed>(kv, LIST);
  const keep: RecentEntry[] = [{ ...entry, size: json.length }];
  let room = all - json.length;
  for (const { json: old, ...r } of list) {
    if (sameRecent(r, entry)) continue;
    const size = r.size ?? old?.length ?? 0;
    room -= size;
    if (room < 0 || keep.length >= most) break;
    if (old !== undefined) await kv.set(textKey(r), old);
    keep.push({ ...r, size });
  }
  await kv.set(LIST, keep);
  const held = new Set(keep.map(textKey));
  for (const x of list) if (!held.has(textKey(x))) await kv.delete(textKey(x));
});

/** Let go of one of them. */
export const forgetRecent = (kv: KeyValueStore, r: RecentEntry): Promise<void> => inTurn(async () => {
  const list = await listAt<Listed>(kv, LIST), gone = list.filter((x) => sameRecent(x, r));
  await kv.set(LIST, list.filter((x) => !gone.includes(x)));
  for (const x of gone) await kv.delete(textKey(x));
});

/** Let go of all of them. */
export const clearRecent = (kv: KeyValueStore): Promise<void> => inTurn(async () => {
  const list = await listAt<Listed>(kv, LIST);
  await kv.set(LIST, []);
  for (const r of list) await kv.delete(textKey(r));
});
