// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new: the older entries of the core's own, which src/ui/whatsnew.js lists after its newer ones. A new entry goes
// at the top of WHATS_NEW there; its oldest move to the top of this list as that file gets long.
import { APP_NAME, branding, themeNames } from './brand.js';
import { viewKinds } from '../kernel/api.js';
import type { CoreEntry } from './whatsnew.js';

/** Whether the edition has a view that holds others, a sheet: the notes that name sheets name them only then. */
export const sheets = () => viewKinds.values().some((d) => d.holds);

export const OLDER: CoreEntry[] = [
  {
    id: '2026-11-29-plain-names-neutral-sample',
    date: '2026-11-29',
    title: 'Plain names, a neutral sample, and an unset site',
    count: 3,
    notes: [
      [0, 'Materials and types have plain names that mean the same everywhere: Concrete Slab 150mm, Concrete Wall - 200mm, Metal - Steel, Porcelain Tile, Wood - Hardwood. A new project also starts with steel sections in plain sizes: I 300 x 150, H 300 x 300, C 200 x 75, L 75 x 75 x 8.'],
      [1, 'The sample project is a plain Sample Office, and a new project\'s site is Not set until you enter its latitude and longitude.'],
      [2, 'About says who makes the app and what files it saves projects as.'],
    ],
  },
  {
    id: '2026-11-28-opencube-mark',
    date: '2026-11-28',
    title: 'The openCUBE mark',
    count: 1,
    notes: [
      // (where the mark is in both: an edition's own logo or icon takes its place there)
      [0, 'openCUBE has its own mark: a slab with a square pit stepping into it, built on the CUBE mark. It is in the top bar and on the browser tab.', () => branding().mark === 'opencube' && !branding().logo && !branding().icon],
    ],
  },
  {
    id: '2026-11-28-sharper-text-and-icons',
    date: '2026-11-28',
    title: 'Sharper text and icons',
    count: 1,
    notes: [
      [0, 'Text in the ribbon, the panels and the dialogs is darker and fuller on a Mac: it is drawn with the system\'s own smoothing, not in thin grey strokes. Icons are a shade darker with slightly firmer lines, and the boxes around the ribbon\'s panels have a clearer edge.'],
    ],
  },
  {
    id: '2026-11-21-opening-large-projects',
    date: '2026-11-21',
    title: 'Large projects open with a progress panel, and the tab no longer stops',
    count: 5,
    notes: [
      [0, 'Opening a project (File > Open, Recent projects, or the one brought back when the page starts) now shows each step in a progress panel with Cancel, and the page keeps responding. The open project stays as it is until the new one is ready, so Cancel loses nothing.'],
      [1, 'Large projects open about three times faster: a 125,000-element project in about 7 seconds instead of 19, most of which the page spent frozen.'],
      [2, () => `Before opening, ${APP_NAME} checks how much memory the project needs against what the browser tab has free. If it may not fit, it says so with both figures, and you can open it anyway, open it with no views open (which needs the least), or leave it. While it opens, it stops safely before the tab runs out of memory.`],
      [3, 'If the tab stops while a project is opening, the next start does not open that project again by itself, so the tab cannot get stuck stopping at every start. It offers to open it with no views open instead.'],
      [4, 'The first 3D view of a large project is made a part at a time with a note saying how far it has got, instead of freezing the page, and it uses about a quarter less memory.'],
    ],
  },
  {
    id: '2026-11-20-large-ifc-and-federated-models',
    date: '2026-11-20',
    title: 'Large IFC files and federated models: import in the background, save safely, navigate smoothly',
    count: 9,
    notes: [
      [2, () => `Saving large projects is much faster and the files much smaller. Save asks where to save before it writes, and changes you make while it saves stay marked unsaved. If something goes wrong, ${APP_NAME} says what and offers Save As or Download instead of losing your work.`],
      [3, 'The autosave of a large project writes only what changed since the last one. File > Browser Storage shows what this browser keeps (autosaves, recent projects, copies of linked models) and frees what you no longer need.'],
      [4, 'Large models stay responsive when you zoom, pan and orbit: elements that share a material are drawn together.'],
      [6, 'While you move a very large model, the view draws a lighter picture (no edges, the smallest items left out, slightly softer) and the full picture returns the moment you stop.'],
      [7, 'Quick properties under the pointer appear at once in large models, and large projects use about half the memory they did.'],
    ],
  },
  {
    id: '2026-11-20-tester-feedback-measure-locks-sheets',
    date: '2026-11-20',
    title: 'From your feedback: 3D measure snaps, locks in every view, movable layout grids',
    count: 9,
    notes: [
      [0, 'Measure (MS) in 3D views snaps to corners, edge midpoints, and points on the edges and faces you can see, with a marker and the snap\'s name at the cursor.'],
      [6, 'Line Styles and Dash Patterns are large buttons on Settings > Lines (and on Drafting > Lines & Hatch), and search finds them as line patterns or line types.'],
    ],
  },
  {
    id: '2026-11-18-faster-edits',
    date: '2026-11-18',
    title: 'Faster edits on large projects',
    count: 2,
    notes: [
      [0, 'On a large project an edit works out again only what it reaches: changing a wall\'s height takes a few milliseconds instead of a fifth of a second, and renaming a room one.'],
      [1, () => `${sheets() ? 'Renaming a sheet, or changing another view or a schedule' : 'Renaming or changing a view or a schedule'}, no longer makes every plan draw itself again.`],
    ],
  },
  {
    id: '2026-11-17-review-fixes',
    date: '2026-11-17',
    title: 'Safer files, and fixes from a review of the code',
    count: 53,
    notes: [
      [0, 'Opening a file that cannot be made a project now says why, and the project you had open stays open.'],
      [1, 'Starting or opening another project while this one has unsaved changes keeps this one, as it is, at the top of Recent projects on the start page.'],
      [2, () => `If this browser's autosave cannot be restored when ${APP_NAME} starts, it now says so and keeps the autosave aside instead of writing over it.`],
      [3, 'Undo now takes away a wall you drew even after you changed its shape, such as straightening an arc. Before, it could stay, reported as changed by others.'],
      [4, 'A command that fails after it has started now says why, instead of failing without a word.'],
      [5, 'The keyboard works the control it is on: Tab moves between controls, Enter and Space press the one in focus, Delete no longer deletes the selection from there, and the arrows stay in an open menu instead of moving what is selected.'],
      [6, 'Dialogs are announced as dialogs, keep the focus inside them and give it back when they close. Escape closes only the dialog on top, even from a field in it, and a question closed that way counts as Cancel.'],
      [7, 'A command clicked twice before its dialog appears opens it once.'],
      [8, 'A project file of the wrong shape is refused, with the reason, before it replaces the project you have open. If a project fails as it opens, the one you had stays.'],
      [9, 'Saving over a file that can no longer be written now says so, and downloads a copy instead.'],
      [10, 'Plans no longer freeze on coordinates that are not numbers, and very large ones no longer bring up error boxes. One element whose 3D shape cannot be made no longer empties the rest of the 3D view.'],
      [23, 'Editing walls and beams in a large model is many times faster: an edit works out again what it touches, found near it, instead of looking through the whole model.'],
      [24, 'Menus, the Project Explorer and the ribbon\'s tabs work from the keyboard: the arrows move through them, Enter runs a command, opens a view or opens a tab, Right and Left open and fold the Project Explorer, and Escape gives the focus back.'],
      [25, 'Each project you work on, in each browser tab, now keeps an autosave of its own, so two tabs no longer write over each other. When the app starts, the newest is restored and the others with unsaved work are offered. File > Recover Autosaved lists them all, to open or delete.'],
      [26, 'Closing or reloading a tab that has unsaved work now asks first.'],
      [30, 'Model Checks is many times faster on a large model: at 8,000 walls it takes a fraction of a second instead of several.'],
      [32, 'A 3D view no longer builds what it hides: anything you hide in the view takes no memory until it is shown.'],
      [33, 'Undoing a delete puts the elements back where they were in the order of the project (which draws first in a plan, and the order in the file), not after everything else.'],
      [34, 'The app\'s typefaces now come with it instead of from a font service on the internet, so it looks the same without a connection and asks nothing of other sites as it starts.'],
      [35, 'Undo takes far less memory: it keeps what each edit changed rather than two copies of the element, so editing a very large element, such as a detailed terrain, many times no longer runs out of memory.'],
      [36, 'On windows 900 px wide or less, such as phones and tablets, the panels fold away so the view has the whole window, and a new Panels button in the project header shows and hides them. Save stays in view, and the Selected tab no longer hides under the Minimal UI switch.'],
      [38, () => `A model placed at survey coordinates, far from the project's zero, now looks steady and whole in 3D views, ${sheets() ? 'sections and sheets' : 'plans and sections'}, and picks and measures to the millimetre.`],
      [43, 'The ribbon no longer shows empty panels for tools this edition does not have.'],
      [45, 'After an edit, a plan draws again only what the edit changed, so the plans of large projects keep up while you work.'],
      [46, 'A wall that ends against the side of another at an angle, or in a building turned off the plan axes, now always splits the rooms on its two sides; before, the two rooms were often found as one.'],
      [47, 'Undo in a project shared live puts what it brings back in its place for everyone, and every copy of the project keeps the same order of elements.'],
      [48, 'Rooms are found many times faster on a large storey: 1,200 walls take a tenth of a second instead of four.'],
      [50, 'Leaning walls that meet at a point with others close it in 3D, with no thin gaps between them.'],
      [51, () => `${sheets() ? 'Sheets, the walk view\'s map' : 'The walk view\'s map'}, Tag All and the annotations in a plan draw again only what an`
        + ` edit changes${sheets() ? ': on a large project a sheet updates several times faster' : ', several times faster on a large project'}.`],
      [52, 'A slab, ceiling or roof whose holes share an edge, such as a plaza round buildings side by side, is a closed solid: the holes are cut as one.'],
    ],
  },
  {
    id: '2026-11-16-hosts-projects',
    date: '2026-11-16',
    title: 'Keynotes follow their elements, and projects open with every element they hold',
    count: 6,
    notes: [
      [3, 'A project that uses tools this build does not have now opens with everything in it. Those elements are drawn as they were saved and can be selected, hidden, moved, rotated, mirrored, copied and deleted, and Properties shows their values, read-only, with the tools they need. Opened again where those tools are, everything done to them is applied, and nothing is lost.'],
      [4, 'When the app cannot start, the page now says why.'],
    ],
  },
  {
    id: '2026-11-15-plugins',
    date: '2026-11-15',
    title: () => `More of ${APP_NAME} now loads as plugins`,
    count: 2,
    notes: [
      [1, 'The commands of a plugin are listed after the built-in ones in command search.'],
    ],
  },
  {
    id: '2026-11-14-facades-roofs-phases-spaces',
    date: '2026-11-14',
    title: 'Facade grids, new roofs, phases, spaces and more modelling tools',
    count: 14,
    notes: [
      [5, 'Set Working Plane (WP) on Architecture > Working Plane: each view keeps its own working plane, a storey and an offset, a reference line, or a face you pick. 3D Lines, 3D Text and objects go on it, and the view shows it as a grid in 3D or a line in plans and sections.'],
      [13, 'Measure in a 3D view now also shows the X, Y and Z parts of a finished measurement, beside its length.'],
    ],
  },
  {
    id: '2026-11-14-standards-sheets-keynotes',
    date: '2026-11-14',
    title: 'View Standards, keynotes, better leaders and more',
    count: 14,
    notes: [
      [0, 'View Standards (VS) keep a view\'s settings under a name: Graphic Settings, filters, scale, Level of Detail, visual style, Plan Cut Range, Colour Fill and more. Make one from any plan, section or 3D view, apply it once, or let views follow it so later changes reach them all. Views > Standards, or right-click a view in the Project Explorer.'],
      [1, () => `Temporary Settings (TV) let you try changes on a view, alone or starting from a View Standard, then put it back exactly as it was. A violet frame shows while they are on${sheets() ? ', and sheets keep showing the view as it really is' : ''}.`],
      [2, 'Clip Zones (CZ) are named boxes you draw in a plan. Tie plans and 3D views to one and they are clipped to it; move or resize the zone and they all follow. Views > Clipping, or Clip Zone in a view\'s Properties.'],
      [3, 'Duplicate as Part (DP) makes a part of a plan with its own View Clipping, sharing the plan\'s settings and annotations. Parts show under their plan in the Project Explorer, and Detach Part makes one an ordinary plan.'],
      [12, 'Undo History: the small arrows beside Undo and Redo list the last ten steps. Click one to undo or redo every step down to it at once.'],
    ],
  },
  {
    id: '2026-11-13-select-switches-shapes-symbols-locks',
    date: '2026-11-13',
    title: 'Selection switches, shaped slabs, 2D symbols and locked dimensions',
    count: 7,
    notes: [
      [0, 'Four switches at the bottom right of the status bar say what you can select: pinned elements, linked models, the background storey and imported PDFs. One that is off is crossed through, and a click or a window then passes over those elements. The same switches are in Settings > Selection.'],
      [1, 'Filter Selection (SF): with more than one layer selected, it lists each layer and how many of it, so you can untick the ones you do not want. It is on the Selected tab, the right-click menu and in Properties.'],
    ],
  },
  {
    id: '2026-11-08-properties-type-settings-walk-hide',
    date: '2026-11-08',
    title: 'A new Properties and Type Settings, and hide and isolate while you walk',
    count: 7,
    notes: [
      [0, 'Properties has a new look. An identity card names the layer and type over a blue icon (click it to change the type; each type shows how many elements use it). A single element\'s key sizes show as figures: a wall\'s length, thickness and openings, a room\'s area and volume, a stair\'s risers. Each group of properties is a card that folds, a find box filters the properties by name or value as you type, and chips jump to a group. Yes/no values are switches, read-only values carry a lock, and the element\'s ID at the bottom copies with a click.'],
      [1, 'Type Settings is now a two-pane editor: the layer\'s types down the left, grouped by object, each with how many elements use it, with a box to find one and Duplicate and Rename. On the right: the chosen type, its build-up drawn to scale with the core hatched (click it to edit the build-up), and its properties in the same cards. A dot marks a type changed but not yet applied, and the footer says how many are waiting.'],
      [2, 'Walk: right-click now opens the menu for the selection, at the cross: Hide or Isolate Temporarily (elements or their layer), Hide in This View, Show All Again, Graphic Override, Delete, Type Settings, and Third Person and Exit Walk. The shortcuts HH, HI, HC, IC, EH, VH and HR work while you walk. You can walk through what is hidden, but hidden slabs, stairs and ground still hold you up, so isolating a few elements never drops you through the building.'],
      [3, 'A frame with more tabs than fit now shows as many as fit, the active one always among them, and folds only the rest into +N (it showed just the active tab and +N whenever any tab did not fit).'],
      [4, 'Fixed: an empty blue box beside the history button of the command line. It was the badge that names the running tool, left showing with no tool running; it now shows only while a tool runs.'],
      [5, () => `The minimap follows the theme: in ${themeNames().light} it is a light plan with dark walls and a white storey chip; in ${themeNames().dark} it stays the dark radar. It changes as soon as the theme does.`],
      [6, 'The minimap\'s N rides on the rim again, half over its edge, and is never cut; at the bottom it steps in just enough to clear the storey chip. The storey chip is as wide as the storey\'s name, up to a fixed width, and a long name ends in an ellipsis. In a narrow view the minimap moves below the Walk bar instead of under it.'],
    ],
  },
  {
    id: '2026-11-08-walk-select-f8-overlays',
    date: '2026-11-08',
    title: 'Select while you walk, and F8 for a clear 3D view',
    count: 2,
    notes: [
      [0, 'Walk: elements can now be selected as you walk. Once the mouse looks round, a click selects what the cross in the middle of the view is on, and whatever the cross passes over is outlined and named on the status line first. Ctrl+click adds to the selection, Shift+click takes away, and a click on the sky clears it. Properties shows what you picked. In third person the cross shows while the mouse looks round. Where the browser does not let the view capture the pointer, you drag to look and a click selects what is under the pointer.'],
      [1, 'F8 hides the overlays in the 3D views for a clear look at the model, and F8 again brings them back: the navigation cube and Home, the Walk bar, minimap, keys and cross, grips, temporary dimensions and the clipping box outline. It works while you walk too. It is also 3D View Overlays on the Views tab, in Workspace.'],
    ],
  },
  {
    id: '2026-11-08-dock-scrim-view-columns',
    date: '2026-11-08',
    title: 'Clearer docking, and two views beside one',
    count: 2,
    notes: [
      [0, 'While you drag a panel or a view, a light scrim now covers the area under the pointer (the views area, or the panel or view you are over), under the docking targets, so they stand out clearly from the model or drawing behind them.'],
      [1, 'Two views can now stack beside one that stays full height. With two views side by side, drop a third below or above one of them: that side splits and the other view keeps its full height. Or, with two views stacked, drag a third to the new targets on the edges of the views area (Right of all views, Left of all views, and full width Above or Below) to run it down or across the whole side.'],
    ],
  },
  {
    id: '2026-11-08-walk-storeys-steady-bar',
    date: '2026-11-08',
    title: 'Walk: a steady bar, and storeys from the minimap',
    count: 3,
    notes: [
      [0, 'The Walk bar no longer shakes as you walk on level ground. Its height took turns reading -0.0 m and 0.0 m, which nudged the whole bar from side to side; it now reads 0.0 m and keeps its width as the height changes.'],
      [1, 'N on the round minimap always shows in full: it rides just inside the rim, and comes in a little further at the bottom so the storey chip never covers it.'],
      [2, 'The storey chip under the minimap is now a list: pick a storey to go there. You go straight up or down where you stand when that storey\'s floor is there, or else to a clear spot on it. Only storeys with a slab, the ground or a stair top to stand on are listed, and when there is nowhere else to go the chip just names the storey.'],
    ],
  },
  {
    id: '2026-11-08-command-line',
    date: '2026-11-08',
    title: 'A command line',
    count: 3,
    notes: [
      [0, 'A command line now sits under the views. Type a command by its name (wall, move, save as), its shortcut (WA, MV) or a name common in CAD programs (L, M, CO, E, Z) and press Enter or Space. Suggestions show as you type, with where each command is in the ribbon; the arrow keys or Tab pick one. Enter or Space on an empty line runs the last command again. Typing anywhere goes to the line, so shortcuts now need Enter or Space too: Settings > Command line > Shortcuts without Enter runs them as soon as they are typed, as before.'],
      [1, 'While a tool runs, the line shows its prompt and its options as choices, such as [Draw/Height/Wall Axis/Chain/Offset]. Type a choice\'s name or its marked first letters, or click it, then its value: Height <3000>: 2700. Points can be typed as x,y, as @dx,dy from the last point, or as @length<angle (degrees, counterclockwise from east), and a length alone goes that far the way the pointer points. Enter or Space on an empty line ends the tool.'],
      [2, 'Above the line, what you did and any messages show for a moment; F2 or the button at its left opens the whole history. The × at its right, CI, Views > Workspace > Command Line or Settings > Command line turns it off, and on again. Your choice is kept in this browser.'],
    ],
  },
  {
    id: '2026-11-08-minimal-ui-radar',
    date: '2026-11-08',
    title: 'Minimal UI, and a radar for Walk',
    count: 2,
    notes: [
      [0, 'Minimal UI (MU, Views > Workspace, Settings > Display, or the button at the right end of the tab row) puts the ribbon on one slim row: a button naming the mode and tab, which lists every mode and tab, then the tools as small icons (their names in the tips), a thin line between panels. Selecting something or running a tool brings its tools up the same way, with a chip to go back, and the tool\'s options sit in a thin strip under the row while it runs. The views get about 95 px more height. The button at the right end, or Full ribbon in the list, brings the ribbon back; your choice is kept in this browser.'],
      [1, 'The Walk minimap is now a round radar, as in a game: the storey you are on in dark blue, its walls light, glazing blue and stairs yellow, over the site and its trees (green dots). It turns with you so that ahead is always up, N rides round its rim, and you are the glowing arrow in the middle. The wheel zooms it and a click takes you there.'],
    ],
  },
  {
    id: '2026-11-08-walk-people-minimap',
    date: '2026-11-08',
    title: 'A minimap and teleporting',
    count: 4,
    notes: [
      [1, 'A minimap in the corner while you walk shows the plan of the storey you are on, north up, with where you stand and look. The wheel zooms it, a click takes you there, and M (Map on the walk bar, or Settings > Walk) turns it off and on.'],
      [2, 'Teleport: T takes you to the spot in the middle of the view. In a plan view, Walk (WK) or Walk from Here on the right-click menu starts you at the spot you click, facing the way you drag, or takes you there if you are already walking.'],
      [3, 'Working in another view now pauses the walk instead of ending it; click the 3D view to carry on.'],
    ],
  },
  {
    id: '2026-11-07-walk-person-two-point',
    date: '2026-11-07',
    title: 'Walk: two-point perspective and a natural pace',
    count: 3,
    notes: [
      [0, 'Two-point perspective (P, or Two-point on the walk bar) keeps the camera level, so walls, columns and fins stay vertical. Looking up or down shifts the picture instead, as an architectural shift lens does, up to 52 degrees. Your choice is kept in this browser.'],
      [1, 'Walking pace is now 1.4 m/s, a natural stroll; running is still 4.2 m/s.'],
    ],
  },
  {
    id: '2026-11-07-walk-and-a-tidier-ribbon',
    date: '2026-11-07',
    title: 'Walk through your model, and a tidier ribbon',
    count: 7,
    notes: [
      [0, 'Walk (WK, Views > Navigate, or the walking figure on a 3D view\'s bar) lets you walk through the model as in a game, in first person or third person. W A S D walk, the arrows turn, the mouse looks round once you click the view, Shift runs, Space jumps, V switches between first and third person (the wheel brings the camera closer), and Esc or Exit Walk stops and puts the camera back. You start on the floor in the middle of the view, or on the ground in front of the building. You walk up and down stairs and ramps, walls, glazing, railings and furniture stop you (you slide along them), and doors let you through.'],
      [2, 'Setting Out is now called Grids: storeys, grids, reference lines, 3D lines and 3D text.'],
      [3, 'The mode button at the start of the tab row shows just the mode, such as Build or Analyze, without the word Mode.'],
    ],
  },
  {
    id: '2026-11-07-title-block-cover-sheet',
    date: '2026-11-07',
    title: 'More detail on drawings, and walls that lean steeply',
    count: 5,
    notes: [],
  },
  {
    id: '2026-11-07-opening-view',
    date: '2026-11-07',
    title: 'Choose the view a project opens on',
    count: 4,
    notes: [
      [0, () => `A project can now open on a view you choose, its Opening View: ${sheets() ? 'a cover sheet, a 3D view' : 'a 3D view, a plan'} or any other view. It is saved in the file, so everyone you send the file to sees that view first.`],
      [1, () => `Tick Opening View in ${sheets() ? 'a sheet\'s or view\'s' : 'a view\'s'} Properties, right-click it in the Project Explorer and choose Set as Opening View, or pick one in File & Settings > Settings > Opening View (also in the File menu). The Project Explorer marks it Opens first.`],
      [2, 'Without one, a project opens on its first floor plan, as before. When this browser brings back the project you were working on, your own open views come back instead.'],
    ],
  },
  {
    id: '2026-11-07-ribbon-modes',
    date: '2026-11-07',
    title: 'Choose a mode, see its tabs',
    count: 4,
    notes: [
      [1, () => `Views and Edit are there in every mode, and so is the Selected tab when something is selected. Site Plan is now on Views; ${sheets() ? 'sheets are' : 'drafting, schedules and printing are'} under Documentation.`],
      [3, 'Each mode opens on the tab you last used in it, and the app remembers your mode. Search also finds tools by mode: type "analyze" to list the analysis tools, or "Build Mode" to switch.'],
    ],
  },
  {
    id: '2026-11-07-import-pdf',
    date: '2026-11-07',
    title: 'Import PDF drawings',
    count: 5,
    notes: [],
  },
  {
    id: '2026-11-07-mep-tab',
    date: '2026-11-07',
    title: 'The Services tab is now MEP',
    count: 2,
    notes: [],
  },
  {
    id: '2026-11-06-issue-sheets',
    date: '2026-11-06',
    title: 'Issue drawings as PDF and DXF, and label slopes and coordinates',
    count: 8,
    notes: [],
  },
  {
    id: '2026-11-06-object-editor',
    date: '2026-11-06',
    title: 'A new Object Editor you can minimise',
    count: 5,
    notes: [],
  },
  {
    id: '2026-11-06-your-name',
    date: '2026-11-06',
    title: 'Your name on your profile, and the File menu under the file badge',
    count: 4,
    notes: [
      [0, () => `The first time you open ${APP_NAME} it asks for your name. The profile picture at the top right shows your initials, and your name goes on your changes and on the projects you start. Click the picture to change it.`],
      [1, 'The file menu (New, Open, Save As, Import, Export and settings) has moved from the ⋮ button next to Save to the file badge at the top left of the project window.'],
      [2, 'Build is now the Architecture tab, and Project is now the File tab, which also has New, Open, Save and Export. Classes are now layers: the Layers panel, Graphic Override: Layer, Tag by Layer, Hide in This View: Layer and so on. The layers of a wall, slab or roof type are now its build-up (Type Settings > Build-up > Edit).'],
      [3, 'Each group on the ribbon has its name centred in a tinted band, so the groups are easy to tell apart.'],
    ],
  },
  {
    id: '2026-11-06-cube-identity',
    date: '2026-11-06',
    title: 'A new look, and openBIM names throughout',
    count: 4,
    notes: [
      [0, 'New icons: every tool is drawn the way it appears on a drawing (a wall as its hatched plan, a door as its swing, a slab as its section), in one line style with a single blue accent.'],
      [1, 'A new ribbon: tabs as pills, tool groups as cards with their names on top, and a "Selected: Walls" (or "Placing: Wall") pill for what you are working on. Properties and the Project Explorer are more compact.'],
      [3, 'Projects saved before open as they were; built-in type names change to the new ones, and names you gave things (storeys, types) stay. Keyboard shortcuts are unchanged.'],
    ],
  },
  {
    id: '2026-11-06-tester-feedback',
    date: '2026-11-06',
    title: 'Ramps, groups, line styles, graphic overrides, profiles and custom objects',
    count: 7,
    notes: [
      [1, 'Groups: select elements and Create Group (GP). A click selects the whole group; copies stay alike, so Edit Group (EG, or double-click) changes every copy at once. Ungroup (UG) takes it apart. Groups are listed in the Project Explorer, where you can place, rename and duplicate them.'],
      [2, () => `Line Styles and Dash Patterns (File > Settings): your own styles with a pen weight, colour and pattern, and patterns made of dashes, spaces and dots. 2D and 3D lines take a line style, in plans, ${sheets() ? 'sheets, ' : ''}prints and DXF.`],
      [3, 'Graphic Override for an element, a layer or a filter: right-click a selection, or use Edit > Show & Hide. Change lines, patterns, halftone and transparency in one view. Filters (Views > Display) pick elements by layer and property rules.'],
      [6, () => `Clip to Selection (BX) works from plans, sections${sheets() ? ' and sheets' : ''}: it opens the 3D view clipped around the selected elements. Right-clicking no longer brings up the browser's own menu over the app's own.`],
    ],
  },
  {
    id: '2026-11-04-tapered-walls-model-text',
    date: '2026-11-04',
    title: 'Tapered walls and 3D Text',
    count: 4,
    notes: [],
  },
  {
    id: '2026-11-04-tester-feedback', date: '2026-11-04', title: 'Quicker to look around, check and edit', count: 9, notes: [
      [0, 'Double-click the scroll wheel to zoom the view to fit the whole model or plan.'],
      [1, 'Rest the pointer on an element, in a plan, section or 3D view, to see its layer, object and type, materials and main sizes, without selecting it. 3D views now outline the element under the pointer too.'],
      [2, 'Settings has a Pointer hover section: turn the highlight or the quick properties card off there.'],
      [3, 'Double-click an element to edit it, in 3D views too: a wall opens Edit Wall Outline, a slab, roof or ceiling opens its sketch in its plan, an object made in the Object Editor opens there, and anything else opens its Type Settings.'],
      [4, 'Graphic Settings has a search box. It finds layers, and the objects, types and named elements in them.'],
      [5, 'Wherever you choose a material, you can search for it; the Materials dialog has a search box too.'],
      [7, 'Measure (MS) works in 3D views: pick two points on the model to get the distance and its X, Y and Z parts.'],
    ],
  },
  {
    id: '2026-11-04-cube-and-status-line', date: '2026-11-04', title: 'A lighter navigation cube, and one status line', count: 8, notes: [
      [0, 'The navigation cube is see-through until you point at it, then turns solid.'],
      [1, 'Click N, E, S or W on the compass under the cube to turn the view to that side. Clicking a face, edge or corner of the cube now turns the view smoothly.'],
      [2, 'The compass is a flat band on the ground, and the home button is quieter.'],
      [3, 'Over a selected element you can drag, the cursor shows the move symbol (plans, sections and 3D).'],
      [4, 'A view popped out into its own window has no extra title bar; Dock back is on its header.'],
      [5, 'The 3D view no longer draws a grid and shadow under the model.'],
      [6, 'The view controls and the prompt share one line at the bottom of the window.'],
      [7, 'Properties has a divider between names and values.'],
    ],
  },
  {
    id: '2026-11-03-panels-and-views', date: '2026-11-03', title: 'Panels and views you can arrange', count: 6, notes: [
      [0, () => `Drag a panel tab or its grip onto the compass that appears to dock it on any side, split it, tab it with another panel or float it. Views do the same within the views area, so a plan, a 3D view and ${sheets() ? 'a sheet' : 'a schedule'} can sit side by side.`],
      [1, 'Each frame has Position (dock, float, pop out into its own window), Maximise and Close. Narrow frames fold their tabs into "+N".'],
      [2, 'Views > Panels opens Properties, Project Explorer, Model Tree, Layers, Types, Settings and the panels its plugins add. The Layout button picks Default Layout, Plan and 3D or Coordination.'],
      [3, 'Your arrangement is kept in this browser and comes back next time.'],
      [4, 'A running tool\'s options are on the right of the ribbon, so there is no separate options row.'],
      [5, '3D views have a new look: a blue sky, softer light and edges, and a new navigation cube with clickable faces, edges and corners. Sketch lines are amber.'],
    ],
  },
];
