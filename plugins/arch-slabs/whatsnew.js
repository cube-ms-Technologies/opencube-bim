// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new notes: [entry, place in it, text] (the entries are in src/ui/whatsnew.js).
export default [
  ['2026-12-04-told-what-could-not-be-drawn', 2, 'A slab whose recess could not be cut is listed in Model Checks with the reason. It is drawn without the '
    + 'recess, as before.'],
  ['2026-12-01-ifc-types-come-back', 1, 'Import IFC tells roof types apart as it does slab types, by their names and layers: two roof types as thick but named or made otherwise come back as two, not as the first of them.'],
  ['2026-11-20-tester-feedback-measure-locks-sheets', 1, 'Edge Profile picks slab edges in 3D views: point at a slab\'s edge and it lights up, even under a wall or beam, then click to add it. Edge Profiles and recesses can be selected and edited in 3D too.'],
  ['2026-11-17-review-fixes', 12, 'A ceiling grid spacing of 0 or less means no grid, and a grid too dense to see is not drawn. Grid Spacing no longer takes a value below 0.'],
  ['2026-11-14-facades-roofs-phases-spaces', 4, 'Edge Profile (EP) on Architecture > Elements: click edges of slabs in a plan or 3D, top or bottom, and a profile runs along them with mitred corners. It comes with an upstand, a downstand, a fascia, a drip edge and a recess that cuts into the slab, and follows the slab when it changes.'],
  ['2026-11-13-select-switches-shapes-symbols-locks', 3, 'Pick Room for slabs and ceilings: click inside a room enclosed by walls and its outline, with any holes, becomes the boundary. A new ceiling starts in Pick Room.'],
  ['2026-11-13-select-switches-shapes-symbols-locks', 4, 'Edit Shape (ES) for slabs: give a slab\'s corners heights, add drains or peaks inside it, and the top falls straight between them. Tick Variable for a layer in the slab type\'s build-up and that layer thickens or thins while the underside stays flat; Properties then shows the thinnest and thickest. IFC export still writes the slab flat.'],
  ['2026-11-17-review-fixes', 37, 'Slabs and ceilings (and rafts, and roofs drawn by outline) whose outline crosses itself, or whose holes cross the outline, lie outside it or overlap, are now made of the area they actually enclose, and Model Checks points them out.'],
];
