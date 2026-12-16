// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Export OBJ as an action (src/kernel/actions.js); the command zips the two files and saves them.
import { partsFor } from '../../src/plugin/geometry.js';
import type { ActionDef } from '../../src/plugin-api/declared.js';

export const EXPORT_OBJ: ActionDef<Record<string, never>, { name: string; files: { name: string; text: string }[] }> = {
  title: 'Export OBJ',
  description: 'The model\'s triangles as an OBJ file (model.obj) and its materials (model.mtl), with a name for the zip of them.',
  input: { type: 'object', additionalProperties: false, properties: {} },
  example: () => ({}),
  run: async (_input, { doc, regen }) => {
    const { exportOBJ } = await import('./obj.js');
    const { obj, mtl } = exportOBJ(doc, regen, partsFor);
    return { name: `${doc.info.name || 'Project'}.zip`, files: [{ name: 'model.obj', text: obj }, { name: 'model.mtl', text: mtl }] };
  },
};
