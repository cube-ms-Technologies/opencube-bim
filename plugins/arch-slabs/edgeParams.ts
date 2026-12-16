// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An edge profile's properties, its type's settings and its schedule columns.
import { tMat, TYPE_IDENT } from '../../src/plugin/model.js';
import { EDGE_AT, edgeAtOf } from './edgeProfile.js';
import type { ElementRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { FieldDef, Param, ParamCtx } from '../../src/plugin/model.js';
import type { EdgeProfileGeo } from './edgeProfile.js';

const geo = (e: ElementRecord, c: ParamCtx | undefined) => c?.regen?.get(e.id) as EdgeProfileGeo | null | undefined;
const lenP = (key: string, label: string, group: string): Param => ({ key, label, group, kind: 'len', get: (e) => +(e[key] as number) || 0, set: (v) => ({ [key]: v || undefined }) });
export const EDGE_INSTANCE: Param[] = [
  { key: 'host', label: 'Slab', group: 'Placement', kind: 'ro', readonly: true, get: (e, c) => { const s = c.doc.el(e.hostId as string); return s ? (s.mark || c.doc.type(s.typeId)?.name || 'Slab') : 'None'; } },
  { key: 'level', label: 'Storey', group: 'Placement', kind: 'ro', readonly: true, get: (e, c) => c.doc.level(c.doc.el(e.hostId as string)?.levelId as string)?.name || '' },
  { key: 'at', label: 'Edge', group: 'Placement', kind: 'enum', options: () => EDGE_AT, get: (e, c) => edgeAtOf(c.doc, e), set: (v) => ({ at: v }) },
  lenP('hOff', 'Horizontal Offset', 'Placement'),
  lenP('vOff', 'Vertical Offset', 'Placement'),
  { key: 'flip', label: 'Flip', group: 'Placement', kind: 'bool', get: (e) => !!e.flip, set: (v) => ({ flip: v || undefined }) },
  { key: 'editEdges', label: 'Edges', group: 'Placement', kind: 'button', button: 'Pick Again...', action: 'cmd:editEdgeProfile' },
  { key: 'profile', label: 'Profile', group: 'Dimensions', kind: 'ro', readonly: true, get: (e, c) => geo(e, c)?.shape?.name || c.doc.type(c.doc.type(e.typeId)?.profile)?.name || 'Upstand 150 x 300mm (default)' },
  { key: 'length', label: 'Length', group: 'Dimensions', kind: 'len', readonly: true, get: (e, c) => geo(e, c)?.length || 0 },
  { key: 'section', label: 'Section Area', group: 'Dimensions', kind: 'area', readonly: true, get: (e, c) => geo(e, c)?.area || 0 },
  { key: 'volume', label: 'Volume', group: 'Dimensions', kind: 'vol', readonly: true, get: (e, c) => (geo(e, c)?.cut ? 0 : geo(e, c)?.volume || 0) },
  { key: 'mark', label: 'Mark', group: 'Identification', kind: 'text', get: (e) => e.mark ?? '', set: (v) => ({ mark: v }) },
  { key: 'comments', label: 'Comments', group: 'Identification', kind: 'text', get: (e) => e.comments ?? '', set: (v) => ({ comments: v }) },
];

export function edgeTypeParams(): Param<TypeRecord>[] {
  return [
    { key: 'profile', label: 'Profile', group: 'Construction', kind: 'profile', usage: 'edge', none: 'Default (Upstand 150 x 300)', get: (tt) => tt.profile || '', set: (v) => ({ profile: v || undefined }) },
    { key: 'at', label: 'Default Edge', group: 'Construction', kind: 'enum', options: () => EDGE_AT, get: (tt) => tt.at || 'top', set: (v) => ({ at: v }) },
    { key: 'cut', label: 'Cuts into the Slab (Recess)', group: 'Construction', kind: 'bool', get: (tt) => !!tt.cut, set: (v) => ({ cut: v || undefined }) },
    tMat('mat', 'Material'),
    ...TYPE_IDENT,
  ];
}

// Columns a schedule of edge profiles can show.
export const EDGE_FIELDS: Record<string, FieldDef> = {
  edgeAt: { label: 'Edge', get: (e, c) => (e.cat === 'slabEdge' ? (edgeAtOf(c.doc, e) === 'bottom' ? 'Bottom' : 'Top') : '') },
  edgeSection: { label: 'Profile', get: (e, c) => (e.cat === 'slabEdge' ? c.regen.get(e.id)?.shape?.name || '' : '') },
};
