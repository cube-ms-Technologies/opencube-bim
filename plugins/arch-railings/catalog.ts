// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The railing types a new project starts with.
export const RAILING_TYPES = [
  { id: 'rl-1050', cat: 'railing', family: 'Railing', name: 'Handrail - 1050 Pipe', height: 1050, railDia: 50, balSpacing: 150, balSize: 20, mat: 'm-steel' },
  { id: 'rl-glass', cat: 'railing', family: 'Railing', name: 'Glass Panel - 1100', height: 1100, railDia: 50, glass: true, balSpacing: 1200, balSize: 40, mat: 'm-alum' },
  { id: 'rl-wall', cat: 'railing', family: 'Railing', name: 'Handrail on Wall - 900', height: 900, railDia: 45, onWall: true, reach: 60,
    balSpacing: 150, balSize: 20, mat: 'm-steel' },
];

// Railing types built on profiles, added to a project's kit of profiles on first use (profileContent).
export const PROFILE_RAILING_TYPES = [
  {
    id: 'rl-1100-mush', cat: 'railing', family: 'Railing', name: 'Guardrail - 1100 Mushroom + 2 Rails', height: 1100, railDia: 50, balSpacing: 1200, balSize: 40, mat: 'm-steel',
    topRailProfile: 'pf-rail-mushroom', rails: [{ name: 'Rail 1', h: 750, off: 0, profile: 'pf-rail-tube42' }, { name: 'Rail 2', h: 400, off: 0, profile: 'pf-rail-tube42' }], balProfile: 'pf-bal-flat40x12',
  },
  {
    id: 'rl-900-tube', cat: 'railing', family: 'Railing', name: 'Handrail - 900 Round Tube', height: 900, railDia: 42, balSpacing: 120, balSize: 20, mat: 'm-steel',
    topRailProfile: 'pf-rail-tube42', rails: [], balProfile: 'pf-bal-round25',
  },
];
