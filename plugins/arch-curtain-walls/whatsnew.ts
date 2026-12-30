// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new notes: [entry, place in it, text] (the entries are in src/ui/whatsnew.js).
export default [
  ['2026-12-30-long-terrains-and-detailed-facades', 2, 'A glazed facade with many panels and an outline of thousands of points is worked out in well under'
    + ' a second. Before, it could stop the page for a minute or more each time it was drawn. Its panels are the same as before. An outline whose edges'
    + ' run through more panels than can be worked out is drawn as a plain curtain wall, and Model Checks says why.'],
  ['2026-12-30-long-terrains-and-detailed-facades', 3, 'A glazed facade set in a wall is held to the same limits where its outline is cut from the wall.'
    + ' One that crosses itself more than 1,000 times is not drawn, the wall is drawn without that opening, and Model Checks lists both with the reason.'
    + ' Before, such a file could stop the page for two minutes with no message.'],
  ['2026-12-04-told-what-could-not-be-drawn', 3, 'A glazed facade whose grid could not be laid out is listed in Model Checks with the reason. It is drawn as '
    + 'a plain curtain wall, as before.'],
  ['2026-11-17-review-fixes', 16, 'Facade grid lines closer than 50 mm are not drawn, instead of taking minutes, and the 3D view redraws a facade when its type changes.'],
  ['2026-11-14-facades-roofs-phases-spaces', 0, 'Glazed facades have a real grid now. In Type Settings each direction has its own layout (Every Spacing, Number of Lines, Equal Up to Spacing or None) and where it is measured from. Profile bars can take any profile from Profiles or stay a rectangle, with bars round the border, and panels can be glass, solid or empty. Select a facade and use Edit Facade Grid (FG) to add, drag or delete grid lines, give a line its own profile bar or none, and set each panel.'],
  ['2026-11-14-facades-roofs-phases-spaces', 1, 'Segments On/Off (AS) on the Selected: Glazed Facades tab: click a piece of a grid line between two crossings to take it out with its profile bar, and the panels either side become one. Click the dashed piece to put it back.'],
  ['2026-11-14-facades-roofs-phases-spaces', 2, 'Edit Wall Outline now works on glazed facades. Draw a gable, a slope or an opening and the grid, panels and profile bars are clipped to it, with a profile bar along the new outline. A facade set into a wall cuts the same shape out of the wall.'],
];
