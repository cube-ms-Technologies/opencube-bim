// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The properties of grids, reference lines and 3D lines.
import * as G from '../../src/core/geom.js';
import { textP, boolP, ro, LINE_STYLE_P } from '../../src/model/params.js';
import type { Param } from '../../src/plugin/model.js';
import { hasEnds } from '../../src/plugin/model.js';

export const GRID_INSTANCE: Param[] = [
  textP('name', 'Name', 'Identification'),
  boolP('bubbleA', 'Bubble at Start', 'Graphics', true), boolP('bubbleB', 'Bubble at End', 'Graphics', false),
  ro('length', 'Length', 'Dimensions', (e) => (hasEnds(e) ? G.dist(e.a, e.b) : 0), 'len'),
];
export const REFPLANE_INSTANCE: Param[] = [textP('name', 'Name', 'Identification')];
export const MODEL_LINE_INSTANCE: Param[] = [LINE_STYLE_P, ro('length', 'Length', 'Dimensions', (e) => (hasEnds(e) ? G.dist(e.a, e.b) : 0), 'len')];
