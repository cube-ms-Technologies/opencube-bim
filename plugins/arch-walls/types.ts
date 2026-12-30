// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The wall types a new project starts with, and the one a new wall starts with.
import { L } from '../../src/model/catalog.js';

export const WALL_DEFAULT = 'wt-gen200';
export const WALL_TYPES = [
  { id: 'wt-gen200', cat: 'wall', family: 'Wall', name: 'Generic - 200mm', function: 'Exterior', layers: [L('structure', 'm-default', 200, true)] },
  { id: 'wt-gen150', cat: 'wall', family: 'Wall', name: 'Generic - 150mm', function: 'Interior', layers: [L('structure', 'm-default', 150, true)] },
  { id: 'wt-gen100', cat: 'wall', family: 'Wall', name: 'Generic - 100mm', function: 'Interior', layers: [L('structure', 'm-default', 100, true)] },
  { id: 'wt-gen300', cat: 'wall', family: 'Wall', name: 'Generic - 300mm', function: 'Exterior', layers: [L('structure', 'm-default', 300, true)] },
  {
    id: 'wt-brick230', cat: 'wall', family: 'Wall', name: 'Exterior - Brick 230 + Plaster', function: 'Exterior',
    layers: [L('finish1', 'm-plaster', 15), L('structure', 'm-brick', 230, true), L('finish2', 'm-plaster', 12)],
  },
  {
    id: 'wt-aac200', cat: 'wall', family: 'Wall', name: 'Exterior - AAC 200 + Plaster', function: 'Exterior',
    layers: [L('finish1', 'm-plaster', 18), L('structure', 'm-aac', 200, true), L('finish2', 'm-plaster', 12)],
  },
  {
    id: 'wt-brick115', cat: 'wall', family: 'Wall', name: 'Interior - Brick 115 + Plaster', function: 'Interior',
    layers: [L('finish1', 'm-plaster', 12), L('structure', 'm-brick', 115, true), L('finish2', 'm-plaster', 12)],
  },
  {
    id: 'wt-gyp100', cat: 'wall', family: 'Wall', name: 'Interior - Gypsum Partition 100', function: 'Interior',
    layers: [L('finish1', 'm-gypsum', 12.5), L('structure', 'm-stud', 75, true), L('finish2', 'm-gypsum', 12.5)],
  },
  {
    id: 'wt-cavity', cat: 'wall', family: 'Wall', name: 'Exterior - Brick on CMU (Cavity)', function: 'Exterior', wrapOpenings: 'both',
    layers: [L('finish1', 'm-brick', 90), L('thermal', 'm-air', 50), L('thermal', 'm-insulation', 50), L('structure', 'm-cmu', 190, true), L('finish2', 'm-gypsum', 12.5)],
  },
  { id: 'wt-rcc200', cat: 'wall', family: 'Wall', name: 'Concrete Wall - 200mm', function: 'Exterior', structural: true, layers: [L('structure', 'm-concrete', 200, true)] },
  { id: 'wt-rcc300', cat: 'wall', family: 'Wall', name: 'Concrete Retaining Wall - 300mm', function: 'Retaining', structural: true, layers: [L('structure', 'm-concrete', 300, true)] },
  // the Tapered Wall tool's default: 450 at the base, battered to the top
  { id: 'wt-rcc450', cat: 'wall', family: 'Wall', name: 'Concrete Retaining Wall - 450mm', function: 'Retaining', structural: true, layers: [L('structure', 'm-concrete', 450, true)] },
  {
    id: 'wt-cw', cat: 'wall', family: 'Glazed Facade', name: 'Storefront - 1500 Grid', function: 'Exterior',
    curtain: { vSpacing: 1500, hSpacing: 1500, mullionW: 50, mullionD: 150, mullionMat: 'm-alum', panelMat: 'm-glass', panelThk: 24 },
  },
  {
    id: 'wt-cw2', cat: 'wall', family: 'Glazed Facade', name: 'Glazed Facade - 1200 x 3000', function: 'Exterior',
    curtain: { vSpacing: 1200, hSpacing: 3000, mullionW: 60, mullionD: 200, mullionMat: 'm-alum', panelMat: 'm-glass', panelThk: 28 },
  },
];
