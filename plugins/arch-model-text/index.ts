// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// 3D Text: letters in the model, for signs, names and labels seen in every view.
import { app } from '../../src/plugin.js';
import { ro, lenP, angleP, levelP, IDENT, tLen, TYPE_IDENT } from '../../src/plugin/model.js';
import { MODEL_TEXT_FONTS, onGlyphFontLoad } from './glyphs.js';
import { MODEL_TEXT_TYPES } from './catalog.js';
import { modelTextGeo, modelTextPart, mirrorText } from './geom.js';
import { ifcModelText } from './ifc.js';
import { ModelTextTool } from './tools.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { shell } from '../../src/plugin/ui.js';
import type { Param } from '../../src/plugin/model.js';
import type { ElementRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { ModelTextGeo } from './geom.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface TypeFields {
    font?: string;
    size?: number;
    bold?: boolean;
    italic?: boolean;
  }
  interface ElementFields {
    orient?: string;
  }
}

const INSTANCE: Param[] = [
  { key: 'text', label: 'Text', group: 'Text', kind: 'text', get: (e) => e.text || '', set: (v) => (String(v).trim() ? { text: v } : null) },
  { key: 'align', label: 'Horizontal Align', group: 'Text', kind: 'enum', options: () => [['left', 'Left'], ['center', 'Center'], ['right', 'Right']], get: (e) => e.align || 'left', set: (v) => ({ align: v }) },
  levelP('levelId', 'Storey', 'Placement'), lenP('offset', 'Offset', 'Placement'), angleP('rot', 'Rotation', 'Placement'),
  { key: 'orient', label: 'Working Plane', group: 'Placement', kind: 'enum', options: () => [['flat', 'Horizontal (flat)'], ['upright', 'Vertical (upright)']], get: (e) => e.orient || 'flat', set: (v) => ({ orient: v }) },
  { ...lenP('depth', 'Depth', 'Dimensions'), get: (e) => e.depth ?? 50, set: (v) => (v > 0 ? { depth: v } : null) },
  ro('width', 'Width', 'Dimensions', (e, c) => c.regen.get(e.id)?.width || 0, 'len'),
  { key: 'mat', label: 'Material', group: 'Materials', kind: 'material', get: (e) => e.mat || 'm-default', set: (v) => ({ mat: v }) },
  ...IDENT,

];
const typeParams = (): Param<TypeRecord>[] => [
  { key: 'font', label: 'Text Font', group: 'Text', kind: 'enum', options: () => MODEL_TEXT_FONTS, get: (tt) => tt.font || 'Arial', set: (v) => ({ font: v }) },
  { ...tLen('size', 'Text Size', 'Text'), set: (v) => (v > 0 ? { size: v } : null) },
  { key: 'bold', label: 'Bold', group: 'Text', kind: 'bool', get: (tt) => !!tt.bold, set: (v) => ({ bold: v }) },
  { key: 'italic', label: 'Italic', group: 'Text', kind: 'bool', get: (tt) => !!tt.italic, set: (v) => ({ italic: v }) },
  ...TYPE_IDENT,

];

export default {
  id: 'arch-model-text',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.categories.register('modeltext', { order: 230, typed: 160, label: '3D Text', one: '3D Text', group: 'model', ifc: 'IfcBuildingElementProxy', icon: 'modeltext', moves: 'point' });
    api.params.register('modeltext', { instance: INSTANCE, type: typeParams });
    api.ops.transform('modeltext', mirrorText); // (mirrored: in its mirror image's place, still reading forwards)
    api.catalog.register({ order: 160, types: MODEL_TEXT_TYPES, defaults: { modeltext: 'mt-arial300' } });
    api.regen.register('modeltext', { geometry: modelTextGeo });
    api.solids.register('modeltext', (_el, g) => [modelTextPart(g)], { cut: true, meshPick: true });
    // in plans: cut where the plan cuts the letters; below the cut, flat letters as their outlines and
    // upright ones as the strips they stand on
    api.planDisplay.solid('modeltext', {
      pos: (_el, g: ModelTextGeo) => modelTextPart(g).pos,
      below(c, el, g: ModelTextGeo) {
        if (g.z1 > c.R.cut + 1 || !g.planShapes.length) return;
        c.push({ id: el.id, cat: 'modeltext', t: 'shapes', shapes: g.planShapes, stroke: '#000000', w: 'proj', z: 31, pick: 'area' });
        c.pt(g.p, 'end', el.id);
      },
    });
    api.ifc.export.register('modeltext', { order: 110, run: ifcModelText });
    api.commands.register('modelText', { label: '3D Text', icon: 'modeltext', path: 'Grids > Lines & Text', creates: 'modeltext', run: () => shell().setTool(new ModelTextTool()) });
    // Edit (a double-click): the words, in place
    api.ops.onEdit('modeltext', (el, { event }) => {
      shell().inlineEdit(event.sx, event.sy, el.text ?? '', (t: string | null) => t?.trim() && app.doc.run('Edit 3D Text', () => app.doc.setEl(el.id, { text: t })), { multiline: true });
      return true;
    });
    // 3D Text in a web font that was still loading is traced again once it has arrived
    onGlyphFontLoad(() => {
      const texts = app.doc?.byCat('modeltext') || [];
      if (!texts.length) return;
      app.regen.invalidate(texts.map((e: ElementRecord) => ({ coll: 'elements', id: e.id, before: e, after: e })));
      for (const c of shell().controllers.values()) { c.invalidate?.(); c.schedule?.(true); }
    });
  },
} satisfies Plugin;
