// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-02-review-fixes', 8, 'A spot height, a Slope Indicator or a Coordinate Label\'s elevation on a slab with a shape of its own (a corner lowered with Edit Shape, a fall to a drain) reads the slab\'s top where it is. Before, it read the slab as flat at its highest: the same height everywhere, and no fall.'],
  ['2026-12-02-review-fixes', 2, 'In a section, a dimension to a wall\'s face or top, or to a slab\'s top or underside, follows that edge when the wall or slab is made thicker, higher or lower, not only when it moves. Both faces of one wall can be dimensioned there (its thickness), and so can the cut edges of slabs and roofs.'],
  ['2026-11-06-pdf-dxf-slope-labels', 7, 'Slope Indicator (SP) and Coordinate Label (CD) in Document > Dimensions: the fall of a roof, ramp, slab or the ground as 1 : x, a percentage or an angle, and a point\'s northing and easting from the survey point.'],
];
