// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new of this plugin: its notes in the app's entries, [entry, place in it, text]
// (src/ui/whatsnew.js has the entries; a build shows a note where its plugin is loaded).
export default [
  ['2026-12-09-object-editor-keys', 0, 'With the Object Editor minimised to its bar, or floating while you work in the project, the project\'s keys'
    + ' work: Escape ends Place Object, and Ctrl+Z, Delete and the other shortcuts act on the model. Before, they did nothing until'
    + ' the editor was closed.'],
  ['2026-12-01-ifc-types-come-back', 6, 'An arc in an object\'s plan symbol whose angles come out far beyond a turn no longer stops the page: it is drawn within one turn.'],
  ['2026-11-20-tester-feedback-measure-locks-sheets', 8, 'The Object Editor and Custom Objects pick materials from the searchable material list.'],
  ['2026-11-14-facades-roofs-phases-spaces', 11, 'Edit Object on a built-in door, window or piece of furniture now opens an editable copy in the Object Editor, the same shape driven by its sizes. Change its forms and properties, then Add to Project, and the elements you had selected switch to it.'],
  ['2026-11-07-walk-and-a-tidier-ribbon', 4, 'Place Object and Custom Object are two buttons side by side in the Objects panel (Architecture and Structure), instead of one button with a drop-down.'],
  ['2026-11-06-object-editor', 0, 'Minimise the Object Editor to a bar at the bottom left and carry on with the model; Restore picks the object up where you left it, and Add to Project works from the bar too. It can also float as a window over the project: drag its header and resize it from the corner.'],
  ['2026-11-06-object-editor', 1, 'More forms: Blend, Revolve and Sweep join Extrusion, Box and Cylinder, and Make voids turns any of them into a void that cuts the solids. Sketch them in the Plan, Front or the new Right view; Shift keeps lines square and Enter finishes.'],
  ['2026-11-06-object-editor', 2, 'A ribbon like the project\'s, the forms listed under Solids, Voids and Plan Symbols with a show/hide eye, and Properties on the right for the selected form, or the type\'s values when nothing is selected. Click forms in the 3D view to select them, and jump to Iso, Top, Front or Right.'],
  ['2026-11-06-object-editor', 3, 'Undo and Redo (Ctrl+Z, Ctrl+Y) for everything in the editor. Drag forms even when their positions are formulas (they stay formulas), make mirrored copies, and Move by a typed distance.'],
  ['2026-11-06-object-editor', 4, 'Object Types shows every property against every type in columns, so types can be compared and changed side by side.'],
  ['2026-11-06-tester-feedback', 5, 'Custom Object (Architecture > Place Object ▼): choose the object\'s layer and its properties first, then model with extrusions, blends, revolves, sweeps and voids in the project. The result behaves as its layer in schedules, graphics and IFC.'],
  ['2026-11-04-tester-feedback', 8, 'Edit Object on a built-in object, such as most doors and windows, now opens its Type Settings instead of a warning.'],
];
