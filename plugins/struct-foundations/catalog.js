// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The footing types a new project starts with: pads, strips and rafts.
export const FOOTING_TYPES = [
  { id: 'fd-1500', cat: 'footing', family: 'Pad Footing - Rectangular', form: 'isolated', name: '1500 x 1500 x 450mm', w: 1500, l: 1500, thk: 450, mat: 'm-concrete' },
  { id: 'fd-1800', cat: 'footing', family: 'Pad Footing - Rectangular', form: 'isolated', name: '1800 x 1800 x 500mm', w: 1800, l: 1800, thk: 500, mat: 'm-concrete' },
  { id: 'fd-2400', cat: 'footing', family: 'Pad Footing - Rectangular', form: 'isolated', name: '2400 x 2400 x 600mm', w: 2400, l: 2400, thk: 600, mat: 'm-concrete' },
  { id: 'fd-wall600', cat: 'footing', family: 'Strip Footing', form: 'wall', name: '600 x 300mm', width: 600, thk: 300, mat: 'm-concrete' },
  { id: 'fd-wall900', cat: 'footing', family: 'Strip Footing', form: 'wall', name: '900 x 300mm', width: 900, thk: 300, mat: 'm-concrete' },
  { id: 'fd-raft600', cat: 'footing', family: 'Raft', form: 'slab', name: 'Raft 600mm', thk: 600, mat: 'm-concrete' },
  { id: 'fd-raft300', cat: 'footing', family: 'Raft', form: 'slab', name: 'Raft 300mm', thk: 300, mat: 'm-concrete' },
];
