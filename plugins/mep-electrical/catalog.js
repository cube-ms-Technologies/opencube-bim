// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Electrical content: the types of cable trays, conduits, light fixtures, outlets and electrical equipment, and the type each class starts with.
export const ELECTRICAL_TYPES = [
  // cable trays
  { id: 'tt-ladder', cat: 'cableTray', family: 'Cable Tray', name: 'Ladder Cable Tray', shape: 'channel', mat: 'm-galv', bend: 1.0, w: 300, h: 100 },
  { id: 'tt-solid', cat: 'cableTray', family: 'Cable Tray', name: 'Solid Bottom Cable Tray', shape: 'channel', mat: 'm-galv', bend: 1.0, w: 450, h: 100 },
  // conduits
  { id: 'cdt-emt', cat: 'conduit', family: 'Conduit', name: 'EMT', mat: 'm-steel', bend: 6, d: 25 },
  { id: 'cdt-pvc', cat: 'conduit', family: 'Conduit', name: 'Rigid PVC', mat: 'm-pvc', bend: 6, d: 25 },
  // lighting
  { id: 'lf-troffer', cat: 'lightFixture', family: 'Troffer - LED', name: '600 x 600 - 36W', shape: 'troffer', w: 600, d: 600, h: 80, mat: 'm-lightlens', offset: 2700, load: 36 },
  { id: 'lf-down', cat: 'lightFixture', family: 'Downlight - LED', name: '150 dia - 12W', shape: 'downlight', w: 150, d: 150, h: 120, mat: 'm-lightlens', offset: 2700, load: 12 },
  { id: 'lf-linear', cat: 'lightFixture', family: 'Linear Pendant - LED', name: '1200 x 75 - 40W', shape: 'linear', w: 1200, d: 75, h: 60, mat: 'm-lightlens', offset: 2500, load: 40 },
  // outlets and switches
  { id: 'ef-socket', cat: 'elecFixture', family: 'Receptacle', name: 'Duplex - 16A', shape: 'socket', w: 86, d: 40, h: 86, mat: 'm-device', offset: 300, load: 180 },
  { id: 'ef-switch', cat: 'elecFixture', family: 'Lighting Switch', name: 'Single Pole', shape: 'switch', w: 86, d: 40, h: 86, mat: 'm-device', offset: 1200, load: 0 },
  { id: 'ef-data', cat: 'elecFixture', family: 'Data Outlet', name: 'Cat 6 - Double', shape: 'data', w: 86, d: 40, h: 86, mat: 'm-device', offset: 300, load: 0 },
  // electrical equipment
  { id: 'ee-panel', cat: 'elecEquip', family: 'Panelboard', name: 'DB - 12 Way', shape: 'panel', w: 500, d: 150, h: 700, mat: 'm-equip', offset: 1200 },
];

export const ELECTRICAL_DEFAULTS = { cableTray: 'tt-ladder', conduit: 'cdt-emt', lightFixture: 'lf-troffer', elecFixture: 'ef-socket', elecEquip: 'ee-panel' };

// The nominal sizes of conduits (mm).
export const CONDUIT_SIZES = [16, 20, 25, 32, 40, 50, 63];
