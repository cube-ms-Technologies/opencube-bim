// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-21-detailed-custom-objects', 0, 'A custom object with many thousands of faces is made, and drawn in plan, in about a second.'
    + ' Before, one near the limit stopped the page for half a minute each time a plan of it was drawn. Plans of ordinary objects are'
    + ' the same as before. An object whose outlines cross more than 50,000 times is drawn in plan only where it is cut, and Model'
    + ' Checks says why.'],
  ['2026-12-21-detailed-custom-objects', 1, 'Custom objects of more than 20,000 faces each may have 300,000 faces together in one project. Those'
    + ' past that are not drawn, and Model Checks lists each with the reason. Objects of fewer faces are always drawn, however many'
    + ' there are.'],
  ['2026-12-17-slow-outlines-and-forms', 1, 'A custom object\'s form may have up to 100,000 faces: a revolve, sweep or extrusion'
    + ' of more is refused, and says how many it would have. So is a sketch whose loops cross one another more than 1,000 times.'
    + ' Before, such an object could freeze the app for minutes as it was opened.'],
  ['2026-12-02-review-fixes', 16, 'Mirror turns a custom object over as a mirror would, in place and as a copy: one that is not the same both sides comes out as its mirror image, and is edited in place as it shows. Before, it came out turned.'],
];
