// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A roof's properties, its type's settings and the columns of its own.
import { lenP, boolP, ro, levelP, IDENT, TYPE_IDENT } from '../../src/plugin/model.js';
import { roofFormLabel } from './forms.js';
import type { Layer } from '../../src/plugin/geometry.js';
import type { FieldDef, Param, ParamCtx } from '../../src/plugin/model.js';
import type { ElementRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { FaceRecord } from './forms.js';

// What roofs by profile and on a face add (a roof by outline shows how it was made, and no more of these).
const geo = (e: ElementRecord, c?: ParamCtx) => c?.regen?.get(e.id);
const isProfileRoof = (e: ElementRecord) => e.form === 'profile';
const isFaceRoof = (e: ElementRecord) => e.form === 'face';
// A depth as the roof holds it, or d where it holds none.
const numOr = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const ROOF_FORM_INSTANCE: Param[] = [
  { key: 'roofForm', label: 'Made', group: 'Placement', kind: 'ro', readonly: true, get: (e) => roofFormLabel(e) },
  { key: 'depth0', label: 'Runs From (Depth)', group: 'Placement', kind: 'len', when: isProfileRoof, get: (e) => numOr(e.depth0), set: (v) => ({ depth0: v }) },
  { key: 'depth1', label: 'Runs To (Depth)', group: 'Placement', kind: 'len', when: isProfileRoof, get: (e) => numOr(e.depth1, 6000), set: (v) => ({ depth1: v }) },
  { key: 'side', label: 'Build-up', group: 'Placement', kind: 'enum', when: isProfileRoof, options: () => [['up', 'Above the Line'], ['down', 'Below the Line']], get: (e) => e.side || 'up', set: (v) => ({ side: v === 'down' ? 'down' : undefined }) },
  { key: 'editRoofProfile', label: 'Profile', group: 'Placement', kind: 'button', button: 'Edit...', action: 'cmd:editRoofProfile', when: isProfileRoof },
  {
    key: 'faceHost', label: 'Made On', group: 'Placement', kind: 'ro', readonly: true, when: isFaceRoof,
    get: (e, c) => {
      const hosts = [...new Set<string>((e.faces || []).map((f: FaceRecord) => f.host).filter(Boolean) as string[])];
      const names = hosts.map((id) => { const h = c.doc.el(id); return h ? (h.name || h.mark || c.doc.type(h.typeId)?.name || h.cat) : 'removed element (copy kept)'; });
      return names.join(', ') || 'Its own copy of the faces';
    },
  },
  { key: 'faceCount', label: 'Faces', group: 'Placement', kind: 'ro', readonly: true, when: isFaceRoof, get: (e) => String((e.faces || []).length) },
  { key: 'editRoofFaces', label: 'Faces', group: 'Placement', kind: 'button', button: 'Pick Again...', action: 'cmd:editRoofFaces', when: isFaceRoof },
  { key: 'slopeArea', label: 'Slope Area', group: 'Dimensions', kind: 'area', readonly: true, when: (e) => !!e.form, get: (e, c) => geo(e, c)?.slopeArea || 0 },
  { key: 'roofVolume', label: 'Volume', group: 'Dimensions', kind: 'vol', readonly: true, when: (e) => !!e.form, get: (e, c) => geo(e, c)?.volume || 0 },
];

// A roof's properties, in the order Properties shows them.
export const ROOF_INSTANCE: Param[] = [
  levelP('levelId', 'Base Storey', 'Placement'),
  lenP('baseOffset', 'Base Offset From Storey', 'Placement'),
  boolP('roomBounding', 'Bounds Rooms', 'Placement', true),
  {
    key: 'slopeAll', label: 'Slope', group: 'Dimensions', kind: 'angle', when: (e) => !e.form, // roofs by outline
    get: (e) => { const s = (e.slopes || []).filter((x: number | null) => x != null); return s.length ? (s[0] * Math.PI) / 180 : 0; },
    set: (v, e) => ((v * 180) / Math.PI < 90 ? { slopes: (e.slopes || []).map((s: number | null) => (s != null ? (v * 180) / Math.PI : null)) } : null), // (a slope of 90 degrees or more is refused)
  },
  ro('thickness', 'Thickness', 'Dimensions', (e, c) => c.regen.get(e.id)?.T, 'len'),
  ro('area', 'Area', 'Dimensions', (e, c) => c.regen.get(e.id)?.area, 'area'),
  ...IDENT,
  ...ROOF_FORM_INSTANCE,
];

// A roof type's settings: the build-up (Edit Structure) and its thickness.
const structure: Param<TypeRecord> = { key: 'structure', label: 'Structure', group: 'Build-up', kind: 'button', button: 'Edit...', action: 'editStructure' };
const thickness: Param<TypeRecord> = { key: 'thk', label: 'Default Thickness', group: 'Build-up', kind: 'len', readonly: true, get: (tt) => (tt.layers || []).reduce((s: number, l: Layer) => s + l.thk, 0) };
export function roofTypeParams(): Param<TypeRecord>[] {
  return [structure, thickness, ...TYPE_IDENT];
}

// Columns a schedule of roofs can show.
export const ROOF_FIELDS: { [key: string]: FieldDef } = {
  roofForm: { label: 'Roof Kind', get: (e) => (e.cat === 'roof' ? roofFormLabel(e) : '') },
  slopeArea: { label: 'Slope Area', kind: 'area', get: (e, c) => c.regen.get(e.id)?.slopeArea ?? c.regen.get(e.id)?.area ?? 0 },
};
