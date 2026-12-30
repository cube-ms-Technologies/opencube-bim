// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The materials and types the sample office has beyond what a new project starts with: its cladding, its tall windows
// and entrance, its roof, and the ground it stands in.
import type { MaterialRec, TypeRec } from '../../src/plugin/model.js';

/** The parapet's height over the roof's level, the ground's top and depth under the ground floor, and how far into it the walls go. */
export const CORNICE = 300, GROUND = -60, DEEP = 2100, FOOT = -300;
/** The upper floor's walls reach out over the brick below them, from OVER to FACE (y, on the south side); under them the balcony's slab is this thick. */
export const FACE = -400, OVER = -240, BALCONY = 320;

const material = (id: string, name: string, color: string, cls: string, cut = 'solid'): MaterialRec => ({ id, name, color, cut, cls });
export const MATERIALS: MaterialRec[] = [
  material('m-brick-dark', 'Brick - Charcoal', '#55585c', 'Masonry', 'diag'),
  material('m-timber', 'Timber Cladding - Larch', '#bd8a56', 'Wood', 'wood'),
  material('m-white', 'Metal Panel, White', '#f1f1ee', 'Metal'),
  material('m-frame', 'Aluminium, Dark Grey', '#3d4349', 'Metal'),
  material('m-ballast', 'Gravel Ballast', '#b4b1a9', 'Stone', 'sand'),
  material('m-sedum', 'Green Roof - Sedum', '#93a264', 'Earth', 'earth'),
  material('m-paving', 'Paving - Granite Setts', '#c6c1b6', 'Stone', 'cross'),
  material('m-grass', 'Site - Grass', '#8daa62', 'Earth', 'earth'),
];

const layer = (fn: string, mat: string, thk: number, core = false) => ({ fn, mat, thk, ...(core ? { core } : {}) });
const wall = (id: string, name: string, layers: ReturnType<typeof layer>[]): TypeRec => (
  { id, cat: 'wall', family: 'Wall', name, function: 'Exterior', layers, ...(layers.length > 1 ? { wrapOpenings: 'exterior' } : {}) });
const slab = (id: string, name: string, ...layers: ReturnType<typeof layer>[]): TypeRec => ({ id, cat: 'floor', family: 'Slab', name, layers });
// (a wall of blocks, insulated outside, with its cladding in front of an air gap: the columns stand behind it)
const clad = (id: string, name: string, mat: string, gap: number, face: number) => wall(id, `Exterior - ${name}`, [
  layer('finish1', mat, face), ...(gap ? [layer('thermal', 'm-air', gap)] : []), layer('thermal', 'm-insulation', 80), layer('structure', 'm-aac', 200, true)]);

export const TYPES: TypeRec[] = [
  clad('wt-brickslip', 'Charcoal Brick on AAC', 'm-brick-dark', 0, 60), clad('wt-white', 'White Panel on AAC', 'm-white', 180, 40),
  clad('wt-timber', 'Larch on AAC', 'm-timber', 180, 40),
  wall('wt-cornice', 'Parapet - White Panel 300mm', [layer('structure', 'm-white', 300, true)]),
  wall('wt-frame', 'Balcony End - White Panel 250mm', [layer('structure', 'm-white', 250, true)]),
  wall('wt-batten', 'Timber Fin - 60mm', [layer('structure', 'm-timber', 60, true)]),
  { id: 'wn-tall2400', cat: 'window', typeMark: 'W7', family: 'Casement 2 Panel', kind: 'casement', name: '2400 x 2550mm', w: 2400, h: 2550, sill: 150,
    frameW: 60, frameD: 90, frameMat: 'm-frame', glassMat: 'm-glass' },
  { id: 'wn-side1200', cat: 'window', typeMark: 'W8', family: 'Fixed', kind: 'fixed', name: '1200 x 2550mm', w: 1200, h: 2550, sill: 0,
    frameW: 60, frameD: 90, frameMat: 'm-frame', glassMat: 'm-glass' },
  { id: 'dt-entrance', cat: 'door', typeMark: 'D9', family: 'Double Glazed', kind: 'double', name: '1800 x 2550mm', w: 1800, h: 2550,
    frameW: 60, frameD: 120, leafThk: 40, leafMat: 'm-glass', frameMat: 'm-frame' },
  { id: 'rt-ballast', cat: 'roof', family: 'Roof', name: 'Concrete Roof 150 + Waterproofing + Ballast',
    layers: [layer('finish1', 'm-ballast', 50), layer('membrane', 'm-membrane', 6), layer('structure', 'm-concrete', 150, true)] },
  slab('ft-balcony', 'Balcony - Decking on Concrete 320mm', layer('finish1', 'm-timber', 30), layer('structure', 'm-white', BALCONY - 30, true)),
  slab('ft-canopy', 'Canopy - White Panel 250mm', layer('structure', 'm-white', 250, true)),
  slab('ft-soffit', 'Soffit - White Panel 40mm', layer('structure', 'm-white', 40, true)),
  slab('ft-bulkhead', 'Bulkhead - White Panel 350mm', layer('structure', 'm-white', BALCONY + 30, true)),
  slab('ft-sedum', 'Green Roof 120mm', layer('finish1', 'm-sedum', 120, true)),
  slab('ft-paving', 'Paving - Granite Setts 100mm', layer('finish1', 'm-paving', 100, true)),
  slab('ft-ground', 'Ground - Grass on Earth', layer('finish1', 'm-grass', 60), layer('structure', 'm-earth', DEEP - 60, true)),
];
