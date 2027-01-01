// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The files opened in the viewer, as this browser keeps them: each opens again without its file, and after the page is
// loaded again. They are a list of their own, in the same database under keys of its own, so that nothing the editor
// keeps (its autosaves, recent projects and pictures) changes because a model was looked at. A few are kept, the newest;
// one too large to keep is not. File > Browser Storage lists what they take, and clears them (src/ui/startScreen.js).
import { app } from '../../ctx.js';
import { projectPicture } from '../../views/picture.js';
import { projectName } from './about.js';
import { keepPicture, pictureOf, prunePictures, whenIdle } from '../pictures.js';
import { clearRecent, forgetRecent, keepRecent, projectId, recentEntries, recentText } from '../recent.js';
import type { RecentEntry } from '../recent.js';
import type { KeyValueStore } from '../../kernel/store.js';
import type { Doc } from '../../model/doc.js';
import type { TempHide } from '../../views/scene3dTypes.js';

const MOST = 8, ROOM = 96 << 20; // (how many, and the characters of all their texts)
const LARGEST = 48 << 20; // (bytes of records: past it, making the text could take a phone's last memory)
const PICTURE = { w: 480, h: 360 };

const key = (k: string) => `viewer/${k}`;
const own: KeyValueStore = {
  get: (k) => app.store.kv.get(key(k)),
  set: (k, value) => app.store.kv.set(key(k), value),
  delete: (k) => app.store.kv.delete(key(k)),
};

/** The files the viewer keeps, newest first. */
export const keptFiles = (): Promise<RecentEntry[]> => recentEntries(own);
/** The project one of them was read into, as text; null where it is not kept any more. */
export const keptText = (r: RecentEntry): Promise<string | null> => recentText(own, r);

/** Keep the project a file was read into: whether it could be (it is too large, or the browser has no room for it). */
export async function keepFile(doc: Doc, file: string): Promise<boolean> {
  if (doc.approxBytes() > LARGEST) return false;
  try {
    const entry: RecentEntry = { id: projectId(doc), name: projectName(doc), time: Date.now(), elements: doc.c.elements.size, file };
    await keepRecent(own, entry, JSON.stringify(doc.toJSON()), { most: MOST, room: ROOM });
    return !!(await keptText(entry)); // (a browser with its storage off takes it and keeps nothing)
  } catch (e) { console.warn(`${file} was not kept`, e); return false; }
}

/** Let go of one of them. */
export async function forgetFile(r: RecentEntry): Promise<void> {
  await forgetRecent(own, r);
  await tidy();
}

/** What they take: how many, and about how many bytes. (File > Browser Storage asks after each thing it removes: the pictures of those go too.) */
export async function keptSize(): Promise<{ count: number; bytes: number }> {
  await tidy();
  const list = await keptFiles();
  return { count: list.length, bytes: list.reduce((n, r) => n + (r.size ?? 0) * 2, 0) };
}
/** Let go of all of them. */
export async function clearKept(): Promise<void> {
  await clearRecent(own);
  await prunePictures(own, []);
}

// ---------------------------------------------------------------- their pictures
/** A project's picture: the editor's, or the one taken in the viewer. */
export const pictureFor = async (project: string | undefined): Promise<string | null> => (await pictureOf(app.store.kv, project)) ?? pictureOf(own, project);

// (a project of the editor's looked at here may have one too: it goes with the project)
const tidy = async () => {
  const [files, kept] = await Promise.all([keptFiles(), app.files.kept()]);
  await prunePictures(own, [app.doc && projectId(app.doc), ...files.map((r) => r.id), ...kept.map((p) => p.project)]);
};

/**
 * Take a picture of the open project for its card, where it has none: once its first view is drawn and the page has
 * nothing else to do. without: what a heavy model started without (hidden.js). Never fails: a card without one shows a cube.
 */
export function pictureSoon(doc: Doc, without: () => TempHide | null, tries = 8): void {
  setTimeout(() => whenIdle(async () => {
    const project = projectId(doc);
    if (app.doc !== doc || !project) return;
    try {
      if (await pictureFor(project)) return;
      const canvas = app.doc === doc ? projectPicture(PICTURE.w, PICTURE.h, without()) : null;
      if (canvas) await keepPicture(own, project, canvas.toDataURL('image/webp', 0.85));
      else if (tries > 1) { pictureSoon(doc, without, tries - 1); return; } // (a large model's view is still being made)
      await tidy();
    } catch (e) { console.warn('the model has no picture', e); }
  }), 2500);
}
