// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Properties of columns, pillars and beams, and of their types.
import * as G from '../../src/core/geom.js';
import { lenP, boolP, ro, levelP, angleP, IDENT, tLen, tMat, TYPE_IDENT, colVolume, beamVolume, gridMark } from '../../src/model/params.js';
                                                       
                                                                   
import { hasEnds, hasPoint } from '../../src/plugin/model.js';

export const COLUMN_INSTANCE          = [
  levelP('baseLevel', 'Base Storey', 'Placement'), lenP('baseOffset', 'Base Offset', 'Placement'),
  levelP('topLevel', 'Top Storey', 'Placement', { none: 'None' }), lenP('topOffset', 'Top Offset', 'Placement'),
  angleP('rot', 'Rotation', 'Placement'),
  ro('locMark', 'Grid Location', 'Placement', (e, c) => (hasPoint(e) ? gridMark(c, e.p) : '')),
  boolP('roomBounding', 'Bounds Rooms', 'Placement', false),
  ro('material', 'Structural Material', 'Materials', (e, c) => c.doc.mat(c.doc.type(e.typeId)?.mat)?.name || ''),
  ro('length', 'Length', 'Dimensions', (e, c) => { const g = c.regen.get(e.id); return g ? g.z1 - g.z0 : 0; }, 'len'),
  ro('volume', 'Volume', 'Dimensions', (e, c) => colVolume(e, c), 'vol'),
  ...IDENT,
];
// a pillar has no grid location
export const PILLAR_INSTANCE = COLUMN_INSTANCE.filter((p) => p.key !== 'locMark');

export const BEAM_INSTANCE          = [
  levelP('levelId', 'Reference Storey', 'Placement'),
  lenP('offA', 'Start Offset', 'Placement'),
  lenP('offB', 'End Offset', 'Placement', { get: (e) => e.offB ?? e.offA ?? 0 }),
  lenP('yOff', 'Lateral Offset', 'Position'),
  boolP('noTrim', "Don't Join at Columns", 'Position'),
  { key: 'usage', label: 'Structural Usage', group: 'Structural', kind: 'enum', options: () => [['girder', 'Girder'], ['joist', 'Joist'], ['purlin', 'Purlin'], ['brace', 'Vertical Bracing'], ['other', 'Other']], get: (e) => e.usage || 'girder', set: (v) => ({ usage: v }) },
  ro('cutLength', 'Cut Length', 'Dimensions', (e, c) => c.regen.get(e.id)?.L, 'len'),
  ro('length', 'Length', 'Dimensions', (e) => (hasEnds(e) ? G.dist(e.a, e.b) : 0), 'len'),
  ro('volume', 'Volume', 'Dimensions', (e, c) => beamVolume(e, c), 'vol'),
  ...IDENT,
];

// Type Settings: the sizes of the section, by its shape.
export function framingTypeParams(t            )                      {
  const dims = t.shape === 'round' ? [tLen('d', 'Diameter')] : t.shape === 'L' ? [tLen('d', 'Vertical Leg'), tLen('bf', 'Horizontal Leg'), tLen('t', 'Thickness')] : t.shape === 'I' || t.shape === 'C' ? [tLen('d', 'd (Depth)'), tLen('bf', 'bf (Flange Width)'), tLen('tw', 'tw (Web Thickness)'), tLen('tf', 'tf (Flange Thickness)')] : t.shape === 'hss' ? [tLen('b', 'b'), tLen('h', 'h'), tLen('t', 'Wall Thickness')] : [tLen('b', 'b (Width)'), tLen('h', t.cat === 'beam' ? 'h (Depth)' : 'h (Depth)')];
  return [...dims, tMat('mat', 'Structural Material'), ...TYPE_IDENT];
}
