// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-09-solids-face-outward', 1, 'An elbow onto a run too short for its bend (a short drop to a diffuser) no longer folds'
    + ' through itself on the inside of the bend: it keeps a radius of at least half the duct or pipe across, and reaches past'
    + ' the short run. The branch of a tee is no longer inside out in an IFC export where its run was drawn towards the tee.'],
  ['2026-12-02-review-fixes', 15, 'Mirror turns MEP fixtures and equipment over as a mirror would, in place and as a copy: a water closet or a basin keeps its back where the mirror puts it, against its wall, with its pipe connections there too (before, it came out facing the other way), and a fixture from a library comes out as its mirror image.'],
  ['2026-11-07-mep-tab', 0, 'The Services tab is now called MEP. It has the same tools as before: ducts, pipes, cable trays, conduits, fixtures, equipment and the Systems Explorer.'],
];
