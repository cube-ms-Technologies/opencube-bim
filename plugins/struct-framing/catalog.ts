// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The column, pillar and beam types a new project starts with.
// More steel sections (generic I, H, channel and angle sections, by their size) for framing, bracing and columns.
// An edition that works to a standard's tables adds them with a plugin of its own (api.catalog.register).
const I = (id: string, cat: string, family: string, name: string, d: number, bf: number, tw: number, tf: number) => ({ id, cat, family, shape: 'I', name, d, bf, tw, tf, mat: 'm-steel' });
export const STEEL_FRAMING = [
  I('bm-i200', 'beam', 'Steel I-Section', 'I 200 x 100', 200, 100, 5.6, 8.5),
  I('bm-i500', 'beam', 'Steel I-Section', 'I 500 x 200', 500, 200, 10.2, 16),
  I('bm-i600', 'beam', 'Steel I-Section', 'I 600 x 220', 600, 220, 12, 19),
  { id: 'bm-ch200', cat: 'beam', family: 'Steel Channel', shape: 'C', name: 'C 200 x 75', d: 200, bf: 75, tw: 6, tf: 10, mat: 'm-steel' },
  { id: 'bm-ch250', cat: 'beam', family: 'Steel Channel', shape: 'C', name: 'C 250 x 80', d: 250, bf: 80, tw: 7, tf: 12, mat: 'm-steel' },
  { id: 'bm-l75', cat: 'beam', family: 'Steel Angle', shape: 'L', name: 'L 75 x 75 x 8', d: 75, bf: 75, t: 8, mat: 'm-steel' },
  { id: 'bm-l100', cat: 'beam', family: 'Steel Angle', shape: 'L', name: 'L 100 x 100 x 10', d: 100, bf: 100, t: 10, mat: 'm-steel' },
  I('sc-h200', 'column', 'Steel H-Section', 'H 200 x 200', 200, 200, 8, 12),
  I('sc-h250', 'column', 'Steel H-Section', 'H 250 x 250', 250, 250, 9, 14),
];

export const COLUMN_TYPES = [
  { id: 'sc-230x450', cat: 'column', family: 'Concrete Column - Rectangular', shape: 'rect', name: '230 x 450mm', b: 230, h: 450, mat: 'm-concrete' },
  { id: 'sc-300x300', cat: 'column', family: 'Concrete Column - Rectangular', shape: 'rect', name: '300 x 300mm', b: 300, h: 300, mat: 'm-concrete' },
  { id: 'sc-300x450', cat: 'column', family: 'Concrete Column - Rectangular', shape: 'rect', name: '300 x 450mm', b: 300, h: 450, mat: 'm-concrete' },
  { id: 'sc-300x600', cat: 'column', family: 'Concrete Column - Rectangular', shape: 'rect', name: '300 x 600mm', b: 300, h: 600, mat: 'm-concrete' },
  { id: 'sc-450x450', cat: 'column', family: 'Concrete Column - Rectangular', shape: 'rect', name: '450 x 450mm', b: 450, h: 450, mat: 'm-concrete' },
  { id: 'sc-600x600', cat: 'column', family: 'Concrete Column - Rectangular', shape: 'rect', name: '600 x 600mm', b: 600, h: 600, mat: 'm-concrete' },
  { id: 'sc-r300', cat: 'column', family: 'Concrete Column - Round', shape: 'round', name: '300mm', d: 300, mat: 'm-concrete' },
  { id: 'sc-r450', cat: 'column', family: 'Concrete Column - Round', shape: 'round', name: '450mm', d: 450, mat: 'm-concrete' },
  { id: 'sc-r600', cat: 'column', family: 'Concrete Column - Round', shape: 'round', name: '600mm', d: 600, mat: 'm-concrete' },
  I('sc-h300', 'column', 'Steel H-Section', 'H 300 x 300', 300, 300, 10, 15),
  I('sc-h400', 'column', 'Steel H-Section', 'H 400 x 300', 400, 300, 11, 18),
  { id: 'sc-shs200', cat: 'column', family: 'Steel SHS', shape: 'hss', name: 'SHS 200x200x8', b: 200, h: 200, t: 8, mat: 'm-steel' },
];
export const PILLAR_TYPES = [
  { id: 'ac-450', cat: 'acolumn', family: 'Pillar - Rectangular', shape: 'rect', name: '450 x 450mm', b: 450, h: 450, mat: 'm-plaster' },
  { id: 'ac-r450', cat: 'acolumn', family: 'Pillar - Round', shape: 'round', name: '450mm', d: 450, mat: 'm-plaster' },
];
// concrete, timber and the common steel beams, then the rest of the steel sections
export const BEAM_TYPES = [
  { id: 'bm-230x450', cat: 'beam', family: 'Concrete Beam - Rectangular', shape: 'rect', name: '230 x 450mm', b: 230, h: 450, mat: 'm-concrete' },
  { id: 'bm-300x450', cat: 'beam', family: 'Concrete Beam - Rectangular', shape: 'rect', name: '300 x 450mm', b: 300, h: 450, mat: 'm-concrete' },
  { id: 'bm-300x600', cat: 'beam', family: 'Concrete Beam - Rectangular', shape: 'rect', name: '300 x 600mm', b: 300, h: 600, mat: 'm-concrete' },
  { id: 'bm-300x750', cat: 'beam', family: 'Concrete Beam - Rectangular', shape: 'rect', name: '300 x 750mm', b: 300, h: 750, mat: 'm-concrete' },
  { id: 'bm-400x800', cat: 'beam', family: 'Concrete Beam - Rectangular', shape: 'rect', name: '400 x 800mm', b: 400, h: 800, mat: 'm-concrete' },
  I('bm-i300', 'beam', 'Steel I-Section', 'I 300 x 150', 300, 150, 7.1, 10.7),
  I('bm-i400', 'beam', 'Steel I-Section', 'I 400 x 180', 400, 180, 8.6, 13.5),
  { id: 'bm-shs150', cat: 'beam', family: 'Steel SHS', shape: 'hss', name: 'SHS 150x150x6', b: 150, h: 150, t: 6, mat: 'm-steel' },
  ...STEEL_FRAMING.filter((t) => t.cat === 'beam'),
];
export const STEEL_COLUMN_TYPES = STEEL_FRAMING.filter((t) => t.cat === 'column');
