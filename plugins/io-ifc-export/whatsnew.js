// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-04-ifc-layer-set-names', 0, 'An exported IFC file names the layers of a wall, floor, roof or ceiling type that has no family by the type\'s name.'
    + ' Before, they were named "undefined:" and the type\'s name.'],
  ['2026-12-01-ifc-types-come-back', 8, 'Saving as an IFC project file no longer fails for a project with a furniture object where placed objects are not loaded: the object is kept with the project\'s data, and opens again with it.'],
  ['2026-12-01-ifc-types-come-back', 7, 'An exported IFC file has the project\'s true north, as set with its location, instead of north always straight up. The site\'s latitude and longitude are always written in range: one a millionth of a second short of a whole second came out as a million millionths, which IFC does not allow.'],
];
