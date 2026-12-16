// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The properties of slabs, ceilings and shafts, and the settings of slab and ceiling types.
import { lenP, boolP, ro, levelP, IDENT, tLen, TYPE_IDENT } from '../../src/plugin/model.js';
import type { TypeRecord } from '../../src/plugin-api/declared.js';
import type { Param } from '../../src/plugin/model.js';

// A slab's properties, in the order Properties shows them; a ceiling's; a shaft's.
export const FLOOR_INSTANCE: Param[] = [
  levelP('levelId', 'Storey', 'Placement'),
  lenP('offset', 'Height Offset From Storey', 'Placement'),
  boolP('roomBounding', 'Bounds Rooms', 'Placement', true),
  boolP('structural', 'Structural', 'Structural'),
  ro('thickness', 'Thickness', 'Dimensions', (e, c) => c.regen.get(e.id)?.T, 'len'),
  ro('perimeter', 'Perimeter', 'Dimensions', (e, c) => c.regen.get(e.id)?.perimeter, 'len'),
  ro('area', 'Area', 'Dimensions', (e, c) => c.regen.get(e.id)?.area, 'area'),
  ro('volume', 'Volume', 'Dimensions', (e, c) => c.regen.get(e.id)?.volume ?? (c.regen.get(e.id)?.area || 0) * (c.regen.get(e.id)?.T || 0), 'vol'),
  // a shaped top (Edit Shape): with a Variable layer the slab is thinner or thicker in places
  { ...ro('thkMin', 'Thinnest', 'Dimensions', (e, c) => c.regen.get(e.id)?.thkMin, 'len'), when: (e, c) => c?.regen?.get(e.id)?.shape?.variable >= 0 },
  { ...ro('thkMax', 'Thickest', 'Dimensions', (e, c) => c.regen.get(e.id)?.thkMax, 'len'), when: (e, c) => c?.regen?.get(e.id)?.shape?.variable >= 0 },
  ...IDENT,
];

export const CEILING_INSTANCE: Param[] = [
  levelP('levelId', 'Storey', 'Placement'),
  lenP('offset', 'Height Offset From Storey', 'Placement', { get: (e) => e.offset ?? 2700 }),
  ro('area', 'Area', 'Dimensions', (e, c) => c.regen.get(e.id)?.area, 'area'),
  ...IDENT,
];

export const SHAFT_INSTANCE: Param[] = [
  levelP('baseLevel', 'Base Storey', 'Placement'), lenP('baseOffset', 'Base Offset', 'Placement'),
  levelP('topLevel', 'Top Storey', 'Placement', { none: 'None' }), lenP('topOffset', 'Top Offset', 'Placement'),
];

// A slab type's settings and a ceiling type's: the build-up (Edit Structure) and its thickness,
// whether a slab is structural, the spacing of a ceiling's grid.
const structure: Param<TypeRecord> = { key: 'structure', label: 'Structure', group: 'Build-up', kind: 'button', button: 'Edit...', action: 'editStructure' };
const thickness: Param<TypeRecord> = { key: 'thk', label: 'Default Thickness', group: 'Build-up', kind: 'len', readonly: true, get: (tt) => (tt.layers || []).reduce((s: number, l) => s + l.thk, 0) };
export function slabTypeParams(): Param<TypeRecord>[] {
  return [structure, thickness, { key: 'structural', label: 'Structural', group: 'Structural', kind: 'bool', get: (tt) => !!tt.structural, set: (v) => ({ structural: v }) }, ...TYPE_IDENT];
}
export function ceilingTypeParams(): Param<TypeRecord>[] {
  return [structure, thickness, tLen('grid', 'Grid Spacing (0 = none)', 'Build-up', { min: 0 }), ...TYPE_IDENT];
}
