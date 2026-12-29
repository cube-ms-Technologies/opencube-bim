// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The sample project: a two-storey office to try the app on. It is put together from parts, so each
// discipline's plugin adds its own (sample.contribute); this plugin brings the building and its drawings.
import { app } from '../../src/plugin.js';
import { buildSampleProject, sampleBuilding, sampleDrawings } from './sample.js';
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
    // what the app opens on with no start screen; the start screen leaves it out where there are others to offer
    api.starters.register('sample', {
      label: 'Sample office', about: 'Two storeys, quick to open', order: 20, startup: true, startScreen: false,
      build: (identity) => buildSampleProject(identity),
      opened: (doc) => `Sample office opened. Try WA (wall), DR (door), the 3D view${onPaper(doc) ? `, Section 1 and ${onPaper(doc)}` : ' and Section 1'}.`,
    });
    api.commands.register('openSample', { label: 'Open Sample Office', icon: 'open', path: 'File', run: () => app.files.openStarter('sample') });
    api.fileMenu.add({ order: 50, label: 'Open Sample Office', command: 'openSample' });
  },
} satisfies Plugin;
