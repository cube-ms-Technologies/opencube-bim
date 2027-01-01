// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new notes: [entry, place in it, text] (the entries are in src/ui/whatsnew.js).
export default [
  ['2027-01-01-ifc-wall-connections', 0, 'An exported IFC file, and a project saved as IFC, now say which walls join and at which end'
    + ' (IfcRelConnectsPathElements), so that other IFC programs can read the connections instead of working them out.'],
  ['2026-12-30-railings-turn-with-the-stair', 2, 'A wall type now has Wrap Layers at Openings and Wrap Layers at Ends. Its outer finish, its inner one'
    + ' or both then turn in round doors and windows, or at an open end, so that its insulation does not show there. In new projects the'
    + ' cavity wall wraps both at openings. The types in the projects you have stay as they are until you turn it on.'],
  ['2026-12-30-railings-turn-with-the-stair', 4, 'The 3D view no longer draws stray lines across a wall between windows that stand in a row.'],
  ['2026-12-09-edits-in-large-models', 0, 'Moving or changing a wall in a building of many storeys works out again only the walls that can'
    + ' join it, those whose heights overlap its own, instead of the walls in the same place on every storey. A wall that stands'
    + ' through two storeys still joins the walls of both.'],
  ['2026-12-01-ifc-types-come-back', 11, 'A wall type with no Function set goes to IFC as Exterior, as Properties shows it, and so do the doors and windows in its walls, where they went as interior.'],
  ['2026-12-01-ifc-types-come-back', 2, 'A wall type\'s Function goes with its walls to IFC, where other programs can show it, and Import IFC brings it back: a Retaining, Foundation, Soffit or Core-shaft wall type is no longer read back as Interior.'],
  ['2026-11-17-review-fixes', 22, 'Walls that end at one point in a T or a cross, such as a wall split where another meets it, now close the point: the walls running straight through go on as one, and rooms there are found.'],
  ['2026-11-17-review-fixes', 11, 'A slanted or tapered wall thinner than 10 mm now stands upright, instead of freezing the plan.'],
  ['2026-11-13-select-switches-shapes-symbols-locks', 2, 'Connect Top/Bottom now works with slabs and ceilings as well as roofs, and for a wall\'s bottom as well as its top: pick the walls, then the element. Where the wall is not under (or over) it, the wall keeps its own height, and it follows when that element moves or is shaped. Disconnect lets go of both.'],
  ['2026-11-07-title-block-cover-sheet', 4, 'Walls that lean in steeply (a tapering tower, a battered wall) now stay mitred at their corners all the way up, instead of running past the corner near the top.'],
  ['2026-11-04-tapered-walls-model-text', 0, 'Tapered Wall (Structure tab, and under Glazed Facade on the Architecture tab) draws retaining walls whose faces lean in: set each face\'s angle and whether the type\'s width is at the bottom or the top. It starts from the new Concrete Retaining Wall - 450mm type.'],
  ['2026-11-04-tapered-walls-model-text', 1, 'Any wall can be Tapered or Slanted (leaning, same thickness) from Cross-Section in Properties. Plans cut it at the cut height and show the wider foot beyond; sections cut it as a trapezoid; joins, doors and IFC follow the leaning faces.'],
  ['2026-11-04-tester-feedback', 6, 'A selected wall shows a small control at each end: click it to join that end or leave it unjoined, at that end only.'],
  ['2026-11-17-review-fixes', 41, 'Three or more walls that meet at one point at any angles, as in a Y, now join there without a gap, so the rooms between them are found.'],
];
