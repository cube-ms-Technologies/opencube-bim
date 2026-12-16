// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Link DXF as an action (src/kernel/actions.js); its dialog reads the file and asks how to place it.
import * as G from '../../src/core/geom.js';
import { parseDXF } from '../../src/io/dxf.js';
import type { ActionDef } from '../../src/plugin-api/declared.js';

const MM: { [unit: string]: number } = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };

/** What Link DXF is given: the file's text, and where and how the drawing goes. */
interface LinkDxfInput { text: string; name?: string; levelId?: string; viewId?: string; units?: string; center?: number[] }

export const LINK_DXF: ActionDef<LinkDxfInput, { id: string; entities: number; warnings: string[] }> = {
  title: 'Link DXF',
  description: 'A DXF drawing (the file\'s text) linked into a storey (levelId; else the first), or into one plan only (viewId): its lines snap and can be picked by Wall, Grid and Beam. units: as in the file (auto, the default) or mm, cm, m, in, ft; center: the point (mm) the drawing\'s centre goes to, else origin to origin. The result: the link, how many entities and the file\'s warnings.',
  input: {
    type: 'object', additionalProperties: false, required: ['text'],
    properties: { text: { type: 'string' }, name: { type: 'string' }, levelId: { type: 'string' }, viewId: { type: 'string' }, units: { enum: ['auto', ...Object.keys(MM)] }, center: { type: 'array', minItems: 2, items: { type: 'number' } } },
  },
  example: () => ({ text: '0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n1000\n21\n0\n0\nENDSEC\n0\nEOF\n', name: 'line.dxf' }),
  run: ({ text, name = 'DXF', levelId, viewId, units = 'auto', center }, { doc }) => {
    const parsed = parseDXF(text);
    // an explicit unit overrides the file's own: rescale its millimetre output
    const scale = units === 'auto' ? 1 : MM[units] / (parsed.unitScale || 1);
    let offset = [0, 0];
    if (center && parsed.bbox) offset = G.sub(center, G.mul([(parsed.bbox.minX + parsed.bbox.maxX) / 2, (parsed.bbox.minY + parsed.bbox.maxY) / 2], scale));
    const view = viewId ? doc.view(viewId) : null;
    if (viewId && !view) throw new Error(`There is no view '${viewId}'.`);
    const lv = levelId || view?.levelId || doc.levels()[0]?.id;
    let id!: string;
    doc.run('Link DXF', () => { id = doc.addEl({ cat: 'cadLink', name, levelId: lv, viewId: viewId || undefined, entities: parsed.entities, offset, scale, rot: 0, color: '#7d8a99' }).id; });
    return { id, entities: parsed.entities.length, warnings: parsed.warnings };
  },
};
