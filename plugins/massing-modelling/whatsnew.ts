// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-21-properties-in-use', 1, 'A mass\'s Properties no longer ask for its structure and window-to-wall ratio, which nothing'
    + ' in the app used. What a project has for them is kept in it.'],
  ['2026-12-21-properties-in-use', 2, 'Massing Settings\' first tab is called Location, and says what the site\'s position is for:'
    + ' Export IFC writes it, with true north. It no longer asks for a UTC offset, which nothing used; one a project has is kept.'],
  ['2026-12-09-files-that-stopped-the-app', 2, 'A mass has at most 1,000 floors in all, however many groups its floor stack lists: a'
    + ' project file that lists tens of thousands of them no longer runs the browser tab out of memory.'],
  ['2026-12-02-review-fixes', 21, 'A massing suggestion that changes a mass\'s floors gives what Floors in Properties gives: fewer floors than the groups below the top have takes the groups off from the top, so a ground floor of its own is kept. Before, the mass was given its first group\'s floors alone (three floors of shops, say, where the shops were the ground floor only).'],
  ['2026-12-02-fixes', 7, 'A latitude entered without a longitude is no longer exported to IFC as a site at longitude 0: as Massing Settings has it, the site is set once both are.'],
  ['2026-12-02-fixes', 4, 'Export IFC writes the true north set in Massing Settings (Location & Climate) where the site\'s latitude and longitude are not set too: it was left out until they were.'],
  ['2026-12-02-fixes', 2, 'Import IFC reads where the file says the project is: its site\'s latitude, longitude and elevation, and its true north, go to Massing Settings (Location & Climate) of a project that has none of its own. A project exported to IFC and imported again keeps its place and its north.'],
  ['2026-12-02-review-fixes', 13, 'A sketched mass with a courtyard, turned by a massing suggestion (Apply a Massing Suggestion, rotate), turns with its courtyard. Before, the courtyard stayed where it was, off the turned block.'],
  ['2026-12-02-review-fixes', 12, 'Floors in a mass\'s Properties gives as many floors as you ask on a mass of more than one group of floors (a podium and a tower): fewer than the podium has takes the tower off and the podium down. Before, the tower kept a floor, and 2 floors asked gave 4.'],
];
