// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The roof types a new project starts with, and the type a new roof starts with. Layers are
// listed top first.
import { L } from '../../src/model/catalog.js';

export const ROOF_DEFAULT = 'rt-rcc';
export const ROOF_TYPES = [
  { id: 'rt-gen150', cat: 'roof', family: 'Roof', name: 'Generic - 150mm', layers: [L('structure', 'm-default', 150, true)] },
  { id: 'rt-rcc', cat: 'roof', family: 'Roof', name: 'Concrete Roof 150 + Waterproofing', layers: [L('membrane', 'm-membrane', 6), L('structure', 'm-concrete', 150, true)] },
  { id: 'rt-tile', cat: 'roof', family: 'Roof', name: 'Clay Tile on Concrete 125', layers: [L('finish1', 'm-roofing', 25), L('structure', 'm-concrete', 125, true)] },
];
