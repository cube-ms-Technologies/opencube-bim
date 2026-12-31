// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The pictures of the projects this browser keeps, for the start screen (src/ui/startScreen.js): one for each project,
// taken while it is open (src/views/picture.js) and kept beside its autosave and its recent copy (src/ui/recent.js). A
// project that was not open since pictures are kept, or that has nothing to draw, has none. One goes when neither its
// autosave nor its recent copy is kept any more.
import { app } from '../ctx.js';
import { listAt } from '../kernel/store.js';
import { projectPicture } from '../views/picture.js';
import { projectId, recentEntries } from './recent.js';
import type { KeyValueStore } from '../kernel/store.js';
import type { Doc } from '../model/doc.js';

const WIDTH = 960, HEIGHT = 600; // (the first card shows one this large)
const SETTLED = 5000; // (ms with no change to the project before one is taken)
const APART = 45000; // (ms between two of one open project)
const TRIES = 6;
const LIST = 'pictures';
const keyOf = (project: string) => `picture:${project}`;

// ---------------------------------------------------------------- where they are kept
let writing: Promise<unknown> = Promise.resolve();
function inTurn(write: () => Promise<void>): Promise<void> {
  const run = writing.then(write);
  writing = run.catch(() => {});
  return run;
}

/** A project's picture, as an address an image can show, or null where there is none. */
export async function pictureOf(kv: KeyValueStore, project: string | undefined): Promise<string | null> {
  const kept = project && await kv.get(keyOf(project));
  return typeof kept === 'string' && kept.startsWith('data:image/') ? kept : null;
}

/** Keep a project's picture, in place of the one there was. */
export const keepPicture = (kv: KeyValueStore, project: string, picture: string): Promise<void> => inTurn(async () => {
  await kv.set(keyOf(project), picture);
  const list = await listAt<string>(kv, LIST);
  if (!list.includes(project)) await kv.set(LIST, [...list, project]);
});

/** Let go of the pictures of every project but these. */
export const prunePictures = (kv: KeyValueStore, projects: Iterable<string | undefined>): Promise<void> => inTurn(async () => {
  const held = new Set(projects), list = await listAt<string>(kv, LIST);
  const gone = list.filter((p) => !held.has(p));
  if (!gone.length) return;
  await kv.set(LIST, list.filter((p) => held.has(p)));
  for (const p of gone) await kv.delete(keyOf(p));
});

/** Let go of the pictures of projects this browser keeps no more (one is kept by its autosave or its recent copy). */
export async function tidyPictures(): Promise<void> {
  const [autosaves, recent] = await Promise.all([app.files.autosaves(), recentEntries(app.store.kv)]);
  await prunePictures(app.store.kv, [app.doc && projectId(app.doc), ...autosaves.map((a) => a.project), ...recent.map((r) => r.id)]);
}

// ---------------------------------------------------------------- when they are taken
let last: { doc: Doc; epoch: number; time: number } | null = null;

/**
 * Take the open project's picture now and keep it, unless the one kept is of the project as it is. Whether there is one
 * of it as it is. Never fails: it is a convenience.
 */
export async function takePicture(): Promise<boolean> {
  const doc = app.doc, project = doc && projectId(doc);
  if (!project) return false;
  if (last?.doc === doc && last.epoch === doc.epoch) return true;
  try {
    const canvas = projectPicture(WIDTH, HEIGHT);
    if (!canvas) return false;
    last = { doc, epoch: doc.epoch, time: Date.now() };
    await keepPicture(app.store.kv, project, canvas.toDataURL('image/webp', 0.85)); // (a browser that writes no WebP gives a PNG)
    return true;
  } catch (e) { console.warn('the project has no new picture for the start screen', e); return false; }
}

// (Safari has no idle callback)
export const whenIdle = (fn: () => void) => { if ('requestIdleCallback' in globalThis) requestIdleCallback(fn); else setTimeout(fn, 200); };

/**
 * Take one of each project that is opened, and again as it changes: once it is left alone for a moment, and not often.
 * `wanted`: whether the app has a start screen to show them on, and is not only looking at the project (the viewer).
 */
export function initPictures(wanted: () => boolean): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = (tries: number) => {
    clearTimeout(timer);
    if (!wanted()) return;
    const since = last && last.doc === app.doc ? Date.now() - last.time : APART;
    // (a large project's 3D view can still be making its meshes: a few times more, then not until the project changes)
    timer = setTimeout(() => whenIdle(async () => {
      if (app.doc && wanted() && !(await takePicture()) && tries > 1) soon(tries - 1);
    }), Math.max(SETTLED, APART - since));
  };
  app.bus.on('docattach', () => { last = null; soon(TRIES); }); // (it would hold the project before)
  app.bus.on('docchange', () => soon(TRIES));
}
