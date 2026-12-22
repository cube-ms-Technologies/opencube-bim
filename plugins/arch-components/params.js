// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Properties of placed objects and of the built-in shapes.
import { lenP, levelP, angleP, IDENT, tLen, tMat, TYPE_IDENT } from '../../src/plugin/model.js';

export const OBJECT_INSTANCE = [
  levelP('levelId', 'Storey', 'Placement'), lenP('offset', 'Offset', 'Placement'), angleP('rot', 'Rotation', 'Placement'),
  ...IDENT,
];

// Type Settings of a built-in shape (an object from a definition has its own, from its parameters).
export const objectTypeParams = () => [tLen('w', 'Width'), tLen('d', 'Depth'), tLen('h', 'Height'), tMat('mat', 'Material'), ...TYPE_IDENT];
