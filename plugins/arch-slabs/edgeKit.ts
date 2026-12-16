// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The built-in edge sections and the Edge Profile types made of them, loaded into a project's kit
// on first use (profileContent in plugins/profiles/profiles.js).
// An edge section: x away from the slab, y up, origin on the slab's edge.
import { profileType } from '../profiles/profiles.js';

const EDGE_FAMILY = 'Edge Section';
export const EDGE_SECTIONS = [
  profileType('pf-edge-upstand', 'edge', EDGE_FAMILY, 'Upstand 150 x 300mm', { outer: [[-150, 0], [0, 0], [0, 300], [-150, 300]] }),
  profileType('pf-edge-downstand', 'edge', EDGE_FAMILY, 'Downstand 300 x 450mm', { outer: [[-300, -450], [0, -450], [0, 0], [-300, 0]] }),
  profileType('pf-edge-fascia', 'edge', EDGE_FAMILY, 'Fascia 50 x 300mm', { outer: [[0, -250], [50, -250], [50, 50], [0, 50]] }),
  profileType('pf-edge-drip', 'edge', EDGE_FAMILY, 'Drip Edge 100 x 75mm', { outer: [[0, -75], [60, -75], [60, -55], [80, -55], [80, -75], [100, -75], [100, 0], [0, 0]] }),
  profileType('pf-edge-recess', 'edge', EDGE_FAMILY, 'Recess 100 x 50mm', { outer: [[-100, -50], [0, -50], [0, 0], [-100, 0]] }),
];
export const EDGE_TYPES = [
  { id: 'ep-upstand', cat: 'slabEdge', family: 'Edge Profile', name: 'Upstand 150 x 300', profile: 'pf-edge-upstand', at: 'top', mat: 'm-concrete' },
  { id: 'ep-downstand', cat: 'slabEdge', family: 'Edge Profile', name: 'Downstand 300 x 450', profile: 'pf-edge-downstand', at: 'bottom', mat: 'm-concrete' },
  { id: 'ep-fascia', cat: 'slabEdge', family: 'Edge Profile', name: 'Fascia 50 x 300', profile: 'pf-edge-fascia', at: 'top', mat: 'm-alum' },
  { id: 'ep-drip', cat: 'slabEdge', family: 'Edge Profile', name: 'Drip Edge 100 x 75', profile: 'pf-edge-drip', at: 'bottom', mat: 'm-concrete' },
  { id: 'ep-recess', cat: 'slabEdge', family: 'Edge Profile', name: 'Recess 100 x 50', profile: 'pf-edge-recess', at: 'top', cut: true, mat: 'm-concrete' },
];
