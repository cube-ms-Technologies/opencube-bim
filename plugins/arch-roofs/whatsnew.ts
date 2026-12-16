// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new notes: [entry, place in it, text] (the entries are in src/ui/whatsnew.js).
export default [
  ['2026-12-01-ifc-types-come-back', 0, 'A roof exported to IFC carries its type\'s layers, so other programs see its build-up, and Import IFC brings each layer back as it was (its function, material and thickness, and which is the core) instead of one layer of the core\'s material.'],
  ['2026-11-17-review-fixes', 15, 'A roof slope of 90 degrees or more is refused, and one in a file is drawn at 89 degrees.'],
  ['2026-11-17-review-fixes', 27, "A sloped roof is now as thick as its type measured square to the slope, as it is built, instead of measured straight up. On a steep slope its top is a little higher than before."],
  ['2026-11-14-facades-roofs-phases-spaces', 3, 'Two more ways to make a roof, under the Roof button on Architecture > Elements. Roof by Profile (RX) draws the roof line in a section or elevation and runs it to a depth you can change later. Roof on Face (RU) lays a roof type on faces you click in 3D, such as the top of a mass, and follows them when the mass changes. Both work with roof types, schedules and Connect Top/Bottom.'],
];
