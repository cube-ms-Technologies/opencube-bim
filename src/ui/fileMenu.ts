// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The main menu's entries (src/ui/mainMenu.js shows them): what is registered with fileMenu.add (src/kernel/api.js), in `order`.
//   { label, command, key, order }          runs a command (left out while that command is not loaded)
//   { label, run, key, order, when }        runs a function; when() false leaves it out
//   { head: 'Export', order }               a heading
//   { separator: true, order }              a line
// An entry shows its command's icon, or the one it names (icon).
import { fileMenu } from '../kernel/api.js';
import { keyNow } from './controls.js';
import { commands } from '../kernel/commands.js';

/** An entry of fileMenu as this reads it: any of the kinds fileMenu.add takes. */
type Entry = {
  label?: string | (() => string); command?: string; run?(): unknown; key?: string; icon?: string; order?: number; when?(): boolean;
  head?: string; separator?: boolean;
};
/** An item of the menu: '-' a line, { head } a heading, the rest an entry, with the command it runs and its icon where it has them. */
export type FileMenuItem = '-' | { head?: string; label?: string; key?: string; icon?: string; command?: string; run?: () => unknown };

/** The items of the menu, in order. */
// (a label may be a function, worked out each time the menu is made: what it says can follow what is loaded)
const text = (label: Entry['label']) => (typeof label === 'function' ? label() : label);

export function fileMenuItems(): FileMenuItem[] {
  const entries = fileMenu.all().map((e, i): Entry & { i: number } => ({ ...e, i })).sort((a, b) => (a.order ?? 500) - (b.order ?? 500) || a.i - b.i);
  const items: FileMenuItem[] = [];
  for (const e of entries) {
    if (e.separator) items.push('-');
    else if (e.head) items.push({ head: e.head });
    else if (e.when && !e.when()) continue;
    else if (e.command) {
      const cmd = e.command, c = commands.get(cmd);
      if (c) items.push({ label: text(e.label) || c.label, key: keyNow(e.key), icon: e.icon ?? c.icon, command: cmd, run: () => commands.run(cmd) });
    } else if (typeof e.run === 'function') items.push({ label: text(e.label), key: e.key, icon: e.icon, run: e.run });
  }
  // no line or heading with nothing under it, no two lines together, no line first or last
  const isItem = (x: FileMenuItem | undefined) => !!x && x !== '-' && !x.head;
  const out: FileMenuItem[] = [];
  items.forEach((it, k) => {
    if (it === '-') { if (out.length && out[out.length - 1] !== '-' && items.slice(k + 1).some(isItem)) out.push(it); }
    else if (it.head) { if (isItem(items[k + 1])) out.push(it); }
    else out.push(it);
  });
  return out;
}
