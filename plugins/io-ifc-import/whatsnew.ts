// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-30-long-terrains-and-detailed-facades', 4, 'What an IFC file may ask Import IFC to build now depends on its size: 10,000 items and 20,000'
    + ' triangles for each kilobyte, and at least 100,000 items and 400,000 triangles whatever its size. A file of 9 KB that placed 4.6 million boxes'
    + ' stopped the page for 40 seconds, and is now refused at once, with the element and the limit named. The densest of fifty sample files from other'
    + ' programs asks for one item and 55 triangles a kilobyte.'],
  ['2026-12-30-long-terrains-and-detailed-facades', 5, 'Import IFC builds a solid once where a shape lists many solids made of the same faces in the same'
    + ' style, and says so. A file with 20,000 of them stopped the page for half a minute, and now opens in about a second.'],
  ['2026-12-18-ifc-project-file-refused-whole', 0, 'An IFC project file holding an element another program added whose geometry is more than'
    + ' can be built is not opened, and the project you have open stays as it was. Before, the file opened without that'
    + ' element, and saving it then wrote the file back without it.'],
  ['2026-12-17-ifc-shapes-repeating-an-item', 0, 'Import IFC builds an item that a shape lists more than once, at the same place, only once,'
    + ' and says so: a file whose terrain listed one surface 20,000 times stopped the page for half a minute, and now opens'
    + ' in about a second. A file whose shapes list more than 100,000 items in one shape or 5,000,000 in all, or whose'
    + ' geometry has more than 10,000,000 triangles in one element or 30,000,000 in all, is refused with the element named,'
    + ' and the project is left as it was.'],
  ['2026-12-09-files-that-stopped-the-app', 1, 'An IFC file whose arc is trimmed at an angle far beyond a turn only once the file\'s'
    + ' angle unit is applied (a unit of 1e300 radians, say), or that writes a point inside an arc\'s trims, no longer stops'
    + ' the import: the arc is read within one turn, and a point written there is left out.'],
  ['2026-12-02-fixes', 5, 'Import IFC takes a wall, slab or roof type the project has only where its layers have the same core as well: one of the same name and layers but another core is no longer taken for the file\'s, which comes in beside it with its own core.'],
  ['2026-12-02-fixes', 1, 'A wall, slab or roof type exported to IFC comes back with the core it had when the file is imported. A core that is not the type\'s first structure layer, or that is several layers, was taken to be its first structure layer, and a wall drawn on its core\'s centre or face could come back drawn on another line.'],
  ['2026-12-01-ifc-types-come-back', 10, 'Import IFC reads the property sets an IFC type carries, where other programs often put them: a wall whose type says it is external or load-bearing (Pset_WallCommon) comes in so, and an imported object keeps its type\'s properties.'],
  ['2026-12-01-ifc-types-come-back', 9, 'Import IFC takes a wall, slab or roof type the project has only where both its name and its layers are the same: types made the same but named otherwise come back as themselves, not as the first of them.'],
  ['2026-12-01-ifc-types-come-back', 5, 'An IFC file with an arc trimmed at an angle far beyond a turn no longer stops the import: the arc is read within one turn, and one whose angles are too large to work with is left out.'],
  ['2026-12-01-ifc-types-come-back', 4, 'Import IFC converts a large file to native elements without running the browser tab out of memory: the file is read as it is, not first copied as text twice over, which stopped the tab at about 100 MB.'],
  ['2026-12-01-ifc-types-come-back', 3, 'Import IFC gives a material it adds the colour, transparency and class the file gives it, instead of guessing them from words in its name: a material whose name says nothing of what it is no longer comes in grey.'],
  ['2026-11-20-large-ifc-and-federated-models', 0, 'Import IFC shows each step in a progress panel with a busy cursor and Cancel. An import as a reference (and Link Model of an IFC file) reads the file in the background, so the page keeps responding.'],
  ['2026-11-20-large-ifc-and-federated-models', 1, 'Choose several IFC files at once (one per discipline): they import one after another into the same project, each one undoable, with a summary per file and the reason if one fails. .ifczip files open too.'],
  ['2026-11-17-review-fixes', 18, 'A file that is not an IFC file, or one cut short, is refused at once instead of freezing the app. An element another program copied, its property sets and all, is read as something added.'],
  ['2026-11-17-review-fixes', 28, 'If an IFC file did not finish opening last time (the page may have stopped responding), opening it again offers to read it in the background first. This takes longer, but the page keeps responding, and a file that cannot be read is refused with the reason instead of stopping the page.'],
];
