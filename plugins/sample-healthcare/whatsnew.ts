// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-29-sample-clinic', 0, 'There are two more sample projects, a clinic of two storeys and a hospital of seven levels, with their ducts,'
    + ' pipes, medical gases, sprinklers, cable trays and equipment modelled and joined up. Each has services plans for every'
    + ' storey, 3D views, sections and schedules, and everything in them can be changed. The start screen offers the clinic first.'],
  ['2026-12-29-sample-clinic', 1, 'The hospital is a large project, of about 17,000 elements: its whole model takes a few seconds to appear,'
    + ' and changes to its ducts and pipes take longer than in the clinic. The sample office is still there: File > Open Sample Office.'],
] satisfies [entry: string, at: number, text: string][];
