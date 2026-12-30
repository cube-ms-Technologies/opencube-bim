// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The sample project: a two-storey office to try the app on. It is put together from parts, so each
// discipline's plugin adds its own (sample.contribute); this plugin brings the building and its drawings.
import { app } from '../../src/plugin.js';
import { buildSampleProject, sampleBuilding, sampleDrawings } from './sample.js';
import { sampleOutside } from './outside.js';
import { viewKinds } from '../../src/plugin/views.js';
import type { Doc, ViewRecord } from '../../src/plugin-api/declared.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';

/** The first view of the sample that views are placed on, as its kind names and orders them ('sheet A101 - Plans'), where a plugin brings sheets. */
function onPaper(doc: Doc): string | null {
  const [kind, def] = viewKinds.entries().find(([, d]) => d.holds && d.explorer) || [];
  if (!def?.explorer) return null;
  const { one, label, compare } = def.explorer;
  const named = (v: ViewRecord) => label?.(v) ?? v.name;
  const first = [...doc.c.views.values()].filter((v) => v.kind === kind).sort(compare ?? ((a, b) => named(a).localeCompare(named(b), undefined, { numeric: true })))[0];
  return first ? `${one.toLowerCase()} ${named(first)}` : null;
}

export default {
  id: 'sample-project',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['arch-rooms', 'arch-stairs', 'arch-railings', 'struct-foundations', 'struct-framing', 'arch-components', 'arch-walls', 'arch-openings', 'arch-slabs', 'arch-roofs', 'datums', 'annotate-dimensions', 'annotate-drafting'],
  optional: [],
  activate(api: PluginApi) {
    api.sample.contribute(sampleBuilding, { order: 100 });
    api.sample.contribute(sampleDrawings, { order: 300 });
    api.sample.contribute(sampleOutside, { order: 400 }); // (last, so that what was there before it keeps its ids)
    api.starters.register('sample', {
      label: 'Office', about: 'Two storeys with a balcony and a green roof', elements: 314,
      picture: new URL('./office.png', import.meta.url).href, order: 10, startup: true,
      build: (identity) => buildSampleProject(identity), view: '3D View',
      opened: (doc) => {
        const paper = onPaper(doc);
        return `Sample office opened. Try WA (wall) and DR (door). The Project Explorer lists its plans${paper ? `, Section 1 and ${paper}` : ' and Section 1'}.`;
      },
    });
    api.commands.register('openSample', { label: 'Open Sample Model...', icon: 'sample', path: 'File', run: () => app.files.openSample() });
    api.fileMenu.add({ order: 50, label: 'Open Sample Model...', command: 'openSample' });
  },
} satisfies Plugin;
