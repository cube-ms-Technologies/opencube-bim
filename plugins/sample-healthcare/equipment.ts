// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The equipment and systems the clinic and the hospital need beyond what a new project starts with: types of its own, kept in
// the project as any type is. Each is drawn as one of the shapes MEP components have, with connectors where its
// runs join it.
import type { MaterialRec, TypeRec } from '../../src/plugin/model.js';

type Dir = [number, number, number];
const UP: Dir = [0, 0, 1], DOWN: Dir = [0, 0, -1], EAST: Dir = [1, 0, 0];
const water = (at: Dir, dir: Dir, cls: string, size: number, name: string) => ({ at, dir, domain: 'pipe', cls, size, name });
const air = (at: Dir, dir: Dir, cls: string, size: number, name: string) => ({ at, dir, domain: 'air', cls, size, name });

const equip = { cat: 'mechEquip', mat: 'm-equip', offset: 0 };
export const EQUIPMENT: TypeRec[] = [
  { ...equip, id: 'me-chiller', family: 'Chiller - Water Cooled', name: '700 kW', shape: 'box', w: 4200, d: 1600, h: 2100,
    conns: [water([-1700, 0, 2100], UP, 'HydronicSupply', 150, 'Chilled Water Out'), water([-900, 0, 2100], UP, 'HydronicReturn', 150, 'Chilled Water In'),
      water([900, 0, 2100], UP, 'HydronicSupply', 150, 'Condenser Water In'), water([1700, 0, 2100], UP, 'HydronicReturn', 150, 'Condenser Water Out')] },
  { ...equip, id: 'me-chiller-air', family: 'Chiller - Air Cooled', name: '150 kW', shape: 'box', w: 4000, d: 2200, h: 2400, offset: 300,
    conns: [water([-1200, -1100, 500], [0, -1, 0], 'HydronicSupply', 100, 'Chilled Water Out'),
      water([1200, -1100, 500], [0, -1, 0], 'HydronicReturn', 100, 'Chilled Water In')] },
  { ...equip, id: 'me-pump', family: 'Pump - End Suction', name: '1200 x 500', shape: 'pump', w: 1200, d: 500, h: 900,
    conns: [water([300, 0, 900], UP, 'HydronicSupply', 150, 'Discharge'), water([457, 0, 300], EAST, 'HydronicReturn', 150, 'Suction')] },
  { ...equip, id: 'me-booster', family: 'Pump - Booster Set', name: '1000 x 450', shape: 'pump', w: 1000, d: 450, h: 800,
    conns: [water([250, 0, 800], UP, 'DomesticColdWater', 65, 'Discharge')] },
  { ...equip, id: 'me-firepump', family: 'Pump - Fire', name: '1400 x 600', shape: 'pump', w: 1400, d: 600, h: 1000,
    conns: [water([350, 0, 1000], UP, 'FireProtectionWet', 100, 'Discharge')] },
  { ...equip, id: 'me-gas', family: 'Medical Gas Plant', name: 'Manifold - 1200 x 700', shape: 'box', w: 1200, d: 700, h: 1700,
    conns: [water([0, 0, 1700], UP, 'MedicalGas', 32, 'Outlet')] },
  { ...equip, id: 'me-tank', family: 'Water Tank', name: '20 000 L', shape: 'tank', w: 4000, d: 2600, h: 2200, conns: [] },
  { ...equip, id: 'me-tower', family: 'Cooling Tower', name: '900 kW', shape: 'box', w: 3000, d: 3000, h: 3200, offset: 500,
    conns: [water([-900, -1500, 2600], [0, -1, 0], 'HydronicReturn', 150, 'Water In'),
      water([900, -1500, 400], [0, -1, 0], 'HydronicSupply', 150, 'Water Out')] },
  { ...equip, id: 'me-ahu-12', family: 'Air Handling Unit', name: 'AHU - 6000 L/s', shape: 'ahu', w: 6000, d: 2200, h: 2200, offset: 300,
    conns: [air([3000, 0, 1100], EAST, 'SupplyAir', 1000, 'Supply Air'), air([1200, 0, 2200], UP, 'ReturnAir', 1000, 'Return Air'),
      water([-600, -1100, 500], [0, -1, 0], 'HydronicSupply', 80, 'Chilled Water In'),
      water([-200, -1100, 500], [0, -1, 0], 'HydronicReturn', 80, 'Chilled Water Out')] },
  { ...equip, id: 'me-fan', family: 'Exhaust Fan', name: '1500 L/s', shape: 'box', w: 1400, d: 1400, h: 1200, offset: 300,
    conns: [air([700, 0, 600], EAST, 'ExhaustAir', 600, 'Inlet')] },
  { id: 'ee-board', cat: 'elecEquip', family: 'Main Switchboard', name: '800 x 600 Section', shape: 'panel', w: 800, d: 600, h: 2100, mat: 'm-equip',
    offset: 0 },
  { id: 'ee-rack', cat: 'elecEquip', family: 'Data Rack', name: '600 x 1000', shape: 'box', w: 600, d: 1000, h: 2100, mat: 'm-equip', offset: 0 },
  // (what hangs on a wall is joined to its pipes inside the wall, or in the services duct behind it)
  { id: 'pf-gas', cat: 'plumbFixture', family: 'Medical Gas Outlet', name: 'Wall', shape: 'box', w: 90, d: 50, h: 120, mat: 'm-device', offset: 1500,
    conns: [water([0, -75, 60], UP, 'MedicalGas', 15, 'Inlet')] },
  { id: 'cdt-wall', cat: 'conduit', family: 'Conduit', name: 'EMT - In Wall', mat: 'm-conduit', bend: 6, d: 25 },
  { id: 'pf-wc-duct', cat: 'plumbFixture', family: 'Water Closet', name: 'Wall Hung - On Services Duct', shape: 'wc', w: 380, d: 560, h: 400,
    mat: 'm-porcelain', offset: 0, flow: 0.1,
    conns: [water([0, 445, 1000], UP, 'DomesticColdWater', 15, 'Cold Water'), water([0, 445, 300], DOWN, 'Sanitary', 100, 'Sanitary')] },
  { id: 'pf-basin-duct', cat: 'plumbFixture', family: 'Wash Basin', name: '550 x 450 - On Services Duct', shape: 'basin', w: 550, d: 450, h: 850,
    mat: 'm-porcelain', offset: 0, flow: 0.1, conns: [water([-80, -390, 600], UP, 'DomesticColdWater', 15, 'Cold Water'),
      water([80, -390, 600], UP, 'DomesticHotWater', 15, 'Hot Water'),
      water([0, -390, 500], DOWN, 'Sanitary', 40, 'Waste')] },
];

const system = (id: string, name: string, abbr: string, cls: string, color: string) => (
  { id: `sys-${id}`, cat: 'pipeSystem', name, abbr, cls, color, mat: `m-sys-${id}` });
export const SYSTEMS: TypeRec[] = [
  system('cws', 'Condenser Water Supply', 'CWS', 'HydronicSupply', '#1f6f8b'),
  system('cwr', 'Condenser Water Return', 'CWR', 'HydronicReturn', '#4aa3b8'),
  system('o2', 'Medical Oxygen', 'O2', 'MedicalGas', '#e0a100'),
  system('ma', 'Medical Air', 'MA', 'MedicalGas', '#5a5f66'),
  system('vac', 'Medical Vacuum', 'VAC', 'MedicalGas', '#e8d23a'),
];
// (what runs down inside walls is drawn without outlines, which would show through the wall's face)
const plain = (id: string, name: string, color: string, inWall: boolean): MaterialRec => (
  { id, name, color, cut: 'solid', cls: 'Metal', ...(inWall ? { edges: false } : {}) });
export const SYSTEM_MATERIALS: MaterialRec[] = [...SYSTEMS.map((s) => plain(String(s.mat), `System - ${s.name}`, String(s.color), s.cls === 'MedicalGas')),
  plain('m-conduit', 'Conduit, Galvanized', '#a9afb2', true)];
