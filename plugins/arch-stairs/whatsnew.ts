// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-30-railings-turn-with-the-stair', 0, 'Railings on a stair that turns now follow the edge of its landing. Before,'
    + ' they cut across the landing, where people walk. Their balusters now reach down to the treads.'],
  ['2026-12-30-railings-turn-with-the-stair', 1, 'The steel sides of a stringer stair now go on round its landings and meet'
    + ' the next flight and the floor. Before, they stopped at each landing.'],
  ['2026-12-02-fixes', 6, 'Import IFC makes each flight of a stair as long as its risers make it, from the start of its walking line: a file whose walking lines run on to the landing, as some programs write them, no longer gives a flight one riser too many and a later one too few.'],
  ['2026-12-02-fixes', 0, 'A stair with a run of one riser (the last run, when one riser is left for it) comes back as a stair when its IFC file is imported, instead of as imported geometry: the walking line of that flight goes over its one step.'],
  ['2026-12-01-ifc-types-come-back', 12, 'Import IFC reads a stair the app exported back as a stair of its type: its runs, storeys, width and landings, and its type\'s risers, treads, waist, landing, nosing and materials. Each flight is written with its walking line, and the stair with an IFC stair type, so other programs see them too.'],
  ['2026-11-17-review-fixes', 14, 'Maximum Riser Height and Minimum Tread Depth refuse values below 50 mm, such as a height typed in metres, which made a stair of thousands of risers.'],
];
