// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Default materials and types shipped with the project template.
// Wall/floor/roof/ceiling layers: exterior (or top) first. `core: true` marks the core layers.
import type { WallLocation } from '../geometry/regen.js';

export const MATERIALS = [
  { id: 'm-default', name: 'Default', color: '#c8c8c8', cut: 'none', cls: 'Generic' },
  { id: 'm-concrete', name: 'Concrete, Cast-in-Place', color: '#b4b4ae', cut: 'concrete', cls: 'Concrete' },
  { id: 'm-concrete-pcc', name: 'Concrete, Plain (Lean)', color: '#c6c3ba', cut: 'concrete', cls: 'Concrete' },
  { id: 'm-brick', name: 'Brick, Common', color: '#b0634a', cut: 'diag', cls: 'Masonry' },
  { id: 'm-aac', name: 'AAC Block', color: '#ddd8cb', cut: 'cross', cls: 'Masonry' },
  { id: 'm-cmu', name: 'Concrete Masonry Units', color: '#a9a9a3', cut: 'cross', cls: 'Masonry' },
  { id: 'm-plaster', name: 'Cement Plaster', color: '#ece8df', cut: 'sand', cls: 'Plaster' },
  { id: 'm-gypsum', name: 'Gypsum Wall Board', color: '#f2f2f0', cut: 'sand', cls: 'Gypsum' },
  { id: 'm-insulation', name: 'Insulation, Rigid', color: '#efd96a', cut: 'insul', cls: 'Insulation' },
  { id: 'm-stud', name: 'Metal Studs', color: '#d0d4d8', cut: 'none', cls: 'Metal' },
  { id: 'm-air', name: 'Air', color: '#ffffff', cut: 'none', cls: 'Gas' },
  { id: 'm-glass', name: 'Glass', color: '#9fcbe3', cut: 'none', cls: 'Glass', transparency: 0.6 },
  { id: 'm-steel', name: 'Metal - Steel', color: '#7f868d', cut: 'solid', cls: 'Metal' },
  { id: 'm-alum', name: 'Aluminium, Anodised', color: '#bfc4c9', cut: 'solid', cls: 'Metal' },
  { id: 'm-wood', name: 'Wood - Hardwood', color: '#a26d3d', cut: 'wood', cls: 'Wood' },
  { id: 'm-tile', name: 'Porcelain Tile', color: '#d9d1c2', cut: 'none', cls: 'Ceramic' },
  { id: 'm-screed', name: 'Cement Screed', color: '#cdc8bd', cut: 'sand', cls: 'Concrete' },
  { id: 'm-membrane', name: 'Waterproofing Membrane', color: '#3c3c3c', cut: 'solid', cls: 'Plastic' },
  { id: 'm-earth', name: 'Earth', color: '#8d7150', cut: 'earth', cls: 'Earth' },
  { id: 'm-acoustic', name: 'Acoustic Ceiling Tile', color: '#f1efe8', cut: 'sand', cls: 'Gypsum' },
  { id: 'm-roofing', name: 'Clay Roof Tile', color: '#a9533c', cut: 'diag', cls: 'Ceramic' },
  { id: 'm-stone', name: 'Stone - Granite', color: '#8e8a86', cut: 'cross', cls: 'Stone' },
];

export const L = (fn: string, mat: string, thk: number, core = false) => ({ fn, mat, thk, core });

// Wall axis positions (the line a wall is drawn on): key and label.
export const LOCATION_LINES: [key: WallLocation, label: string][] = [
  ['center', 'Centre'],
  ['coreCenter', 'Core Centre'],
  ['finExt', 'Exterior Face'],
  ['finInt', 'Interior Face'],
  ['coreExt', 'Core Exterior Face'],
  ['coreInt', 'Core Interior Face'],
];

export const LAYER_FUNCTIONS: [key: string, label: string][] = [
  ['structure', 'Structure'],
  ['substrate', 'Substrate'],
  ['thermal', 'Insulation / Air Gap'],
  ['finish1', 'Finish 1'],
  ['finish2', 'Finish 2'],
  ['membrane', 'Membrane'],
];

export const PATTERNS = ['none', 'solid', 'diag', 'cross', 'concrete', 'sand', 'insul', 'wood', 'earth'];
