// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How the mouse moves a view and what a key typed over it does, as chosen in File > Set Up the Interface
// (src/ui/setup.js) and kept in this browser. Every view asks here which way a drag or a turn of the wheel
// goes, and the keyboard (src/ui/keys.js) which tool a letter starts.
import { app } from '../ctx.js';
import { PREFS_KEY } from './theme.js';

/** What the wheel button does when dragged (the other with Shift), or fingers on a trackpad. */
export type MouseStyle = 'pan' | 'orbit' | 'trackpad';
/** Shortcuts typed on the command line and run by Enter, two letters run at once, or one letter for the tools used most. */
export type KeyStyle = 'typed' | 'pairs' | 'single';
/** What a turn of the wheel asks of a view: to zoom by a factor, or to pan or orbit as a drag by x and y would. */
export type WheelMove = { to: 'zoom'; by: number } | { to: 'pan' | 'orbit'; x: number; y: number };

/** The tool each letter starts in the one-letter style. A command that an edition leaves out leaves its letter free. */
export const LETTERS: { readonly [letter: string]: string } = {
  A: 'align', B: 'beam', C: 'column', D: 'door', F: 'floor', G: 'grid', I: 'dim', K: 'copy', L: 'dline', M: 'move', N: 'window',
  O: 'offset', Q: 'rotate', R: 'room', S: 'stair', T: 'text', U: 'roof', W: 'wall', X: 'trim', Z: 'zoomFit',
};

function keep() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(app.prefs)); } catch { /* storage off */ }
  app.bus?.emit?.('prefs'); // Settings follows
}

export function mouseStyle(): MouseStyle {
  const m = app.prefs?.mouse;
  return m === 'orbit' || m === 'trackpad' ? m : 'pan';
}
export function setMouseStyle(m: MouseStyle): void { app.prefs.mouse = m; keep(); app.viewbar?.refresh?.(); }

export function keyStyle(): KeyStyle {
  if (app.prefs?.oneLetter) return 'single';
  return app.prefs?.cmdlineInstant || app.prefs?.cmdline === false ? 'pairs' : 'typed'; // (with no command line, two letters run at once)
}
export function setKeyStyle(k: KeyStyle): void {
  app.prefs.oneLetter = k === 'single';
  app.prefs.cmdlineInstant = k === 'pairs';
  if (k === 'typed' && app.prefs.cmdline === false) setCommandLine(true);
  keep();
  app.ribbon?.render?.(); // (its tips name the keys)
}

/** Shows the command line under the views, or hides it (which leaves no Enter to wait for: two letters then run at once). */
export function setCommandLine(on: boolean): void {
  if (app.cmdline) app.cmdline.setOn(on); else app.prefs.cmdline = on;
  keep();
  app.ribbon?.render?.();
}

/** Whether a drag orbits or pans, or neither: the button pressed, Shift, and the view bar's Orbit and Pan. */
export function dragMode(e: { readonly button: number; readonly shiftKey: boolean }): 'orbit' | 'pan' | null {
  if (e.button === 1) return (mouseStyle() === 'orbit') !== e.shiftKey ? 'orbit' : 'pan';
  if (e.button === 2) return e.shiftKey ? 'orbit' : null;
  return e.button === 0 ? app.navMode : null;
}

/** What a turn of the wheel does. `speed`: how much of the zoom each step of a wheel is. */
export function wheelMove(e: WheelEvent, speed = 1.0018): WheelMove {
  if (mouseStyle() !== 'trackpad') return { to: 'zoom', by: speed ** -e.deltaY };
  // (a pinch comes as a wheel with Ctrl, in small steps; a real wheel's step with Ctrl is held to one of them)
  if (e.ctrlKey || e.metaKey) return { to: 'zoom', by: 1.01 ** -Math.max(-25, Math.min(25, e.deltaY)) };
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  return { to: e.shiftKey ? 'orbit' : 'pan', x: -e.deltaX * unit, y: -e.deltaY * unit };
}

/** The keys that start a command from a view, as chosen: what a tooltip, a menu or the tour names. */
export function keysOf(id: string): string[] {
  const keys = app.commands?.get(id)?.keys ?? [];
  if (keyStyle() !== 'single') return [...keys];
  return [...Object.keys(LETTERS).filter((l) => LETTERS[l] === id), ...keys.filter((k) => /^F\d/.test(k))];
}

/** How to move about a drawing, in words. */
export function panHelp(): string {
  if (mouseStyle() === 'trackpad') return 'Pinch to zoom, and slide two fingers to move.';
  return 'Scroll to zoom, and drag with the middle mouse button to move. A double-click of the wheel shows all of the plan again.';
}
