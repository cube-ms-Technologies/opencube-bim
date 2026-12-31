// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The IFC import: web-ifc and the importer (an IFC model read into the project: native elements
// where a reader makes them, generic geometry otherwise; or wholly as reference geometry), the
// Import IFC dialog and command (several files at once, with progress and Cancel; a reference import
// and a linked model are read in a worker), its File menu entry, and an .ifc or .ifczip file opened
// with Open. What reads each IFC class is registered (ifc.import.register in src/kernel/api.js).
import { lazy } from '../../src/plugin.js';
import type { Doc } from '../../src/plugin/model.js';
import { IMPORT_IFC } from './actions.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';
import type { ImportOptions, Progress } from './ifcImport.js';

const importer = () => import('./ifcImport.js');
const dialog = () => import('./ifcImportDialog.js');
const background = () => import('./ifcBackground.js');

// the .ifc inside an .ifczip's bytes
async function ifcBytes(bytes: Uint8Array | ArrayBuffer) {
  const { unpack } = await import('../../src/io/save.js');
  const file = await unpack(new File([bytes as BlobPart], 'model.ifczip'), ['.ifc']);
  if (!file) throw new Error('There is no .ifc file in it.');
  return new Uint8Array(await file.arrayBuffer());
}

export default {
  id: 'io-ifc-import',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    api.actions.register('io.importIFC', IMPORT_IFC);
    api.commands.register('importIFC', { label: 'Import IFC', icon: 'ifc', path: 'Link & Import > Import', run: lazy(dialog, 'importIFCDialog') });
    api.fileMenu.add({ order: 170, label: 'Import IFC...', command: 'importIFC' });
    // Open takes an .ifc file (an IFC project file opens as its project, any other goes to the Import
    // dialog), and a linked model is read with the importer: bake(file, name, { core, onProgress, signal })
    // reads and bakes one in a worker with the caller's bake module (core: its URL; ./ifcBackground.js)
    api.files.opener('.ifc', {
      label: 'IFC model', mime: 'application/x-step',
      open: async (file, handle?: FileSystemFileHandle | null, opts?: { asks?: boolean }) => (await dialog()).openIFCFile(file, handle, opts),
      read: async (bytes, doc, opts?: ImportOptions) => (await importer()).importIFC(bytes, doc as Doc, opts),
      bake: async (file: File, name: string, opts: { core?: string | URL; onProgress?: (p: Progress) => void; signal?: AbortSignal }) => (await background()).bakeInBackground(file, name, opts),
    });
    // an IFC file in a ZIP (.ifczip), as some programs export
    api.files.opener('.ifczip', {
      label: 'Zipped IFC model', mime: 'application/zip',
      open: async (file, handle?: FileSystemFileHandle | null, opts?: { asks?: boolean }) => (await dialog()).openIFCFile(file, handle, opts),
      read: async (bytes, doc, opts?: ImportOptions) => (await importer()).importIFC(await ifcBytes(bytes), doc as Doc, opts),
    });
  },
} satisfies Plugin;
