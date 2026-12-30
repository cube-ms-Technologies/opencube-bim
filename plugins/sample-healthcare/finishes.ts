// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The materials and types the clinic's and the hospital's architecture and structure need beyond what a new project
// starts with: cladding, glazing, louvres, painted steel, piles and paving, kept in the project as any type is.
import type { MaterialRec, TypeRec } from '../../src/plugin/model.js';

const material = (id: string, name: string, color: string, cls: string, cut = 'solid', transparency?: number): MaterialRec => (
  { id, name, color, cut, cls, ...(transparency ? { transparency } : {}) });
export const FINISHES: MaterialRec[] = [
  material('m-limestone', 'Stone - Limestone', '#cfc5b2', 'Stone', 'cross'),
  material('m-terracotta', 'Terracotta Panel', '#b5664a', 'Ceramic', 'diag'),
  material('m-panel', 'Metal Panel, White', '#eceeee', 'Metal'),
  material('m-paint', 'Steel, Painted White', '#f3f4f3', 'Metal'),
  material('m-zinc', 'Zinc, Standing Seam', '#737d86', 'Metal'),
  material('m-terrazzo', 'Terrazzo', '#dcd7cc', 'Ceramic', 'none'),
  material('m-paving', 'Paving - Granite Setts', '#b9b4aa', 'Stone', 'cross'),
  material('m-asphalt', 'Asphalt', '#565b60', 'Asphalt'),
  material('m-grass', 'Site - Grass', '#8daa62', 'Earth', 'earth'),
  material('m-line', 'Paint, White', '#ffffff', 'Paint', 'none'),
  material('m-sign', 'Sign, Blue', '#1f6f98', 'Metal'),
  material('m-alert', 'Sign, Red', '#c0392b', 'Metal'),
  material('m-net', 'Safety Net', '#9aa3ab', 'Metal', 'none', 0.55),
];

const layer = (fn: string, mat: string, thk: number, core = false) => ({ fn, mat, thk, ...(core ? { core } : {}) });
// (its outside is 330 mm from the middle of its core, just outside the columns and beams behind it)
const clad = (id: string, name: string, mat: string): TypeRec => ({
  id, cat: 'wall', family: 'Wall', name: `Exterior - ${name} on AAC`, function: 'Exterior', wrapOpenings: 'both', wrapEnds: 'both',
  layers: [layer('finish1', mat, 40), layer('thermal', 'm-air', 110), layer('thermal', 'm-insulation', 80), layer('structure', 'm-aac', 200, true),
    layer('finish2', 'm-plaster', 12)],
});
const wall = (id: string, name: string, mat: string, thk: number, more = {}): TypeRec => (
  { id, cat: 'wall', family: 'Wall', name, function: 'Exterior', layers: [layer('structure', mat, thk, true)], ...more });
const facade = (id: string, name: string, v: number, h: number, bar: [w: number, d: number], more = {}): TypeRec => ({
  id, cat: 'wall', family: 'Glazed Facade', name, function: 'Exterior',
  curtain: { vLayout: 'max', vSpacing: v, hLayout: 'max', hSpacing: h, mullionW: bar[0], mullionD: bar[1], mullionMat: 'm-alum', panelMat: 'm-glass',
    panelThk: 28, ...more },
});
const slab = (id: string, name: string, layers: ReturnType<typeof layer>[], more = {}): TypeRec => (
  { id, cat: 'floor', family: 'Slab', name, layers, ...more });
const tube = (id: string, b: number, t: number): TypeRec => (
  { id, cat: 'beam', family: 'Steel SHS - Painted', shape: 'hss', name: `SHS ${b}x${b}x${t}`, b, h: b, t, mat: 'm-paint' });
const post = (id: string, family: string, name: string, d: number, mat: string): TypeRec => ({ id, cat: 'column', family, shape: 'round', name, d, mat });

/** The ground: grass and road on a block of earth as deep as the foundations, so that they stay out of sight. */
const ground = (id: string, name: string, top: string, thk: number, deep: number) => slab(id, `Ground - ${name}, ${deep / 1000} m deep`,
  [layer('finish1', top, thk), layer('structure', 'm-earth', deep - thk, true)]);

export const TYPES: TypeRec[] = [
  ground('ft-ground', 'Grass on Earth', 'm-grass', 60, 1800), ground('ft-ground-deep', 'Grass on Earth', 'm-grass', 60, 5100),
  ground('ft-roadway', 'Asphalt on Earth', 'm-asphalt', 60, 1800), ground('ft-roadway-deep', 'Asphalt on Earth', 'm-asphalt', 60, 5100),
  clad('wt-stone', 'Limestone', 'm-limestone'), clad('wt-terracotta', 'Terracotta', 'm-terracotta'), clad('wt-panel', 'Metal Panel', 'm-panel'),
  wall('wt-fin', 'Vertical Fin - 80mm', 'm-alum', 80), wall('wt-portal', 'Metal Panel Portal - 150mm', 'm-panel', 150),
  wall('wt-plinth', 'Limestone Plinth - 300mm', 'm-limestone', 300), wall('wt-sign', 'Sign - 300mm', 'm-sign', 300),
  wall('wt-base', 'Limestone Plinth - 180mm', 'm-limestone', 180), wall('wt-upstand', 'Concrete Upstand - 100mm', 'm-concrete', 100, { function: 'Interior' }),
  wall('wt-lining', 'Stair Lining - 80mm Plaster', 'm-plaster', 80, { function: 'Interior' }),
  wall('wt-cubicle', 'Toilet Cubicle - 30mm Laminate', 'm-panel', 30, { function: 'Interior' }),
  wall('wt-desk', 'Reception Desk - 100mm', 'm-wood', 100, { function: 'Interior' }),
  facade('wt-hall', 'Entrance Hall - 1800 x 2400', 1800, 2400, [60, 200]),
  facade('wt-store', 'Storefront - 1200 x 2400', 1200, 2400, [50, 120]),
  facade('wt-tower', 'Stair Tower - 1200 x 1400', 1200, 1400, [60, 180]),
  facade('wt-louvre', 'Louvre Screen', 1800, 250, [40, 150], { hLayout: 'spacing', panelKind: 'empty' }),
  { id: 'wn-pair2400', cat: 'window', typeMark: 'W7', family: 'Casement 2 Panel', kind: 'casement', name: '2400 x 1800mm', w: 2400, h: 1800, sill: 600,
    frameW: 60, frameD: 90, frameMat: 'm-alum', glassMat: 'm-glass' },
  slab('ft-terrazzo', 'Concrete 350 + Screed + Terrazzo', [layer('finish1', 'm-terrazzo', 20), layer('substrate', 'm-screed', 80),
    layer('structure', 'm-concrete', 350, true)], { structural: true }),
  slab('ft-plaza', 'Plaza - Granite on Concrete 450mm', [layer('finish1', 'm-paving', 80), layer('structure', 'm-concrete', 370, true)]),
  slab('ft-lawn', 'Lawn - 300mm', [layer('finish1', 'm-grass', 50), layer('structure', 'm-earth', 250, true)]),
  slab('ft-road', 'Road - Asphalt 310mm', [layer('finish1', 'm-asphalt', 60), layer('structure', 'm-concrete-pcc', 250, true)]),
  slab('ft-plinth', 'Equipment Plinth - Concrete 280mm', [layer('structure', 'm-concrete-pcc', 280, true)]),
  slab('ft-plinth-high', 'Equipment Plinth - Concrete 480mm', [layer('structure', 'm-concrete-pcc', 480, true)]),
  slab('ft-coping', 'Coping - Aluminium 40mm', [layer('structure', 'm-alum', 40, true)]),
  slab('ft-soffit', 'Soffit - Metal Panel 40mm', [layer('structure', 'm-panel', 40, true)]),
  slab('ft-shade', 'Sunshade - Aluminium 40mm', [layer('structure', 'm-alum', 40, true)]),
  slab('ft-deck', 'Helideck - Concrete on Steel Deck 180mm', [layer('finish1', 'm-asphalt', 20), layer('structure', 'm-concrete', 160, true)],
    { structural: true }),
  slab('ft-net', 'Safety Net', [layer('structure', 'm-net', 30, true)]), slab('ft-paint', 'Deck Marking', [layer('structure', 'm-line', 12, true)]),
  { id: 'rt-zinc', cat: 'roof', family: 'Roof', name: 'Standing Seam Zinc on Steel Deck', layers: [layer('finish1', 'm-zinc', 30),
    layer('thermal', 'm-insulation', 110), layer('structure', 'm-steel', 60, true)] },
  tube('bm-tube150', 150, 6), tube('bm-tube100', 100, 5), post('sc-tube220', 'Steel CHS - Painted', 'CHS 219', 219, 'm-paint'),
  post('sc-tube320', 'Steel CHS - Painted', 'CHS 324', 324, 'm-paint'), post('sc-tube400', 'Steel CHS', 'CHS 406', 406, 'm-steel'),
  { id: 'sc-stand', cat: 'column', family: 'Pipe and Duct Stand', shape: 'hss', name: 'SHS 80x80x4', b: 80, h: 80, t: 4, mat: 'm-steel' },
  post('sc-pile600', 'Bored Pile', '600mm', 600, 'm-concrete'),
  { id: 'rl-stair', cat: 'railing', family: 'Railing', name: 'Handrail on Wall - 900, 50 off', height: 900, railDia: 40, onWall: true, reach: 50,
    balSpacing: 150, balSize: 20,
    mat: 'm-steel' },
  { id: 'st-rcc-150', cat: 'stair', family: 'Concrete Stair', name: 'Concrete Monolithic - 150 riser', maxRiser: 150, tread: 250, width: 1600, waist: 150,
    landingThk: 150, mat: 'm-concrete', nosing: 0 },
  { id: 'mt-sign', cat: 'modeltext', family: '3D Text', name: 'DM Sans Bold 500mm', font: 'DM Sans', size: 500, bold: true },
  { id: 'mt-deck', cat: 'modeltext', family: '3D Text', name: 'Arial Bold 4000mm', font: 'Arial', size: 4000, bold: true },
];
