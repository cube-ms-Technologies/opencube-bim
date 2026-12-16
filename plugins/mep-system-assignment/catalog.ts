// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// System types (duct systems and piping systems) and the material a run of each takes: runs show
// their system's colour in plans and in 3D. `cls` is the system classification, which a
// component's connector names too.
export const SYSTEM_MATERIALS = [
  { id: 'm-sys-sa', name: 'System - Supply Air', color: '#5b9be0', cut: 'solid', cls: 'Metal' },
  { id: 'm-sys-ra', name: 'System - Return Air', color: '#d76aa8', cut: 'solid', cls: 'Metal' },
  { id: 'm-sys-ea', name: 'System - Exhaust Air', color: '#6dbb63', cut: 'solid', cls: 'Metal' },
  { id: 'm-sys-oa', name: 'System - Outdoor Air', color: '#4fb9b9', cut: 'solid', cls: 'Metal' },
  { id: 'm-sys-dcw', name: 'System - Domestic Cold Water', color: '#3a9d4c', cut: 'solid', cls: 'Metal' },
  { id: 'm-sys-dhw', name: 'System - Domestic Hot Water', color: '#d9532f', cut: 'solid', cls: 'Metal' },
  { id: 'm-sys-san', name: 'System - Sanitary', color: '#8c5a2b', cut: 'solid', cls: 'Plastic' },
  { id: 'm-sys-vent', name: 'System - Vent', color: '#a39232', cut: 'solid', cls: 'Plastic' },
  { id: 'm-sys-fp', name: 'System - Fire Protection', color: '#d62b2b', cut: 'solid', cls: 'Metal' },
  { id: 'm-sys-hws', name: 'System - Hydronic Supply', color: '#c23ea8', cut: 'solid', cls: 'Metal' },
  { id: 'm-sys-hwr', name: 'System - Hydronic Return', color: '#7b48c8', cut: 'solid', cls: 'Metal' },
];

export const SYSTEM_TYPES = [
  { id: 'sys-sa', cat: 'ductSystem', name: 'Supply Air', abbr: 'SA', cls: 'SupplyAir', color: '#2f7fd8', mat: 'm-sys-sa' },
  { id: 'sys-ra', cat: 'ductSystem', name: 'Return Air', abbr: 'RA', cls: 'ReturnAir', color: '#c2398f', mat: 'm-sys-ra' },
  { id: 'sys-ea', cat: 'ductSystem', name: 'Exhaust Air', abbr: 'EA', cls: 'ExhaustAir', color: '#3a9a35', mat: 'm-sys-ea' },
  { id: 'sys-oa', cat: 'ductSystem', name: 'Outdoor Air', abbr: 'OA', cls: 'OutdoorAir', color: '#139c9c', mat: 'm-sys-oa' },
  { id: 'sys-dcw', cat: 'pipeSystem', name: 'Domestic Cold Water', abbr: 'DCW', cls: 'DomesticColdWater', color: '#22863a', mat: 'm-sys-dcw' },
  { id: 'sys-dhw', cat: 'pipeSystem', name: 'Domestic Hot Water', abbr: 'DHW', cls: 'DomesticHotWater', color: '#d1401f', mat: 'm-sys-dhw' },
  { id: 'sys-san', cat: 'pipeSystem', name: 'Sanitary', abbr: 'SAN', cls: 'Sanitary', color: '#7a4a1e', mat: 'm-sys-san' },
  { id: 'sys-vent', cat: 'pipeSystem', name: 'Vent', abbr: 'V', cls: 'Vent', color: '#8f7d1c', mat: 'm-sys-vent' },
  { id: 'sys-fp', cat: 'pipeSystem', name: 'Fire Protection Wet', abbr: 'FP', cls: 'FireProtectionWet', color: '#d01c1c', mat: 'm-sys-fp' },
  { id: 'sys-hws', cat: 'pipeSystem', name: 'Hydronic Supply', abbr: 'HWS', cls: 'HydronicSupply', color: '#b02f98', mat: 'm-sys-hws' },
  { id: 'sys-hwr', cat: 'pipeSystem', name: 'Hydronic Return', abbr: 'HWR', cls: 'HydronicReturn', color: '#6a3bb8', mat: 'm-sys-hwr' },
];

/** System classification -> the system type for it. */
export const SYSTEM_BY_CLS = Object.fromEntries(SYSTEM_TYPES.map((s) => [s.cls, s.id]));

// What runs carry (their connector domain) -> the kind of system type they take, and the one a new run starts with.
export const SYSTEM_KIND: { [domain: string]: string } = { air: 'ductSystem', pipe: 'pipeSystem' };
export const DEFAULT_SYSTEM: { [domain: string]: string } = { air: 'sys-sa', pipe: 'sys-dcw' };
