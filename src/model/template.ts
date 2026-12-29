// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A new, empty project: storeys, a plan of each and a 3D view, and what the plugins bring
// (catalog.register in src/kernel/api.js): materials, types, the types new elements start with,
// the first marks, and more views.
import { Doc } from './doc.js';
import type { Identity } from './doc.js';
import type { Doc as PluginDoc } from '../plugin-api/declared.js';
import { catalog, viewKinds } from '../kernel/api.js';
import { planView, view3d } from './views.js';

/** What a new project says of itself until someone fills it in. */
export const UNFILLED = { number: 'Project Number', client: 'Owner' };

export function newProject(identity?: Identity, opts: { name?: string; levels?: [name: string, elevation: number][] } = {}): Doc {
  const doc = new Doc(null, identity);
  const parts = catalog.all().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)); // catalog.register({ ..., order })
  doc.begin('New project');
  for (const p of parts) for (const m of p.materials || []) if (!doc.c.materials.has(m.id)) doc.add('materials', { ...m });
  for (const p of parts) for (const t of p.types || []) if (!doc.c.types.has(t.id)) doc.add('types', { ...t });
  const today = new Date().toISOString().slice(0, 10);
  doc.add('meta', {
    id: 'info', name: opts.name || 'Project Name', ...UNFILLED, address: '',
    author: identity?.user || '', status: 'Project Status', issueDate: today, organization: '',
  });
  doc.add('meta', {
    id: 'settings', units: { length: 'mm' }, defaults: Object.assign({}, ...parts.map((p) => p.defaults)),
    tempDims: 'center', nextMark: Object.assign({}, ...parts.map((p) => p.marks)),
  });
  const levels = opts.levels || [['Storey 1', 0], ['Storey 2', 3000]];
  const lv = levels.map(([name, elevation]) => doc.addEl({ id: doc.newId('L'), cat: 'level', name, elevation, story: true }));
  for (const l of lv) doc.add('views', planView(doc, l.id, 'floor'));
  for (const p of parts) for (const v of p.plans?.(doc as PluginDoc, lv) || []) doc.add('views', v);
  doc.add('views', view3d(doc));
  // (a view of a kind that nothing shows is not made: a schedule, where schedules are not loaded)
  for (const p of parts) for (const v of p.views?.(doc as PluginDoc, lv) || []) if (viewKinds.has(v.kind)) doc.add('views', v);
  doc.commit();
  doc.undoStack = [];
  doc.markSaved();
  return doc;
}
