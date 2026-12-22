// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// HVAC content: the types of ducts, air terminals and mechanical equipment, and the type each class starts with.
import { conn as C, UP } from '../mep-core/catalog.js';

export const HVAC_TYPES = [
  // ducts
  { id: 'dut-rect', cat: 'duct', family: 'Rectangular Duct', name: 'Radius Elbows / Tees', shape: 'rect', mat: 'm-galv', bend: 1.0, w: 600, h: 400 },
  { id: 'dut-rect-mit', cat: 'duct', family: 'Rectangular Duct', name: 'Mitered Elbows / Tees', shape: 'rect', mat: 'm-galv', bend: 0.5, w: 600, h: 400 },
  { id: 'dut-round', cat: 'duct', family: 'Round Duct', name: 'Radius Elbows / Tees', shape: 'round', mat: 'm-galv', bend: 1.0, d: 300 },
  // air terminals (z: bottom face; neck on top)
  { id: 'at-sd600', cat: 'airTerminal', family: 'Supply Diffuser', name: '600 x 600 - 250 Neck', shape: 'diffuser', w: 600, d: 600, h: 50, neck: 250, neckH: 150, cls: 'SupplyAir', flow: 150, mat: 'm-device', offset: 2700,
    conns: [C(0, 0, 200, UP, 'air', 'SupplyAir', 250, 'Supply')] },
  { id: 'at-rg600', cat: 'airTerminal', family: 'Return Grille', name: '600 x 600 Face', shape: 'grille', w: 600, d: 600, h: 50, neck: 400, neckH: 150, cls: 'ReturnAir', flow: 200, mat: 'm-device', offset: 2700,
    conns: [C(0, 0, 200, UP, 'air', 'ReturnAir', 400, 'Return')] },
  { id: 'at-eg300', cat: 'airTerminal', family: 'Exhaust Grille', name: '300 x 300 Face', shape: 'grille', w: 300, d: 300, h: 40, neck: 200, neckH: 120, cls: 'ExhaustAir', flow: 50, mat: 'm-device', offset: 2700,
    conns: [C(0, 0, 160, UP, 'air', 'ExhaustAir', 200, 'Exhaust')] },
  // mechanical equipment (z: bottom)
  { id: 'me-ahu', cat: 'mechEquip', family: 'Air Handling Unit', name: 'AHU - 2000 L/s', shape: 'ahu', w: 2400, d: 1200, h: 1400, mat: 'm-equip', offset: 0,
    conns: [C(700, 0, 1400, UP, 'air', 'SupplyAir', 500, 'Supply Air'), C(-700, 0, 1400, UP, 'air', 'ReturnAir', 500, 'Return Air')] },
  { id: 'me-fcu', cat: 'mechEquip', family: 'Fan Coil Unit', name: 'FCU - Ceiling, 300 L/s', shape: 'fcu', w: 1000, d: 600, h: 300, mat: 'm-equip', offset: 2800,
    conns: [C(500, 0, 150, [1, 0, 0], 'air', 'SupplyAir', 250, 'Supply Air'), C(-500, 0, 150, [-1, 0, 0], 'air', 'ReturnAir', 300, 'Return Air'),
      C(-350, 300, 150, [0, 1, 0], 'pipe', 'HydronicSupply', 20, 'Chilled Water In'), C(-200, 300, 150, [0, 1, 0], 'pipe', 'HydronicReturn', 20, 'Chilled Water Out')] },
  { id: 'me-wh', cat: 'mechEquip', family: 'Water Heater', name: 'Storage - 300 L', shape: 'heater', w: 600, d: 600, h: 1600, mat: 'm-equip', offset: 0,
    conns: [C(-120, 0, 1600, UP, 'pipe', 'DomesticColdWater', 25, 'Cold In'), C(120, 0, 1600, UP, 'pipe', 'DomesticHotWater', 25, 'Hot Out')] },
];

export const HVAC_DEFAULTS = { duct: 'dut-rect', airTerminal: 'at-sd600', mechEquip: 'me-fcu' };
