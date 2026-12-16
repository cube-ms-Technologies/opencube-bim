// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Import PDF: a page of a PDF placed under plans, in sections and in 3D, lined up and scaled to the
// model; its lines can be snapped to and picked.
import { raiseField, type Doc } from '../../src/plugin/model.js';
import { ro, lenP, angleP, levelP, boolP } from '../../src/plugin/model.js';
import { dropUnusedFiles } from '../../src/model/ops.js';
import { PT_MM, paperName } from './pdfjs.js';
import { planPdfItems, sectionPdfItems, pdfSnaps, pdfLineAt } from './display.js';
import { drawPdfItem } from './raster.js';
import { buildPdfObject, pdfSig, stylePdf, disposePdf } from './scene.js';
import { initPdf, importPdf, AlignPdfTool, ScalePdfTool, pdfDrawn } from './ui.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { shell } from '../../src/plugin/ui.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';
import type { Param } from '../../src/plugin/model.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    page?: number;
    upright?: boolean;
    transparency?: number;
    knock?: boolean;
    grey?: boolean;
    show3d?: boolean;
  }
  interface FileFields {
    /** An imported PDF: its kind ('pdf'), its name and size, its hash, and its bytes as base64. */
    kind?: string;
    name?: string;
    size?: number;
    hash?: string;
    data?: string;
  }
}

// An imported PDF page (geom.js).
const INSTANCE: Param[] = [
  ro('name', 'Name', 'Identification', (e) => e.name),
  ro('file', 'File', 'Identification', (e, c) => { const f = e.fileId ? c?.doc?.c.files?.get(e.fileId) : undefined; return f ? `${f.name} (${((f.size ?? 0) / 1048576).toFixed(1)} MB)` : 'Missing'; }),
  ro('page', 'Page', 'Identification', (e) => String(e.page || 1)),
  ro('pageSize', 'Page Size', 'Identification', (e) => paperName(e.w || 0, e.h || 0)),
  { key: 'drawingScale', label: 'Drawing Scale (1 : x)', group: 'Placement', kind: 'num', get: (e) => Math.round(((e.scale || PT_MM) / PT_MM) * 1000) / 1000, set: (v) => (v > 0 ? { scale: v * PT_MM } : null) },
  levelP('levelId', 'Storey', 'Placement'),
  { ...lenP('offset', 'Height Above Storey', 'Placement'), when: (e) => !e.upright },
  { ...lenP('offset', 'Centre Height Above Storey', 'Placement'), key: 'centreOffset', when: (e) => !!e.upright },
  { key: 'px', label: 'Centre X', group: 'Placement', kind: 'len', get: (e) => e.p?.[0] || 0, set: (v, e) => ({ p: [v, e.p?.[1] || 0] }) },
  { key: 'py', label: 'Centre Y', group: 'Placement', kind: 'len', get: (e) => e.p?.[1] || 0, set: (v, e) => ({ p: [e.p?.[0] || 0, v] }) },
  { ...angleP('rot', 'Rotation', 'Placement'), when: (e) => !e.upright },
  { ...angleP('rot', 'Facing (Direction in Plan)', 'Placement'), key: 'facing', when: (e) => !!e.upright },
  { ...angleP('spin', 'Rotation in Its Plane', 'Placement'), when: (e) => !!e.upright },
  boolP('show3d', 'Show in 3D', 'Graphics', true),
  { key: 'transparency', label: 'Transparency (%)', group: 'Graphics', kind: 'num', get: (e) => { return e.transparency || 0; }, set: (v) => ({ transparency: Math.min(100, Math.max(0, Math.round(Number(v) || 0))) || undefined }) },
  boolP('knock', 'White Is See-Through', 'Graphics', true),
  boolP('grey', 'Greyscale', 'Graphics', false),

];
const tool = (T: new (...args: unknown[]) => object, ...args: unknown[]) => () => shell().setTool(new T(...args));

export default {
  id: 'io-pdf-import',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    // an imported PDF: under what is drawn over it, out of groups, held by its own switch, its lines traced (not a mirror's axis)
    api.categories.register('pdf', { order: 770, label: 'Imported PDFs', one: 'PDF', group: 'imported', icon: 'pdfImport', pickPriority: 9, groupable: false, selectSwitch: 'selPdfs', pickLines: 'trace' });
    api.params.register('pdf', { instance: INSTANCE });
    api.ops.raise('pdf', raiseField('offset')); // (a PDF placed in 3D rises by its offset)
    api.planDisplay.register('pdf', { order: 20, draw: (c) => { c.snaps.vecs = []; planPdfItems(c.doc, c.view, c.R, c.push, c.shown, c.snaps.vecs); } });
    api.sectionDisplay.register('pdf', { order: 35, draw: (c) => sectionPdfItems(c.doc, c.view, c.geo, c.push, c.shown, c.snaps.vecs) });
    // the page is a picture this plugin draws itself, in 2D and (a sheet with the page on it) in 3D
    api.display.registerItem('img', { draw: drawPdfItem, lineAt: pdfLineAt, snaps: pdfSnaps });
    api.views.object3d('pdf', { sig: pdfSig, build: buildPdfObject, style: stylePdf, dispose: disposePdf, only3d: true });
    api.ops.onDelete('pdf', (_e, { doc }) => dropUnusedFiles(doc as Doc)); // the imported file goes with its last page
    initPdf(); // the views redraw as pages are read
    api.views.drawnFrom(pdfDrawn);

    const path = 'Link & Import > PDF';
    api.commands.register('importPdf', { label: 'Import PDF', icon: 'pdfImport', keys: ['IP'], path, run: () => importPdf() });
    api.commands.register('alignPdf', { label: 'Align PDF', icon: 'alignpdf', keys: ['AP'], path, run: tool(AlignPdfTool) });
    api.commands.register('scalePdf', { label: 'Scale PDF', icon: 'scalepdf', keys: ['PS'], path, run: tool(ScalePdfTool) });
    api.fileMenu.add({ order: 180, label: 'Import PDF...', key: 'IP', command: 'importPdf' });
  },
} satisfies Plugin;
