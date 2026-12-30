// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-30-railings-turn-with-the-stair', 5, 'The sample office, clinic and hospital are more carefully built: stairs with handrails that join,'
    + ' guard rails round stair openings, copings on parapets, walls that go down to the ground, and chairs that face their desks.'],
  ['2026-12-30-sample-models', 0, 'There are two more sample projects, a clinic of two storeys and a hospital of seven levels. Each has'
    + ' a glazed entrance hall under steel trusses, clad fronts, a concrete frame on its foundations and the ground around it,'
    + ' and ducts, pipes, medical gases, sprinklers, cable trays and equipment modelled and joined up. There are plans for every'
    + ' storey, 3D views, sections and schedules, and everything in them can be changed. Open sample model, on'
    + ' the start screen and in the File menu, offers them and the sample office.'],
  ['2026-12-30-sample-models', 1, 'The hospital is a large project, of about 18,000 elements: its whole model takes a few seconds to appear,'
    + ' and changes to its ducts and pipes take longer than in the clinic.'],
] satisfies [entry: string, at: number, text: string][];
