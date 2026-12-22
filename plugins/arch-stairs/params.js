// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Properties of stairs and of their types.
import { ro, lenP, levelP, IDENT, tLen, tMat, TYPE_IDENT } from '../../src/plugin/model.js';
                                                                   
                                                       

export const STAIR_INSTANCE          = [
  levelP('baseLevel', 'Base Storey', 'Placement'), lenP('baseOffset', 'Base Offset', 'Placement'),
  levelP('topLevel', 'Top Storey', 'Placement', { none: 'None' }), lenP('topOffset', 'Top Offset', 'Placement'),
  ro('height', 'Stair Height', 'Placement', (e, c) => { const g = c.regen.get(e.id); return g ? g.z1 - g.z0 : 0; }, 'len'),
  ro('risers', 'Target Number of Risers', 'Dimensions', (e, c) => c.regen.get(e.id)?.N),
  ro('actual', 'Number of Risers', 'Dimensions', (e, c) => c.regen.get(e.id)?.actualRisers),
  ro('riser', 'Riser Height', 'Dimensions', (e, c) => c.regen.get(e.id)?.R, 'len'),
  ro('tread', 'Tread Depth', 'Dimensions', (e, c) => c.regen.get(e.id)?.tread, 'len'),
  lenP('width', 'Run Width', 'Dimensions', { get: (e, c) => e.width || c.doc.type(e.typeId)?.width || 1200 }),
  ...IDENT,
];

export const stairTypeParams = ()                      => [
  tLen('maxRiser', 'Maximum Riser Height', 'Design Rules', { min: 50 }), tLen('tread', 'Minimum Tread Depth', 'Design Rules', { min: 50 }), tLen('width', 'Minimum Run Width', 'Design Rules'),
  tLen('waist', 'Waist Thickness (0 = assembled)', 'Construction'), tLen('landingThk', 'Landing Thickness', 'Construction'), tLen('nosing', 'Nosing Length', 'Construction'),
  tMat('mat', 'Structural Material'), tMat('treadMat', 'Tread Material'), ...TYPE_IDENT,
];
