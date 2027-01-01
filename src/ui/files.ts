// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Project files (open and save), browser autosave and recovery, recent projects, the panel
// shown when no view is open, and the model checks. (The start screen: src/ui/startScreen.js.)
//
// Built to cope with very large projects (several large IFC imports). A large project opens in steps
// (src/io/openProject.js): a memory check first, a progress panel with Cancel, the open project kept
// until the new one is ready, and a marker that keeps a tab that stopped while opening one (out of
// memory, most often) from opening it again by itself at every start. Save asks where to save before it
// prepares the file, and writes the project a record at a time (src/io/projectFile.js), never as one
// string. The autosave of a large project writes only what changed after its first snapshot (change
// sets, through the document store), and says so when the browser cannot keep a copy.
import { starters, categories, fileOpeners, projectFormats, projectExtras } from '../kernel/api.js';
import { catLabel } from '../model/categories.js';
import { browserCaches } from '../kernel/api.js'; // what plugins keep in this browser (files.browserCache)
import { app, shell } from '../ctx.js';
import { keyTip } from './controls.js';
import * as G from '../core/geom.js';
import { isProjectJSON } from '../model/doc.js';
import { newProject } from '../model/template.js';
import { saveShapes } from '../model/shapes.js';
import { esc } from './widgets.js';
import { APP_NAME, aApp, uiIcon, fileIcon } from './brand.js';
import { saveFile, framed, unpack, pickFileToOpen, projectFile } from '../io/save.js';
import { LocalDocumentStore, idbKV, listAt } from '../kernel/store.js';
import { DATABASE, formerDatabase } from '../kernel/namespace.js';
import { applyOp } from '../kernel/changes.js';
import { packProject, readProject, zipEntries, ZIP_JSON, MB } from '../io/projectFile.js';
import { OpenStopped, buildProject, sizeUp, fitOf, estimateNeed, staged, openingMark, yieldToPage, fmtMB } from '../io/openProject.js';
import { busyCursor, statusProgress, progressPanel } from './busy.js';
import { viewing } from './device.js';
import { tidyPictures } from './pictures.js';
import { autosaveKey, clearRecent, fmtWhen, keepRecent, keptProjects, projectId, recentEntries, recentText, sessionOf } from './recent.js';
import type { AutosaveEntry, KeptProject, RecentEntry } from './recent.js';
import { openSample, starterList } from './samples.js';
import { openTakes, setUpOnFirst } from './startScreen.js';
import type { Doc } from '../model/doc.js';
import type { Regen } from '../geometry/regen.js';
import type { ChangeSet, Op } from '../kernel/changes.js';
import type { ElementRecord, ProjectFormatDef } from '../plugin-api/declared.js';
// (the model's Doc and Regen do not type as the plugin API's yet, whose mat() always finds a material:
// what is handed to a plugin's own code is cast to the API's)
import type { Doc as ApiDoc, Regen as ApiRegen } from '../plugin-api/declared.js';
import { listOf } from '../core/lists.js';
import { hasEnds } from '../model/fields.js';

/** How a project fits in this tab (src/io/openProject.js, fitOf and sizeUp): the memory it needs and what is free; level 'ok', 'tight' or 'too-big'. */
export interface Sized { need: number; free: number | null; level: string }
/**
 * An open (openStaged, openSteps): the project's name; read(signal, say), which gives its JSON (say: the
 * progress); how it fits; what plugins keep in its file (extras); the file it is from; whether it opens with no
 * views; what the marker says of it; whether it opens as a new project (fresh); quiet: no note, not added to Recent.
 */
export interface OpenOptions {
  name: string;
  read(signal: AbortSignal | null, say: (text: string, done?: number, total?: number) => void): unknown;
  sized?: Sized | null;
  extras?: Record<string, unknown> | null;
  handle?: FileSystemFileHandle | null;
  noViews?: boolean;
  mark?: Record<string, unknown>;
  fresh?: boolean;
  quiet?: boolean;
  /** Adds to the project after its extras are read, before it is shown: when it throws, the project is not opened. */
  prepare?: ((doc: Doc) => Promise<void>) | null;
  /** The autosave it is opened from, which it takes over (adoptAutosave); unsaved: it holds work that is in no file. */
  adopt?: AutosaveEntry | null;
  unsaved?: boolean;
}
/** A kind of file the save picker offers: what it is called, and its type with its extensions. */
interface PickerType { description: string; accept: Record<string, string[]> }
/** The format Save writes (saveFormat): the edition's (files.projectFormat), or the project's JSON (write null); extras false: it keeps no extras. */
export interface SaveFormat { ext: string; label: string; badge: string; mime: string; types: PickerType[]; write: ProjectFormatDef['write'] | null; extras?: boolean }
/** The project file as Save makes it: text, or a Blob when it is large (an edition's format may give bytes). */
export type ProjectFileData = string | Uint8Array | Blob;
/** The autosave as the store loads it: its snapshot (the project's JSON text) and the change sets after it. */
interface Autosave { snapshot: unknown; changes?: readonly { ops?: readonly Op[] }[]; [field: string]: unknown }
/** The change sets committed in the open project since its autosave's snapshot (changeLog). */
interface ChangeLog { doc: Doc; sets: ChangeSet[]; seq: number; key: string | null; large: boolean; broken: boolean; off?(): void }
/** An open that a stopped tab left behind (openingMark.stopped). */
interface StoppedOpen { name?: string; autosave?: string; time?: number }
/** A kind of file Open takes (files.opener), as Open calls it: with the file, and the handle to save it back to. */
interface Opener { open(file: File, handle: FileSystemFileHandle | null, opts?: { asks?: boolean }): unknown }
/** A file Open was given: the file, and its handle where the browser gives one. */
interface PickedFile { file: File; handle: FileSystemFileHandle | null }
/** An answer of choose(): its id, its button's label, and whether that is the primary one. */
interface Answer { id: string; label: string; primary?: boolean }
/** The page's save picker (the File System Access API, Chromium), where it has one. */
interface SavePicker extends Window { showSaveFilePicker?(options: { suggestedName?: string; types?: PickerType[] }): Promise<FileSystemFileHandle> }
// (io/openProject.js and ui/busy.js are not type-checked yet: their functions read their arguments from their defaults)
type IsStaged = (sized: Sized | null | undefined) => sized is Sized;
type StatusProgress = (text: string, done?: number, total?: number) => void;

/** Project files, autosave and recent projects (app.files). */
export interface FileManager {
  /** The document store of this browser. */
  store: LocalDocumentStore;
  /** The file the project was opened from or saved to, where the browser can write back to it. */
  handle: FileSystemFileHandle | null;
  /** The name it was last saved as. */
  savedName: string | null;
  autosaveTimer: ReturnType<typeof setTimeout>;
  /** The save under way. */
  saving: Promise<void> | null;
  /** The next open opens with no views (afterStop). */
  nextNoViews: boolean;
  /** The autosave being written (the next one waits for it). */
  autosaving?: Promise<void>;
  /** The project too large for this browser to keep a copy of (said once). */
  copyRefused?: Doc;
  /** The project whose autosave could not be written (said once, until one is written again). */
  autosaveFailed?: Doc | null;
  /** Whether the browser was asked to keep this site's storage. */
  persistAsked?: boolean;
  /** What the last autosave holds: the document's session, and its epoch then. */
  autosaved?: { session: string; epoch: number };
  /** The autosave the open project was opened from. */
  restoredFrom?: { session: string; key: string; time?: number } | null;
  log?: ChangeLog;
  confirmDiscard(): Promise<boolean>;
  newProject(named?: string): Promise<void>;
  openStarter(id: string): Promise<void>;
  openSample(): void;
  open(): Promise<void>;
  openFile(file: File, handle?: FileSystemFileHandle | null): Promise<void>;
  openProjectJSON(file: File, handle?: FileSystemFileHandle | null): Promise<void>;
  loadText(text: string, name: string, handle?: FileSystemFileHandle | null): Promise<Doc | null> | undefined;
  loadProject(
    project: { json: unknown; extras?: Record<string, unknown> }, name: string, handle?: FileSystemFileHandle | null,
    opts?: { prepare?: (doc: Doc) => Promise<void> },
  ): Promise<Doc | null>;
  openStaged(opts: OpenOptions): Promise<Doc | null>;
  openSteps(opts: OpenOptions): Promise<Doc>;
  readExtras(doc: ApiDoc, extras: Record<string, unknown> | null | undefined): Promise<void>;
  attachOpened(doc: Doc, opts: { name: string; handle?: FileSystemFileHandle | null; fresh?: boolean; noViews?: boolean; regen?: Regen | null }): void;
  choose(title: string, paras: string[], buttons: Answer[]): Promise<string>;
  afterStop(m: StoppedOpen): Promise<void>;
  saveFormat(): SaveFormat;
  projectText(doc?: Doc, regen?: Regen): Promise<SaveFormat & { text: ProjectFileData }>;
  projectExtrasOf(doc: ApiDoc): Promise<Record<string, unknown>>;
  projectData(doc?: Doc, regen?: Regen, opts?: { onProgress?: (text: string, done?: number, total?: number) => void; signal?: AbortSignal }): Promise<ProjectFileData>;
  save(as?: boolean): Promise<void>;
  writeProject(doc: Doc, job: { handle: FileSystemFileHandle | null; name: string; fmt: SaveFormat; epoch: number; t0: number }): Promise<void>;
  saveFailed(name: string, e: Error, data: ProjectFileData | null): void;
  scheduleAutosave(): void;
  autosaveNow(): Promise<void>;
  writeAutosave(): Promise<void>;
  changeLog(doc: Doc): ChangeLog;
  letGo(): void;
  cannotKeep(doc: Doc, e?: unknown): void;
  storageDialog(): Promise<void>;
  adoptAutosave(doc: Doc, a: AutosaveEntry): void;
  autosavePending(): boolean;
  listAutosave(key: string, info: Omit<AutosaveEntry, 'key'> | null, over?: string | null): Promise<AutosaveEntry[]>;
  autosaves(): Promise<AutosaveEntry[]>;
  openAutosave(a: AutosaveEntry, opts?: { noViews?: boolean; fresh?: boolean }): Promise<Doc | null>;
  openRecent(r: RecentEntry, opts?: { fresh?: boolean; adopt?: AutosaveEntry }): Promise<Doc | null>;
  kept(): Promise<KeptProject[]>;
  openKept(p: KeptProject, opts?: { noViews?: boolean }): Promise<Doc | null>;
  recoverDialog(list?: AutosaveEntry[] | null, note?: string): Promise<void>;
  remember(doc: Doc): Promise<void>;
  renderStart(el: HTMLElement): Promise<void>;
  sayStopped(): Promise<Set<string>>;
  startup(): Promise<void>;
  reviewWarnings(): void;
}

// ---------------------------------------------------------------- where projects are kept in this browser
// (an edition whose earlier builds kept projects under another name reads them from there: src/kernel/namespace.js)
const kv = idbKV(DATABASE, { legacy: formerDatabase() });

/** The document store of this browser (src/kernel/store.js): the autosave is its latest snapshot. */
export const store = new LocalDocumentStore(kv);
// Autosave: each project open in each tab writes its own (autosave:<the open document's session>), so two
// tabs, or two projects one after the other, never write over each other; the list of them says what each
// is and whether it holds work that is in no file (unsaved). The newest is restored at start, and the
// others with unsaved work are offered; File > Recover Autosaved lists them all.
const AUTOSAVE = 'autosave'; // (the one slot of older builds: read at start, as one autosave among the others)
const AUTOSAVES = 'autosaves';
const AUTOSAVE_KEEP = 12, AUTOSAVE_DAYS = 30;
const AUTOSAVE_SET_ASIDE = 'autosave-set-aside'; // (one that could not be restored, kept for the user)
// (where an earlier build's database is read through, a deleted key is kept as null: src/kernel/store.js)
const dropSlot = async (key: string) => { await store.kv.delete(key); await store.kv.delete(`${key}/changes`); };
// A large project's autosave: its snapshot is written whole once, and after that only the change sets
// made since (appendChanges), until there are this many of them or one is large: then a new snapshot.
const LOG_FROM = 16 << 20; // (a snapshot of this many characters or more makes it a large project)
const LOG_MAX = 200, LOG_OPS_MAX = 5000;
// What the browser keeps of recent projects is their text: a project larger than this is left out of the list
// (its autosave and its file keep it).
const RECENT_MAX_BYTES = 32 << 20;

const download = saveFile;
const safe = (s: unknown) => String(s || 'Project').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Project';
const fmtSize = (n: number) => (n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : MB(n));

// What Open takes: the kinds of file the edition's plugins open (files.opener in src/kernel/api.js: an IFC
// model or project file, in the open edition), and a .zip holding one.
const openTypes = (): PickerType[] => {
  const accept: Record<string, string[]> = {};
  for (const [ext, def] of fileOpeners.entries()) listOf(accept, def.mime || 'application/octet-stream').push(ext);
  return [{ description: fileOpeners.entries().map(([, def]) => def.label).join(' or ') || 'Project', accept }];
};
const openAccept = () => [...fileOpeners.keys(), '.zip'].join(',');
const RECENT_SHOWN = 6; // (in the panel shown when no view is open: the start screen lists them all)

/**
 * The project an autosave holds: its snapshot, with the change sets written after it (a large
 * project's, applied in order: src/kernel/changes.js applyOp).
 */
export function autosaveJSON(auto: Autosave) {
  const json = JSON.parse(auto.snapshot as string);
  for (const set of auto.changes || []) {
    for (const op of set.ops || []) {
      json[op.coll] ||= {};
      const coll = json[op.coll];
      const next = applyOp(coll[op.id], op);
      if (next === undefined) { delete coll[op.id]; continue; }
      if (op.op === 'add' && op.after !== undefined && !Object.hasOwn(coll, op.id)) {
        // (a record made again by Undo goes where it stood: after the record `after` names, first for null)
        const entries = Object.entries(coll);
        const i = op.after === null ? 0 : entries.findIndex(([k]) => k === op.after) + 1 || entries.length;
        entries.splice(i, 0, [op.id, next]);
        json[op.coll] = Object.fromEntries(entries);
      } else coll[op.id] = next;
    }
  }
  return json;
}

/**
 * Model Checks: [{ ids, msg }] for what may be wrong in the project (doors and windows that lost their
 * host, what each class says of its elements, walls that overlap one another).
 */
export function modelChecks(doc: ApiDoc, regen: ApiRegen): { ids: string[]; msg: string }[] {
  const out: { ids: string[]; msg: string }[] = [];
  const failures = (regen as unknown as Regen).failures;
  for (const e of doc.elements()) {
    // (its geometry is worked out, so one that fails is in the list)
    if (failures) regen.get(e.id);
    const why = failures?.get(e.id);
    if (why) out.push({ ids: [e.id], msg: `${catLabel(e.cat, false)} ${e.mark || ''} could not be drawn, or only in part: ${why}`.replace(/ {2,}/g, ' ') });
    if ((e.cat === 'door' || e.cat === 'window') && !doc.el(e.hostId as string)) out.push({ ids: [e.id], msg: `${e.cat} ${e.mark || ''} has lost its host wall.` });
    // what the element's class says of it (warnings in categories.register, src/kernel/api.js)
    for (const msg of categories.get(e.cat)?.warnings?.(e, regen.get(e.id), { doc, regen }) || []) out.push({ ids: [e.id], msg });
  }
  const walls = doc.byCat('wall');
  for (const [i, j] of wallPairsNear(walls)) {
    const a = walls[i], b = walls[j];
    if (wallsOverlap(a, b)) out.push({ ids: [a.id, b.id], msg: 'Highlighted walls overlap. One of them may be ignored when room boundaries are found.' });
  }
  return out;
}
// Do walls a and b overlap: parallel, on one line (to 1 mm), and sharing more than 1 mm of it?
function wallsOverlap(a: ElementRecord, b: ElementRecord) {
  if (!hasEnds(a) || !hasEnds(b)) return false;
  const da = G.norm(G.sub(a.b, a.a)), db = G.norm(G.sub(b.b, b.a));
  if (Math.abs(G.cross(da, db)) > 0.001) return false;
  if (Math.abs(G.sideDist(b.a, a.a, a.b)) > 1) return false;
  const t0 = G.dot(G.sub(b.a, a.a), da), t1 = G.dot(G.sub(b.b, a.a), da);
  const L = G.dist(a.a, a.b);
  return Math.min(Math.max(t0, t1), L) - Math.max(Math.min(t0, t1), 0) > 1;
}
// The pairs of walls [i, j] (i < j, in that order) on one base level whose end-to-end boxes come within
// what the overlap test allows (1 mm off the line, and 0.001 of a length for the angle): walls further
// apart cannot overlap, so they are never compared. Found in a grid of the boxes, not every pair.
function wallPairsNear(walls: readonly ElementRecord[]): number[][] {
  const CELL = 4000;
  const cells: Map<string, number[]> = new Map();
  const n = walls.length;
  const pairs: Set<number> = new Set(); // (a pair i < j as the number i * n + j: sorted, they come in the order i, then j)
  // (at most 1e5 cells a wall, and 1e6 in all for walls of more than 100: walls past it are outliers; a wall
  // of a few cells always has its own, so that an ordinary wall is never an outlier)
  let keyCount = 0;
  walls.forEach((w, i) => {
    if (!hasEnds(w)) return;
    const pad = 2 + 0.002 * G.dist(w.a, w.b);
    const x0 = Math.floor((Math.min(w.a[0], w.b[0]) - pad) / CELL), x1 = Math.floor((Math.max(w.a[0], w.b[0]) + pad) / CELL);
    const y0 = Math.floor((Math.min(w.a[1], w.b[1]) - pad) / CELL), y1 = Math.floor((Math.max(w.a[1], w.b[1]) + pad) / CELL);
    const count = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (!G.walkable(x0, x1, y0, y1) || count > 1e5 || (count > 100 && keyCount + count > 1e6)) {
      // (an outlier, such as a wall kilometres long: compared with every other wall of its level, and only a
      // pair that overlaps kept)
      walls.forEach((v, j) => { if (j !== i && v.baseLevel === w.baseLevel && wallsOverlap(walls[Math.min(i, j)], walls[Math.max(i, j)])) pairs.add(i < j ? i * n + j : j * n + i); });
      return;
    }
    keyCount += count;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = `${w.baseLevel}|${x},${y}`;
      const there = cells.get(key);
      if (!there) { cells.set(key, [i]); continue; }
      for (const j of there) pairs.add(j * n + i);
      there.push(i);
    }
  });
  return Array.from(Float64Array.from(pairs).sort(), (k) => [Math.floor(k / n), k % n]); // (a typed array sorts as numbers)
}

export const files: FileManager = {
  store,
  handle: null,
  savedName: null,
  autosaveTimer: 0,
  saving: null,
  nextNoViews: false,

  // ---------------------------------------------------------------- project lifecycle
  // (what is discarded is kept: the project as it is goes to the top of Recent projects, on the start screen)
  async confirmDiscard() {
    if (!app.doc?.dirty || (viewing() && !this.autosavePending())) return true; // (in the viewer, nothing is lost of what this browser keeps)
    const ok = await app.dialogs.confirm('The current project has unsaved changes. Continue without saving them? (The project as it is now is kept in Recent projects, on the start screen.)');
    if (ok) await this.remember(app.doc);
    return ok;
  },

  /** A new project from the template: its name is asked for, unless it is given (named). */
  async newProject(named) {
    if (!(await this.confirmDiscard())) return;
    const name = named ?? await app.dialogs.prompt('New Project', 'Project name:', 'Project Name');
    if (name == null) return;
    this.handle = null;
    this.savedName = null;
    shell().attachDoc(newProject(app.identity, { name: name || 'Project Name' }), { fresh: true });
    if (named) return; // (the tour's)
    shell().toast(`New project created from the ${APP_NAME} architectural + structural template.`);
    setUpOnFirst(null);
  },

  /** Open one of the projects to start from (starters.register in src/kernel/api.js). */
  async openStarter(id) {
    const s = starters.get(id);
    if (!s || !(await this.confirmDiscard())) return;
    const doc: Doc = await s.build(app.identity);
    this.handle = null;
    this.savedName = null;
    shell().attachDoc(doc, { fresh: true });
    const view = s.view && [...doc.c.views.values()].find((v) => v.name === s.view);
    if (view) shell().openView(view.id);
    const said = typeof s.opened === 'function' ? s.opened(doc) : s.opened; // (it may depend on what the project holds)
    if (said) shell().toast(said);
    setUpOnFirst(null);
  },

  /** Choose one of them, and open it. */
  openSample,

  /** Open a file of a kind the edition's plugins open (files.opener: an IFC project file or model), or a .zip holding one. */
  async open() {
    let picked: PickedFile | null;
    try { picked = await pickFileToOpen({ types: openTypes(), accept: openAccept() }) as PickedFile | null; } catch (e) { shell().toast(`Could not open the file: ${(e as Error).message}`, 'err'); return; }
    if (picked) await this.openFile(picked.file, picked.handle);
  },

  async openFile(file, handle = null) {
    const was = app.doc;
    // a project in its compact form (project.json with geometry.bin) under a .zip name: read whole, as its own file is
    const whole = /\.zip$/i.test(file.name) && (await zipEntries(file).catch(() => null))?.has(ZIP_JSON);
    if (whole) { await this.openProjectJSON(file, null); setUpOnFirst(was); return; }
    if (/\.zip$/i.test(file.name)) {
      file = await unpack(file, [...fileOpeners.keys()]) as File; // (or null, when the ZIP holds none: then it stops here)
      if (!file) return;
      handle = null;
    }
    // the plugin that opens this kind of file: an IFC project file opens as its project, any other IFC file is imported
    const opener = fileOpeners.entries().find(([ext]) => file.name.toLowerCase().endsWith(ext))?.[1] as Opener | undefined;
    if (opener) { await opener.open(file, handle, { asks: !viewing() }); setUpOnFirst(was); return; }
    shell().toast(`${file.name} is not a kind of file ${APP_NAME} opens. It opens ${openTakes()} files.`, 'err');
  },

  /**
   * Open a file holding the project's JSON as packProject writes it (plain JSON, or the ZIP of a project with
   * a lot of imported geometry, src/io/projectFile.js): for a plugin whose file format is that (files.opener).
   */
  async openProjectJSON(file, handle = null) {
    if (!(await this.confirmDiscard())) return;
    // (plain JSON, or the compact form a project with a lot of imported geometry is saved in)
    const sized = await sizeUp(file);
    const noViews = this.nextNoViews;
    this.nextNoViews = false;
    await this.openStaged({ name: file.name, sized, handle, noViews, read: (signal, say) => readProject(file, { signal, onProgress: say }) });
  },

  loadText(text, name, handle = null) {
    let json: unknown;
    try { json = JSON.parse(text); } catch { shell().toast(`${name} is not ${aApp()} project (not valid JSON).`, 'err'); return; }
    if (!isProjectJSON(json)) { shell().toast(`${name} is not ${aApp()} project.`, 'err'); return; }
    return this.loadProject({ json }, name, handle);
  },

  /**
   * Open a project from what a file gave: its JSON, and what plugins keep in a project file besides
   * (files.projectExtra). A file in another format than the one Save writes is saved as a new file.
   * opts.prepare(doc), where given, adds to the project before it is shown: when it throws, the project is not
   * opened, and the one that was open stays.
   */
  loadProject({ json, extras = {} }, name, handle = null, opts = {}) {
    return this.openStaged({ name, handle, extras, prepare: opts.prepare, read: () => json });
  },

  // ---------------------------------------------------------------- opening, in steps when the project is large
  /**
   * Open a project and say how it went; resolves the document opened, or null (refused, cancelled, failed:
   * the project that was open stays). opts as openSteps; quiet: no "Opened" note and not added to Recent.
   */
  async openStaged(opts) {
    const { name } = opts;
    try {
      const doc = await this.openSteps(opts);
      if (opts.adopt) this.adoptAutosave(doc, opts.adopt);
      if (opts.unsaved) { doc.markUnsaved(); shell().updateTitle(); }
      if (!opts.quiet) {
        this.remember(doc);
        shell().toast(opts.noViews ? `Opened ${name} with no views open: open a floor plan from the Project Explorer.` : `Opened ${name}.`);
      }
      return doc;
    } catch (e) {
      if (e instanceof OpenStopped && e.why === 'cancel') { shell().toast(`Opening ${name} was cancelled. The open project is as it was.`); return null; }
      if (e instanceof OpenStopped && e.why === 'memory') {
        await this.choose(`${name} could not be opened`, [
          `${e.message} Opening stopped before the browser stopped the tab, and the open project is as it was.`,
          `Close other tabs (other ${APP_NAME} tabs most of all) and try again, or open it on a computer with more memory. Chrome and Edge allow a tab the most memory.`,
        ], [{ id: 'ok', label: 'OK', primary: true }]);
        return null;
      }
      if (!(e instanceof OpenStopped)) console.warn(`${name} could not be opened`, e);
      const why = String((e as Error)?.message || e);
      shell().toast(`${name} could not be opened: ${why}${/[.)]$/.test(why) ? '' : '.'}`, 'err');
      return null;
    }
  },

  /**
   * The open itself. read(signal, say) gives the project's JSON; sized (openProject.js sizeUp or fitOf) says
   * what it needs: a large project opens in steps (a memory check, a progress panel with Cancel, its geometry
   * worked out a slice at a time, a marker while it opens), a smaller one at once, as always. The open
   * project stays until the new one is shown. Throws OpenStopped or an Error; resolves the document attached.
   * opts: { name, read, sized, extras, handle, noViews, mark (what the marker says of it), fresh, prepare (adds
   * to the project after its extras are read, before it is shown) }
   */
  async openSteps({ name, read, sized = null, extras = null, handle = null, noViews = false, mark = {}, fresh = true, prepare: more = null }) {
    const withExtras = extras && Object.keys(extras).length ? (doc: ApiDoc) => this.readExtras(doc, extras) : null;
    const prepare = withExtras && more ? async (doc: Doc) => { await withExtras(doc as unknown as ApiDoc); await more(doc); } : withExtras || more;
    if (!(staged as IsStaged)(sized)) {
      const { doc } = await buildProject({ read: () => read(null, () => {}), identity: app.identity, prepare, geometry: false } as Parameters<typeof buildProject>[0]);
      this.attachOpened(doc, { name, handle, fresh, noViews });
      return doc;
    }
    if (sized.level === 'too-big') {
      const pick = await this.choose(`${name} is very large`, [
        `Opening it needs about ${fmtMB(sized.need)} of memory, and this browser tab has about ${fmtMB(sized.free ?? 0)} free. The tab may run out of memory and stop.`,
        `To make room, close other tabs (other ${APP_NAME} tabs most of all) and try again. Opening it with no views open needs the least; then open a floor plan before any 3D view.`,
      ], [{ id: 'noviews', label: 'Open with No Views', primary: true }, { id: 'open', label: 'Open Anyway' }, { id: 'cancel', label: 'Cancel' }]);
      if (pick === 'cancel') throw new OpenStopped('cancel', 'Cancelled.');
      if (pick === 'noviews') noViews = true;
    }
    const big = sized.level !== 'ok';
    const pg = progressPanel({
      title: `Opening ${name}`,
      note: big ? `A large project: it needs about ${fmtMB(sized.need)} of memory${sized.free ? ` (about ${fmtMB(sized.free)} free in this tab)` : ''}. The open project stays as it is until this one is ready.` : 'The open project stays as it is until this one is ready.',
    });
    // a large project: what the open one's views worked out is let go, to make room (worked out again if this is cancelled)
    if (big && app.doc) { app.scene3d?.objs?.forEach((_: unknown, id: string) => { app.scene3d.drop(id); }); app.regen?.reset?.(); }
    const marker = openingMark.begin({ name, noViews, ...mark });
    try {
      const { doc, regen } = await buildProject({
        read: () => read(pg.signal, (text, d, t) => pg.set(text, d, t)),
        identity: app.identity, prepare, counter: app.regen?.counter || 1, signal: pg.signal,
        report: (text: string, d?: number, t?: number) => pg.set(text, d, t),
      } as Parameters<typeof buildProject>[0]);
      pg.set(noViews ? 'Showing the project' : 'Drawing the first view');
      await yieldToPage();
      this.attachOpened(doc, { name, handle, fresh, noViews, regen });
      pg.close();
      // the first view has drawn (or the page is idle): the open is over
      const done = () => setTimeout(() => marker.end(), 1500);
      if (typeof requestAnimationFrame === 'function' && globalThis.document?.visibilityState === 'visible') requestAnimationFrame(() => requestAnimationFrame(done)); else done();
      return doc;
    } catch (e) {
      marker.end();
      pg.close();
      if (big && app.doc) for (const c of shell().controllers?.values() || []) { c.invalidate?.(); c.schedule?.(true); } // the open project's views draw again
      throw e;
    }
  },

  // what plugins keep in a project file besides its records (files.projectExtra)
  async readExtras(doc, extras) {
    const failed: string[] = [];
    for (const [id, data] of Object.entries(extras || {})) {
      try { await projectExtras.get(id)?.read(data, doc, { store }); } catch (e) { console.warn(`project file: ${id} could not be read`, e); failed.push(id); }
    }
    // the project opens without it, and says so
    if (failed.length) app.ui?.toast?.(`Part of this file could not be read, so the project opened without it (${failed.map((id) => `"${id}"`).join(', ')}).`, 'warn');
  },

  // Show a project that was opened. One that fails as it is put in place gives the project that was open back, as it
  // was: plugins hear of it again only where they were told of the other (src/ui/shell.js attachDoc).
  attachOpened(doc, { name, handle = null, fresh = true, noViews = false, regen = null }) {
    const prev = app.doc, prevHandle = this.handle, prevName = this.savedName;
    this.handle = handle?.name.toLowerCase().endsWith(this.saveFormat().ext) ? handle : null;
    this.savedName = null;
    const opts: { fresh: boolean; regen?: Regen; noViews?: boolean } = { fresh };
    if (regen) opts.regen = regen; // (its geometry, worked out while it opened: the shell takes it over)
    if (noViews) opts.noViews = true;
    try { shell().attachDoc(doc, opts); } catch (e) {
      console.warn(`${name} could not be shown`, e);
      this.handle = prevHandle; this.savedName = prevName;
      if (prev) { try { shell().attachDoc(prev, { again: true }); } catch { /* as it was */ } }
      throw e;
    }
  },

  /** A question with several answers. -> the id of the button clicked ('cancel' when closed). */
  choose(title, paras, buttons) {
    const h = app.dialogs.h;
    return new Promise((resolve) => {
      let answered = false;
      const answer = (id: string) => { if (!answered) { answered = true; resolve(id); } };
      app.dialogs.modal({
        title, width: 480,
        build: (b: HTMLElement) => { for (const t of paras) b.append(h('p', {}, t)); },
        buttons: buttons.map((x) => ({ label: x.label, primary: !!x.primary, run: () => answer(x.id) })),
        onClose: () => answer('cancel'),
      });
    });
  },

  /** Say that the tab stopped while a project was opening, and offer to open it the light way. */
  async afterStop(m) {
    const when = m.time ? new Date(m.time).toLocaleString() : 'last time';
    const pick = await this.choose('A project did not finish opening', [
      `${APP_NAME} stopped while opening "${m.name || 'a project'}" (${when}), most likely because the browser tab ran out of memory. It was not opened again by itself, so this tab could start.`,
      `Close other tabs first (other ${APP_NAME} tabs most of all). Opening it with no views open needs the least memory; then open a floor plan before any 3D view.`,
    ], m.autosave
      ? [{ id: 'autosave', label: 'Open It with No Views', primary: true }, { id: 'no', label: 'Not Now' }]
      : [{ id: 'file', label: 'Open the File with No Views...', primary: true }, { id: 'no', label: 'Not Now' }]);
    if (pick === 'autosave') {
      const a = (await this.autosaves()).find((x) => x.key === m.autosave);
      if (!a) { shell().toast('That autosave is no longer there.', 'warn'); return; }
      if (await this.confirmDiscard()) await this.openAutosave(a, { noViews: true });
    } else if (pick === 'file') { this.nextNoViews = true; await this.open(); this.nextNoViews = false; }
  },

  /**
   * The format Save writes: the edition's (files.projectFormat, named by the kernel's "projectFile" setting;
   * the open edition's is the IFC project file). badge: what the project window's file badge says. Where the
   * edition names none, the project's JSON (as packProject writes it).
   */
  saveFormat() {
    const pf = projectFile(), fmt = pf && projectFormats.get(pf);
    if (fmt) {
      const mime = fmt.mime || 'application/octet-stream';
      return { ...fmt, mime, badge: fmt.badge || fmt.ext.replace(/^\./, '').toUpperCase(), types: [{ description: `${fmt.label} (${fmt.ext})`, accept: { [mime]: [fmt.ext] } }] };
    }
    return { ext: '.json', label: 'Project data', badge: 'JSON', mime: 'application/json', types: [{ description: 'Project data (.json)', accept: { 'application/json': ['.json'] } }], write: null };
  },

  /** The project as Save writes it: { text, ext, mime, types }. */
  async projectText(doc = app.doc, regen = app.regen) {
    // (a file may be opened by an edition without some of these plugins: it carries the shapes their elements are drawn from)
    const json = doc.toJSON({ shapes: saveShapes(doc, regen) });
    const fmt = this.saveFormat();
    if (!fmt.write) return { ...fmt, text: JSON.stringify(json) };
    return { ...fmt, text: await fmt.write(doc, regen, { json, extras: fmt.extras === false ? {} : await this.projectExtrasOf(doc) }) };
  },
  // (worked out only for a format that keeps them, its extras not false: Version History's are all its versions)
  async projectExtrasOf(doc) {
    const extras: Record<string, unknown> = {};
    for (const [id, x] of projectExtras.entries()) {
      const data = await x.write(doc, { store });
      if (data !== undefined) extras[id] = data;
    }
    return extras;
  },
  /**
   * What Save writes, made a record at a time with pauses for the page: the app's own file (plain JSON,
   * or the compact ZIP of a project with a lot of imported geometry, src/io/projectFile.js) as text when it
   * is small and a Blob when it is not, or the edition's format as its plugin writes it.
   */
  async projectData(doc = app.doc, regen = app.regen, { onProgress, signal } = {}) {
    const json = doc.toJSON({ shapes: saveShapes(doc, regen) });
    const fmt = this.saveFormat();
    if (!fmt.write) return packProject(json, { onProgress, signal, text: true });
    return fmt.write(doc, regen, { json, extras: fmt.extras === false ? {} : await this.projectExtrasOf(doc), onProgress, signal });
  },

  // The place to save is asked for first, while the click still counts: a browser refuses a file picker
  // opened seconds after the click, which is what happened when a large project was made into its file
  // before asking (Save As then did nothing). Edits made while the file is written stay unsaved.
  async save(as = false) {
    const doc = app.doc;
    if (!doc) return;
    if (this.saving) { shell().toast('Saving is still in progress; it finishes on its own.', 'warn'); return; }
    const fmt = this.saveFormat();
    const name = `${safe(doc.info.name)}${fmt.ext}`;
    if (this.handle && !this.handle.name.toLowerCase().endsWith(fmt.ext)) this.handle = null; // (opened from a file of another format: saved as a new one)
    let handle = as ? null : this.handle;
    const w = window as SavePicker;
    if (w.showSaveFilePicker && !framed() && !handle) {
      try { handle = await w.showSaveFilePicker({ suggestedName: name, types: fmt.types }); } catch (e) {
        if ((e as Error)?.name === 'AbortError') return;
        handle = null; // (not allowed here: the file is downloaded)
      }
    }
    busyCursor(true);
    this.saving = this.writeProject(doc, { handle, name, fmt, epoch: doc.epoch, t0: performance.now() });
    try { await this.saving; } finally { this.saving = null; busyCursor(false); }
  },

  async writeProject(doc, { handle, name, fmt, epoch, t0 }) {
    let data: ProjectFileData;
    try {
      data = await this.projectData(doc, app.regen, { onProgress: (what, d, n) => statusProgress(`Saving ${handle?.name || name}: ${what}`, d, n) });
    } catch (e) {
      console.error(e);
      shell().setPrompt('Not saved.');
      this.saveFailed(name, e as Error, null);
      return;
    }
    const size = typeof data === 'string' ? data.length : data instanceof Uint8Array ? data.byteLength : data.size; // (text, bytes or a Blob)
    let saved = null, notWritten = null;
    try {
      if (handle) {
        if (typeof data !== 'string') (statusProgress as StatusProgress)(`Saving ${handle.name}: writing ${fmtSize(size)}`);
        let w: FileSystemWritableFileStream | null = null;
        try {
          w = await handle.createWritable();
          await w.write(data as FileSystemWriteChunkType);
          await w.close();
        } catch (e) { try { await w?.abort(); } catch { /* already ended */ } throw e; }
        saved = handle.name;
        if (app.doc === doc) this.handle = handle; // (another project opened meanwhile keeps its own file)
      } else saved = await download(name, data, fmt.mime);
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
      // the file could not be written (refused, or the disk full): a copy is downloaded, the user is told,
      // and the next Save asks where to save rather than trying that file again
      if (handle) notWritten = `${handle.name} could not be written (${(e as Error)?.message || e})`;
      if (app.doc === doc) this.handle = null;
      try { saved = await download(name, data, fmt.mime); } catch (e2) { shell().setPrompt('Not saved.'); this.saveFailed(name, e2 as Error, data); return; }
    }
    if (!saved) return; // declined or not possible here: the project stays unsaved
    if (notWritten) shell().toast(`${notWritten}: a copy was downloaded as ${saved}.`, 'warn');
    doc.markSaved(epoch); // (what changed while the file was being written stays unsaved)
    this.autosaveNow(); // (its autosave now says the work is in a file)
    if (app.doc === doc) { this.savedName = saved; shell().updateTitle(); }
    this.remember(doc);
    const secs = (performance.now() - t0) / 1000;
    shell().setPrompt(`Saved ${saved} (${fmtSize(size)})${secs >= 2 ? ` in ${secs.toFixed(1)} s` : ''}.`);
  },

  // Save did not work: why, and what to do (Save As elsewhere, or download what was prepared).
  saveFailed(name, e, data) {
    const h = app.dialogs.h;
    const full = e?.name === 'QuotaExceededError' || /space|disk|full|quota/i.test(e?.message || '');
    const why = e?.name === 'NotAllowedError' ? 'the browser was not allowed to write to that file (it may be open in another program, or in a protected folder)'
      : full ? 'there is not enough free disk space'
        : e instanceof RangeError ? 'the project is too large for this browser to make into one file'
          : e?.message || String(e);
    app.dialogs.modal({
      title: `Could not save ${name}`, width: 480,
      build: (b: HTMLElement) => b.append(
        h('p', {}, `The project was not saved: ${why}.`),
        h('p', {}, `It is still open here. Save As puts it somewhere else (another folder or drive)${data ? ', or download the file that was prepared' : ''}.`)),
      buttons: [
        { label: 'Save As...', primary: true, run: () => { setTimeout(() => this.save(true), 0); } },
        ...(data ? [{ label: 'Download', run: () => { download(name, data, this.saveFormat().mime); } }] : []),
        { label: 'Close' },
      ],
    });
  },

  // ---------------------------------------------------------------- autosave and recent projects
  scheduleAutosave() {
    clearTimeout(this.autosaveTimer);
    this.autosaveTimer = setTimeout(() => this.autosaveNow(), 2500);
  },
  /**
   * Write the open project's autosave now (one write at a time: the next waits for the last). One that
   * cannot be written (the browser's storage full, most often) is said once, with what to do, until one is.
   */
  autosaveNow() {
    if (viewing()) return Promise.resolve(); // (what is only looked at is kept as it was)
    const run = (this.autosaving || Promise.resolve()).then(() => this.writeAutosave()).then(() => { this.autosaveFailed = null; }, (e) => {
      console.warn('autosave', e);
      const doc: Doc | null = app.doc;
      if (!doc || this.autosaveFailed === doc) return;
      this.autosaveFailed = doc;
      const full = e?.name === 'QuotaExceededError' || /space|disk|full|quota/i.test(e?.message || '');
      shell().toast(`This browser could not keep the autosave of "${doc.info.name}"${full ? ': its storage is full' : ` (${e?.message || e})`}. Your work is still open: save it to a file${keyTip('Ctrl+S')} to keep it. File > Browser Storage shows what this browser keeps, to free room.`, 'warn');
    });
    this.autosaving = run;
    return run;
  },
  async writeAutosave() {
    const doc: Doc | null = app.doc;
    if (!doc) return;
    clearTimeout(this.autosaveTimer);
    if (this.copyRefused === doc) return; // (too large for this browser to keep: said once)
    const key = autosaveKey(doc.session), log = this.changeLog(doc);
    const there = log.key === key && log.large && (await this.autosaves()).some((a) => a.key === key); // (another tab may have taken it over)
    const at = doc.epoch, ops = log.sets.reduce((n, s) => n + s.ops.length, 0); // (what changes from here on, while it is written, is not in it)
    const info = { title: doc.info.name, user: doc.user, seq: doc.seq, time: Date.now(), elements: doc.c.elements.size, unsaved: doc.dirty, project: projectId(doc), number: doc.info.number, client: doc.info.client };
    if (there && !log.broken && log.sets.length <= LOG_MAX && ops <= LOG_OPS_MAX && !log.sets.some((s) => s.ops.some((op) => op.coll === 'assets'))) {
      // a large project: only what changed since its snapshot (a blob added makes a new snapshot: it carries the data)
      const sets = log.sets.splice(0);
      if (sets.length) {
        try { await store.appendChanges(key, sets.map((s) => ({ seq: ++log.seq, name: s.name, ops: s.ops }))); } catch (e) { log.broken = true; throw e; }
      }
    } else {
      let text: string;
      if (doc.approxBytes() > 400 << 20) { this.cannotKeep(doc); return; } // (over the browser's longest string, as text)
      try { text = JSON.stringify(doc.toJSON()); } catch (e) { this.cannotKeep(doc, e); return; }
      // the change sets from here on are what the snapshot does not have (appended once it is written)
      log.sets = []; log.broken = false; log.key = null; log.large = text.length >= LOG_FROM;
      await store.saveSnapshot(key, text, { ...info, seq: ++log.seq });
      log.key = key;
      if (log.large && !this.persistAsked) { this.persistAsked = true; globalThis.navigator?.storage?.persist?.().catch(() => {}); } // (asked to keep this site's storage when the disk runs low)
    }
    // a project opened from an autosave writes its own; the one it came from is let go once this holds it (so two tabs
    // that both opened it each keep theirs), in one write of the list: a tab closed meanwhile leaves the project there once
    const from = this.restoredFrom?.session === doc.session ? this.restoredFrom : null;
    let over = from && from.key !== key ? from.key : null;
    // (written to since: another tab works on in it, and what it changed is nowhere else)
    if (over && ((await this.autosaves()).find((a) => a.key === over)?.time ?? 0) > (from?.time ?? Infinity)) over = null;
    await this.listAutosave(key, info, over);
    if (from && this.restoredFrom === from) this.restoredFrom = null;
    if (over) await dropSlot(over);
    this.autosaved = { session: doc.session, epoch: at };
  },
  // The change sets committed in the open project since its autosave's snapshot (one project at a time): { doc, sets, seq, key, large,
  // broken }. A change that did not come from this tab's edits (another person's) breaks the list: the next autosave writes a new snapshot.
  changeLog(doc) {
    if (this.log?.doc === doc) return this.log;
    this.log?.off?.();
    const log: ChangeLog = { doc, sets: [], seq: 0, key: null, large: false, broken: false };
    const offCommit = doc.bus.on('commit', (set) => { if (log.large) log.sets.push(set); });
    const offChange = doc.bus.on('change', (evt) => { if (evt.kind === 'remote' || evt.kind === 'rejected') log.broken = true; });
    log.off = () => { offCommit(); offChange(); };
    this.log = log;
    return log;
  },
  // Another project is open: what the autosave kept of the one before would hold all of it in memory.
  letGo() { this.log?.off?.(); Object.assign(this, { log: undefined, copyRefused: undefined, autosaveFailed: null }); },
  // The browser cannot keep a copy of this project (too large to make into one text): said once, with what to do.
  cannotKeep(doc, e = null) {
    this.copyRefused = doc;
    if (e) console.warn('autosave: the project could not be kept in this browser', e);
    shell().toast(`"${doc.info.name}" is too large for this browser to keep a copy of. Your work is still open: save it to a file${keyTip('Ctrl+S')} to keep it. File > Browser Storage shows what this browser keeps.`, 'warn');
  },

  /**
   * File > Browser Storage: how much room this browser gives the app and how much it uses, the autosaves and
   * recent projects it keeps, and what plugins keep here (files.browserCache: linked models' cached copies),
   * each to remove.
   */
  async storageDialog() {
    const h = app.dialogs.h;
    let body: HTMLElement | null = null;
    const caches = () => [...browserCaches.entries()].sort(([, a], [, b]) => (a.order ?? 500) - (b.order ?? 500));
    const render = async () => {
      const est = await globalThis.navigator?.storage?.estimate?.().catch(() => null);
      const persisted = await globalThis.navigator?.storage?.persisted?.().catch(() => false);
      const [list, recent] = await Promise.all([this.autosaves(), recentEntries(kv)]);
      const kept = await Promise.all(caches().map(async ([id, def]) => [id, def, await Promise.resolve(def.info?.()).catch(() => null)] as const));
      void tidyPictures(); // (those of what was removed here)
      if (!body) return;
      body.innerHTML = '';
      body.append(h('p', {}, est?.quota
        ? `${APP_NAME} keeps ${MB(est.usage || 0)} in this browser, of the ${MB(est.quota)} it may use. ${persisted ? 'The browser has agreed to keep it.' : 'The browser may clear it when the disk runs low: save your projects to files.'}`
        : `This browser does not say how much room ${APP_NAME} may use.`));
      const mine = app.doc ? autosaveKey(app.doc.session) : null;
      const tbl = h('table', { class: 'grid store-table' }, h('tr', {}, ...['Autosaved project', 'Last change', 'Elements', ''].map((t) => h('th', {}, t))));
      for (const a of list) {
        tbl.append(h('tr', {},
          h('td', {}, `${a.title || 'Project'}${a.key === mine ? ' (open here)' : a.unsaved ? ' (unsaved work)' : ''}`),
          h('td', {}, a.time ? fmtWhen(a.time) : ''),
          h('td', { class: 'num' }, a.elements != null ? Number(a.elements).toLocaleString() : ''),
          h('td', {}, a.key === mine ? '' : h('button', { class: 'btn sm', onclick: async () => { await dropSlot(a.key); await this.listAutosave(a.key, null); render(); } }, 'Remove'))));
      }
      if (!list.length) tbl.append(h('tr', {}, h('td', { colspan: '4' }, 'No projects are autosaved in this browser.')));
      body.append(tbl);
      const recentBytes = recent.reduce((n, r) => n + (r.size || 0) * 2, 0);
      if (recent.length) {
        body.append(h('div', { class: 'row', style: 'gap:8px;align-items:center;margin-top:10px' },
          h('span', { style: 'flex:1' }, `Recent projects: ${recent.length} (${MB(recentBytes)})`),
          h('button', { class: 'btn sm', onclick: async () => { await clearRecent(kv); render(); } }, 'Clear Recent Projects')));
      }
      for (const [id, def, info] of kept) {
        if (!info?.count) continue;
        body.append(h('div', { class: 'row', style: 'gap:8px;align-items:center;margin-top:10px' },
          h('span', { style: 'flex:1' }, `${def.label}: ${Number(info.count).toLocaleString()} (${MB(info.bytes || 0)})`),
          h('button', { class: 'btn sm', onclick: async () => { try { await def.clear?.(); } catch (e) { console.warn(`browser storage: ${id}`, e); } render(); } }, 'Remove')));
        if (def.note) body.append(h('p', { class: 'note' }, def.note));
      }
      body.append(h('p', { class: 'note' }, 'The browser keeps the projects you worked on most recently, so a refresh or a closed tab loses nothing. It is a convenience, not a backup: save projects to files.'));
    };
    app.dialogs.modal({
      title: 'Browser Storage', width: 640,
      build: (b: HTMLElement) => { const into = h('div'); body = into; b.append(into); render(); },
      buttons: [{ label: 'Close', primary: true }],
      onClose: () => { body = null; },
    });
  },
  // what was opened from an autosave: the slot it came from, and work that was in no file is still unsaved
  adoptAutosave(doc, a) {
    this.restoredFrom = { session: doc.session, key: a.key, time: a.time };
    if (a.unsaved) { doc.markUnsaved(); shell().updateTitle?.(); }
  },
  /** Whether what is open has changes its autosave does not have yet. */
  autosavePending() { const doc: Doc | null = app.doc; return !!doc && !(this.autosaved?.session === doc.session && this.autosaved.epoch === doc.epoch); },
  // the list of autosaves, newest first: this one at the top; the oldest beyond the count kept, or older
  // than the days kept, go (their snapshots with them). over: the one it takes the place of
  async listAutosave(key, info, over = null) {
    const list = (await listAt<AutosaveEntry>(store.kv, AUTOSAVES)).filter((a) => a.key !== key && a.key !== over);
    if (info) list.unshift({ key, ...info });
    const cutoff = Date.now() - AUTOSAVE_DAYS * 864e5;
    const keep = list.filter((a) => (a.time || 0) >= cutoff).slice(0, AUTOSAVE_KEEP);
    for (const a of list) if (!keep.includes(a)) await dropSlot(a.key);
    await store.kv.set(AUTOSAVES, keep);
    return keep;
  },
  /** The autosaves of this browser, newest first (with the one slot of older builds, where there is one). */
  async autosaves() {
    const list = await listAt<AutosaveEntry>(store.kv, AUTOSAVES);
    const old = await store.load(AUTOSAVE);
    if (old?.snapshot && !list.some((a) => a.key === AUTOSAVE)) list.push({ key: AUTOSAVE, title: String(old.title ?? old.name ?? ''), time: old.time || 0, elements: typeof old.elements === 'number' ? old.elements : undefined, unsaved: true });
    return list.sort((a, b) => (b.time || 0) - (a.time || 0));
  },
  /** Open an autosave from the list (Recover Autosaved, or a project that stopped the tab, with no views). */
  async openAutosave(a, { noViews = false, fresh = true } = {}) {
    a = (await this.autosaves()).find((x) => x.key === a.key) ?? a; // (another tab may have written to it since the list was read)
    const auto = await store.load(a.key);
    if (!auto?.snapshot) { shell().toast('That autosave is no longer there.', 'warn'); return null; }
    this.handle = null;
    return this.openStaged({
      name: a.title || 'the autosaved project', noViews, fresh, mark: { autosave: a.key }, adopt: a,
      sized: fitOf(estimateNeed({ text: (auto.snapshot as string).length })),
      read: () => { try { return autosaveJSON(auto); } catch { throw new Error('its autosave could not be read'); } },
    });
  },
  /** Open one of Recent projects, as it was kept: one with work that is in no file still has it. adopt: the autosave it is a newer copy of. */
  async openRecent(r, { fresh = true, adopt } = {}) {
    const text = await recentText(kv, r);
    if (!text) { shell().toast(`${r.name} is no longer kept among the recent projects.`, 'err'); return null; }
    this.handle = null;
    return this.openStaged({
      name: r.name, fresh, adopt, unsaved: r.unsaved,
      read: () => { try { return JSON.parse(text); } catch { throw new Error('its copy could not be read'); } },
    });
  },
  /** The projects this browser keeps, but for the open one (src/ui/recent.js): what the start screen lists. */
  async kept() {
    const from = this.restoredFrom, doc: Doc | null = app.doc;
    const open = doc ? [doc.session, ...(from?.session === doc.session ? [sessionOf(from.key)] : [])] : [];
    const [autosaves, recent] = await Promise.all([this.autosaves(), recentEntries(kv)]);
    return keptProjects(autosaves, recent, open);
  },
  /** Open one of them where it was left: with the views it had, where they are still known. */
  openKept(p, { noViews = false } = {}) {
    if (p.recent && !noViews) return this.openRecent(p.recent, { fresh: false, adopt: p.autosave && { ...p.autosave, unsaved: p.unsaved } });
    return p.autosave ? this.openAutosave(p.autosave, { noViews, fresh: false }) : Promise.resolve(null);
  },
  /** File > Recover Autosaved: every autosave of this browser, each to open or delete. */
  async recoverDialog(list = null, note = '') {
    list ||= await this.autosaves();
    const h = app.dialogs.h;
    const open = async (a: AutosaveEntry, close: () => void) => {
      if (!(await store.load(a.key))?.snapshot) { shell().toast('That autosave is no longer there.', 'warn'); return; }
      if (!(await this.confirmDiscard())) return;
      close();
      await this.openAutosave(a);
    };
    app.dialogs.modal({
      title: 'Recover Autosaved Projects',
      width: 560,
      build: (b: HTMLElement, api: { close(): void }) => {
        if (note) b.append(h('p', {}, note));
        if (!list.length) { b.append(h('p', { class: 'note' }, 'There are no autosaved projects in this browser.')); return; }
        const rows = h('div', { class: 'recover-list' });
        for (const a of list) {
          const row = h('div', { class: 'row', style: 'gap:8px;align-items:center' },
            h('span', { style: 'flex:1' }, `${a.title || 'Project'}${a.unsaved ? ' (unsaved work)' : ''}`),
            h('small', { class: 'note' }, `${a.time ? fmtWhen(a.time) : ''}${a.elements != null ? ` · ${a.elements} elements` : ''}`),
            h('button', { class: 'btn', onclick: () => open(a, api.close) }, 'Open'),
            h('button', { class: 'btn', onclick: async () => { await dropSlot(a.key); await this.listAutosave(a.key, null); row.remove(); } }, 'Delete'));
          rows.append(row);
        }
        b.append(rows);
      },
      buttons: [{ label: 'Close', primary: true }],
    });
  },
  // (a project larger than RECENT_MAX_BYTES is not kept here as text: its autosave and its file keep it)
  async remember(doc) {
    if (viewing() || doc.approxBytes?.() > RECENT_MAX_BYTES) return;
    let json: string;
    try { json = JSON.stringify(doc.toJSON()); } catch { return; }
    // (opened from an autosave and not changed since, it is still that autosave's)
    const from = this.restoredFrom, session = (from?.session === doc.session && sessionOf(from.key)) || doc.session;
    const { name, number, client } = doc.info;
    const entry: RecentEntry = { id: projectId(doc), name, number, client, time: Date.now(), session, unsaved: doc.dirty, elements: doc.c.elements.size };
    try { await keepRecent(kv, entry, json); } catch (e) { console.warn('recent projects: not kept', e); } // (a convenience: what was asked goes on)
  },

  // ---------------------------------------------------------------- no view open: start panel
  // (the panel keeps each recent project's id, name and time alone, as it stays while hidden: its text is
  // read from storage when it is clicked)
  async renderStart(el) {
    const recent = (await recentEntries(kv)).slice(0, RECENT_SHOWN);
    el.innerHTML = `
      <div class="start-card">
        <div class="start-ic">${uiIcon('model', 24)}</div>
        <h2>No views are open</h2>
        <p>Open a plan, section, 3D view, schedule or sheet from the Project Explorer, or another project.</p>
        <div class="start-actions">
          <button class="btn primary" data-a="3d">3D View</button>
          <button class="btn" data-a="new">${uiIcon('plus', 16)}New project</button>
          <button class="btn" data-a="open" title="Open a project file or a model (Ctrl+O)">${uiIcon('upload', 16)}Open file</button>
          ${starterList().length ? '<button class="btn" data-a="sample">Open sample model</button>' : ''}
        </div>
        ${recent.length ? `<div class="recent-list"><div class="recent-h">Recent projects</div>${recent.map((r, i) => `
          <button class="recent-item" data-i="${i}">${fileIcon(18)}<span class="recent-nm">${esc(r.name)}<span class="dw-ext">${esc(this.saveFormat().ext)}</span></span><small>${fmtWhen(r.time)}</small></button>`).join('')}</div>` : ''}
      </div>`;
    const act: Record<string, () => unknown> = {
      '3d': () => app.commands.run('view3d'), new: () => this.newProject(), open: () => this.open(), sample: openSample,
    };
    for (const b of el.querySelectorAll<HTMLElement>('[data-a]')) {
      b.onclick = () => act[b.dataset.a ?? '']?.();
    }
    for (const it of el.querySelectorAll<HTMLElement>('.recent-item')) {
      it.onclick = async () => {
        const r = recent[Number(it.dataset.i)];
        if (r && (await this.confirmDiscard()) && !(await this.openRecent(r))) this.renderStart(el);
      };
    }
  },

  // a project the tab stopped on while opening it (most often: out of memory) is not opened again by
  // itself, or the tab would stop again at every start: the user is told, and offered to open it lightly.
  // Resolves the keys of the autosaves it stopped on.
  async sayStopped() {
    const stopped: StoppedOpen[] = await openingMark.stopped().catch(() => []);
    if (stopped.length) setTimeout(() => this.afterStop(stopped[0]), 300);
    return new Set(stopped.map((m) => m.autosave || '').filter(Boolean));
  },

  async startup() {
    const skip = await this.sayStopped();
    const list = await this.autosaves();
    for (const a of list) {
      if (skip.has(a.key)) continue;
      const auto = await store.load(a.key);
      if (!auto?.snapshot) continue;
      const title = (auto.title as string | undefined) ?? auto.name;
      let doc: Doc;
      try {
        doc = await this.openSteps({
          name: title || 'the autosaved project', fresh: false, mark: { autosave: a.key },
          sized: fitOf(estimateNeed({ text: (auto.snapshot as string).length })),
          read: () => autosaveJSON(auto),
        });
      } catch (e) {
        // cancelled, or too little memory for it: no autosave is opened, and nothing is set aside
        if (e instanceof OpenStopped && (e.why === 'cancel' || e.why === 'memory')) {
          setTimeout(() => shell().toast(e.why === 'cancel' ? `"${title}" was not restored. File > Recover Autosaved lists it.` : `"${title}" was not restored: ${e.message} File > Recover Autosaved lists it.`, 'warn'), 0);
          break;
        }
        // an autosave that cannot be restored is set aside, not overwritten by the next one, and the user is told
        // (and leaves the list, so it is not tried at every start; the next newest is tried instead)
        try {
          await store.saveSnapshot(AUTOSAVE_SET_ASIDE, typeof auto.snapshot === 'string' ? auto.snapshot : JSON.stringify(auto.snapshot), { title: auto.title, user: auto.user, seq: auto.seq, time: auto.time, setAside: Date.now(), reason: (e as Error).message });
          await dropSlot(a.key); await this.listAutosave(a.key, null);
        } catch (e2) { console.warn('autosave could not be set aside: it stays where it is', e2); }
        console.warn('autosave could not be restored', e);
        setTimeout(() => shell().toast(`This browser's autosave of "${title ?? 'a project'}" could not be restored (${(e as Error).message}). It is kept aside, not overwritten.`, 'err'), 0);
        continue;
      }
      this.adoptAutosave(doc, a);
      shell().toast(`Restored "${title}" from this browser's autosave. Save it to a file with Ctrl+S.`);
      // the others with work that is in no file are offered (another tab's, a project left for another)
      const others = list.filter((x) => x !== a && x.unsaved);
      if (others.length) setTimeout(() => this.recoverDialog(others, `"${title}" was restored. ${others.length === 1 ? 'This project also has' : 'These projects also have'} unsaved work autosaved in this browser:`), 0);
      return;
    }
    const first = starterList().find((x) => x.startup);
    shell().attachDoc(first ? await first.build(app.identity) : newProject(app.identity));
  },

  // ---------------------------------------------------------------- warnings
  reviewWarnings() {
    const out = modelChecks(app.doc, app.regen);
    const h = app.dialogs.h;
    app.dialogs.modal({
      title: `Model Checks (${out.length})`, width: 560,
      build: (b: HTMLElement) => {
        if (!out.length) { b.append(h('p', {}, 'No issues found. The model is clean.')); return; }
        const tbl = h('table', { class: 'grid' }, h('tr', {}, h('th', {}, 'Message'), h('th', {}, '')));
        for (const w of out) tbl.append(h('tr', {}, h('td', {}, w.msg), h('td', {}, h('button', { class: 'btn', onclick: () => { shell().setSelection(w.ids); app.commands.run('zoomSel'); } }, 'Show'))));
        b.append(h('div', { style: 'max-height:60vh;overflow:auto' }, tbl));
      },
      buttons: [{ label: 'Close', primary: true }],
    });
  },
};
