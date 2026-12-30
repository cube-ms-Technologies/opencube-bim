// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-30-long-terrains-and-detailed-facades', 0, 'A long, narrow terrain, such as a corridor of many kilometres, again has a point along its'
    + ' boundary for each step of its survey. Since 17 December the points were spread more thinly there, and levels near the boundary could be out by'
    + ' tens of centimetres. Where a boundary is so much longer than its survey that its points are still spread out, Model Checks now says so.'],
  ['2026-12-30-long-terrains-and-detailed-facades', 1, 'A terrain boundary that crosses the triangles of its survey hundreds of thousands of times is not'
    + ' drawn, and Model Checks says why; one given as more than 1,000 shapes is refused as the project is opened. Before, such a file could stop the page'
    + ' for a minute.'],
  ['2026-12-18-crafted-files', 0, 'A terrain boundary with spikes that cross it more than 1,000 times is not drawn, and Model Checks'
    + ' says why. Before, such a boundary could keep the page busy for a minute or two.'],
  ['2026-12-17-terrain-boundaries', 1, 'A terrain whose boundary runs far from its survey points opens in a second or two.'
    + ' Before, a few survey points in a boundary hundreds of metres round could keep the page busy for half a minute and fill its memory, or stop it'
    + ' with an error. The points put along a boundary between its corners are spaced further apart where there would be more'
    + ' than 5,000; its corners are kept as they are.'],
  ['2026-12-17-terrain-boundaries', 2, 'A terrain whose boundary crosses itself more than 1,000 times is not drawn,'
    + ' and Model Checks says why. Import Survey Points refuses a file of more than 1,000,000 points.'],
  ['2026-12-04-told-what-could-not-be-drawn', 4, 'A terrain whose grading could not be worked out is listed in Model Checks with the reason (it is drawn '
    + 'ungraded, as before), and so is one whose surface could not be made from its points, which is not drawn.'],
  ['2026-12-02-review-fixes', 18, 'Import Survey Points, with a survey already imported, moves the next by the same amount (the project\'s survey point), so a survey of the land next door lands beside the first, and a Coordinate Label on it reads its own northings and eastings; the import\'s Move choice says so. Before, each survey was moved near the project\'s zero on its own, and they landed on top of each other.'],
  ['2026-12-02-review-fixes', 9, 'Import Survey Points, moving the survey near the project\'s zero, makes where it moved it from the project\'s survey point if it has none, so a Coordinate Label on the terrain reads the survey\'s own northings and eastings. Before, it read them from zero.'],
  ['2026-12-01-review-fixes', 2, 'Import Survey Points reads files whose points are named (TP1, CP-04) in the columns you choose. Before, a name moved the other values a column along, and the terrain came out empty without a word.'],
];
