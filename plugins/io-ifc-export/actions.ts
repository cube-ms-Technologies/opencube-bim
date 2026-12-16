// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Export IFC as an action (src/kernel/actions.js); the command saves the file.
import { exportIFC } from './ifc.js';
import type { ActionDef } from '../../src/plugin-api/declared.js';
import type { IfcExportOptions } from './ifc.js';

const safe = (s: unknown) => String(s || 'Project').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Project';

export const EXPORT_IFC: ActionDef<Record<string, never>, { name: string; text: string; counts: { [cls: string]: number }; proxies: number }> = {
  title: 'Export IFC',
  description: 'The project as an IFC4 file: its text, a name for it (the project\'s), how many entities of each kind, and how many elements of plugins that are not loaded were written as proxies from the shapes saved for them.',
  input: { type: 'object', additionalProperties: false, properties: {} },
  example: () => ({}),
  run: (_input, { doc, regen }) => {
    const stats: NonNullable<IfcExportOptions['stats']> = {};
    const name = `${safe(doc.info.name)}.ifc`;
    const text = exportIFC(doc, regen, { fileName: name, stats, ports: true });
    return { name, text, counts: { ...(stats.counts || {}) }, proxies: stats.proxies?.length || 0 };
  },
};
