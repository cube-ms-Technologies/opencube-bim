// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The keyboard, for the whole window: what a key does when no field has it. Shell.onKey hands every
// key here; the steps run in order, and the first that takes the key ends it.
import { startScreenKey } from './startScreen.js';
import { app } from '../ctx.js';
import { keyStyle, LETTERS } from './controls.js';
import type { Shell } from './shell.js';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;

export function shellKey(ui: Shell, e: KeyboardEvent) {
  if (notOurKey(e)) return;
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key;
  if (ctrl && k.toLowerCase() === 'k') { e.preventDefault(); $('search').focus(); $<HTMLInputElement>('search').select(); return; }
  if (k === 'Escape') { e.preventDefault(); ui.closeMenus(); ui.keyBuf = ''; ui.escape(); return; }
  if (functionKey(e, k, ctrl)) return;
  if (app.tool?.onKey?.(e)) { ui.activeView?.schedule?.(); return; }
  if (ctrl) { ctrlKey(ui, e, k); return; }
  // walking: the letters that reach here (src/views/walk.js keeps its own) run only the shortcuts
  // marked for walking (hide, isolate, Show All Again), and never go to the command line
  if (ui.activeView?.walk) {
    if (/^[a-zA-Z]$/.test(k)) { e.preventDefault(); ui.shortcutKey(k, (id) => app.commands.get(id)?.walk); }
    return;
  }
  if (editKey(ui, e, k) || nudgeKey(ui, e, k) || typedKey(ui, e, k)) return;
  // Keyboard shortcuts: two characters typed in sequence (WA, DR, MV, ...), or three (EOD, VOG).
  if (/^[a-zA-Z0-9]$/.test(k) && !e.altKey) ui.shortcutKey(k);
}

/** Whether a key is not the model's: typed in a field, working a control focused from the keyboard or an open menu, or in a dialog. */
function notOurKey(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  if (typing) return true;
  // a control focused from the keyboard (a button, a menu item, a tab...) keeps the keys that work it:
  // Tab moves the focus, Enter and Space press it, the arrows move within it, and Delete or Backspace
  // delete nothing. (One clicked with the mouse does not: the keys go on working the model, as before.)
  const k0 = e.key;
  const OWN = ['Tab', 'Enter', ' ', 'Delete', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
  const control = t && t !== document.body && t.closest?.('button, a[href], summary, [role=button], [role=menuitem], [role=option], [role=tab], [role=treeitem], [role=checkbox], [role=switch], [role=slider], [tabindex]:not([tabindex="-1"])');
  const fromKeyboard = (() => { try { return !!t?.matches(':focus-visible'); } catch { return false; } })();
  if (control && fromKeyboard && !control.matches('canvas') && OWN.includes(k0) && !e.ctrlKey && !e.metaKey) return true;
  // an open menu keeps the arrows, Enter and Space: they never move the selection behind it
  const openMenu = OWN.slice(1).includes(k0) && [...document.querySelectorAll('.menu, [role=menu]')].find((m) => m.getClientRects().length > 0);
  if (openMenu) {
    // (the focus outside it: Down or Up takes it to the menu's first or last item)
    if ((k0 === 'ArrowDown' || k0 === 'ArrowUp') && !openMenu.contains(document.activeElement)) {
      const list = [...openMenu.querySelectorAll<HTMLElement>('[role=menuitem]:not([aria-disabled=true])')];
      if (list.length) { e.preventDefault(); (k0 === 'ArrowDown' ? list[0] : list[list.length - 1]).focus(); }
    }
    return true;
  }
  // (a dialog open: Escape closes the one on top, and the key goes no further, so it closes no other;
  // one pressed in a dialog is the dialog's, whose fields may use it first: src/ui/dialogs.js)
  if (document.querySelector('.modal-back')) { if (e.key === 'Escape' && !t?.closest?.('.modal-back')) { e.stopPropagation(); app.dialogs.closeTop(); } return true; }
  if (startScreenKey(e)) return true; // (nothing behind the start screen is worked from the keyboard)
  // (the Object Editor takes the keys first while it is in use, and not while it is minimised or another
  // window was clicked last: plugins/object-editor/editor.ts)
  return false;
}

/** A function key with a command of its own (F8: the 3D views' overlays). */
function functionKey(e: KeyboardEvent, k: string, ctrl: boolean): boolean {
  if (/^F\d{1,2}$/.test(k) && !ctrl && !e.altKey && !e.shiftKey) {
    const id = app.commands.shortcutMap().get(k);
    if (id) { e.preventDefault(); app.commands.run(id); return true; }
  }
  return false;
}

/** Ctrl (or Cmd) with a key: Ctrl+Up and Down raise and lower what is selected in 3D; the rest run a command. */
function ctrlKey(ui: Shell, e: KeyboardEvent, k: string) {
  if ((k === 'ArrowUp' || k === 'ArrowDown') && app.selection.size && ui.activeView?.kind === '3d' && app.tool?.name === 'select') {
    e.preventDefault();
    const inc = (ui.activeView.lengthIncrement?.() ?? 0) * (e.shiftKey ? 10 : 1);
    app.commands.nudgeUp(k === 'ArrowUp' ? inc : -inc);
    return;
  }
  const lk = k.toLowerCase();
  const map: { [key: string]: string } = { z: 'undo', y: 'redo', s: e.shiftKey ? 'saveAs' : 'save', o: 'open', c: 'copyClipboard', x: 'cutClipboard', v: 'paste', p: 'print', a: 'selectAllVisible' };
  if (lk === 'z' && e.shiftKey) { e.preventDefault(); app.commands.run('redo'); return; }
  if (k === 'Tab') { e.preventDefault(); ui.cycleView(e.shiftKey ? -1 : 1); return; }
  if (map[lk] && app.commands.get(map[lk])) { e.preventDefault(); app.commands.run(map[lk]); }
}

/** Delete, and Enter: the last command again, or the end of the tool with the command line on. */
function editKey(ui: Shell, e: KeyboardEvent, k: string): boolean {
  if (k === 'Delete' || (k === 'Backspace' && app.selection.size)) { e.preventDefault(); app.commands.run('delete'); return true; }
  if (k === 'Enter' && app.tool?.name === 'select' && ui.lastCommand) { e.preventDefault(); app.commands.run(ui.lastCommand); return true; }
  // with the command line on, Enter ends a tool, as it does in CAD programs
  if (k === 'Enter' && app.cmdline?.on && app.tool && app.tool.name !== 'select') { e.preventDefault(); app.cmdline.finishTool(); return true; }
  return false;
}

/** The arrows nudge what is selected: in plan along x and y, in 3D along the plan axis nearest the screen direction. */
function nudgeKey(ui: Shell, e: KeyboardEvent, k: string): boolean {
  if (k.startsWith('Arrow') && app.selection.size && ui.activeView?.kind === 'plan') {
    e.preventDefault();
    const inc = (ui.activeView.lengthIncrement?.() ?? 0) * (e.shiftKey ? 10 : 1);
    const d = { ArrowLeft: [-inc, 0], ArrowRight: [inc, 0], ArrowUp: [0, inc], ArrowDown: [0, -inc] }[k as 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'];
    app.commands.nudge(d);
    return true;
  }
  // 3D: arrows nudge along the plan axis nearest the screen direction (Ctrl+Up/Down raises/lowers)
  if (k.startsWith('Arrow') && app.selection.size && ui.activeView?.kind === '3d' && app.tool?.name === 'select') {
    e.preventDefault();
    const v = ui.activeView;
    const inc = (v.lengthIncrement?.() ?? 0) * (e.shiftKey ? 10 : 1), d = v.nudgeVector?.(k, inc);
    if (d) app.commands.nudge(d);
    return true;
  }
  return false;
}

/** What the command line takes, a length typed while drawing, and F2 to rename. */
function typedKey(ui: Shell, e: KeyboardEvent, k: string): boolean {
  // the command line takes what is typed (Settings > Command line); F2 opens its history
  if (k === 'F2' && app.cmdline?.on && app.selection.size !== 1) { e.preventDefault(); app.cmdline.toggleHistory(); return true; }
  // one letter starts a tool, where that was chosen (File > Set Up the Interface), unless the command line is asking something
  if (keyStyle() === 'single' && !app.cmdline?.sub && /^[a-zA-Z]$/.test(k) && !e.altKey) {
    e.preventDefault();
    const id = LETTERS[k.toUpperCase()];
    if (!id || !app.commands.get(id)) ui.setPrompt(`${k.toUpperCase()} starts no tool. Ctrl+K finds any command.`);
    else if (!e.repeat) app.commands.run(id);
    return true;
  }
  if (app.cmdline?.takeKey(e)) return true;
  // typed lengths while drawing
  if (/^[0-9.=-]$/.test(k) && app.tool?.acceptsLength && ui.activeView?.cursor) {
    e.preventDefault();
    const v = ui.activeView;
    const at = v.snapInfo?.p || v.cursor, s = at && v.toScreen?.(at);
    if (!s) return true;
    ui.inlineEdit(s[0] + 18, s[1] + 18, k, (mm) => { if (mm > 0) app.tool.onLength?.(mm); }, { length: true, noSelect: true });
    return true;
  }
  if (k === 'F2' && app.selection.size === 1) { app.commands.run('rename'); return true; }
  return false;
}
