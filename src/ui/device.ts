// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the app is used on, and whether its project is only being looked at.
//
// A phone or a tablet starts in the viewer (src/ui/mobile/viewer.js): a model to look at, with nothing there that
// changes it. Which it is comes from how it is pointed at and from its screen, never from the browser's name: a device
// whose main pointer is a finger is a tablet, or a phone where its screen is small. A narrow window on a computer, and a
// laptop with a touch screen, have a mouse or a trackpad, so they keep the editor. ?viewer in the address starts in the
// viewer anywhere (to try it, and for tests), ?nostart never does, and an edition may leave the viewer out (its
// manifest's "kernel": { "mobileViewer": false }: docs/PLUGINS.md).
import { app } from '../ctx.js';
import { storageKey } from '../kernel/namespace.js';

export type Device = 'computer' | 'tablet' | 'phone';

const PHONE = 600; // (CSS pixels: the shorter side of a phone's screen is under this, a small tablet's over it)
const SHARPEST = 2; // (a phone's third device pixel is not seen, and drawing it takes twice the pixels)
const IN_EDITOR = storageKey('fullEditor');

export function device(win: Window = window): Device {
  if (!win.matchMedia?.('(pointer: coarse)').matches) return 'computer';
  return Math.min(win.screen.width, win.screen.height) < PHONE ? 'phone' : 'tablet';
}

/** The device pixels per CSS pixel that views are drawn at. */
export function pixelRatio(win: Window = window): number {
  const all = win.devicePixelRatio || 1;
  return device(win) === 'computer' ? all : Math.min(all, SHARPEST);
}

let edition = true;
/** Whether the edition has the viewer (its manifest's kernel setting mobileViewer: src/builtin.js). */
export function setMobileViewer(on: unknown): void { edition = on !== false; }

const asks = (what: string) => new URLSearchParams(location.search).has(what);
/** Whether the viewer is for this device: the editor then offers the way back to it. */
export const viewerIsFor = (): boolean => edition && (device() !== 'computer' || asks('viewer'));

/** Whether the app starts in the viewer: not where the full editor was chosen from it. */
export function startsInViewer(): boolean {
  if (asks('nostart') || !viewerIsFor() || (app.prefs.fullEditor && device() === 'tablet')) return false; // (a tablet that folds is a phone while it is shut)
  try { return !sessionStorage.getItem(IN_EDITOR); } catch { return true; } // (storage off: there is no telling)
}

/** Keep the full editor as what this device opens in, or the viewer again: on a phone for this tab, on a tablet from now on. */
export function chooseEditor(on: boolean): void {
  app.prefs.fullEditor = (on && device() === 'tablet') || undefined;
  try { if (on) sessionStorage.setItem(IN_EDITOR, '1'); else sessionStorage.removeItem(IN_EDITOR); } catch { /* storage off */ }
}

let only = false;
/** Whether the open project is only being looked at: nothing changes it, and what the browser keeps of it stays as it is. */
export const viewing = (): boolean => only;
export function setViewing(on: boolean): void {
  only = on;
  document.body.classList.toggle('viewing', on);
}
