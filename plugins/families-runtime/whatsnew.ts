// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-17-slow-outlines-and-forms', 1, 'A custom object\'s form may have up to 100,000 faces: a revolve, sweep or extrusion'
    + ' of more is refused, and says how many it would have. So is a sketch whose loops cross one another more than 1,000 times.'
    + ' Before, such an object could freeze the app for minutes as it was opened.'],
  ['2026-12-02-review-fixes', 16, 'Mirror turns a custom object over as a mirror would, in place and as a copy: one that is not the same both sides comes out as its mirror image, and is edited in place as it shows. Before, it came out turned.'],
];
