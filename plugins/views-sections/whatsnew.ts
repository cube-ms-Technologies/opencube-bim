// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-02-review-fixes', 6, 'After you open another copy of the same project, a section or elevation printed, exported as a PDF or a DXF, or placed elsewhere as lines shows the model beyond the cut of the project that is open. Before, it could show the lines of the copy opened first.'],
  ['2026-12-02-review-fixes', 3, 'A section with Clip View on draws the cut of walls, slabs and roofs inside its crop only, as it draws the model beyond, on screen, printed, in a PDF and in a DXF. Before, the cut of what ran on past the crop was drawn whole, far outside it.'],
];
