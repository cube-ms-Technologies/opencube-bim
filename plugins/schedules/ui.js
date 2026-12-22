// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Schedules in the interface: New Schedule (of a class picked from a list), Schedule Settings and
// Table Style.
import { app, actions } from '../../src/plugin.js';
import { catLabel } from '../../src/plugin/model.js';
import { categories, objectRuntime } from '../../src/kernel/api.js';
import { openScheduleProperties } from './scheduleDialog.js';
import { shell } from '../../src/plugin/ui.js';

// The classes New Schedule offers, in this order (those of them that are loaded); a class that says
// scheduled (another plugin's) goes after the class it names, or at the end; and after them the classes
// custom objects can be made in.
const CLASSES = ['door', 'window', 'room', 'wall', 'column', 'beam', 'floor', 'footing', 'ramp', 'duct', 'pipe', 'cableTray', 'conduit', 'airTerminal', 'mechEquip', 'plumbFixture', 'sprinkler', 'lightFixture', 'elecFixture', 'elecEquip'];

/** The classes New Schedule offers, in the order it lists them. */
export function scheduleClasses()           {
  const cats = CLASSES.filter((c) => categories.has(c));
  const said = categories.entries().filter(([c, def]) => def.scheduled && !cats.includes(c)).sort((a, b) => (a[1].order ?? 0) - (b[1].order ?? 0));
  for (const [c, def] of said) {
    const at = typeof def.scheduled === 'string' ? cats.indexOf(def.scheduled) : -1;
    cats.splice(at < 0 ? cats.length : at + 1, 0, c);
  }
  for (const c of objectRuntime()?.classes?.() || []) if (!cats.includes(c)) cats.push(c); // the classes that hold custom objects
  return cats;
}

function pickCategory(cats          ) {
  return new Promise               ((resolve) => {
    let s                   ;
    app.dialogs.modal({
      title: 'New Schedule', width: 360,
      build: (b             ) => {
        s = document.createElement('select');
        s.size = 8;
        s.style.width = '100%';
        for (const c of cats) { const o = document.createElement('option'); o.value = c; o.textContent = catLabel(c); s.append(o); }
        s.value = cats[0];
        b.append(s);
      },
      buttons: [{ label: 'OK', primary: true, run: () => resolve(s.value) }, { label: 'Cancel', run: () => resolve(null) }],
    });
  });
}

/** New Schedule: a schedule of the class picked, opened. */
export async function newSchedule() {
  const choice = await pickCategory(scheduleClasses());
  if (!choice) return;
  // (the action schedules.new: ./actions.js)
  const { viewId } = await actions.run('schedules.new', { cat: choice });
  shell().openView(viewId);
}

/** Schedule Settings of the schedule that is open. */
export function scheduleSettings() {
  const v = shell().activeView?.view;
  if (v?.kind === 'schedule') openScheduleProperties(v.id);
}

/** Table Style (text, columns, lines and fills, on screen, on sheets and in PDF and DXF) of the schedule that is open, or of one selected in the Project Explorer. */
export function tableStyle() {
  const v = shell().activeView?.view;
  const id = v?.kind === 'schedule' ? v.id : [...(app.selection || [])].map((s) => app.doc.view(s)).find((x) => x?.kind === 'schedule')?.id;
  if (!id) { shell().toast('Open a schedule first.', 'warn'); return; }
  openScheduleProperties(id, 'style');
}
