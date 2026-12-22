// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The properties of doors, windows and wall openings, and the settings of door and window types.
import { lenP, textP, boolP, ro, IDENT, tLen, tMat, TYPE_IDENT, levelName } from '../../src/model/params.js';
                                                       
                                                                   

// A door's properties, in the order Properties shows them; a window's; a wall opening's.
export const DOOR_INSTANCE          = [
  ro('level', 'Storey', 'Placement', (e, c) => levelName(c, c.doc.el(e.hostId          )?.baseLevel)),
  lenP('sill', 'Sill Height', 'Placement'),
  ro('head', 'Head Height', 'Placement', (e, c) => (e.sill || 0) + (c.regen.get(e.id)?.h || 0), 'len'),
  ro('host', 'Host', 'Other', (e, c) => c.doc.type(c.doc.el(e.hostId          )?.typeId)?.name || ''),
  boolP('flipFacing', 'Flip Facing', 'Other'), boolP('flipHand', 'Flip Side', 'Other'),
  textP('fireRating', 'Fire Rating', 'Identification'),
  ...IDENT,
];

export const WINDOW_INSTANCE          = [
  ro('level', 'Storey', 'Placement', (e, c) => levelName(c, c.doc.el(e.hostId          )?.baseLevel)),
  lenP('sill', 'Sill Height', 'Placement'),
  ro('head', 'Head Height', 'Placement', (e, c) => (e.sill || 0) + (c.regen.get(e.id)?.h || 0), 'len'),
  ro('host', 'Host', 'Other', (e, c) => c.doc.type(c.doc.el(e.hostId          )?.typeId)?.name || ''),
  boolP('flipFacing', 'Flip Facing', 'Other'),
  ...IDENT,
];

export const OPENING_INSTANCE          = [
  lenP('w', 'Width', 'Dimensions'), lenP('h', 'Height', 'Dimensions'), lenP('sill', 'Sill Height', 'Placement'),
  ...IDENT,
];

// A door type's settings and a window type's: sizes, frame, how it opens, materials.
export function doorTypeParams()                      {
  return [tLen('w', 'Width'), tLen('h', 'Height'), tLen('frameW', 'Frame Width', 'Construction'), tLen('frameD', 'Frame Depth', 'Construction'), tLen('leafThk', 'Leaf Thickness', 'Construction'),
    { key: 'kind', label: 'Operation', group: 'Construction', kind: 'enum', options: () => [['single', 'Single Swing'], ['double', 'Double Swing'], ['sliding', 'Sliding 2 Panel'], ['opening', 'Framed Opening']], get: (tt) => tt.kind, set: (v) => ({ kind: v }) },
    tMat('leafMat', 'Leaf Material'), tMat('frameMat', 'Frame Material'), ...TYPE_IDENT];
}

export function windowTypeParams()                      {
  return [tLen('w', 'Width'), tLen('h', 'Height'), tLen('sill', 'Default Sill Height', 'Construction'), tLen('frameW', 'Frame Width', 'Construction'), tLen('frameD', 'Frame Depth', 'Construction'),
    { key: 'kind', label: 'Operation', group: 'Construction', kind: 'enum', options: () => [['fixed', 'Fixed'], ['casement', 'Casement 2 Panel'], ['sliding', 'Sliding']], get: (tt) => tt.kind, set: (v) => ({ kind: v }) },
    tMat('frameMat', 'Frame Material'), tMat('glassMat', 'Glass Material'), ...TYPE_IDENT];
}
