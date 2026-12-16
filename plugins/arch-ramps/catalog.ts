// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Ramp types: maxSlope is "Maximum Slope (1 : x)", maxRun the "Maximum Run
// Length" before a landing is needed; shape 'thick' is a sloped slab of the thickness, 'solid' is
// filled down to the base; railings puts a railing on both sides when the ramp is drawn.
export const RAMP_TYPES = [
  { id: 'rp-c12', cat: 'ramp', family: 'Ramp', name: 'Ramp - Concrete 1:12', maxSlope: 12, maxRun: 9000, width: 1200, thickness: 150, shape: 'thick', function: 'Interior', mat: 'm-concrete', railings: true },
  { id: 'rp-ext15', cat: 'ramp', family: 'Ramp', name: 'Ramp - Exterior Accessible 1:15', maxSlope: 15, maxRun: 9000, width: 1500, thickness: 200, shape: 'solid', function: 'Exterior', mat: 'm-concrete', railings: true },
  { id: 'rp-veh8', cat: 'ramp', family: 'Ramp', name: 'Ramp - Vehicular 1:8', maxSlope: 8, maxRun: 30000, width: 3600, thickness: 250, shape: 'thick', function: 'Exterior', mat: 'm-concrete', railings: false },
];
