// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-04-told-what-could-not-be-drawn', 4, 'A terrain whose grading could not be worked out is listed in Model Checks with the reason (it is drawn '
    + 'ungraded, as before), and so is one whose surface could not be made from its points, which is not drawn.'],
  ['2026-12-02-review-fixes', 18, 'Import Survey Points, with a survey already imported, moves the next by the same amount (the project\'s survey point), so a survey of the land next door lands beside the first, and a Coordinate Label on it reads its own northings and eastings; the import\'s Move choice says so. Before, each survey was moved near the project\'s zero on its own, and they landed on top of each other.'],
  ['2026-12-02-review-fixes', 9, 'Import Survey Points, moving the survey near the project\'s zero, makes where it moved it from the project\'s survey point if it has none, so a Coordinate Label on the terrain reads the survey\'s own northings and eastings. Before, it read them from zero.'],
  ['2026-12-01-review-fixes', 2, 'Import Survey Points reads files whose points are named (TP1, CP-04) in the columns you choose. Before, a name moved the other values a column along, and the terrain came out empty without a word.'],
];
