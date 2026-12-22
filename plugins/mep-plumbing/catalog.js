// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Plumbing content: the types of pipes, sanitary fixtures and sprinklers, and the type each class starts with.
import { conn as C, UP, DOWN } from '../mep-core/catalog.js';
                                                                   

export const PLUMBING_TYPES = [
  // pipes
  { id: 'pt-steel', cat: 'pipe', family: 'Pipe', name: 'Steel - Screwed', material: 'steel', mat: 'm-steel', bend: 1.5, d: 50 },
  { id: 'pt-copper', cat: 'pipe', family: 'Pipe', name: 'Copper - Soldered', material: 'copper', mat: 'm-copper', bend: 1.5, d: 25 },
  { id: 'pt-pvc', cat: 'pipe', family: 'Pipe', name: 'PVC - DWV', material: 'pvc', mat: 'm-pvc', bend: 1.0, d: 100 },
  // sanitary fixtures (z: floor)
  { id: 'pf-wc', cat: 'plumbFixture', family: 'Water Closet', name: 'Wall Hung - Concealed Cistern', shape: 'wc', w: 380, d: 560, h: 400, mat: 'm-porcelain', offset: 0, flow: 0.1,
    conns: [C(0, -230, 1000, UP, 'pipe', 'DomesticColdWater', 15, 'Cold Water'), C(0, -180, 0, DOWN, 'pipe', 'Sanitary', 100, 'Sanitary')] },
  { id: 'pf-basin', cat: 'plumbFixture', family: 'Wash Basin', name: '550 x 450 Counter', shape: 'basin', w: 550, d: 450, h: 850, mat: 'm-porcelain', offset: 0, flow: 0.1,
    conns: [C(-80, -180, 600, UP, 'pipe', 'DomesticColdWater', 15, 'Cold Water'), C(80, -180, 600, UP, 'pipe', 'DomesticHotWater', 15, 'Hot Water'), C(0, -150, 0, DOWN, 'pipe', 'Sanitary', 40, 'Waste')] },
  { id: 'pf-sink', cat: 'plumbFixture', family: 'Kitchen Sink', name: 'Single Bowl 1000 x 500', shape: 'sink', w: 1000, d: 500, h: 900, mat: 'm-steel', offset: 0, flow: 0.2,
    conns: [C(-80, -200, 650, UP, 'pipe', 'DomesticColdWater', 15, 'Cold Water'), C(80, -200, 650, UP, 'pipe', 'DomesticHotWater', 15, 'Hot Water'), C(0, -150, 0, DOWN, 'pipe', 'Sanitary', 50, 'Waste')] },
  { id: 'pf-fd', cat: 'plumbFixture', family: 'Floor Drain', name: '150 Square', shape: 'drain', w: 150, d: 150, h: 10, mat: 'm-steel', offset: 0, flow: 0.5,
    conns: [C(0, 0, 0, DOWN, 'pipe', 'Sanitary', 75, 'Drain')] },
  // fire protection
  { id: 'sp-pendent', cat: 'sprinkler', family: 'Sprinkler - Pendent', name: 'K80 - 15mm, 68°C', shape: 'sprinkler', w: 60, d: 60, h: 90, mat: 'm-steel', offset: 2700, cls: 'FireProtectionWet', flow: 1.3,
    conns: [C(0, 0, 90, UP, 'pipe', 'FireProtectionWet', 25, 'Inlet')] },
];

export const PLUMBING_DEFAULTS = { pipe: 'pt-steel', plumbFixture: 'pf-wc', sprinkler: 'sp-pendent' };

// The nominal sizes of pipes (DN, mm), and the outside diameter of each: steel pipe's, or PVC's.
const PIPE_OD                           = { 15: 21.3, 20: 26.9, 25: 33.7, 32: 42.4, 40: 48.3, 50: 60.3, 65: 76.1, 80: 88.9, 100: 114.3, 125: 139.7, 150: 168.3, 200: 219.1, 250: 273, 300: 323.9 };
export const PIPE_SIZES = Object.keys(PIPE_OD).map(Number);
export const pipeOD = (dn        , t                                 ) => (t?.material === 'pvc' ? dn * 1.1 + 2 : PIPE_OD[dn] || dn * 1.15 + 4);
