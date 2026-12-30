// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What's new. Every change committed to the app that its users see adds an entry at the top of
// WHATS_NEW (CONTRIBUTING.md asks for one). A plugin's notes live in plugins/<id>/whatsnew.js
// ([entry, place, text], through whatsNew.notes in src/kernel/api.js), so a build shows only what
// its plugins bring; an entry missing some notes shows the rest under a plain title, and one missing
// all is left out (entries()). The newest undismissed entry shows as a toast; Dismiss hides it until
// a newer one arrives. File > What's new lists every entry.
// A title or a note may be a function, for what names the edition (its name, its themes), and a core
// note may have a third part, when it shows: a note about something an edition leaves out (Walk's
// people) is left out with it. An edition also leaves out by name the notes, the core's or a plugin's,
// that are not true of it (its manifest's "kernel": { "whatsNew": { "leaveOut": ["<entry id>:<place>"] } }:
// setLeftOut); a note left out does not count against its entry, which shows whole without it.
import { app } from '../ctx.js';
import { SPARKLE, APP_NAME, themeNames, branding } from './brand.js';
import { whatsNewNotes, whatsNewEntries, viewKinds } from '../kernel/api.js';
import { esc } from './widgets.js';
import { storageKey } from '../kernel/namespace.js';
import { part } from './dom.js';
import { entryIn } from '../core/lists.js';

/** A title or a note: its text, or what makes it (for what names the edition). */
type Text = string | (() => string);
/** A note of the core's own: its place in its entry, its text, and when it shows (where it does not always). */
type CoreNote = [at: number, text: Text, when?: () => boolean];
/** An entry of the core's own: its id, date and title, how many notes it has in all (the plugins' among them), and its own notes. */
export interface CoreEntry { id: string; date: string; title: Text; count: number; notes: CoreNote[] }
/** An entry as this build shows it: its notes that are there, in their places, and whether all of them are (whole). */
export interface ShownEntry { id: string; date: string; title: string; items: string[]; whole: boolean }

const text = (t: Text): string => (typeof t === 'function' ? t() : t);

// (where the edition has a view that holds others, a sheet: the notes that name sheets name them only then)
const sheets = () => viewKinds.values().some((d) => d.holds);

// newest first; ids are unique and never reused. count: notes in all, the plugins' among them;
// notes: the core's own, [place in the entry, text]
export const WHATS_NEW: CoreEntry[] = [
  { id: '2026-12-30-tab-close', date: '2026-12-30', title: 'Close any tab from the tab itself', count: 1, notes: [
    [0, 'Where views or panels share a space as tabs, each tab shows a cross while the mouse is over it, which closes that tab and leaves'
      + ' the one in front where it is. It takes the place of the cross at the far right, which stays where there is one tab.'
      + ' On a touch screen the tab in front shows its cross. From the keyboard, Delete closes the tab that has the focus.']] },
  { id: '2026-12-30-site-counts-visits', date: '2026-12-30', title: 'Where the site turns it on, its page counts visits', count: 1, notes: [
    [0, () => `Where the site that serves ${APP_NAME} turns on Google Analytics, its page counts visits: when, for how long, the site you came from, your`
      + ' browser, device and rough place. It is never told the name of a project or a file, what you type or make, or who you are. The app you run'
      + ' yourself counts nothing.'] ] },
  { id: '2026-12-30-feedback', date: '2026-12-30', title: 'Tell us what you think', count: 1, notes: [] },
  { id: '2026-12-30-long-terrains-and-detailed-facades', date: '2026-12-30',
    title: 'Long terrains keep their levels, and glazed facades with detailed outlines open at once', count: 6, notes: [] },
  {
    id: '2026-12-30-own-shortcuts', date: '2026-12-30', title: 'Choose your own shortcuts', count: 2, notes: [
      [0, 'Keyboard Shortcuts (Views > Workspace) now changes them: press a shortcut to give the command another, or + to add one, letters or'
        + ' keys held with Ctrl or Alt. It says when a key is taken, and puts one or all of them back.'],
      [1, 'File > Set Up the Interface exports your settings and shortcuts as a file, and imports them in another browser.'],
    ],
  },
  {
    id: '2026-12-30-set-up', date: '2026-12-30', title: 'Set up the interface your way', count: 1, notes: [[0, 'A first visit asks how you like to work, and'
      + ' File > Set Up the Interface asks again at any time: the ribbon, Minimal or the new Tool palette (drawing tools at the left, Properties at the'
      + ' right), light or dark, tool names on or off, what the mouse does, shortcuts of two letters or one, and the command line shown or hidden.'
      + ' With the mouse over tools wider than the window, arrows scroll them.']],
  },
  { id: '2026-12-30-sample-models', date: '2026-12-30', title: 'A sample clinic, a sample hospital and a new sample office', count: 3, notes: [
    [2, 'The sample office has a new design: a white upper floor with a balcony over dark brick, tall windows, a green roof with solar'
      + ' panels, and a garden round it. Its foundations are in the ground, out of sight.'],
  ] },
  {
    id: '2026-12-30-tour', date: '2026-12-30', title: 'A tour', count: 1, notes: [
      [0, 'Take the tour, on the start screen and in the File menu, is a few short steps: draw a wall, add a door, look around, open'
        + ' another view, change something and save. It runs in the project you have open, or in a new one. Each step lights the part'
        + ' of the window it is about, and says so when you have done it. Next goes on either way.'],
    ],
  },
  {
    id: '2026-12-30-start-screen', date: '2026-12-30', title: 'A start screen', count: 3, notes: [
      [0, () => `${APP_NAME} opens on a start screen. The project you left is one press of Enter away, with your other recent`
        + ' projects under it, each marked where it has work that is in no file. Show all lists every one in detail, with a box'
        + ' to find one by name, number or client: this browser now keeps up to 50 of them, not 6. New Project, Open and the'
        + ' sample are there too, and you can drop a file anywhere on the screen to open it.'],
      [1, 'Loading the page again goes straight back to the project you were in. To always start in a project, clear the box at the'
        + ' foot of the screen, where the light and dark themes are too; File > Start Screen shows it at any time.'],
      [2, 'Your name is no longer asked for before you can start. The start screen has a field for it, and in a project the circle at the'
        + ' top right changes it.'],
    ],
  },
  {
    id: '2026-12-30-draw-in-3d', date: '2026-12-30', title: 'Drawing in the 3D view works again', count: 1, notes: [
      [0, 'Walls, columns, beams, slabs, roofs, stairs, pipes, ducts and the rest can be drawn in the 3D view again, and snap there as in a plan.'],
    ],
  },
  {
    id: '2026-12-29-darker-light-theme', date: '2026-12-29', title: 'Text is darker in the light theme', count: 1, notes: [
      [0, 'In the light theme, the text of the ribbon, the panels, the menus and the dialogs is darker, its labels and hints most of'
        + ' all, and its thinnest text a little thicker again. The dark theme is as it was, and so is what you draw and print.'],
    ],
  },
  {
    id: '2026-12-29-thicker-text', date: '2026-12-29', title: 'Text is thicker and darker', count: 1, notes: [
      [0, 'The thinnest text of the ribbon, the panels, the menus and the dialogs is drawn a step thicker, and the grey of labels'
        + ' and hints is darker in the light theme; in the dark theme the grey of hints is lighter. What you draw and print is as it was.'],
    ],
  },
  {
    id: '2026-12-28-error-reports',
    date: '2026-12-28',
    title: 'Where the site turns them on, the app reports its own errors',
    count: 1,
    notes: [
      [0, () => `Where the site that serves ${APP_NAME} turns on error reports, the app sends one by itself to the people who run`
        + ' the site when something goes wrong: what kind of error it was, where in the app\'s code, the version, the browser and'
        + ' the email address the site signed you in with. It never holds a file or its contents, a name you gave anything, or'
        + ' what you typed or clicked. The app you run yourself reports nothing.'],
    ],
  },
  {
    id: '2026-12-28-name-from-sign-in',
    date: '2026-12-28',
    title: 'The app takes your name from the site that serves it',
    count: 1,
    notes: [
      [0, () => `Where the site that serves ${APP_NAME} gives your name, the app takes it and does not`
        + ' ask for it. It is on your profile picture, your changes and your projects from the start, and so in the IFC and PDF files'
        + ' you export; Project Details changes or clears it there. A name you type in the app stays. Anywhere else the app asks for'
        + ' your name, as before.'],
    ],
  },
  {
    id: '2026-12-18-command-line-decimal-comma',
    date: '2026-12-18',
    title: 'The command line reads 2,5 m as a length',
    count: 1,
    notes: [
      [0, 'On the command line, a number with a decimal comma and a unit, such as 2,5 m, is the length 2.5 m, as in any length'
        + ' field. Before, it was read as the point x 2 mm, y 5 m. A comma between two numbers with no unit after them, such as'
        + ' 12000,4500 or 2,5, is still a point, x and y, and so is one with three digits or more after the comma, such as'
        + ' 1,500 m, or with # before it.'],
    ],
  },
  {
    id: '2026-12-18-same-on-any-computer',
    date: '2026-12-18',
    title: 'Objects and outlines are made alike on any computer',
    count: 1,
    notes: [
      [0, 'Whether a custom object\'s form, or a slab\'s outline with many holes, is made no longer depends on how fast or busy'
        + ' the computer is: since 16 December one that took more than a second could be refused on a slower computer and made on'
        + ' a faster one. What is refused now depends only on its points, holes and crossings, and Model Checks always says what is'
        + ' wrong with an outline.'],
    ],
  },
  {
    id: '2026-12-18-bunched-outlines',
    date: '2026-12-18',
    title: 'Outlines with finely rounded corners are drawn again',
    count: 1,
    notes: [
      [0, 'A slab, floor, roof or sketch whose points are bunched, such as a large slab with corners rounded in thousands of'
        + ' points, is drawn again. Since 17 December such an outline could be found too much work to make out, and was not drawn.'],
    ],
  },
  {
    id: '2026-12-18-crafted-files',
    date: '2026-12-18',
    title: 'More crafted projects are refused before they can freeze the app',
    count: 5,
    notes: [
      [2, 'A wall whose edited profile crosses itself more than 1,000 times is not drawn, and Model Checks says why. Before, such'
        + ' a profile could keep the page busy for most of a minute each time the wall was drawn.'],
      [3, 'An older custom object\'s extrusion is held to the same limits as any sketch, and an object\'s forms are made up to'
        + ' 200,000 faces in all; the forms past that are not made, and say why. Before, such an object could freeze the app for'
        + ' minutes as it was opened.'],
      [4, 'An object\'s void forms cut the forms they reach up to 5,000 faces in all; past that, a form is left uncut, and the'
        + ' Object Editor says why. Before, a void and a form of 12,000 faces each kept the page busy for 20 seconds each time.'],
      [1, 'An element whose outline and holes, or an object whose sketch loops, have more than 25,000 points in all is not drawn,'
        + ' and Model Checks says why; the project opens and the element is kept as it is. Before, 1,000 holes of 10,000 points'
        + ' each were worked out, and could fill the page\'s memory each time the element was drawn.'],
    ],
  },
  {
    id: '2026-12-18-ifc-project-file-refused-whole',
    date: '2026-12-18',
    title: 'An IFC project file that cannot be read whole is not opened',
    count: 1,
    notes: [],
  },
  {
    id: '2026-12-17-ifc-shapes-repeating-an-item',
    date: '2026-12-17',
    title: 'IFC files that list one shape many times open quickly',
    count: 1,
    notes: [],
  },
  {
    id: '2026-12-17-terrain-boundaries',
    date: '2026-12-17',
    title: 'Terrains whose boundary is far from their points open at once',
    count: 3,
    notes: [
      [0, 'A project with a terrain of more than 1,000,000 survey points is refused as it opens, with a message naming'
        + ' the terrain and the limit, and the project you have open stays as it is.'],
    ],
  },
  {
    id: '2026-12-17-slow-outlines-and-forms',
    date: '2026-12-17',
    title: 'Crafted outlines and objects no longer freeze the app',
    count: 2,
    notes: [
      [0, 'A slab, floor, ceiling or roof whose outline takes too much work to make out (one that goes round thousands of'
        + ' times, each time a little off, or thousands of holes laid almost one on another) is no longer drawn, and Model'
        + ' Checks says why, in under a second. Before, opening such a project could freeze the app for minutes. An outline'
        + ' with a few points far from the rest is worked out as quickly as any other.'],
    ],
  },
  {
    id: '2026-12-17-comma-before-three-digits',
    date: '2026-12-17',
    title: 'A length such as 1,500 is no longer read as 1.5',
    count: 1,
    notes: [
      [0, 'A length typed with a comma before exactly three digits, such as 1,500, 1,000 or 1,500 mm, is not read, because it'
        + ' could mean 1500 or 1.5: the app says so and asks you to type the one you mean without the comma. Before, it'
        + ' was read as a decimal comma, so 1,500 became 1.5 mm in a project in millimetres. A decimal comma before any'
        + ' other number of digits is still read: 1,5 is 1.5, 0,25 is 0.25 and 2,5 m is 2.5 m.'],
    ],
  },
  {
    id: '2026-12-17-map-coordinates-kept',
    date: '2026-12-17',
    title: 'Models placed in map coordinates stay where they are',
    count: 1,
    notes: [
      [0, 'A project opens with every element where it was saved, however far from the origin: a model imported from IFC'
        + ' with its site at a northing of 5,000 km, or a survey imported without moving it, keeps its coordinates when'
        + ' it is saved and opened again, or opened from its autosave. Before, coordinates further than 1,000 km out were'
        + ' brought to 1,000 km as the project opened, which moved such elements and could turn a grid into a line of no length.'],
    ],
  },
  {
    id: '2026-12-16-notes-say-what-it-does',
    date: '2026-12-16',
    title: 'Notes that say what this app does',
    count: 2,
    notes: [
      [0, 'The notes in New 2D View, New Legend, Opening View, Colour Fills, a schedule\'s Table Style and Settings > Selection'
        + ' say what the app does with a view: it shows, prints and exports it. Before, some spoke of placing views on'
        + ' drawings the app does not make. Export PDF with no view open asks you to open a view.'],
      [1, 'The Object Class and Properties of a custom column, beam or footing no longer lists a property that nothing in'
        + ' the app used.'],
    ],
  },
  {
    id: '2026-12-16-keyboard-and-screen-readers',
    date: '2026-12-16',
    title: 'More of the app works from the keyboard and with a screen reader',
    count: 5,
    notes: [
      [0, 'The lists of Materials, Filters, Dash Patterns, Colour Fills, View Standards and Profiles now work from the'
        + ' keyboard: Tab reaches the row picked, the arrow keys, Home and End move between the rows, and Enter or Space'
        + ' picks one. A screen reader reads each as a list.'],
      [1, 'A screen reader now reads the Project Explorer as a tree: each item by its name, with its place in the tree and'
        + ' whether it is open. Before, the items reached it as unnamed text.'],
      [2, 'The small buttons of the ribbon, its more-choices arrows and the undo history arrows are now at least 24 pixels'
        + ' across, easier to hit; the ribbon is 8 pixels taller for it. Buttons such as Edit... in Properties now say what'
        + ' they edit to a screen reader, and the avatar colours and some muted text are darker, easier to read.'],
      [3, 'A length can be typed with a decimal comma: 2,5 m is 2.5 m. A comma beside a point (1,250.5) is not read.'],
      [4, 'The panel shown when no view is open no longer keeps the recent projects themselves in memory, only their names:'
        + ' it reads the one you click from the browser\'s storage.'],
    ],
  },
  {
    id: '2026-12-16-crafted-outlines',
    date: '2026-12-16',
    title: 'A damaged or crafted project no longer freezes the app',
    count: 3,
    notes: [
      [0, 'A project or an object file with an outline, a hole or a sketched loop of more than 10,000 points, or with more'
        + ' than 1,000 of them in one, is refused as it opens, with a message that says so. An outline that goes round the'
        + ' same points again and again, holes repeated, or points that double back on themselves are worked out once.'
        + ' Before, such a file could keep the page from answering for minutes.'],
      [1, 'A slab, ceiling or roof whose outline crosses itself more than 1,000 times is not drawn, and Model Checks says'
        + ' why. Before, working it out could take minutes.'],
      [2, 'A project whose section has a name that is not text (a number, say) opens, with that name as text. Coordinates and'
        + ' lengths further than 1,000 km from the origin are brought to 1,000 km as a project opens. Before, the first'
        + ' stopped the project from opening.'],
    ],
  },
  {
    id: '2026-12-09-damaged-elements',
    date: '2026-12-09',
    title: 'A damaged element no longer stops the rest',
    count: 1,
    notes: [
      [0, 'A wall, a beam or a grid that has lost an end in its project file, or a column or a room that has lost its'
        + ' point, is now left out of what needs it, and moving, mirroring, selecting, trimming and drawing the rest go'
        + ' on. Before, such an element could stop the command that reached it.'],
    ],
  },
  {
    id: '2026-12-09-solids-face-outward',
    date: '2026-12-09',
    title: 'IFC exports the right way out',
    count: 2,
    notes: [
      [0, 'Every solid in an IFC export now has all its faces looking outward. Before, one end of most of them (a wall\'s,'
        + ' a column\'s, an object\'s) looked inward, and some, drawn the other way round or mirrored, were inside out'
        + ' altogether, so a program that hides faces seen from behind showed holes in them, or one that measures a solid'
        + ' from its faces got its volume wrong. The 3D view here showed them whole all along.'],
    ],
  },
  {
    id: '2026-12-09-screen-readers-and-keyboard',
    date: '2026-12-09',
    title: 'More of the app for the keyboard and screen readers',
    count: 3,
    notes: [
      [0, 'The tabs along the top of a frame (its views and panels) are reached with Tab: the arrows move along them and Enter or'
        + ' Space opens one.'],
      [1, 'A screen reader names every field and check box of Graphic Settings, the Object Editor and Properties, every menu,'
        + ' and every frame\'s tabs; icons that only decorate are no longer read out.'],
      [2, 'Text that says a warning or that all is well (unsaved changes, "No errors", the Object Editor\'s state) is darker in'
        + ' the light theme, so it can be read as well as the rest.'],
    ],
  },
  {
    id: '2026-12-09-object-editor-keys',
    date: '2026-12-09',
    title: 'The project\'s keys beside the Object Editor',
    count: 1,
    notes: [],
  },
  {
    id: '2026-12-09-files-that-stopped-the-app',
    date: '2026-12-09',
    title: 'Files that stopped the app open',
    count: 3,
    notes: [
      [0, 'Another web page can no longer show the app inside itself (in a frame), and the rules for what the page may load now'
        + ' cover the parts that read IFC and PDF files in the background too.'],
    ],
  },
  {
    id: '2026-12-09-ifc-import-types',
    date: '2026-12-09',
    title: 'IFC files with many types import faster',
    count: 1,
    notes: [
      [0, 'Importing an IFC file with many types (a type for each wall, as some programs write them) is about three times faster:'
        + ' a 47 MB file with 2,200 wall types in about 10 seconds instead of 32. Each type it makes no longer sorts all the'
        + ' project\'s types again. Lists of types, such as the Project Explorer\'s, are sorted once until a type changes,'
        + ' not each time they are drawn.'],
    ],
  },
  {
    id: '2026-12-09-smoother-3d-frames',
    date: '2026-12-09',
    title: 'Smoother 3D views on large projects',
    count: 1,
    notes: [
      [0, 'A 3D view of a large project, and a section or elevation, gets each frame ready in far less time as you turn the'
        + ' model round, pan or zoom: it no longer works out again, before every frame, where each element is, as they stay where'
        + ' they are. On a model of 15,000 elements that took about 9 milliseconds of every frame; it now takes about 1.'],
    ],
  },
  {
    id: '2026-12-09-edits-in-large-models',
    date: '2026-12-09',
    title: 'Edits in a large model are faster',
    count: 4,
    notes: [
      [1, 'Moving a wall, or dragging one of its ends, takes with it the walls joined to it on its own storey only: the walls of'
        + ' the storeys over and under it that end at the same points stay where they are (before, they moved with it). A wall'
        + ' standing through two storeys still takes the walls of both with it.'],
      [2, 'After an edit, the 3D view builds and colours again only the elements the edit changed, and picking with the pointer'
        + ' keeps what it knew of the others: before, every element of the model was looked at again and coloured again.'],
      [3, 'A floor plan, section or drafting view in a tab behind another is drawn again when its tab is shown, not after every'
        + ' edit while it is hidden.'],
    ],
  },
  {
    id: '2026-12-09-closed-project-memory',
    date: '2026-12-09',
    title: 'A project closed no longer stays in memory',
    count: 2,
    notes: [
      [0, 'Opening another project lets go of the one before: what its 3D view, sections and plans kept of it is given back,'
        + ' on the graphics card too. Before, a large project kept most of its memory after another was opened, and each'
        + ' project opened added more, until the page slowed down or the browser stopped it.'],
      [1, 'After an IFC file is imported, the memory reading it took (as much as the file\'s size, or more) is given back.'
        + ' Before, it was kept until the page was reloaded.'],
    ],
  },
  {
    id: '2026-12-04-told-what-could-not-be-drawn',
    date: '2026-12-04',
    title: 'What could be drawn only in part is said',
    count: 5,
    notes: [
      [0, 'An element drawn only in part is said when it happens and listed in Model Checks (File > Checks) with the reason,'
        + ' as one that could not be drawn at all already was: an outline that could not be worked out (one with a point far'
        + ' beyond the model, say), or 3D parts that could not be made. Before, it was drawn without that part, and only the'
        + ' browser\'s console said so.'],
    ],
  },
  {
    id: '2026-12-04-ifc-layer-set-names',
    date: '2026-12-04',
    title: 'Fixes to exported files',
    count: 2,
    notes: [],
  },
  {
    id: '2026-12-02-review-fixes',
    date: '2026-12-02',
    title: 'Fixes from a review of the plugins',
    count: 22,
    notes: [
      [0, 'Escape in a dialog\'s find box (Find a type in Type Settings, Find a property) empties the box, instead of closing the whole dialog and losing what was changed in it. Escape in an empty find box closes the dialog as before.'],
      [4, 'Mirror turns an aligned dimension over with the points it measures, in place and as a copy. Before, one at an angle kept its direction and read another length: a dimension of 1000 at 30 degrees read 500.'],
      [10, 'Materials: a Transparency typed and then Enter is kept, as a Name or a Layer is. Before, Enter pressed OK before the value was taken, and it was lost.'],
      [11, 'A ZIP the app makes of several files (an export with its materials, say) says its names are UTF-8 and dates each file today, so a name with letters such as ß or é opens as it was written. Before, other programs could show such names garbled, and every file dated 1980.'],
      [19, () => `After you open another copy of the same project, a 3D view drawn as lines (in Hidden Line or Wireframe, printed, exported as a PDF${sheets() ? ' or placed on a sheet' : ''}, and in a DXF) shows the model of the project that is open. Before, it could show the lines of the copy opened first.`],
    ],
  },
  {
    id: '2026-12-02-fixes',
    date: '2026-12-02',
    title: 'Fixes to IFC round trips and to opening projects',
    count: 8,
    notes: [
      [3, 'When a project fails to show as it is opened, the project that was open comes back as it was, not as a project just opened where the other failed before anything was told of it (its list of who changed what is kept, for one), and each change to it is handled once, not twice.'],
    ],
  },
  {
    id: '2026-12-01-core-fixes',
    date: '2026-12-01',
    title: 'Fixes to saving, groups and copies',
    count: 19,
    notes: [
      [0, 'A project opened or started while another was still being saved no longer takes over that project\'s file: Save asks where to save it, and never writes it over the other project.'],
      [1, 'A pinned group stays whole: moving, nudging or deleting it no longer moves or deletes what it holds while the group stays, which shifted its other copies at the next Edit Group. In Edit Group its members are edited as before.'],
      [2, 'A dimension copied, pasted, arrayed, mirrored or copied to storeys with the walls it measures measures the copies, not the originals, whichever was selected first.'],
      [3, 'When this browser\'s storage is full and an autosave cannot be kept, you are told once, with what to do (save to a file, or free room in File > Browser Storage), and the next autosave keeps the whole project: a project brought back from it is one you had, never one missing the changes made in between.'],
      [4, 'After a long session (a full undo history), Edit Group > Cancel again takes back what was done in the group, and Finish makes it one undo step.'],
      [5, 'Deleting a storey deletes what was drawn in its views (text, lines, dimensions) with them, and whatever showed those views, instead of leaving it behind pointing at views that are gone.'],
      [6, 'Duplicate with Annotations: a dimension of the view\'s own lines measures their copies in the new view, and a keynote on one of them is on its copy, instead of both pointing back into the view they came from.'],
      [7, 'Walls copied in a 3D view or a section and pasted on their own storey keep their top storey, instead of being cut down to the storey above.'],
      [8, 'Recent projects keeps two projects of the same name (two left as Project Name, say) as two entries: the second no longer takes the place of the first.'],
      [9, 'A project saved in its compact form (one with a lot of imported geometry) opens whole when its file is named .zip, as a copy sent with a report is. Where only its project data was read, every imported mesh came back empty and saving it again lost them; that data on its own is now refused, with a note to open the whole file.'],
      [10, 'An element of a layer a plugin adds without a name for one element is called by the layer\'s name in the hover card, the prompt and Properties, not "undefined".'],
      [11, 'Copy to Storeys and Paste to Storeys put the dimensions, keynotes and other notes copied with the walls into the same kind of plan of the storey they land on (its floor plan, its ceiling plan), instead of leaving them in the plan they came from; one in a view of no storey is left out.'],
      [12, 'With Pinned elements switched off for selection (status bar), a click or a window on a wall of a pinned group no longer selects the group: what a pinned group holds is pinned with it. In Edit Group its members can be selected as before.'],
      [13, () => `An arc with a very large angle (one a custom object's formula gives, say) no longer stops the page as it is drawn in a plan, ${sheets() ? 'a sheet' : 'a print'}, a tool's preview or the object editor: it is drawn as at most one turn, and one whose angles are not numbers is not drawn.`],
      [14, 'A schedule\'s Function column shows what Properties shows for a type that has no function of its own (Exterior for a wall type, Interior for a ramp type), instead of nothing.'],
      [15, 'Mirror with Copy turns an imported PDF\'s copy over, as mirroring the PDF itself does, instead of only moving it.'],
      [16, 'Texts of a linked DXF that the drawing centres or right-aligns on their point are drawn so, instead of all starting at it.'],
      [17, 'Importing a project file of this app as plain IFC (Import IFC, not Open) no longer gives the objects it makes the app\'s own record of each element as properties.'],
      [18, 'Mirror with Copy turns the copies over as mirroring the elements themselves does: a keynote\'s leaders now point at the copy of its wall, not away from it.'],
    ],
  },
  {
    id: '2026-12-01-review-fixes',
    date: '2026-12-01',
    title: 'Fixes from a review of the code',
    count: 6,
    notes: [
      [3, () => `${sheets() ? 'Print, Export PDF and sheets' : 'Print and Export PDF'} show the views of the project that is open after you open another copy of the same project. Before, they could show the views of the copy open before it.`],
      [4, 'The local server (serve.py) serves the app only when it is opened as 127.0.0.1 or localhost, so a web page you visit cannot read its files by pointing a name of its own at your computer. On Windows, it no longer serves Python source or hidden folders asked for by another form of their names.'],
    ],
  },
  {
    id: '2026-12-01-ifc-types-come-back',
    date: '2026-12-01',
    title: 'IFC: types and stairs come back as they were, large and damaged files import safely',
    count: 13,
    notes: [],
  },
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

const KEY = storageKey('whatsnew');
const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function seenId(): string | null { try { return JSON.parse(localStorage.getItem(KEY) || '{}').seen || null; } catch { return null; } }
function markSeen(id: string) { try { localStorage.setItem(KEY, JSON.stringify({ seen: id })); } catch { /* private mode */ } }

// the title of an entry shown with only some of its notes (its own names features that are not there; its date shows beside it)
/** A release: its version and the day it was tagged (vX.Y.Z on main). */
export interface Release { version: string; date: string }
// The releases made, newest first (CONTRIBUTING.md, Versions and releases). The entries dated up to a release's
// day, and after the release before it, are in it; those after the newest are not released yet. CHANGELOG.md
// lists the entries by release (tools/readme.mjs writes it). None yet: the first is to be 0.1.0.
export const RELEASES: Release[] = [];
// What a release is, for someone who does not know the app yet, by version: a few paragraphs that CHANGELOG.md
// gives under the release's heading, above its entries (tools/readme.mjs). The next release's is written before
// it is made, and is given above the entries not released yet.
export const RELEASE_SUMMARIES: Readonly<Record<string, readonly string[]>> = {
  '0.1.0': [
    'The first release: building information modelling that runs in a desktop browser, as free software under the AGPL-3.0-only.',
    'A building is modelled in 3D, storey by storey, from walls and curtain walls, doors and windows, slabs, roofs, stairs, ramps, '
      + 'railings and rooms, structural framing and foundations, ducts, pipes and electrical services, terrain and masses, and objects '
      + 'made in the Object Editor. Plans, sections and elevations are drawn from the model, with dimensions, tags and text; schedules '
      + 'list its elements; a view prints, or exports as a PDF.',
    'Projects are saved as IFC4 files that other openBIM programs open, and that open again here as the same project. IFC files '
      + 'from other programs can be imported, a DXF drawing linked or a PDF page put under a plan, and the model exported as OBJ. '
      + 'What you make stays on your computer: projects, settings and autosaves are kept in the browser.',
    'The app is a small kernel and plugins, and anyone can write a plugin for it (`docs/PLUGIN-TUTORIAL.md`). Its interface is in '
      + 'English only, for now.',
    'Below are the changes users have seen on the way to it, newest first.',
  ],
};

const PLAIN_TITLE = 'Changes in this update';
// the notes the edition leaves out, as "<entry id>:<place>"
let leftOut = new Set<string>();
/** The notes the edition leaves out of What's new: ["<entry id>:<place>"], from its manifest's kernel setting whatsNew.leaveOut (src/builtin.js). What is not such a text is ignored. */
export function setLeftOut(list: unknown): void {
  leftOut = new Set(Array.isArray(list) ? list.filter((k): k is string => typeof k === 'string' && /^[^:]+:\d+$/.test(k)) : []);
}
const isLeftOut = (id: string, at: number) => leftOut.has(`${id}:${at}`);
// every entry, the core's and the plugins', newest first (the core's first on the same day)
const heads = () => [...WHATS_NEW, ...whatsNewEntries.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

/**
 * The entries as this build shows them, newest first: { id, date, title, items }, each with the
 * notes that are there in their places. An entry with only some of its notes takes a plain title
 * (its own names features that are not there); one with none is left out. A note the edition leaves
 * out is not shown and not counted: an entry without it is whole.
 */
export function entries(): ShownEntry[] {
  const notesOf = new Map<string, [at: number, text: string][]>();
  const add = (id: string, at: number, t: string) => { if (!isLeftOut(id, at)) entryIn(notesOf, id, () => []).push([at, t]); };
  for (const e of WHATS_NEW) for (const [at, t, when] of e.notes) if (!when || when()) add(e.id, at, text(t));
  for (const n of whatsNewNotes.all()) add(n.entry, n.at, n.text);
  const out: ShownEntry[] = [];
  for (const h of heads()) {
    const items = (notesOf.get(h.id) || []).sort((a, b) => a[0] - b[0]).map(([, t]) => t);
    if (!items.length) continue;
    let count = h.count;
    for (let at = 0; at < h.count; at++) if (isLeftOut(h.id, at)) count--;
    const whole = items.length === count;
    out.push({ id: h.id, date: h.date, title: whole ? text(h.title) : PLAIN_TITLE, items, whole });
  }
  return out;
}

/** Entries newer than the one last dismissed (all of them if none was). */
export function unseen(list = entries(), seen = seenId()) {
  const i = list.findIndex((e) => e.id === seen);
  if (i >= 0) return list.slice(0, i);
  // (dismissed where it was shown and is not here: what is newer than it)
  const all = heads().map((h) => h.id), at = (all as (string | null)[]).indexOf(seen);
  if (at >= 0) return list.filter((e) => all.indexOf(e.id) < at);
  // (an entry that is in no list any more, as one whose id was changed: what is newer than its day, which every id starts with)
  const day = /^(\d{4}-\d{2}-\d{2})-/.exec(seen ?? '')?.[1];
  return day ? list.filter((e) => e.date > day) : list.slice();
}

const notes = (list: ShownEntry[]) => list.map((e) => `<section><h4>${esc(e.title)}<span>${esc(fmt(e.date))}</span></h4><ul>${e.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>`).join('');

/** Show the newest unseen entry as a toast. */
export function showWhatsNew(): HTMLDivElement | null {
  const shown = entries();
  const latest = shown[0];
  if (!latest) return null;
  const list = unseen(shown);
  if (!list.length) return null;
  document.querySelector('.wn')?.remove();
  const el = document.createElement('div');
  el.className = 'wn';
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="wn-head"><span class="wn-ic">${SPARKLE}</span><b>What's new</b><span class="wn-date">${esc(fmt(latest.date))}</span><button class="wn-x" title="Dismiss">×</button></div>
    <div class="wn-title">${esc(latest.title)}${list.length > 1 ? `<span class="wn-more-count">and ${list.length - 1} earlier update${list.length > 2 ? 's' : ''}</span>` : ''}</div>
    <div class="wn-body" hidden>${notes(list)}</div>
    <div class="wn-foot"><button class="btn sm wn-read">Read more</button><button class="btn sm wn-dismiss">Dismiss</button></div>`;
  const body = part<HTMLElement>(el, '.wn-body'), read = part<HTMLElement>(el, '.wn-read');
  read.onclick = () => { body.hidden = !body.hidden; read.textContent = body.hidden ? 'Read more' : 'Show less'; el.classList.toggle('open', !body.hidden); };
  const dismiss = () => { markSeen(latest.id); el.remove(); };
  part<HTMLElement>(el, '.wn-dismiss').onclick = dismiss;
  part<HTMLElement>(el, '.wn-x').onclick = dismiss;
  document.body.append(el);
  return el;
}

/** The newest entries, as the start screen lists them: each one's title and day, and whether it is unseen. */
export function latestNews(n: number): { title: string; day: string; unseen: boolean }[] {
  const shown = entries(), fresh = unseen(shown);
  return shown.slice(0, n).map((e) => ({ title: e.title, day: fmt(e.date), unseen: fresh.includes(e) }));
}
/** The entries up to now count as seen: the start screen listed them, or nobody has used this browser before. */
export function newsSeen() { const latest = entries()[0]; if (latest) markSeen(latest.id); }

/** File > What's new: every entry. */
export function whatsNewDialog() {
  app.dialogs.modal({
    title: `What's new in ${APP_NAME}`,
    width: 560,
    build: (b: HTMLDivElement) => { const d = document.createElement('div'); d.className = 'wn-all'; d.innerHTML = notes(entries()); b.append(d); },
    buttons: [{ label: 'Close', primary: true }],
  });
}
