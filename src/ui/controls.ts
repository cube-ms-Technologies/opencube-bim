// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How the mouse moves a view and what a key typed over it does, as chosen in File > Set Up the Interface
// (src/ui/setup.js) and kept in this browser. Every view asks here which way a drag or a turn of the wheel
// goes, and the keyboard (src/ui/keys.js) which tool a letter starts.
import { app } from '../ctx.js';
import { PREFS_KEY } from './theme.js';
import { chordOf, chosenKeys, kindOf, withKeys, type KeyKind, type Shortcuts } from '../kernel/keymap.js';
export { LETTERS } from '../kernel/keymap.js';

/** What the wheel button does when dragged (the other with Shift), or fingers on a trackpad. */
export type MouseStyle = 'pan' | 'orbit' | 'trackpad';
/** Shortcuts typed on the command line and run by Enter, two letters run at once, or one letter for the tools used most. */
export type KeyStyle = 'typed' | 'pairs' | 'single';
/** What a turn of the wheel asks of a view: to zoom by a factor, or to pan or orbit as a drag by x and y would. */
export type WheelMove = { to: 'zoom'; by: number } | { to: 'pan' | 'orbit'; x: number; y: number };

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

/** The kind of letters that run a command from a view, as chosen. */
export const letterKind = (): KeyKind => (keyStyle() === 'single' ? 'single' : 'pairs');
/** The keys that start a command from a view, as chosen: what a tooltip, a menu or the tour names. */
export function keysOf(id: string): string[] {
  const C = app.commands;
  return C ? [...C.keysOf(id, letterKind()), ...C.keysOf(id, 'chords')] : [];
}
/** A function key, or a key held with Ctrl or Alt, that runs a command (F8: the 3D views' overlays; Ctrl+S: Save). */
export function runChord(e: KeyboardEvent): boolean {
  const key = chordOf(e), id = key && app.commands.shortcutMap(['chords']).get(key);
  if (!id) return false;
  e.preventDefault();
  app.commands.run(id);
  return true;
}
/** What is typed now for the command that comes with a key, for a menu that names it so: undefined where nothing is. */
export function keyNow(key: string | undefined): string | undefined {
  const kind = key ? kindOf(key) : null;
  if (!key || !kind || kind === 'single') return key;
  const c = app.commands?.all().find((x) => app.commands.defaultKeysOf(x.id, kind).includes(key));
  if (!c) return key;
  const now = keysOf(c.id);
  return now.includes(key) ? key : now[0];
}
/** The same after a command's name in a sentence: ' (EG)', or nothing. */
export function keyTip(key: string): string { const now = keyNow(key); return now ? ` (${now})` : ''; }

/** Keeps the shortcuts chosen; every tip and menu names them from then on. */
export function setShortcuts(s: Shortcuts): void {
  app.prefs.shortcuts = s;
  keep();
  app.ribbon?.render?.();
  app.viewbar?.refresh?.();
}
/** Gives a command other keys of a kind (null: the ones it comes with). A command that had one of them gives it up. */
export function setKeys(id: string, kind: KeyKind, keys: readonly string[] | null): void {
  const own = app.commands.defaultKeysOf(id, kind);
  setShortcuts(withKeys(chosenKeys(), kind, id, keys ?? own, own));
}

/** How to turn a 3D view, in words. */
export function orbitHelp(): string {
  const how = {
    pan: 'Hold Shift and drag with the middle mouse button', orbit: 'Drag with the middle mouse button',
    trackpad: 'Hold Shift and slide two fingers',
  };
  return `${how[mouseStyle()]} to turn it.`;
}
/** How to move about a drawing, in words (in a plan the wheel's button pans in either style). */
export function panHelp(): string {
  if (mouseStyle() === 'trackpad') return 'Pinch to zoom, and slide two fingers to move.';
  return 'Scroll to zoom, and drag with the middle mouse button to move. A double-click of the wheel shows all of the plan again.';
}
