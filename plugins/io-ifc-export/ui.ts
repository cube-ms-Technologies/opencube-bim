// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Export IFC: the project as an IFC4 file (the action io.exportIFC, ./actions.js), saved under the project's name.
import { actions } from '../../src/plugin.js';
import { saveFile } from '../../src/plugin/io.js';
import { shell } from '../../src/plugin/ui.js';
import type { EXPORT_IFC } from './actions.js';

export async function exportIFCFile() {
  const t0 = performance.now();
  const { name, text, counts, proxies }: Awaited<ReturnType<typeof EXPORT_IFC.run>> = await actions.run('io.exportIFC', {});
  saveFile(name, text, 'application/x-step');
  const n = Object.values(counts).reduce((s, x) => s + x, 0);
  shell().toast(`IFC4 exported${n ? ` (${n} entities)` : ''} in ${Math.round(performance.now() - t0)} ms.${proxies ? ` ${proxies} element${proxies === 1 ? '' : 's'} of plugins that are not loaded ${proxies === 1 ? 'was' : 'were'} written as ${proxies === 1 ? 'a proxy' : 'proxies'}, from the shapes saved for them.` : ''}`);
}
