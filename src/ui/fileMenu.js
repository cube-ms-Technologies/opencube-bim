// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The File menu: what is registered with fileMenu.add (src/kernel/api.js), in `order`.
//   { label, command, key, order }          runs a command (left out while that command is not loaded)
//   { label, run, key, order, when }        runs a function; when() false leaves it out
//   { head: 'Export', order }               a heading
//   { separator: true, order }              a line
import { fileMenu } from '../kernel/api.js';
import { commands } from '../kernel/commands.js';

/** An entry of fileMenu as this reads it: any of the kinds fileMenu.add takes. */
                                                                                                                                                                        
/** An item of the menu app.ui.menu() makes: '-' a line, { head } a heading, { label, key, run } an entry. */
                                                                                                      

/** The items of the File menu, for app.ui.menu(). */
// (a label may be a function, worked out each time the menu is made: what it says can follow what is loaded)
const text = (label                ) => (typeof label === 'function' ? label() : label);

export function fileMenuItems()                 {
  const entries = fileMenu.all().map((e, i)                        => ({ ...e, i })).sort((a, b) => (a.order ?? 500) - (b.order ?? 500) || a.i - b.i);
  const items                 = [];
  for (const e of entries) {
    if (e.separator) items.push('-');
    else if (e.head) items.push({ head: e.head });
    else if (e.when && !e.when()) continue;
    else if (e.command) {
      const cmd = e.command, c = commands.get(cmd);
      if (c) items.push({ label: text(e.label) || c.label, key: e.key, run: () => commands.run(cmd) });
    } else if (typeof e.run === 'function') items.push({ label: text(e.label), key: e.key, run: e.run });
  }
  // no line or heading with nothing under it, no two lines together, no line first or last
  const isItem = (x                          ) => !!x && x !== '-' && !x.head;
  const out                 = [];
  items.forEach((it, k) => {
    if (it === '-') { if (out.length && out[out.length - 1] !== '-' && items.slice(k + 1).some(isItem)) out.push(it); }
    else if (it.head) { if (isItem(items[k + 1])) out.push(it); }
    else out.push(it);
  });
  return out;
}
