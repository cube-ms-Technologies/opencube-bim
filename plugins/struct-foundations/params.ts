// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Properties of footings and of their types.
import { ro, lenP, levelP, angleP, IDENT, tLen, tMat, TYPE_IDENT } from '../../src/plugin/model.js';
import type { Param } from '../../src/plugin/model.js';
import type { TypeRecord } from '../../src/plugin-api/declared.js';

export const FOOTING_INSTANCE: Param[] = [
  levelP('levelId', 'Storey', 'Placement'),
  lenP('offset', 'Height Offset From Storey', 'Placement'),
  angleP('rot', 'Rotation', 'Placement'),
  ro('volume', 'Volume', 'Dimensions', (e, c) => { const g = c.regen.get(e.id); return g ? g.area * g.thk : 0; }, 'vol'),
  ro('elevBottom', 'Elevation at Bottom', 'Dimensions', (e, c) => c.regen.get(e.id)?.z0, 'len'),
  ...IDENT,
];

export function footingTypeParams(t: TypeRecord): Param<TypeRecord>[] {
  if (t.form === 'wall') return [tLen('width', 'Width'), tLen('thk', 'Foundation Thickness'), tMat('mat', 'Structural Material'), ...TYPE_IDENT];
  if (t.form === 'slab') return [tLen('thk', 'Thickness'), tMat('mat', 'Structural Material'), ...TYPE_IDENT];
  return [tLen('w', 'Width'), tLen('l', 'Length'), tLen('thk', 'Foundation Thickness'), tMat('mat', 'Structural Material'), ...TYPE_IDENT];
}
