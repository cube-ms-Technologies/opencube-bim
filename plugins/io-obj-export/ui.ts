// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Export OBJ: the model's triangles and its materials (the action io.exportOBJ, ./actions.js), in one zip file.
import { zipFiles, saveFile } from '../../src/plugin/io.js';
import { actions } from '../../src/plugin.js';

export async function exportOBJCmd() {
  const { name, files } = await actions.run('io.exportOBJ', {});
  saveFile(name, zipFiles(files), 'application/zip');
}
