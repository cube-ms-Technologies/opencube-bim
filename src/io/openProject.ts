// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Opening a project, large ones included, without freezing the page, losing the open project or
// letting the browser stop the tab. Each step shows in a progress panel with Cancel (src/ui/files.js):
// the file is read and unpacked, the project is built, and its geometry is worked out a slice at a
// time with the page drawing in between. Only when all of that is done does the new project replace
// the open one; Cancel, an error or too little memory leave the open project as it was. Memory is
// estimated before starting and watched while it runs, and a marker kept while a project opens lets
// the next start see that the tab stopped during it (so it does not open the same project again by
// itself, over and over).
import { Doc, projectProblem } from '../model/doc.js';
import type { ProjectData } from '../model/doc.js';
import { Regen } from '../geometry/regen.js';
import { NS, storageKey, OPENING_MARKS } from '../kernel/namespace.js';
import { isZipFile, zipEntries, ZIP_JSON, ZIP_BIN } from './projectFile.js';
import { device } from '../ui/device.js';
import type { ElementRecord } from '../plugin-api/declared.js';

/** Why an open stopped: cancelled, too little memory, or a file that is not a project. */
export type OpenStoppedWhy = 'cancel' | 'memory' | 'format';
/** This tab's JavaScript memory, in bytes (heapNow). */
export interface Heap { used: number; limit: number }
/** How a project fits in this tab (fitOf): the memory it needs, what is free and the tab's limit (null where the browser does not say), and the verdict. */
export interface MemoryFit { need: number; free: number | null; limit: number | null; level: 'ok' | 'tight' | 'too-big' }
/** What buildProject is given: how to read the project's JSON and what to do with the document. */
export interface BuildOptions {
  /** The project's JSON, as the file gives it (it reports its own progress). */
  read: () => unknown;
  /** Who opens it: the client id and user name the document is made with. */
  identity?: { clientId?: string, user?: string };
  /** Why the JSON is not a project that can be made, or null when it is one. */
  check?: ((json: unknown) => string | null) | null;
  /** What is done to the document before its geometry (what plugins keep in a project file besides its records). */
  prepare?: ((doc: Doc) => unknown) | null;
  /** false leaves the geometry for the views. */
  geometry?: boolean;
  /** Where geometry revisions start counting (the open project's, so they keep counting up). */
  counter?: number;
  signal?: AbortSignal;
  /** Each step: what it is doing, in words, and how far it is. */
  report?: (text: string, done?: number, total?: number) => void;
}
/** An open that a stopped tab left behind (openingMark.stopped): its storage key, and what it was told of the open. */
export interface StoppedOpen { key: string; lock?: string; time?: number; [field: string]: unknown }

const MiB = 1048576;
export const fmtMB = (b: number) => (b >= 1024 * MiB ? `${(b / (1024 * MiB)).toFixed(1)} GB` : `${Math.max(1, Math.round(b / MiB))} MB`);

/** Stopped on purpose (Cancel), for a reason the person should read (memory), or a file that is not a project (format). */
export class OpenStopped extends Error {
  declare why: OpenStoppedWhy;
  constructor(why: OpenStoppedWhy, message: string) { super(message); this.name = 'OpenStopped'; this.why = why; }
}

/** Give the page a turn (draw, answer clicks, run its timers) between slices of work. A message
 *  to itself: not throttled in a background tab as timers are, and, unlike scheduler.yield(), it
 *  does not go ahead of the page's timers (the panel's clock would stop while the work runs). */
export function yieldToPage(): Promise<void> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => { ch.port1.close(); resolve(); };
    ch.port2.postMessage(0);
  });
}

// ------------------------------------------------------------------ memory
/** This tab's JavaScript memory, where the browser tells (Chrome and Edge): { used, limit }; else null. */
export function heapNow(): Heap | null {
  const m = globalThis.performance?.memory;
  return m?.jsHeapSizeLimit ? { used: m.usedJSHeapSize, limit: m.jsHeapSizeLimit } : null;
}
export const HEAP_STOP = 0.9; // stop opening past this share of the tab's limit, before the browser stops the tab

/** Throws OpenStopped('memory') when the tab is close to its memory limit. */
export function checkMemory(doing: string, heap = heapNow()) {
  if (heap && heap.used > heap.limit * HEAP_STOP) {
    throw new OpenStopped('memory', `This browser tab ran short of memory while ${doing} (${fmtMB(heap.used)} of the ${fmtMB(heap.limit)} it may use).`);
  }
}

// Measured on large projects: the JavaScript memory a project takes once open is about six times its
// project data (objects take far more room than their text) and two and a half times its geometry
// (geometry.bin: the numbers read back as lists, and what the views work out from them). A project
// saved as plain JSON (older files, smaller ones) takes about three times its size.
export function estimateNeed({ text = 0, bin = 0, zip = false }: { text?: number, bin?: number, zip?: boolean }) {
  return Math.round(zip ? text * 6 + bin * 2.5 : text * 3);
}

// A phone or a tablet stops a page at a share of the memory it has, well before the limit that its browser names (where
// it names one at all): what a project may take there is reckoned from the memory it says it has, or from that of a small one.
const SMALL_GB = 3, SHARE = 0.15;

/** How a project of `need` bytes fits in this tab: 'ok', 'tight' (opens, but it is a lot) or
 *  'too-big' (likely to run out). heap, deviceGB and what it is opened on can be given (tests). */
export function fitOf(
  need: number, heap = heapNow(), deviceGB = globalThis.navigator?.deviceMemory, on = globalThis.window ? device() : 'computer',
): MemoryFit {
  let free = heap ? heap.limit - heap.used : null, level: MemoryFit['level'] = 'ok';
  if (free != null) level = need > free * 0.85 ? 'too-big' : need > free * 0.5 ? 'tight' : 'ok';
  else if (need > 1.5 * 1024 * MiB) level = 'tight'; // the browser does not say: warn only for very large ones
  // a computer that says it has little memory (Chrome rounds down, 0.25 to 8 GB)
  if (deviceGB && need > deviceGB * 1024 * MiB * 0.4 && level === 'ok') level = 'tight';
  if (on !== 'computer') {
    const fair = (deviceGB || SMALL_GB) * 1024 * MiB * SHARE;
    if (need > fair * 1.6) level = 'too-big';
    else if (need > fair * 0.8 && level === 'ok') level = 'tight';
    free = Math.min(free ?? fair, fair); // (what the person is told it has room for)
  }
  return { need, free, limit: heap?.limit ?? null, level };
}

/** What opening the file will take: its project data and geometry sizes and the memory it needs. */
export async function sizeUp(file: Blob) {
  let text = file.size, bin = 0, zip = false;
  try {
    if (await isZipFile(file)) {
      const es = await zipEntries(file);
      const j = es.get(ZIP_JSON);
      if (j) { zip = true; text = j.size; bin = es.get(ZIP_BIN)?.size || 0; }
    }
  } catch { /* read as it is; the reader reports a damaged file */ }
  const need = estimateNeed({ text, bin, zip });
  return { text, bin, zip, ...fitOf(need) };
}

/** A project this large is opened in steps, with the progress panel; a smaller one at once, as always. */
export const STAGED_FROM = 24 * MiB;
export const staged = (sized: MemoryFit | null | undefined) => !!sized && (sized.need >= STAGED_FROM || sized.level !== 'ok');

// ------------------------------------------------------------------ the steps
/**
 * Run fn over items a slice (about `budget` ms) at a time, giving the page a turn in between.
 */
export async function sliced<T>(items: readonly T[], fn: (item: T, i: number) => void, { signal, onProgress, budget = 24, doing = 'opening the project' }: { signal?: AbortSignal, onProgress?: (done: number, total: number) => void, budget?: number, doing?: string } = {}) {
  let t = performance.now();
  for (let i = 0; i < items.length; i++) {
    fn(items[i], i);
    if (performance.now() - t > budget) {
      onProgress?.(i + 1, items.length);
      await yieldToPage();
      if (signal?.aborted) throw new OpenStopped('cancel', 'Cancelled.');
      checkMemory(doing);
      t = performance.now();
    }
  }
  onProgress?.(items.length, items.length);
}

// Imported triangles (an element that carries its own mesh) are quick to place but take memory: they
// are left for the views to work out when they need them. Everything else (wall joins, rooms, MEP
// networks) takes time, so it is worked out here, in slices, before the project is shown.
const leftForViews = (e: ElementRecord) => e.cat === 'generic' || !!e.mesh;

/**
 * A Regen for the new project with its geometry worked out, a slice at a time.
 */
export async function prepareGeometry(doc: Doc, { counter = 1, signal, onProgress }: { counter?: number, signal?: AbortSignal, onProgress?: (done: number, total: number) => void } = {}) {
  const regen = new Regen(doc);
  regen.counter = counter; // geometry revisions keep counting up from the open project's
  regen.reset();
  const ids: string[] = [];
  for (const e of doc.c.elements.values()) if (!leftForViews(e)) ids.push(e.id);
  await sliced(ids, (id) => regen.get(id), { signal, onProgress, doing: 'working out the geometry' });
  return regen;
}

/**
 * The whole open, as steps reported through `report(text, done, total)`. read() gives the project's JSON
 * (it reports its own progress); check(json) says why it is not a project that can be made (null when it
 * is); prepare(doc) is what is done to the document before its geometry (what plugins keep in a project
 * file besides its records). geometry: false leaves the geometry for the views. Returns { doc, regen }.
 */
export async function buildProject({ read, identity, check = projectProblem, prepare = null, geometry = true, counter = 1, signal, report = () => {} }: BuildOptions) {
  let json: unknown;
  try { json = await read(); } catch (e) {
    if (signal?.aborted || (e as Error | undefined)?.name === 'AbortError') throw new OpenStopped('cancel', 'Cancelled.');
    if (e instanceof RangeError || /allocation failed|out of memory/i.test((e as Error | undefined)?.message || '')) throw new OpenStopped('memory', 'This browser tab ran short of memory while reading the project.');
    throw e;
  }
  if (signal?.aborted) throw new OpenStopped('cancel', 'Cancelled.');
  const problem = check?.(json);
  if (problem) throw new OpenStopped('format', problem);
  checkMemory('reading the project');
  report('Building the model');
  await yieldToPage();
  const doc = new Doc(json as ProjectData, identity); // (what check(json) let through)
  json = null;
  checkMemory('building the model');
  if (prepare) await prepare(doc);
  if (signal?.aborted) throw new OpenStopped('cancel', 'Cancelled.');
  const n = doc.c.elements.size;
  const regen = geometry ? await prepareGeometry(doc, { counter, signal, onProgress: (d, t) => report(`Working out the geometry of ${n.toLocaleString('en')} elements`, d, t) }) : null;
  return { doc, regen };
}

// ------------------------------------------------------------------ the marker
// Kept in localStorage while a project opens and until its first view has drawn, with a Web Lock
// held for as long. The browser lets go of the lock when a tab stops, so at the next start a marker
// whose lock nobody holds means a tab stopped while that project was opening (most often: out of
// memory); one whose lock is held is another tab, still opening.
const PREFIX = storageKey(OPENING_MARKS);
const storage = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export const openingMark = {
  /** Mark an open as under way (info: what is opening, such as { name, autosave }). -> { update(patch), end() } */
  begin(info: Record<string, unknown>) {
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const key = PREFIX + id, lock = `${NS}-opening-${id}`;
    let rec = { ...info, lock, time: Date.now() };
    const write = () => { try { storage()?.setItem(key, JSON.stringify(rec)); } catch { /* storage off or full */ } };
    write();
    let release: (() => void) | null = null;
    const held = new Promise<void>((r) => { release = r; });
    try { globalThis.navigator?.locks?.request(lock, () => held)?.catch?.(() => {}); } catch { /* no Web Locks */ }
    let ended = false;
    return {
      update(patch: Record<string, unknown>) { if (ended) return; rec = { ...rec, ...patch }; write(); },
      end() { if (ended) return; ended = true; try { storage()?.removeItem(key); } catch { /* storage off */ } release?.(); },
    };
  },
  /** Opens that a stopped tab left behind (and forget them), newest first. */
  async stopped(): Promise<StoppedOpen[]> {
    const ls = storage();
    if (!ls || typeof ls.key !== 'function') return [];
    const marks: StoppedOpen[] = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      try { marks.push({ key: k, ...JSON.parse(ls.getItem(k) ?? '{}') }); } catch { marks.push({ key: k }); }
    }
    if (!marks.length) return [];
    let held = new Set<string | undefined>();
    try { const q = await globalThis.navigator?.locks?.query(); held = new Set((q?.held || []).map((l) => l.name)); } catch { /* no Web Locks: all are stopped */ }
    const out = marks.filter((m) => !held.has(m.lock));
    for (const m of out) { try { ls.removeItem(m.key); } catch { /* storage off */ } }
    return out.sort((a, b) => (b.time || 0) - (a.time || 0));
  },
};
