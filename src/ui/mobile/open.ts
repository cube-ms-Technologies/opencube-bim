// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Opening a model in the viewer: a sample, a file from the device, or something opened before; and opening it again when
// the page is loaded again. The project opens as it does in the editor (src/ui/files.js), and what the editor keeps in
// this browser stays as it was: its projects are read, never written, and the files opened here are kept apart (./kept.js).
//
// A phone has little memory, and a browser that runs out of it stops the page and loads it again. So the model on screen
// lets go of what its views worked out before another is made, and a model that stopped the page as it opened, or soon
// after, is not opened by itself again: the first page shows, and says so.
import { app, shell } from '../../ctx.js';
import { storageKey } from '../../kernel/namespace.js';
import { estimateNeed, fitOf } from '../../io/openProject.js';
import { pickFileToOpen } from '../../io/save.js';
import type { Doc } from '../../model/doc.js';
import { APP_NAME } from '../brand.js';
import { device } from '../device.js';
import { autosaveKey, projectId } from '../recent.js';
import type { KeptProject, RecentEntry } from '../recent.js';
import { starterList } from '../samples.js';
import { inProject } from '../startScreen.js';
import { projectName } from './about.js';
import { startedWithout } from './hidden.js';
import { forgetFile, keepFile, keptFiles, keptText, pictureSoon } from './kept.js';

/** Something opened before: a project the editor keeps in this browser, or a file opened in the viewer. */
export interface Before {
  id: string;
  name: string;
  when: number;
  /** What it is, in a few words. */
  about: string;
  /** Which project it is (src/ui/recent.js projectId), for its picture. */
  project?: string;
  /** What it opens from: the editor's copy, the viewer's, or, for one too large to keep, the file itself, for this visit. */
  kept?: KeptProject;
  entry?: RecentEntry;
  file?: File;
}

/** What is open in the viewer: what opens it again (as in Before, or 'starter:<id>'; none where nothing does), and its document. */
interface Open { id: string; name: string; doc: Doc | null }
/**
 * The same as this tab remembers it, across a page loaded again: opening, until it was on screen for a moment; again:
 * how many times it was opened by itself, one soon after the other.
 */
interface Mark { id: string; name: string; at: number; opening?: boolean; again?: number }

const MARK = storageKey('viewerOpen');
const SOON = 30e3; // (ms: a page loaded again sooner than this after a model opened may have been stopped by it)
const AGAIN = 2; // (times it is opened by itself all the same: someone may load the page again too)
let open: Open | null = null;
let working = false;
let said = '';
// the files of this visit that are too large to keep, which open again while the page stays
const visit: Map<string, Before> = new Map();

const thing = () => (device() === 'tablet' ? 'tablet' : 'phone');

// ---------------------------------------------------------------- what this tab has open
function readMark(): Mark | null {
  try {
    const m = JSON.parse(sessionStorage.getItem(MARK) ?? 'null') as Mark | null;
    return m && typeof m.id === 'string' ? m : null;
  } catch { return null; }
}
// (a page that is left or loaded again hears of it, and one the browser stopped does not: only what that was opening did not finish)
function left() {
  const m = readMark();
  if (m?.opening) mark(open && open.doc === app.doc ? { ...m, id: open.id, opening: undefined } : null);
}
function mark(m: Mark | null) {
  if (m?.opening) window.addEventListener('pagehide', left);
  try {
    if (m) sessionStorage.setItem(MARK, JSON.stringify(m)); else sessionStorage.removeItem(MARK);
  } catch { /* storage off: a page loaded again shows the first page */ }
}

/** What the first page has to say of the last model (that it did not finish opening, most often), once. */
export function lastWord(): string {
  const text = said;
  said = '';
  return text;
}

// ---------------------------------------------------------------- opening
// The model on screen lets go of what its views worked out (they work it out again where the next one does not open).
function makeRoom() {
  if (!app.doc) return;
  app.scene3d.objs.forEach((_: unknown, id: string) => { app.scene3d.drop(id); });
  app.regen.reset();
}
function drawAgain() {
  for (const c of shell().controllers.values()) { c.invalidate?.(); c.schedule(true); }
}

// (the browsers' own words for a part of the app that did not arrive, which name its address and nothing to do)
const NOT_LOADED = /dynamically imported module|importing a module script failed|^(failed to fetch|load failed|networkerror)/i;
const why = (e: unknown) => {
  const message = (e as Error)?.message || String(e);
  return NOT_LOADED.test(message) ? 'a part of the app did not arrive. Check the connection and try again, or load the page again.' : message;
};

/** Open a model with `run`: one at a time. Whether another model is open afterwards. */
async function show(id: string, name: string, run: () => unknown, again = 0): Promise<boolean> {
  if (working) return false;
  working = true;
  const was = app.doc, before = readMark();
  try {
    mark({ id, name, at: Date.now(), opening: true, again });
    // (the page draws once more, with what was pressed saying that it opens: making a project can hold it for seconds)
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    makeRoom();
    await run();
  } catch (e) {
    console.error(e);
    shell().toast(`${name} could not be opened: ${why(e)}`, 'err');
  } finally { working = false; }
  const doc = app.doc;
  if (!doc || doc === was) {
    mark(before);
    if (was) drawAgain();
    return false;
  }
  open = { id, name: projectName(doc) || name, doc };
  // (nothing changes it here, so what this browser keeps of it is all of it)
  app.files.autosaved = { session: doc.session, epoch: doc.epoch };
  // it has been on screen for a moment: it did not stop the page
  setTimeout(() => { if (open?.doc === doc) mark({ id: open.id, name: open.name, at: Date.now(), again }); }, 3000);
  pictureSoon(doc, startedWithout);
  return true;
}

/** Open one of the sample models. */
export function openStarter(id: string): Promise<boolean> {
  const s = starterList().find((x) => x.id === id);
  return s ? show(`starter:${id}`, s.label, () => app.files.openStarter(id)) : Promise.resolve(false);
}

/** Open a file from the device. began: one was chosen, and is being opened. Whether another model is open afterwards. */
export async function openFile(began?: () => void): Promise<boolean> {
  if (working) return false;
  let file: File | null = null;
  try { file = (await pickFileToOpen({ types: [], accept: '' }))?.file ?? null; } catch (e) {
    shell().toast(`The file could not be read: ${(e as Error)?.message || e}`, 'err');
  }
  if (!file || working) return false;
  began?.();
  return openGiven(file);
}

async function openGiven(file: File): Promise<boolean> {
  const name = file.name;
  if (!(await show('', name, () => app.files.openFile(file)))) return false;
  const doc = app.doc as Doc;
  visit.delete(`visit:${projectId(doc)}`);
  // it is kept once it has been on screen for a moment; one too large for that stays in the list while the page does
  setTimeout(async () => {
    if (open?.doc !== doc) return;
    const project = projectId(doc), kept = await keepFile(doc, name);
    if (!kept) {
      const id = `visit:${project}`;
      visit.set(id, { id, name: projectName(doc) || name, when: Date.now(), about: aboutFile(name), project, file });
    }
    if (open?.doc !== doc) return;
    open.id = kept ? `own:${project ?? projectName(doc)}` : `visit:${project}`;
    mark({ ...(readMark() ?? { at: Date.now() }), id: open.id, name: open.name });
  }, 1200);
  return true;
}

/** Open something opened before. */
export function openBefore(b: Before): Promise<boolean> { return openAgain(b); }
function openAgain(b: Before, again = 0): Promise<boolean> {
  const { kept, entry, file } = b;
  if (file) return openGiven(file);
  return show(b.id, b.name, async () => {
    if (kept) { await app.files.openKept(kept); return; }
    const text = entry && await keptText(entry);
    if (!text) throw new Error(`this ${thing()} does not keep it any more. Open the file again.`);
    await app.files.openStaged({ name: b.name, read: () => JSON.parse(text), sized: fitOf(estimateNeed({ text: text.length })) });
  }, again);
}

// ---------------------------------------------------------------- what was opened before
const KINDS: [end: RegExp, says: string][] = [[/\.ifc(zip)?$/i, 'IFC file'], [/\.zip$/i, 'From a ZIP file']];
const aboutFile = (name = '') => KINDS.find(([end]) => end.test(name))?.[1] ?? 'File';

/** What was opened before on this device, newest first: the files opened here, and the projects of the editor. Not what is open now. */
export async function before(): Promise<Before[]> {
  const none = (e: unknown) => { console.warn('what was opened before could not be read', e); return []; };
  const [files, projects] = await Promise.all([keptFiles().catch(none) as Promise<RecentEntry[]>, app.files.kept().catch(none) as Promise<KeptProject[]>]);
  const list: Before[] = [
    ...visit.values(),
    ...files.map((r) => ({ id: `own:${r.id ?? r.name}`, name: r.name, when: r.time, about: aboutFile(r.file), project: r.id, entry: r })),
    ...projects.map((p) => ({
      id: p.autosave?.key ?? `recent:${p.recent?.id ?? p.name}`, name: p.name, when: p.time, project: p.project, kept: p,
      about: p.unsaved ? 'Your project, not saved to a file yet' : 'Your project',
    })),
  ];
  const now = open && open.doc === app.doc ? open.id : null;
  return list.filter((b) => b.id !== now).sort((a, b) => b.when - a.when);
}

/** Whether the viewer can take it off the list: the files opened here, never a project of the editor's. */
export const canForget = (b: Before): boolean => !b.kept;
/** Take it off the list. */
export async function forget(b: Before): Promise<void> {
  visit.delete(b.id);
  if (b.entry) await forgetFile(b.entry);
}

// ---------------------------------------------------------------- a page loaded again
/** Open what was open when the page was loaded again. Whether it is: else the first page shows, which says why (lastWord). */
export async function reopen(): Promise<boolean> {
  const m = readMark();
  mark(null);
  if (!m) return false;
  const again = Date.now() - m.at < SOON ? (m.again ?? 0) + 1 : 0;
  if (m.opening) {
    said = `${m.name} did not finish opening, most likely because this ${thing()} ran out of memory. `
      + 'Close other tabs and apps to make room and try again, or open it on a computer.';
    return false;
  }
  if (again > AGAIN) {
    said = `${m.name} was open when the page stopped, more than once, so it was not opened again by itself. This ${thing()} may have too little memory for it.`;
    return false;
  }
  if (m.id.startsWith('starter:')) {
    const id = m.id.slice(8), s = starterList().find((x) => x.id === id);
    return !!s && show(m.id, s.label, () => app.files.openStarter(id), again);
  }
  const b = (await before()).find((x) => x.id === m.id);
  if (b) return openAgain(b, again);
  said = `${m.name} is too large for this ${thing()} to keep: open its file again to see it.`;
  return false;
}

// ---------------------------------------------------------------- to and from the editor
/** The viewer opens over the project the editor has open, whose autosave was just written: a page loaded again shows it here. */
export function carryIn(): void {
  const doc = app.doc as Doc | null;
  if (!doc) return;
  open = { id: autosaveKey(doc.session), name: projectName(doc), doc };
  mark({ id: open.id, name: open.name, at: Date.now() });
}

/**
 * The viewer is left for the editor, which works on with the model that is open (call it once viewing() is false): it is
 * autosaved from here on, in place of the copy it was opened from, and is among the recent projects as any project opened
 * in the editor is; and the page, loaded again, comes back to it there.
 */
export function carryOn(): void {
  mark(null);
  const doc = app.doc as Doc | null;
  if (!doc) return;
  inProject();
  if (open?.doc === doc && open.id !== autosaveKey(doc.session)) {
    app.files.autosaved = undefined;
    // (a project of the editor's is among them already, and maybe newer there by now: another tab may have it open)
    if (/^(own|visit):/.test(open.id)) void app.files.remember(doc);
  }
  if (app.files.autosavePending()) app.files.scheduleAutosave();
  open = null;
}

/** What the open model is called, for the way back to it; '' where none is open. */
export const openName = (): string => (app.doc ? projectName(app.doc) || APP_NAME : '');
