// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The stair types a new project starts with.
export const STAIR_TYPES = [
  { id: 'st-rcc', cat: 'stair', family: 'Concrete Stair', name: 'Concrete Monolithic - 175 riser', maxRiser: 175, tread: 250, width: 1200, waist: 150, landingThk: 150, mat: 'm-concrete', nosing: 0 },
  { id: 'st-res', cat: 'stair', family: 'Concrete Stair', name: 'Residential - 190 riser', maxRiser: 190, tread: 250, width: 1000, waist: 125, landingThk: 125, mat: 'm-concrete', nosing: 0 },
  { id: 'st-steel', cat: 'stair', family: 'Stringer Stair', name: 'Steel Stringer - 180 riser', maxRiser: 180, tread: 280, width: 1100, waist: 0, landingThk: 100, mat: 'm-steel', treadMat: 'm-wood', nosing: 20 },
];
