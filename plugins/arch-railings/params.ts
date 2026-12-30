// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Properties of railings and of their types.
import { CATS } from '../../src/plugin/model.js';
import { ro, lenP, levelP, IDENT, tLen, tMat, TYPE_IDENT } from '../../src/plugin/model.js';
import type { Param } from '../../src/plugin/model.js';
import type { TypeRecord } from '../../src/plugin-api/declared.js';
import type { RailDef } from './geom.js';

export const RAILING_INSTANCE: Param[] = [
  levelP('levelId', 'Base Storey', 'Placement'), lenP('offset', 'Base Offset', 'Placement'),
  ro('hostName', 'Host', 'Placement', (e, c) => (e.hostId ? `${CATS[c.doc.el(e.hostId as string)?.cat ?? '']?.one || 'Host'} (${e.side || 'left'})` : 'None')),
  ro('length', 'Length', 'Dimensions', (e, c) => { const g = c.regen.get(e.id); return g ? g.path.reduce((s: number, p: number[], i: number) => (i ? s + Math.hypot(p[0] - g.path[i - 1][0], p[1] - g.path[i - 1][1]) : 0), 0) : 0; }, 'len'),
  ...IDENT,
];

// kind 'profile' is a picker with New... and Edit...; without profiles the rails are round-type boxes
export const railingTypeParams = (t: TypeRecord): Param<TypeRecord>[] => [
  tLen('height', 'Railing Height', 'Construction'),
  { key: 'rails', label: 'Intermediate Rails', group: 'Construction', kind: 'button', button: `Edit... (${(t.rails || []).length})`, action: 'editRails',
    edit: async (tt: TypeRecord, apply: (patch: { rails: RailDef[] }) => void) => (await import('./railsDialog.js')).editRailsDialog(tt, (rails) => apply({ rails })) },
  { key: 'glass', label: 'Glass Panels', group: 'Construction', kind: 'bool', get: (tt) => !!tt.glass, set: (v) => ({ glass: v }) },
  { key: 'onWall', label: 'On a Wall (Brackets)', group: 'Construction', kind: 'bool', get: (tt) => !!tt.onWall, set: (v) => ({ onWall: v || undefined }) },
  ...(t.onWall ? [tLen('reach', 'Distance to Wall', 'Construction', { min: 20 })] : []),
  { key: 'topRailProfile', label: 'Top Rail Profile', group: 'Top Rail', kind: 'profile', usage: 'rail', none: 'Square (Top Rail Size)', get: (tt) => tt.topRailProfile || '', set: (v) => ({ topRailProfile: v || undefined }) },
  tLen('railDia', 'Top Rail Size', 'Top Rail'),
  { key: 'balProfile', label: 'Baluster Profile', group: 'Balusters', kind: 'profile', usage: 'baluster', none: 'Square (Baluster Size)', get: (tt) => tt.balProfile || '', set: (v) => ({ balProfile: v || undefined }) },
  tLen('balSpacing', 'Baluster Spacing', 'Balusters', { min: 10 }), tLen('balSize', 'Baluster Size', 'Balusters'),
  tMat('mat', 'Material'), ...TYPE_IDENT,
];
