// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-02-review-fixes', 20, 'A text or a block\'s attribute in a DXF drawn upside down (mirror writing, seen from above) is drawn in its place and reading forwards: running back along its line from where it ends. Before, it was drawn on the other side of its point, and one at an angle was turned the other way.'],
  ['2026-12-02-review-fixes', 7, 'A DXF drawn upside down (as some programs save a mirrored drawing) links where it was drawn: its blocks at their points and turned as drawn, and its ellipses, splines and multiline texts where the file puts them. Before, its blocks were drawn turned the other way at the wrong side, and those others mirrored.'],
  ['2026-12-01-review-fixes', 1, 'Rotate and Mirror turn a linked DXF with what is around it: before, they only moved it. Mirrored, its texts still read forwards.'],
];
