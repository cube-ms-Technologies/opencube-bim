// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The built-in profile bars and facade type, loaded into a project's kit on first use
// (profileContent in plugins/profiles/profiles.js).
// A profile bar: x across the face, y through the facade (+ outside), centred on the grid line.
import { presetShape, profileType } from '../profiles/profiles.js';

const BAR_FAMILY = 'Bar Profile';
// A box section from the profiles plugin's presets (which always has rhs).
const box = (w        , h        , t        ) => {
  const s = presetShape('rhs', { w, h, t }, 'generic');
  if (!s) throw new Error('There is no profile preset rhs');
  return s;
};
export const BAR_PROFILES = [
  profileType('pf-bar-box50x150', 'bar', BAR_FAMILY, 'Box 50 x 150mm', box(50, 150, 3), { kind: 'rhs', w: 50, h: 150, t: 3 }),
  profileType('pf-bar-box60x200', 'bar', BAR_FAMILY, 'Box 60 x 200mm', box(60, 200, 4), { kind: 'rhs', w: 60, h: 200, t: 4 }),
  profileType('pf-bar-t60x150', 'bar', BAR_FAMILY, 'T 60 x 150mm', { outer: [[-10, -75], [10, -75], [10, 63], [30, 63], [30, 75], [-30, 75], [-30, 63], [-10, 63]] }),
  profileType('pf-bar-fin20x300', 'bar', BAR_FAMILY, 'Fin 20 x 300mm', { outer: [[-10, -75], [10, -75], [10, 225], [-10, 225]] }),
];
export const FACADE_TYPES = [
  {
    id: 'wt-cw3', cat: 'wall', family: 'Glazed Facade', name: 'Glazed Facade - Box Profile Bars', function: 'Exterior',
    curtain: {
      vLayout: 'max', vSpacing: 1500, vJust: 'start', hLayout: 'max', hSpacing: 1600, hJust: 'start',
      vBar: 'pf-bar-box60x200', hBar: 'pf-bar-box50x150', edgeBar: 'pf-bar-box60x200', mullionW: 60, mullionD: 200,
      mullionMat: 'm-alum', panelMat: 'm-glass', panelThk: 28, panelKind: 'glass', solidMat: 'm-alum', solidThk: 40,
    },
  },
];
