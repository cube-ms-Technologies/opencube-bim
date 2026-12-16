// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The slab and ceiling types a new project starts with, and the type a new slab or ceiling starts
// with. Layers are listed top first.
import { L } from '../../src/model/catalog.js';

export const SLAB_DEFAULT = 'ft-rcc150', CEILING_DEFAULT = 'ct-gyp';
export const SLAB_TYPES = [
  { id: 'ft-gen150', cat: 'floor', family: 'Slab', name: 'Generic 150mm', layers: [L('structure', 'm-default', 150, true)] },
  { id: 'ft-rcc150', cat: 'floor', family: 'Slab', name: 'Concrete Slab 150mm', structural: true, layers: [L('structure', 'm-concrete', 150, true)] },
  { id: 'ft-rcc200', cat: 'floor', family: 'Slab', name: 'Concrete Slab 200mm', structural: true, layers: [L('structure', 'm-concrete', 200, true)] },
  {
    id: 'ft-tile', cat: 'floor', family: 'Slab', name: 'Concrete 150 + Screed + Tile', structural: true,
    layers: [L('finish1', 'm-tile', 10), L('substrate', 'm-screed', 40), L('structure', 'm-concrete', 150, true)],
  },
  { id: 'ft-pcc', cat: 'floor', family: 'Slab', name: 'Lean Concrete Grade Slab 100mm', layers: [L('structure', 'm-concrete-pcc', 100, true)] },
];
export const CEILING_TYPES = [
  { id: 'ct-gyp', cat: 'ceiling', family: 'Ceiling', name: 'Gypsum Board False Ceiling', layers: [L('finish1', 'm-gypsum', 12.5, true)] },
  { id: 'ct-grid', cat: 'ceiling', family: 'Ceiling', name: '600 x 600 Acoustic Tile', grid: 600, layers: [L('finish1', 'm-acoustic', 15, true)] },
];
