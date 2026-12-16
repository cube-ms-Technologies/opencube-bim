// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The properties of 2D lines, text, 2D symbols and hatch areas. (Text also has the rows of its
// leaders: ./leaders.js.)
import * as G from '../../src/core/geom.js';
import { lenP, boolP, ro, angleP, LINE_STYLE_P } from '../../src/model/params.js';
import { NOTE_LEADER_PROPS } from './leaders.js';
import { SYMBOL_KINDS, twoPoint } from './symbols.js';
import type { Param } from '../../src/plugin/model.js';
import { hasEnds } from '../../src/plugin/model.js';

export const LINE_INSTANCE: Param[] = [
  LINE_STYLE_P,
  ro('length', 'Length', 'Dimensions', (e) => (hasEnds(e) ? G.dist(e.a, e.b) : 0), 'len'),
];
export const TEXT_INSTANCE: Param[] = [
  { key: 'text', label: 'Text', group: 'Text', kind: 'text', get: (e) => e.text, set: (v) => ({ text: v }) },
  { key: 'size', label: 'Text Size (paper mm)', group: 'Text', kind: 'num', get: (e) => e.size || 2.5, set: (v) => ({ size: v }) },
  boolP('bold', 'Bold', 'Text'),
  boolP('box', 'Show Border', 'Graphics'),
  angleP('rot', 'Rotation', 'Graphics'),
  ...NOTE_LEADER_PROPS,
];
export const SYMBOL_INSTANCE: Param[] = [
  { key: 'kind', label: 'Symbol', group: 'Identification', kind: 'enum', options: () => SYMBOL_KINDS, get: (e) => e.kind || 'break', set: (v, e) => (twoPoint(v) === twoPoint(e.kind || 'break') ? { kind: v } : null) },
  { ...boolP('mask', 'Hides Behind', 'Graphics', true), when: (e) => (e.kind || 'break') === 'break' },
  { key: 'depth', label: 'Hidden Depth', group: 'Graphics', kind: 'len', get: (e) => e.depth || 0, set: (v) => ({ depth: v > 0 ? v : null }), when: (e) => (e.kind || 'break') === 'break' && e.mask !== false },
  { ...lenP('width', 'Thickness', 'Dimensions'), get: (e) => e.width || 100, set: (v) => (v > 0 ? { width: v } : null), when: (e) => e.kind === 'insulation' },
  { key: 'size', label: 'Size (paper mm)', group: 'Graphics', kind: 'num', get: (e) => e.size || 6, set: (v) => (v > 1 ? { size: v } : null), when: (e) => e.kind === 'north' },
  { ...angleP('rot', 'Rotation', 'Graphics'), when: (e) => e.kind === 'north' },
  { ...ro('length', 'Length', 'Dimensions', (e) => (hasEnds(e) ? G.dist(e.a, e.b) : 0), 'len'), when: (e) => hasEnds(e) },
];
export const HATCH_INSTANCE: Param[] = [{ key: 'pattern', label: 'Hatch Pattern', group: 'Graphics', kind: 'enum', options: () => [['diag', 'Diagonal'], ['cross', 'Crosshatch'], ['concrete', 'Concrete'], ['sand', 'Sand'], ['earth', 'Earth'], ['solid', 'Solid fill']], get: (e) => e.pattern || 'diag', set: (v) => ({ pattern: v }) }];
