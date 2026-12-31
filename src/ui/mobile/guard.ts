// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What keeps the viewer a viewer: while it is on, nothing changes the open project, whatever asks for it. The locks are
// on the project itself (every edit goes through it: src/model/doc.js), so they hold for what the interface does not
// offer as well; the others only keep things from being tried. The keyboard is cut off in src/ui/keys.js, the pointer in
// src/ui/mobile/touch.js, and what the browser keeps of a project in src/ui/files.js, each by viewing().
import { app, shell } from '../../ctx.js';
import { idleTools } from '../../kernel/api.js';
import { Tool } from '../../tools/tool.js';
import type { Doc } from '../../model/doc.js';

export const WHY = 'Nothing can be changed in the viewer. To edit, open the full editor from the menu.';

/** The commands the viewer runs: any other does nothing there (src/kernel/commands.js). */
const RUNS = new Set(['feedback']);

/** The tool while none of the viewer's own is on: in place of Modify, which picks, moves and stretches. */
class Look extends Tool {
  constructor() { super(); this.name = 'look'; this.label = 'Look'; }
  wantsSnap() { return false; }
}

/** Lock the open project, and each one opened from here on. Returns what takes the locks off. */
export function lock(): () => void {
  const look = new Look();
  let offs: (() => unknown)[] = [];
  // (kept: what is in it is in the browser, or in its file, so that nothing need ask as the page is left)
  const put = (doc: Doc | null, kept = true) => {
    for (const off of offs) off();
    offs = [];
    if (!doc) return;
    // What others change in a project worked on together comes in as before. It is no work of this device's, so it is
    // kept as before too; the editor autosaves it once it has the project again.
    let came = false;
    offs = [
      doc.editRules.register(() => WHY),
      doc.validators.register((_set, _user, { remote }) => (remote ? null : WHY)),
      doc.bus.on('change', ({ kind }) => {
        came ||= kind === 'remote';
        if (kept) app.files.autosaved = { session: doc.session, epoch: doc.epoch };
      }),
      () => { if (came) app.files.autosaved = undefined; },
    ];
  };
  put(app.doc, !app.files.autosavePending());
  const others = [app.bus.on('docattach', (doc: Doc | null) => put(doc)), idleTools.add(() => look)];
  // (a file dropped on the page would take its place)
  const still = (e: Event) => e.preventDefault();
  for (const type of ['dragover', 'drop']) {
    window.addEventListener(type, still);
    others.push(() => window.removeEventListener(type, still));
  }
  app.commands.only = (id: string) => RUNS.has(id);
  if (app.doc) shell().setTool(null);
  return () => {
    put(null);
    for (const off of others) off();
    app.commands.only = null;
    if (app.doc) shell().setTool(null);
  };
}
