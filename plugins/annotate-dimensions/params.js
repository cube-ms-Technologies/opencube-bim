// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The properties of dimensions, spot heights, Slope Indicators and Coordinate Labels. (A dimension
// has none of its own: Equal Spacing and Locked Lengths are added by the plugin that brings constraints.)
import { textP, boolP } from '../../src/plugin/model.js';
                                                       

export const DIM_INSTANCE          = [];
export const SPOT_INSTANCE          = [textP('prefix', 'Prefix', 'Text')];
export const SLOPE_INSTANCE          = [
  { key: 'mode', label: 'Show Slope As', group: 'Text', kind: 'enum', options: () => [['ratio', 'Ratio (1 : x)'], ['percent', 'Percentage'], ['degrees', 'Angle']], get: (e) => e.mode || 'ratio', set: (v) => ({ mode: v }) },
  { key: 'len', label: 'Arrow Length (paper mm)', group: 'Graphics', kind: 'num', get: (e) => e.len || 14, set: (v) => (v > 1 ? { len: v } : null) },
];
export const COORD_INSTANCE          = [boolP('elev', 'Show Height', 'Text')];
